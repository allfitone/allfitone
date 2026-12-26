/**
 * PostgreSQL access for scope requests (`OP-PRV-026` to `OP-PRV-029`).
 *
 * Every call runs as the person actor with a request id. The functions decide
 * everything; this file spells the calls and reads their answers. Instants leave as
 * ISO strings, whatever shape the driver handed them in.
 */

import { randomUUID } from 'node:crypto'

import type postgres from 'postgres'

import { database } from '../../../platform/db/index.js'
import { measureRequestPhase } from '../../../platform/observability/index.js'
import type { ScopeCode } from '../domain/index.js'
import type {
  RelationshipScopeRequestState,
  ScopeRequest,
  ScopeRequestDatabase,
  SpaceScopeRequest,
} from '../domain/scope-requests.js'

interface ListedRow {
  scope_request_id: string
  relationship_id: string
  organization_id: string
  organization_name: string
  status: SpaceScopeRequest['status']
  requested_at: Date
  expires_at: Date
  options: SpaceScopeRequest['options']
}

interface DecidedRow {
  scope_request_id: string
  status: string
  relationship_id: string
  organization_id: string
  granted_scope_codes: ScopeCode[]
  replayed: boolean
}

export function createScopeRequestDatabase(
  sql: ReturnType<typeof database> = database(),
): ScopeRequestDatabase {
  return {
    request: (actorPersonId, command) =>
      transact(sql, actorPersonId, async (transaction) => {
        const [row] = await transaction<{ result: ScopeRequest | null; replayed: boolean }[]>`
          select result, replayed from privacy.request_scopes(
            ${actorPersonId}::uuid, ${command.organizationId}::uuid,
            ${command.relationshipId}::uuid, ${transaction.json(command.scopes)}::jsonb,
            ${command.idempotencyKey}::uuid, ${command.commandId}::uuid,
            ${Buffer.from(command.requestHash)}::bytea
          )
        `
        if (!row?.result) throw new Error('PostgreSQL did not return the scope request')
        return { resource: request(row.result), replayed: row.replayed }
      }),

    read: (actorPersonId, target) =>
      transact(sql, actorPersonId, async (transaction) => {
        const [row] = await transaction<{ state: RelationshipScopeRequestState | null }[]>`
          select privacy.read_scope_requests(
            ${actorPersonId}::uuid, ${target.organizationId}::uuid,
            ${target.relationshipId}::uuid
          ) as state
        `
        if (!row?.state) throw new Error('PostgreSQL did not return the scope request state')
        return {
          ...row.state,
          scopes: row.state.scopes.map((scope) => ({
            ...scope,
            blocked_until: instant(scope.blocked_until),
          })),
          pending: row.state.pending ? request(row.state.pending) : null,
          last_answered: row.state.last_answered ? request(row.state.last_answered) : null,
        }
      }),

    listMine: (personId) =>
      transact(sql, personId, async (transaction) => {
        const rows = await transaction<ListedRow[]>`
          select * from privacy.list_my_scope_requests(${personId}::uuid)
        `
        return rows.map((row) => ({
          id: row.scope_request_id,
          relationship_id: row.relationship_id,
          organization_id: row.organization_id,
          organization_name: row.organization_name,
          status: row.status,
          requested_at: row.requested_at.toISOString(),
          expires_at: row.expires_at.toISOString(),
          options: row.options,
        }))
      }),

    decide: (command) =>
      transact(sql, command.personId, async (transaction) => {
        const [row] = await transaction<DecidedRow[]>`
          select * from privacy.decide_my_scope_request(
            ${command.personId}::uuid, ${command.scopeRequestId}::uuid,
            ${transaction.json(command.scopeDecisions)}::jsonb,
            ${command.idempotencyKey}::uuid, ${command.commandId}::uuid,
            ${Buffer.from(command.requestHash)}::bytea
          )
        `
        if (!row || row.status !== 'decided') {
          throw new Error('PostgreSQL did not confirm the answer')
        }
        return {
          resource: {
            id: row.scope_request_id,
            status: 'decided' as const,
            relationship_id: row.relationship_id,
            organization_id: row.organization_id,
            granted_scope_codes: row.granted_scope_codes,
          },
          replayed: row.replayed,
        }
      }),
  }
}

// A request read out of `jsonb` carries its instants as PostgreSQL wrote them.
function request(document: ScopeRequest): ScopeRequest {
  return {
    ...document,
    requested_at: new Date(document.requested_at).toISOString(),
    expires_at: new Date(document.expires_at).toISOString(),
    decided_at: instant(document.decided_at),
  }
}

function instant(value: string | null): string | null {
  return value === null ? null : new Date(value).toISOString()
}

function transact<T>(
  sql: ReturnType<typeof database>,
  personId: string,
  operation: (transaction: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  return measureRequestPhase('business-db', async () => {
    const result = await sql.begin(async (transaction) => {
      await transaction`
        select set_config('app.actor_kind', 'person', true),
               set_config('app.actor_person_id', ${personId}, true),
               set_config('app.request_id', ${randomUUID()}, true)
      `
      return { value: await operation(transaction) }
    })
    return result.value
  })
}
