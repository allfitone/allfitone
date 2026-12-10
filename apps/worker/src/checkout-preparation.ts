/**
 * The worker prepares a subscription's checkout (ADR-056, `OP-PAY-012`).
 *
 * `OP-PAY-012` only creates the pending subscription and announces it with
 * `payments.subscription_started.v1`. Creating the Mercado Pago agreement is an external
 * write, so it cannot happen inside that request (AGENTS.md section 8). This consumer:
 *
 *   1. asks PostgreSQL, as the worker, for the least that works: the gym's sealed tokens and
 *      the person's verified email (`read_subscription_checkout_request`);
 *   2. opens the gym's token with the worker's key and creates the agreement, outside any
 *      transaction;
 *   3. records the agreement and its page (`record_subscription_checkout_from_gateway`),
 *      which the web polls for.
 *
 * **Retries converge.** The gateway call carries the subscription id as its idempotency
 * key, and recording the same agreement twice is a no-op, so a retry after any step walks
 * the same path again. A different agreement is refused and never retried.
 *
 * **A subscription the database will not prepare is not a failure.** It already has its
 * checkout, it ended, her email is unverified or the gym disconnected: there is nothing to
 * create, so the notice is acknowledged and counted as skipped.
 *
 * Nothing here logs a token, an email or a checkout page.
 */

import {
  PaymentGatewayError,
  type CredentialVault,
  type PaymentGateway,
} from '@allfitone/payment-gateway'
import type { Queue, QueueMessage } from '@allfitone/queue'
import type postgres from 'postgres'

import { mapWithConcurrency } from './invitations.js'

export const CHECKOUT_PREPARATION_TOPIC = 'payments.subscription_started.v1'

export interface CheckoutRequest {
  subscriptionId: string
  organizationId: string
  connectionId: string
  provider: string
  sealedTokens: string
  payerEmail: string
  planName: string
  amountMinor: number
  currencyCode: string
  billingPeriod: string
}

export type CheckoutRequestRead =
  { state: 'ready'; request: CheckoutRequest } | { state: 'skipped' }

export interface CheckoutPreparationDatabase {
  readRequest(subscriptionId: string): Promise<CheckoutRequestRead>
  /** True when recorded now; false when the same checkout was already there. */
  record(subscriptionId: string, agreementRef: string, checkoutUrl: string): Promise<boolean>
}

export interface CheckoutPreparationResult {
  claimed: number
  delivered: number
  deadOrDelayed: number
  skipped: number
}

type Outcome = 'delivered' | 'failed' | 'skipped'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function createCheckoutPreparationDatabase(sql: postgres.Sql): CheckoutPreparationDatabase {
  return {
    readRequest: async (subscriptionId) => {
      try {
        const row = await asWorker(sql, async (transaction) => {
          const [found] = await transaction<
            Array<{
              subscription_id: string
              organization_id: string
              connection_id: string
              provider: string
              sealed_tokens: string
              payer_email: string
              plan_name: string
              amount_minor: string | number
              currency_code: string
              billing_period: string
            }>
          >`select subscription_id, organization_id, connection_id, provider, sealed_tokens,
                   payer_email, plan_name, amount_minor, currency_code, billing_period
            from payments.read_subscription_checkout_request(${subscriptionId}::uuid)`
          return found
        })
        if (!row) throw new Error('PostgreSQL did not prepare the checkout request')
        return {
          state: 'ready',
          request: {
            subscriptionId: row.subscription_id,
            organizationId: row.organization_id,
            connectionId: row.connection_id,
            provider: row.provider,
            sealedTokens: row.sealed_tokens,
            payerEmail: row.payer_email,
            planName: row.plan_name,
            amountMinor: Number(row.amount_minor),
            currencyCode: row.currency_code,
            billingPeriod: row.billing_period,
          },
        }
      } catch (error) {
        // Not preparable (55000) or gone (P0002): nothing to create, so nothing to retry.
        if (sqlState(error) === '55000' || sqlState(error) === 'P0002') return { state: 'skipped' }
        throw error
      }
    },
    record: (subscriptionId, agreementRef, checkoutUrl) =>
      asWorker(sql, async (transaction) => {
        const [row] = await transaction<Array<{ recorded: boolean }>>`
          select payments.record_subscription_checkout_from_gateway(
            ${subscriptionId}::uuid, ${agreementRef}, ${checkoutUrl}
          ) as recorded`
        return row?.recorded === true
      }),
  }
}

