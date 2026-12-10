/**
 * The worker renews a gym's gateway tokens before they expire (ADR-056, plan block 5).
 *
 * Mercado Pago's tokens expire, and a gym whose tokens expired can no longer be charged
 * through nor read back. For each active connection whose tokens expire within 30 days or
 * whose expiry is unknown (`payments.list_gateway_credentials_to_refresh`), this job:
 *
 *   1. opens the current tokens, sealed in the database, with the worker's key;
 *   2. asks the gateway for new ones with the stored refresh token, outside any transaction;
 *   3. seals the new tokens and records them with their expiry in one write
 *      (`payments.record_gateway_tokens_refreshed`), so the two never disagree.
 *
 * Any other failure leaves the connection due, so the next run tries again. When Mercado Pago
 * refuses the renewal itself (revoked or invalid), the tokens will never work again, so the
 * connection is revoked (`payments.revoke_gateway_connection_from_gateway`, ADR-048 choice 1)
 * and Studio asks the owner to connect again. An unreachable gateway never revokes, nor does
 * an envelope that does not open. Nothing here logs a token.
 *
 * Unverified: whether Mercado Pago invalidates the old refresh token once used. If it does, a
 * database failure after step 2 loses the new tokens and the gym must reconnect.
 */

import {
  PaymentGatewayError,
  type CredentialVault,
  type GatewayTokens,
  type PaymentGateway,
} from '@allfitone/payment-gateway'
import type postgres from 'postgres'

export interface RefreshableCredential {
  connectionId: string
  organizationId: string
  sealedTokens: string
}

export interface GatewayTokenRefreshDatabase {
  list(limit: number): Promise<RefreshableCredential[]>
  record(connectionId: string, sealedTokens: string, expiresAt: Date): Promise<boolean>
  revoke(connectionId: string): Promise<boolean>
}

export interface GatewayTokenRefreshResult {
  claimed: number
  deadOrDelayed: number
  refreshed: number
  revoked: number
}

// Few gyms, and each renewal waits on the gateway: a small batch is enough.
const BATCH = 50

export function createGatewayTokenRefreshDatabase(sql: postgres.Sql): GatewayTokenRefreshDatabase {
  return {
    list: (limit) =>
      asWorker(sql, async (transaction) => {
        const rows = await transaction<
          Array<{ connection_id: string; organization_id: string; sealed_tokens: string }>
        >`select connection_id, organization_id, sealed_tokens
          from payments.list_gateway_credentials_to_refresh(${limit}::integer)`
        return rows.map((row) => ({
          connectionId: row.connection_id,
          organizationId: row.organization_id,
          sealedTokens: row.sealed_tokens,
        }))
      }),
    record: (connectionId, sealedTokens, expiresAt) =>
      asWorker(sql, async (transaction) => {
        const [row] = await transaction<Array<{ changed: boolean }>>`
          select payments.record_gateway_tokens_refreshed(
            ${connectionId}::uuid, ${sealedTokens}, ${expiresAt.toISOString()}::timestamptz
          ) as changed`
        return row?.changed === true
      }),
    revoke: (connectionId) =>
      asWorker(sql, async (transaction) => {
        const [row] = await transaction<Array<{ changed: boolean }>>`
          select payments.revoke_gateway_connection_from_gateway(${connectionId}::uuid)
            as changed`
        return row?.changed === true
      }),
  }
}

export function createGatewayTokenRefreshProcessor(dependencies: {
  database: GatewayTokenRefreshDatabase
  gateway: PaymentGateway
  vault: CredentialVault
  /** Off while the environment has no Mercado Pago application: nothing is read. */
  enabled?: boolean
}): () => Promise<GatewayTokenRefreshResult> {
  const { database, gateway, vault } = dependencies

  return async function refreshGatewayTokens(): Promise<GatewayTokenRefreshResult> {
    if (dependencies.enabled === false)
      return { claimed: 0, deadOrDelayed: 0, refreshed: 0, revoked: 0 }
    const due = await database.list(BATCH)
    let refreshed = 0
    let revoked = 0
    for (const credential of due) {
      try {
        const context = {
          connectionId: credential.connectionId,
          organizationId: credential.organizationId,
        }
        const current = vault.open(credential.sealedTokens, context)
        const renewed = await renew(current.refreshToken)
        if (renewed === 'refused') {
          await database.revoke(credential.connectionId)
          revoked += 1
          continue
        }
        await database.record(
          credential.connectionId,
          vault.seal(renewed, context),
          renewed.expiresAt,
        )
        refreshed += 1
      } catch {
        // Still due, so the next run tries again.
      }
    }
    return {
      claimed: due.length,
      deadOrDelayed: due.length - refreshed - revoked,
      refreshed,
      revoked,
    }
  }

  // Only the gateway's definite refusal of the renewal itself counts; anything else rethrows.
  async function renew(refreshToken: string): Promise<GatewayTokens | 'refused'> {
    try {
      return await gateway.refreshTokens(refreshToken)
    } catch (error) {
      if (
        error instanceof PaymentGatewayError &&
        (error.failure === 'revoked' || error.failure === 'invalid')
      ) {
        return 'refused'
      }
      throw error
    }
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
