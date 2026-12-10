/**
 * The worker applies a gateway notification (ADR-048 choices 7 to 9, `OP-PAY-016`).
 *
 * The webhook only wrote the notification down and announced it with
 * `payments.gateway_notification_received.v1`. A notification is a hint, so this consumer:
 *
 *   1. asks PostgreSQL, as the worker, for the notification and its gym's sealed tokens
 *      (`read_gateway_notification`), only while it is unsettled and the gym is
 *      still connected;
 *   2. reads the resource back from Mercado Pago with that gym's token, outside any
 *      transaction, and resolves it to a subscription of that same gym only;
 *   3. applies what Mercado Pago confirmed, never what the notification said:
 *      - an authorized agreement activates the pending subscription until its next charge;
 *      - a cancelled agreement suspends with `gateway_cancelled`, and ends nothing;
 *      - an approved charge is written down and lifts a suspension for a failed charge;
 *      - a charge that exhausted its retries is written down and suspends with
 *        `charge_failed`; one still being retried changes nothing;
 *   4. settles the notification `processed`, or `unconfirmed` with why.
 *
 * **Retries converge.** Every database step is idempotent, so a retry after any step walks
 * the same path. Only an unreachable gateway or an unexpected error is retried.
 *
 * Nothing here logs a token, an email or an amount.
 */

import {
  PaymentGatewayError,
  type Charge,
  type CredentialVault,
  type PaymentGateway,
} from '@allfitone/payment-gateway'
import type { Queue, QueueMessage } from '@allfitone/queue'
import type postgres from 'postgres'

import { mapWithConcurrency } from './invitations.js'

export const GATEWAY_NOTIFICATION_TOPIC = 'payments.gateway_notification_received.v1'

export type GatewayNoticeTopic =
  'subscription_preapproval' | 'subscription_authorized_payment' | 'payment' | 'mp-connect'

export interface GatewayNotice {
  id: string
  organizationId: string
  connectionId: string
  provider: string
  topic: GatewayNoticeTopic
  resourceRef: string
  sealedTokens: string
}

export type GatewayNoticeRead = { state: 'ready'; notice: GatewayNotice } | { state: 'skipped' }

export type GatewaySuspensionCause = 'charge_failed' | 'gateway_cancelled'

export interface GatewayNotificationProcessingDatabase {
  read(notificationId: string): Promise<GatewayNoticeRead>
  /** The subscription of that gym carrying the agreement, or null. */
  resolveAgreement(organizationId: string, agreementRef: string): Promise<string | null>
  activate(subscriptionId: string, periodEnd: Date): Promise<boolean>
  suspend(subscriptionId: string, cause: GatewaySuspensionCause): Promise<boolean>
  reactivate(subscriptionId: string): Promise<boolean>
  recordCharge(subscriptionId: string, charge: Charge): Promise<boolean>
  settle(
    notificationId: string,
    outcome: 'processed' | 'unconfirmed',
    code: string | null,
  ): Promise<boolean>
}

export interface GatewayNotificationResult {
  claimed: number
  delivered: number
  deadOrDelayed: number
  skipped: number
}

type Outcome = 'delivered' | 'failed' | 'skipped'
type Applied = { outcome: 'processed' } | { outcome: 'unconfirmed'; code: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TOPICS: readonly string[] = [
  'subscription_preapproval',
  'subscription_authorized_payment',
  'payment',
  'mp-connect',
]

/** The gateway could not be asked now; the event is retried as it is. */
class Retry extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}