export function createCheckoutPreparationProcessor(dependencies: {
  queue: Queue
  database: CheckoutPreparationDatabase
  gateway: PaymentGateway
  vault: CredentialVault
  /** The space-web page she comes back to after paying. */
  returnUrl: (subscriptionId: string) => string
  /** Off while the environment has no Mercado Pago application: events wait unclaimed. */
  enabled?: boolean
}): () => Promise<CheckoutPreparationResult> {
  return async function processCheckoutPreparations(): Promise<CheckoutPreparationResult> {
    if (dependencies.enabled === false) {
      return { claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 }
    }
    const messages = await dependencies.queue.claim(CHECKOUT_PREPARATION_TOPIC, 25)
    const outcomes = await mapWithConcurrency(messages, 5, prepare)
    return {
      claimed: messages.length,
      delivered: outcomes.filter((outcome) => outcome === 'delivered').length,
      deadOrDelayed: outcomes.filter((outcome) => outcome === 'failed').length,
      skipped: outcomes.filter((outcome) => outcome === 'skipped').length,
    }
  }

  async function prepare(message: QueueMessage): Promise<Outcome> {
    try {
      const subscriptionId = readSubscriptionId(message.payload)
      if (!subscriptionId) {
        await dependencies.queue.nack(message.id, 'invalid_delivery_projection', false)
        return 'failed'
      }

      const read = await dependencies.database.readRequest(subscriptionId)
      if (read.state === 'skipped') {
        await dependencies.queue.ack(message.id)
        return 'skipped'
      }
      const { request } = read
      // The port charges in pesos only; another currency is a plan nobody can pay yet.
      if (request.currencyCode !== 'COP') {
        await dependencies.queue.nack(message.id, 'unsupported_currency', false)
        return 'failed'
      }
      if (request.billingPeriod !== 'month' && request.billingPeriod !== 'year') {
        await dependencies.queue.nack(message.id, 'invalid_delivery_projection', false)
        return 'failed'
      }

      let agreement
      try {
        // An envelope that does not open is refused like a rejected token, never retried.
        const tokens = dependencies.vault.open(request.sealedTokens, {
          connectionId: request.connectionId,
          organizationId: request.organizationId,
        })
        agreement = await dependencies.gateway.createAgreement(tokens.accessToken, {
          subscriptionId: request.subscriptionId,
          reason: request.planName,
          payerEmail: request.payerEmail,
          amountMinor: request.amountMinor,
          currencyCode: 'COP',
          billingPeriod: request.billingPeriod,
          returnUrl: dependencies.returnUrl(request.subscriptionId),
        })
      } catch (error) {
        const { code, retryable } = gatewayFailure(error)
        await dependencies.queue.nack(message.id, code, retryable)
        return 'failed'
      }

      if (!agreement.checkoutUrl) {
        await dependencies.queue.nack(message.id, 'gateway_incomplete', true)
        return 'failed'
      }

      try {
        await dependencies.database.record(
          request.subscriptionId,
          agreement.ref,
          agreement.checkoutUrl,
        )
      } catch (error) {
        if (sqlState(error) === 'P0004') {
          await dependencies.queue.nack(message.id, 'checkout_conflict', false)
          return 'failed'
        }
        throw error
      }

      await dependencies.queue.ack(message.id)
      return 'delivered'
    } catch {
      await dependencies.queue.nack(message.id, 'worker_error', true)
      return 'failed'
    }
  }
}

function readSubscriptionId(payload: unknown): string | undefined {
  if (typeof payload !== 'object' || payload === null) return undefined
  const value = (payload as Record<string, unknown>).subscription_id
  return typeof value === 'string' && UUID.test(value) ? value : undefined
}

function gatewayFailure(error: unknown): { code: string; retryable: boolean } {
  if (!(error instanceof PaymentGatewayError)) return { code: 'worker_error', retryable: true }
  switch (error.failure) {
    case 'unavailable':
      return { code: 'gateway_unavailable', retryable: true }
    case 'revoked':
      return { code: 'gateway_revoked', retryable: false }
    case 'invalid':
      return { code: 'gateway_rejected', retryable: false }
    case 'not-configured':
      return { code: 'gateway_not_configured', retryable: true }
  }
}

function sqlState(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const code = (error as { code?: unknown }).code
  return typeof code === 'string' ? code : undefined
}

async function asWorker<T>(
  sql: postgres.Sql,
  operation: (transaction: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  const result = await sql.begin(async (transaction) => {
    await transaction`select set_config('app.actor_kind', 'worker', true)`
    return { value: await operation(transaction) }
  })
  return result.value
}
