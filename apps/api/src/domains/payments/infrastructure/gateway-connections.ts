/**
 * PostgreSQL access for a gym's own gateway account (`OP-PAY-001`, ADR-056).
 *
 * Every call runs as the acting person. The closed functions check that she owns the gym
 * and decide what reconnecting converges on; this file only carries the sealed envelope,
 * which PostgreSQL stores without ever holding the key that opens it.
 */

import { database } from '../../../platform/db/index.js'
import {
  GATEWAY_CONNECTION_STATUSES,
  type GatewayConnectionDatabase,
  type GatewayConnectionResult,
  type GatewayConnectionStatus,
} from '../domain/gateway-connections.js'
import { asPerson } from './transaction.js'

type LiveRow = { live_id: string | null }
type ConnectRow = { connection_id: string; created: boolean }
type StatusRow = { status: string; connected_at: Date | string | null }
type DisconnectRow = { revoked: boolean }

export function createGatewayConnectionDatabase(): GatewayConnectionDatabase {
  const sql = database()

  return {
    liveConnection: (input) =>
      asPerson(sql, input.personId, input.requestId, async (transaction) => {
        const [row] = await transaction<LiveRow[]>`
          select payments.live_gateway_connection_for_owner(
            ${input.personId}::uuid, ${input.organizationId}::uuid
          ) as live_id
        `
        return row?.live_id ?? null
      }),

    connect: (input) =>
      asPerson(sql, input.personId, input.requestId, async (transaction) => {
        const [row] = await transaction<ConnectRow[]>`
          select connection_id, created from payments.connect_gateway_account(
            ${input.personId}::uuid, ${input.organizationId}::uuid,
            ${input.connectionId}::uuid, ${input.accountRef}::text,
            ${input.sealedTokens}::text, ${input.expiresAt.toISOString()}::timestamptz
          )
        `
        if (!row) throw new Error('PostgreSQL did not record the connection')
        const result: GatewayConnectionResult = {
          connectionId: row.connection_id,
          created: row.created,
        }
        return result
      }),

    status: (input) =>
      asPerson(sql, input.personId, input.requestId, async (transaction) => {
        const [row] = await transaction<StatusRow[]>`
          select status, connected_at from payments.gateway_connection_status(
            ${input.personId}::uuid, ${input.organizationId}::uuid
          )
        `
        const status = GATEWAY_CONNECTION_STATUSES.find((known) => known === row?.status)
        if (!row || !status) throw new Error('PostgreSQL answered an unknown connection status')
        const known: GatewayConnectionStatus = status
        return {
          status: known,
          connectedAt: row.connected_at ? new Date(row.connected_at) : null,
        }
      }),

    disconnect: (input) =>
      asPerson(sql, input.personId, input.requestId, async (transaction) => {
        const [row] = await transaction<DisconnectRow[]>`
          select payments.disconnect_gateway_account(
            ${input.personId}::uuid, ${input.organizationId}::uuid
          ) as revoked
        `
        return row?.revoked ?? false
      }),
  }
}