export function createGatewayNotificationDatabase(
  sql: postgres.Sql,
): GatewayNotificationProcessingDatabase {
  return {
    read: async (notificationId) => {
      try {
        const row = await asWorker(sql, async (transaction) => {
          const [found] = await transaction<
            Array<{
              gateway_notification_id: string
              organization_id: string
              connection_id: string
              provider: string
              topic: string
              resource_ref: string
              sealed_tokens: string
            }>
          >`select gateway_notification_id, organization_id, connection_id, provider, topic,
                   resource_ref, sealed_tokens
            from payments.read_gateway_notification(${notificationId}::uuid)`
          return found
        })
        if (!row || !TOPICS.includes(row.topic)) {
          throw new Error('PostgreSQL did not hand over the notification')
        }
        return {
          state: 'ready',
          notice: {
            id: row.gateway_notification_id,
            organizationId: row.organization_id,
            connectionId: row.connection_id,
            provider: row.provider,
            topic: row.topic as GatewayNoticeTopic,
            resourceRef: row.resource_ref,
            sealedTokens: row.sealed_tokens,
          },
        }
      } catch (error) {
        // Settled, gym disconnected (55000) or gone (P0002): nothing left to apply.
        if (sqlState(error) === '55000' || sqlState(error) === 'P0002') return { state: 'skipped' }
        throw error
      }
    },
    resolveAgreement: (organizationId, agreementRef) =>
      asWorker(sql, async (transaction) => {
        const [row] = await transaction<Array<{ subscription_id: string | null }>>`
          select payments.resolve_gateway_agreement(${organizationId}::uuid, ${agreementRef})
            as subscription_id`
        return row?.subscription_id ?? null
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
    reactivate: (subscriptionId) =>
      asWorker(sql, async (transaction) => {
        const [row] = await transaction<Array<{ changed: boolean }>>`
          select payments.reactivate_subscription_from_gateway(${subscriptionId}::uuid)
            as changed`
        return row?.changed === true
      }),
    recordCharge: (subscriptionId, charge) =>
      asWorker(sql, async (transaction) => {
        const [row] = await transaction<Array<{ recorded: boolean }>>`
          select payments.record_plan_charge_from_gateway(
            ${subscriptionId}::uuid, ${charge.ref}, ${charge.amountMinor}::bigint,
            ${charge.currencyCode}, ${charge.result}, ${charge.failureCode},
            ${charge.occurredAt.toISOString()}::timestamptz
          ) as recorded`
        return row?.recorded === true
      }),
    settle: (notificationId, outcome, code) =>
      asWorker(sql, async (transaction) => {
        const [row] = await transaction<Array<{ changed: boolean }>>`
          select payments.settle_gateway_notification(
            ${notificationId}::uuid, ${outcome}, ${code}
          ) as changed`
        return row?.changed === true
      }),
  }
}

export function createGatewayNotificationProcessor(dependencies: {
  queue: Queue
  database: GatewayNotificationProcessingDatabase
  gateway: PaymentGateway
  vault: CredentialVault
  /** Off while the environment has no Mercado Pago application: events wait unclaimed. */
  enabled?: boolean
}): () => Promise<GatewayNotificationResult> {
  const { database, gateway, vault } = dependencies

  return async function processGatewayNotifications(): Promise<GatewayNotificationResult> {
    if (dependencies.enabled === false) {
      return { claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 }
    }
    const messages = await dependencies.queue.claim(GATEWAY_NOTIFICATION_TOPIC, 25)
    const outcomes = await mapWithConcurrency(messages, 5, process)
    return {
      claimed: messages.length,
      delivered: outcomes.filter((outcome) => outcome === 'delivered').length,
      deadOrDelayed: outcomes.filter((outcome) => outcome === 'failed').length,
      skipped: outcomes.filter((outcome) => outcome === 'skipped').length,
    }
  }

  async function process(message: QueueMessage): Promise<Outcome> {
    try {
      const notificationId = readNotificationId(message.payload)
      if (!notificationId) {
        await dependencies.queue.nack(message.id, 'invalid_delivery_projection', false)
        return 'failed'
      }

      const read = await database.read(notificationId)
      if (read.state === 'skipped') {
        await dependencies.queue.ack(message.id)
        return 'skipped'
      }

      const applied = await apply(read.notice)
      await database.settle(
        read.notice.id,
        applied.outcome,
        applied.outcome === 'unconfirmed' ? applied.code : null,
      )
      await dependencies.queue.ack(message.id)
      return 'delivered'
    } catch (error) {
      await dependencies.queue.nack(
        message.id,
        error instanceof Retry ? error.code : 'worker_error',
        true,
      )
      return 'failed'
    }
  }

  async function apply(notice: GatewayNotice): Promise<Applied> {
    if (
      notice.topic !== 'subscription_preapproval' &&
      notice.topic !== 'subscription_authorized_payment'
    ) {
      return { outcome: 'unconfirmed', code: 'topic_not_handled' }
    }
    try {
      const { accessToken } = vault.open(notice.sealedTokens, {
        connectionId: notice.connectionId,
        organizationId: notice.organizationId,
      })
      return notice.topic === 'subscription_preapproval'
        ? await agreementChanged(notice, accessToken)
        : await chargeReported(notice, accessToken)
    } catch (error) {
      if (error instanceof PaymentGatewayError) {
        if (error.failure === 'invalid') return { outcome: 'unconfirmed', code: 'gateway_rejected' }
        if (error.failure === 'revoked') return { outcome: 'unconfirmed', code: 'gateway_revoked' }
        throw new Retry(
          error.failure === 'unavailable' ? 'gateway_unavailable' : 'gateway_not_configured',
        )
      }
      // The subscription is not in a state this change applies to (expired, ended, pending).
      if (sqlState(error) === '55000' || sqlState(error) === 'P0004') {
        return { outcome: 'unconfirmed', code: 'state_conflict' }
      }
      throw error
    }
  }

  async function agreementChanged(notice: GatewayNotice, accessToken: string): Promise<Applied> {
    const agreement = await gateway.readAgreement(accessToken, notice.resourceRef)
    const subscriptionId = await database.resolveAgreement(notice.organizationId, agreement.ref)
    if (!subscriptionId) return { outcome: 'unconfirmed', code: 'unknown_agreement' }

    if (agreement.status === 'authorized') {
      if (!agreement.nextChargeAt) throw new Retry('gateway_incomplete')
      await database.activate(subscriptionId, agreement.nextChargeAt)
    } else if (agreement.status === 'cancelled') {
      await database.suspend(subscriptionId, 'gateway_cancelled')
    }
    return { outcome: 'processed' }
  }

  async function chargeReported(notice: GatewayNotice, accessToken: string): Promise<Applied> {
    const charge = await gateway.readCharge(accessToken, notice.resourceRef)
    const subscriptionId = await database.resolveAgreement(
      notice.organizationId,
      charge.agreementRef,
    )
    if (!subscriptionId) return { outcome: 'unconfirmed', code: 'unknown_agreement' }
    // Mercado Pago is still retrying it: she stays as she is until it settles.
    if (charge.result === 'retrying') return { outcome: 'processed' }

    await database.recordCharge(subscriptionId, charge)
    if (charge.result === 'succeeded') await database.reactivate(subscriptionId)
    else await database.suspend(subscriptionId, 'charge_failed')
    return { outcome: 'processed' }
  }
}

function readNotificationId(payload: unknown): string | undefined {
  if (typeof payload !== 'object' || payload === null) return undefined
  const value = (payload as Record<string, unknown>).gateway_notification_id
  return typeof value === 'string' && UUID.test(value) ? value : undefined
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
