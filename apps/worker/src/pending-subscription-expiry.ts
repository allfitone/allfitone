/**
 * A pending subscription not authorized within 24 hours expires (ADR-056 choice 4).
 *
 * Expiring is not ending, and it happens only after Mercado Pago confirms that the
 * agreement is cancelled, so no late payment can land on a subscription Allfit One shows
 * as expired. For each pending subscription older than 24 hours
 * (`payments.list_expirable_pending_subscriptions`) this job:
 *
 * - expires it at once when the worker never created its agreement: nothing to cancel;
 * - leaves it pending when its gym disconnected: a refused token cannot cancel anything;
 * - reads the agreement back with the gym's token. If she authorized it in the meantime the
 *   subscription is activated instead, and nothing is cancelled;
 * - otherwise cancels it, and expires the subscription only once Mercado Pago answers
 *   `cancelled`. Any failure leaves it pending, and the next run tries again.
 *
 * `payments.expire_pending_subscription` checks the clock again under the row lock. Nothing
 * here logs a token or an agreement.
 */

import type { CredentialVault, PaymentGateway } from '@allfitone/payment-gateway'
import type postgres from 'postgres'

export interface ExpirablePendingSubscription {
  subscriptionId: string
  organizationId: string
  /** Null when the worker never created the agreement. */
  agreementRef: string | null
  /** Both null when the gym's connection is no longer active. */
  connectionId: string | null
  sealedTokens: string | null
}

export interface PendingSubscriptionExpiryDatabase {
  list(limit: number): Promise<ExpirablePendingSubscription[]>
  expire(subscriptionId: string): Promise<boolean>
  activate(subscriptionId: string, periodEnd: Date): Promise<boolean>
}

export interface PendingSubscriptionExpiryResult {
  claimed: number
  deadOrDelayed: number
  expired: number
}

type Outcome = 'expired' | 'kept' | 'activated'

// A backlog drains over a few runs rather than in one long pass against the gateway.
const BATCH = 50

export function createPendingSubscriptionExpiryDatabase(
  sql: postgres.Sql,
): PendingSubscriptionExpiryDatabase {
  return {
    list: (limit) =>
      asWorker(sql, async (transaction) => {
        const rows = await transaction<
          Array<{
            subscription_id: string
            organization_id: string
            external_subscription_ref: string | null
            connection_id: string | null
            sealed_tokens: string | null
          }>
        >`select subscription_id, organization_id, external_subscription_ref,
                 connection_id, sealed_tokens
          from payments.list_expirable_pending_subscriptions(${limit}::integer)`
        return rows.map((row) => ({
          subscriptionId: row.subscription_id,
          organizationId: row.organization_id,
          agreementRef: row.external_subscription_ref,
          connectionId: row.connection_id,
          sealedTokens: row.sealed_tokens,
        }))
      }),
    expire: (subscriptionId) =>
      asWorker(sql, async (transaction) => {
        const [row] = await transaction<Array<{ changed: boolean }>>`
          select payments.expire_pending_subscription(${subscriptionId}::uuid) as changed`
        return row?.changed === true
      }),
    activate: (subscriptionId, periodEnd) =>
      asWorker(sql, async (transaction) => {
        const [row] = await transaction<Array<{ changed: boolean }>>`
          select payments.activate_subscription_from_gateway(
            ${subscriptionId}::uuid, ${periodEnd.toISOString().slice(0, 10)}::date
          ) as changed`
        return row?.changed === true
      }),
  }
}

export function createPendingSubscriptionExpiryProcessor(dependencies: {
  database: PendingSubscriptionExpiryDatabase
  gateway: PaymentGateway
  vault: CredentialVault
  /** Off while the environment has no Mercado Pago application: nothing expires. */
  enabled?: boolean
}): () => Promise<PendingSubscriptionExpiryResult> {
  const { database, gateway, vault } = dependencies

  return async function expirePendingSubscriptions(): Promise<PendingSubscriptionExpiryResult> {
    if (dependencies.enabled === false) return { claimed: 0, deadOrDelayed: 0, expired: 0 }
    const due = await database.list(BATCH)
    let expired = 0
    let deadOrDelayed = 0
    // One at a time: each step waits on Mercado Pago, and the batch is small.
    for (const subscription of due) {
      let outcome: Outcome
      try {
        outcome = await settle(subscription)
      } catch {
        outcome = 'kept'
      }
      if (outcome === 'expired') expired += 1
      if (outcome === 'kept') deadOrDelayed += 1
    }
    return { claimed: due.length, deadOrDelayed, expired }
  }

  async function settle(subscription: ExpirablePendingSubscription): Promise<Outcome> {
    if (!subscription.agreementRef) return expire(subscription.subscriptionId)
    if (!subscription.connectionId || !subscription.sealedTokens) return 'kept'

    const { accessToken } = vault.open(subscription.sealedTokens, {
      connectionId: subscription.connectionId,
      organizationId: subscription.organizationId,
    })
    const agreement = await gateway.readAgreement(accessToken, subscription.agreementRef)
    if (agreement.status === 'authorized') {
      if (!agreement.nextChargeAt) return 'kept'
      await database.activate(subscription.subscriptionId, agreement.nextChargeAt)
      return 'activated'
    }
    if (agreement.status !== 'cancelled') {
      const cancelled = await gateway.cancelAgreement(accessToken, subscription.agreementRef)
      if (cancelled.status !== 'cancelled') return 'kept'
    }
    return expire(subscription.subscriptionId)
  }

  async function expire(subscriptionId: string): Promise<Outcome> {
    return (await database.expire(subscriptionId)) ? 'expired' : 'kept'
  }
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
