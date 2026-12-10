/**
 * Once a day the worker reads back every live agreement (ADR-056, plan block 5).
 *
 * A webhook can be lost, or arrive while Mercado Pago or the API is down, so the inbox alone
 * cannot keep a subscription in step with the gateway. For each live agreement of a gym still
 * connected and not read back in 24 hours (`payments.list_subscriptions_to_reconcile`), this
 * job reads the agreement with that gym's token and applies what Mercado Pago confirms,
 * through the same idempotent functions the notification consumer uses:
 *
 * - authorized: a pending subscription is activated, an active one moves its period end
 *   forward. A suspended one is left alone: only a recorded payment lifts a suspension;
 * - cancelled: an active or suspended one is suspended with `gateway_cancelled`, and nothing
 *   ends. A pending one is left to the expiry job, which cancels before it expires;
 * - pending or paused: nothing changes.
 *
 * Then it stamps the subscription (`payments.mark_subscription_reconciled`). An unreachable
 * gateway or an unexpected error leaves it unstamped, so the next run asks again; a refused
 * or revoked answer is stamped, so a dead agreement is not asked about every minute.
 *
 * Charges are not reconciled here: the port reads a charge by its reference, and only the
 * notification carries one. Nothing here logs a token or an agreement.
 */

import {
  PaymentGatewayError,
  type CredentialVault,
  type PaymentGateway,
} from '@allfitone/payment-gateway'
import type postgres from 'postgres'

export type ReconcilableStatus = 'pending' | 'active' | 'suspended'

export interface ReconcilableSubscription {
  subscriptionId: string
  organizationId: string
  status: ReconcilableStatus
  agreementRef: string
  connectionId: string
  sealedTokens: string
}

export interface SubscriptionReconciliationDatabase {
  list(limit: number): Promise<ReconcilableSubscription[]>
  activate(subscriptionId: string, periodEnd: Date): Promise<boolean>
  suspend(subscriptionId: string, cause: 'gateway_cancelled'): Promise<boolean>
  mark(subscriptionId: string): Promise<boolean>
}

export interface SubscriptionReconciliationResult {
  claimed: number
  deadOrDelayed: number
  reconciled: number
}

// A backlog drains over a few runs rather than in one long pass against the gateway.
const BATCH = 50
const STATUSES: readonly string[] = ['pending', 'active', 'suspended']

/** Mercado Pago could not answer for certain now; the next run asks again. */
class Later extends Error {}

export function createSubscriptionReconciliationDatabase(
  sql: postgres.Sql,
): SubscriptionReconciliationDatabase {
  return {
    list: (limit) =>
      asWorker(sql, async (transaction) => {
        const rows = await transaction<
          Array<{
            subscription_id: string
            organization_id: string
            status: string
            external_subscription_ref: string
            connection_id: string
            sealed_tokens: string
          }>
        >`select subscription_id, organization_id, status::text as status,
                 external_subscription_ref, connection_id, sealed_tokens
          from payments.list_subscriptions_to_reconcile(${limit}::integer)`
        return rows.map((row) => {
          if (!STATUSES.includes(row.status)) {
            throw new Error('PostgreSQL handed over a subscription that is not live')
          }
          return {
            subscriptionId: row.subscription_id,
            organizationId: row.organization_id,
            status: row.status as ReconcilableStatus,
            agreementRef: row.external_subscription_ref,
            connectionId: row.connection_id,
            sealedTokens: row.sealed_tokens,
          }
        })
      }),
    activate: (subscriptionId, periodEnd) =>
      asWorker(sql, async (transaction) => {
        const [row] = await transaction<Array<{ changed: boolean }>>`
          select payments.activate_subscription_from_gateway(
            ${subscriptionId}::uuid, ${periodEnd.toISOString().slice(0, 10)}::date
          ) as changed`
        return row?.changed === true
      }),
    suspend: (subscriptionId, cause) =>
      asWorker(sql, async (transaction) => {
        const [row] = await transaction<Array<{ changed: boolean }>>`
          select payments.suspend_subscription_from_gateway(${subscriptionId}::uuid, ${cause})
            as changed`
        return row?.changed === true
      }),
    mark: (subscriptionId) =>
      asWorker(sql, async (transaction) => {
        const [row] = await transaction<Array<{ changed: boolean }>>`
          select payments.mark_subscription_reconciled(${subscriptionId}::uuid) as changed`
        return row?.changed === true
      }),
  }
}

export function createSubscriptionReconciliationProcessor(dependencies: {
  database: SubscriptionReconciliationDatabase
  gateway: PaymentGateway
  vault: CredentialVault
  /** Off while the environment has no Mercado Pago application: nothing is read. */
  enabled?: boolean
}): () => Promise<SubscriptionReconciliationResult> {
  const { database, gateway, vault } = dependencies

  return async function reconcileSubscriptions(): Promise<SubscriptionReconciliationResult> {
    if (dependencies.enabled === false) return { claimed: 0, deadOrDelayed: 0, reconciled: 0 }
    const due = await database.list(BATCH)
    let reconciled = 0
    // One at a time: each step waits on Mercado Pago, and the batch is small.
    for (const subscription of due) {
      try {
        await reconcile(subscription)
        reconciled += 1
      } catch {
        // Unstamped, so it stays first in line for the next run.
      }
    }
    return { claimed: due.length, deadOrDelayed: due.length - reconciled, reconciled }
  }

  async function reconcile(subscription: ReconcilableSubscription): Promise<void> {
    try {
      await apply(subscription)
    } catch (error) {
      if (error instanceof PaymentGatewayError) {
        if (error.failure !== 'invalid' && error.failure !== 'revoked') throw error
      } else if (sqlState(error) !== '55000' && sqlState(error) !== 'P0004') {
        throw error
      }
      // A definite answer, or a state the change no longer applies to: nothing to retry.
    }
    await database.mark(subscription.subscriptionId)
  }

  async function apply(subscription: ReconcilableSubscription): Promise<void> {
    const { accessToken } = vault.open(subscription.sealedTokens, {
      connectionId: subscription.connectionId,
      organizationId: subscription.organizationId,
    })
    const agreement = await gateway.readAgreement(accessToken, subscription.agreementRef)

    if (agreement.status === 'authorized') {
      if (subscription.status === 'suspended') return
      if (!agreement.nextChargeAt) throw new Later('gateway_incomplete')
      await database.activate(subscription.subscriptionId, agreement.nextChargeAt)
    } else if (agreement.status === 'cancelled' && subscription.status !== 'pending') {
      await database.suspend(subscription.subscriptionId, 'gateway_cancelled')
    }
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
