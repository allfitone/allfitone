/**
 * PostgreSQL access for scope publication.
 *
 * Curation runs as the support actor: the insert policies on the privacy tables
 * require it, so a transaction that forgot the ritual writes nothing rather than
 * writing as somebody else.
 */

import type postgres from 'postgres'

import { database } from '../../../platform/db/index.js'
import { measureRequestPhase } from '../../../platform/observability/index.js'
import type {
  MyConsent,
  MyConsentDatabase,
  OfferableScope,
  OfferableScopeDatabase,
  AccessEvent,
  AccessEventPage,
  AccessLogDatabase,
  ErasureRequest,
  ErasureRequestDatabase,
  LegalHold,
  LegalHoldDatabase,
  LegalHoldPage,
  ScopeCommandResult,
  ScopeDefinition,
  ScopeDefinitionDatabase,
  AuthorizedScope,
  AuthorizedScopeDatabase,
  SessionVisibilityCommand,
  SessionVisibilityDatabase,
  SessionVisibilityDenial,
  MyAccessEvent,
  MyAccessLogDatabase,
} from '../domain/index.js'
import { DEFAULT_ACCESS_EVENT_PAGE, encodeAccessEventCursor } from '../domain/index.js'

type CommandRow = { result: ScopeDefinition; replayed: boolean }
type AccessEventRow = AccessEvent & { access_event_id: string; cursor_at: string }

/**
 * The log and the count of what was withheld are read in **one** transaction. Two
 * transactions would let a write land between them, and the number would then
 * describe a list the auditor is not looking at — which is exactly the kind of
 * quiet inconsistency an audit read cannot afford.
 */
export function createAccessLogDatabase(): AccessLogDatabase {
  const sql = database()

  return {
    read: (input) =>
      inTransaction(sql, input.actorPersonId, input.requestId, async (transaction) => {
        const limit = input.limit ?? DEFAULT_ACCESS_EVENT_PAGE
        // One row more than the page answers "is there another" in the same query. The
        // cursor keeps PostgreSQL's microseconds, which a Date would round away.
        const rows = await transaction<AccessEventRow[]>`
          select page.*,
            to_char(page.occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
              as cursor_at
          from privacy.page_access_events(
            ${input.actorPersonId}::uuid, ${input.actorSessionId}::uuid,
            ${input.filterActorPersonId ?? null}::uuid,
            ${input.filterSubjectPersonId ?? null}::uuid,
            ${input.from ?? null}::timestamptz, ${input.to ?? null}::timestamptz,
            ${limit + 1}::integer,
            ${input.cursor?.at ?? null}::timestamptz, ${input.cursor?.id ?? null}::uuid
          ) as page
        `
        const hasMore = rows.length > limit
        const visible = rows.slice(0, limit)
        const last = visible.at(-1)
        const [withheld] = await transaction<{ count_withheld_access_events: number }[]>`
          select * from privacy.count_withheld_access_events(
            ${input.actorPersonId}::uuid, ${input.actorSessionId}::uuid,
            ${input.filterActorPersonId ?? null}::uuid,
            ${input.filterSubjectPersonId ?? null}::uuid,
            ${input.from ?? null}::timestamptz, ${input.to ?? null}::timestamptz
          )
        `
        if (!withheld) throw new Error('PostgreSQL did not count the withheld access events')
        return {
          // Named field by field: the record's id is for the cursor and is not shown.
          items: visible.map((row): AccessEvent => ({
            actor_person_id: row.actor_person_id,
            subject_person_id: row.subject_person_id,
            resource: row.resource,
            resource_id: row.resource_id,
            purpose: row.purpose,
            result: row.result,
            scope_code: row.scope_code,
            scope_version: row.scope_version,
            access_mode: row.access_mode,
            occurred_at: row.occurred_at,
          })),
          withheld_from_you: withheld.count_withheld_access_events,
          page: {
            has_more: hasMore,
            next_cursor:
              hasMore && last
                ? encodeAccessEventCursor({ at: last.cursor_at, id: last.access_event_id })
                : null,
          },
        } satisfies AccessEventPage
      }),
  }
}

/**
 * One row more than the page is asked for, so "is there another page" is answered
 * by the same query rather than by a second count over a moving table.
 */
type HoldRow = { result: LegalHold; replayed: boolean }

export function createLegalHoldDatabase(): LegalHoldDatabase {
  const sql = database()

  return {
    list: (input) =>
      inTransaction(sql, input.actorPersonId, input.requestId, async (transaction) => {
        const [row] = await transaction<{ page: LegalHoldPage }[]>`
          select privacy.list_legal_holds(
            ${input.actorPersonId}::uuid, ${input.actorSessionId}::uuid,
            ${input.status}, ${input.limit}::integer
          ) as page
        `
        if (!row) throw new Error('PostgreSQL did not list the legal holds')
        return row.page
      }),

    apply: (input) =>
      inTransaction(sql, input.actorPersonId, input.requestId, async (transaction) => {
        const [row] = await transaction<HoldRow[]>`
          select * from privacy.apply_legal_hold(
            ${input.actorPersonId}::uuid, ${input.actorSessionId}::uuid,
            ${input.application.scope_description}, ${input.application.reason_code},
            ${input.application.case_reference}, ${input.application.valid_to}::timestamptz,
            ${input.application.subject_person_id}::uuid,
            ${input.application.data_classification_codes}::text[],
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          )
        `
        if (!row) throw new Error('PostgreSQL did not answer the legal hold')
        return { resource: row.result, replayed: row.replayed }
      }),

    release: (input) =>
      inTransaction(sql, input.actorPersonId, input.requestId, async (transaction) => {
        const [row] = await transaction<HoldRow[]>`
          select * from privacy.release_legal_hold(
            ${input.actorPersonId}::uuid, ${input.actorSessionId}::uuid,
            ${input.holdId}::uuid,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          )
        `
        if (!row) throw new Error('PostgreSQL did not answer the legal hold release')
        return { resource: row.result, replayed: row.replayed }
      }),
  }
}

export function createErasureRequestDatabase(): ErasureRequestDatabase {
  const sql = database()

  return {
    list: (input) =>
      inTransaction(sql, input.actorPersonId, input.requestId, async (transaction) => {
        const rows = await transaction<ErasureRequest[]>`
          select * from privacy.list_erasure_requests(
            ${input.actorPersonId}::uuid, ${input.actorSessionId}::uuid,
            ${input.status}, ${input.limit + 1}::integer,
            ${input.cursor?.at ?? null}::timestamptz, ${input.cursor?.id ?? null}::uuid
          )
        `
        const hasMore = rows.length > input.limit
        return { items: hasMore ? rows.slice(0, input.limit) : rows, has_more: hasMore }
      }),
  }
}

export function createScopeDefinitionDatabase(): ScopeDefinitionDatabase {
  const sql = database()

  return {
    publish: (input) =>
      inTransaction(sql, input.actorPersonId, input.requestId, async (transaction) => {
        const [row] = await transaction<CommandRow[]>`
          select * from privacy.publish_scope_definition(
            ${input.actorPersonId}::uuid, ${input.actorSessionId}::uuid,
            ${input.publication.scope_code},
            ${JSON.stringify(input.publication.rules)}::text::jsonb,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          )
        `
        if (!row) throw new Error('PostgreSQL did not publish the scope definition')
        return { resource: row.result, replayed: row.replayed } satisfies ScopeCommandResult
      }),

    list: (input) =>
      inTransaction(sql, input.actorPersonId, input.requestId, async (transaction) => {
        const rows = await transaction<{ result: ScopeDefinition }[]>`
          select * from privacy.list_scope_definitions(
            ${input.actorPersonId}::uuid, ${input.actorSessionId}::uuid
          )
        `
        return rows.map((row) => row.result)
      }),
  }
}

function inTransaction<T>(
  sql: ReturnType<typeof database>,
  actorPersonId: string,
  requestId: string,
  operation: (transaction: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  return measureRequestPhase('business-db', async () => {
    const result = await sql.begin(async (transaction) => {
      await transaction`
        select set_config('app.actor_kind', 'support', true),
               set_config('app.actor_person_id', ${actorPersonId}, true),
               set_config('app.request_id', ${requestId}, true)
      `
      return { value: await operation(transaction) }
    })
    return result.value
  })
}

/**
 * PostgreSQL access for the offerable permission catalogue.
 *
 * Runs as the person actor, not as support: this is a professional reading the
 * product's own vocabulary, and `list_offerable_scopes` returns nothing to any
 * other kind of actor.
 */
export function createOfferableScopeDatabase(
  sql: ReturnType<typeof database> = database(),
): OfferableScopeDatabase {
  return {
    listOfferable: (input) =>
      measureRequestPhase('business-db', async () => {
        const result = await sql.begin(async (transaction) => {
          await transaction`
            select set_config('app.actor_kind', 'person', true),
                   set_config('app.actor_person_id', ${input.actorPersonId}, true),
                   set_config('app.request_id', ${input.requestId}, true)
          `
          return {
            rows: await transaction<OfferableScope[]>`
              select * from privacy.list_offerable_scopes()
            `,
          }
        })
        return [...result.rows]
      }),
  }
}

type ConsentRow = Omit<
  MyConsent,
  'started_at' | 'ended_at' | 'decided_at' | 'granted_at' | 'frozen_at' | 'revoked_at'
> & {
  started_at: Date
  ended_at: Date | null
  decided_at: Date
  granted_at: Date | null
  frozen_at: Date | null
  revoked_at: Date | null
}

const instant = (value: Date | null): string | null => (value ? value.toISOString() : null)

/**
 * PostgreSQL access for what the person shares (`OP-PRV-013`, `OP-PRV-005`).
 *
 * Runs as the person: both functions answer that actor and nobody else, so a
 * transaction that skipped the ritual is refused rather than served.
 */
export function createMyConsentDatabase(
  sql: ReturnType<typeof database> = database(),
): MyConsentDatabase {
  return {
    listMine: (personId) =>
      measureRequestPhase('business-db', async () => {
        const result = await sql.begin(async (transaction) => {
          await asPerson(transaction, personId)
          return {
            rows: await transaction<ConsentRow[]>`
              select * from privacy.list_my_consents(${personId}::uuid)
            `,
          }
        })
        return result.rows.map((row) => ({
          ...row,
          started_at: row.started_at.toISOString(),
          ended_at: instant(row.ended_at),
          decided_at: row.decided_at.toISOString(),
          granted_at: instant(row.granted_at),
          frozen_at: instant(row.frozen_at),
          revoked_at: instant(row.revoked_at),
        }))
      }),

    revoke: (command) =>
      measureRequestPhase('business-db', async () => {
        const result = await sql.begin(async (transaction) => {
          await asPerson(transaction, command.personId)
          const [row] = await transaction<
            { grant_id: string; status: string; revoked_at: Date | null; replayed: boolean }[]
          >`
            select * from privacy.revoke_my_grant(
              ${command.personId}::uuid, ${command.grantId}::uuid,
              ${command.idempotencyKey}::uuid, ${command.commandId}::uuid,
              ${Buffer.from(command.requestHash)}::bytea
            )
          `
          return { row }
        })
        const { row } = result
        if (!row || row.status !== 'revoked' || !row.revoked_at) {
          throw new Error('PostgreSQL did not confirm the revocation')
        }
        return {
          resource: {
            grantId: row.grant_id,
            status: 'revoked' as const,
            revokedAt: row.revoked_at.toISOString(),
          },
          replayed: row.replayed,
        }
      }),
  }
}

interface DenialRow {
  id: string
  executed_session_id: string
  relationship_id: string
  organization_id: string
  organization_name: string
  denied_at: Date
  session_started_at: Date
  activity_type_name: string
}

/**
 * PostgreSQL access for what she hides (`OP-PRV-006`, `OP-PRV-007`, `OP-PRV-017`).
 *
 * As the person, like her consents. A page is keyed on the millisecond the cursor can
 * carry; a finer key would skip denials made within the same millisecond.
 */
export function createSessionVisibilityDatabase(
  sql: ReturnType<typeof database> = database(),
): SessionVisibilityDatabase {
  type DecisionRow = { result: SessionVisibilityDenial | null; replayed: boolean }
  const decide = (
    command: SessionVisibilityCommand,
    run: (transaction: postgres.TransactionSql) => Promise<DecisionRow[]>,
  ) =>
    measureRequestPhase('business-db', async () => {
      const result = await sql.begin(async (transaction) => {
        await asPerson(transaction, command.personId)
        const [row] = await run(transaction)
        return { row }
      })
      const { row } = result
      if (!row?.result) throw new Error('PostgreSQL did not return the session visibility')
      return { resource: row.result, replayed: row.replayed }
    })

  return {
    hide: (command) =>
      decide(
        command,
        (transaction) => transaction<DecisionRow[]>`
          select * from privacy.hide_session(
            ${command.personId}::uuid, ${command.executionId}::uuid,
            ${command.relationshipId}::uuid, ${command.idempotencyKey}::uuid,
            ${command.commandId}::uuid, ${Buffer.from(command.requestHash)}::bytea
          )
        `,
      ),
    restore: (command) =>
      decide(
        command,
        (transaction) => transaction<DecisionRow[]>`
          select * from privacy.restore_session(
            ${command.personId}::uuid, ${command.executionId}::uuid,
            ${command.relationshipId}::uuid, ${command.idempotencyKey}::uuid,
            ${command.commandId}::uuid, ${Buffer.from(command.requestHash)}::bytea
          )
        `,
      ),
    listMine: (input) =>
      measureRequestPhase('business-db', async () => {
        const result = await sql.begin(async (transaction) => {
          await asPerson(transaction, input.personId)
          return {
            rows: await transaction<DenialRow[]>`
              select * from privacy.list_my_session_denials(
                ${input.personId}::uuid, ${input.limit + 1}::integer,
                ${input.cursor?.deniedAt ?? null}::timestamptz, ${input.cursor?.id ?? null}::uuid
              )
            `,
          }
        })
        const hasMore = result.rows.length > input.limit
        const visible = result.rows.slice(0, input.limit)
        const last = visible.at(-1)
        return {
          items: visible.map((row) => ({
            executed_session_id: row.executed_session_id,
            relationship_id: row.relationship_id,
            organization: { id: row.organization_id, display_name: row.organization_name },
            status: 'active' as const,
            denied_at: row.denied_at.toISOString(),
            restored_at: null,
            session: {
              started_at: row.session_started_at.toISOString(),
              activity_type_name: row.activity_type_name,
            },
          })),
          hasMore,
          ...(hasMore && last
            ? { nextCursor: { deniedAt: last.denied_at.toISOString(), id: last.id } }
            : {}),
        }
      }),
  }
}

async function asPerson(transaction: postgres.TransactionSql, personId: string): Promise<void> {
  await transaction`
    select set_config('app.actor_kind', 'person', true),
           set_config('app.actor_person_id', ${personId}, true)
  `
}

export function createAuthorizedScopeDatabase(
  sql: postgres.Sql = database(),
): AuthorizedScopeDatabase {
  return {
    list: (personId, query) =>
      measureRequestPhase('business-db', () =>
        sql.begin(async (transaction) => {
          await asPerson(transaction, personId)
          // One row over the page, so "is there more" is answered by the read
          // itself rather than by a second count that could disagree with it.
          const rows = await transaction<AuthorizedScopeRow[]>`
            select * from privacy.list_authorized_scopes(
              ${personId}::uuid,
              ${query.organizationId}::uuid,
              ${query.limit + 1}::integer,
              ${query.cursor?.name ?? null}::text,
              ${query.cursor?.id ?? null}::uuid
            )
          `
          return {
            hasMore: rows.length > query.limit,
            items: rows.slice(0, query.limit).map(toAuthorizedScope),
          }
        }),
      ),
  }
}

/**
 * `sort_name` and `sort_id` stay in the row and never reach the response: they
 * are how the next page is found, not something a reader asked for. The handler
 * turns them into the cursor.
 */
interface AuthorizedScopeRow {
  relationship_id: string
  person_id: string
  display_name: string
  grant_id: string
  scope_code: AuthorizedScope['scope_code']
  scope_display_name: string | null
  version_number: number
  access_level: AuthorizedScope['access_level']
  status: AuthorizedScope['status']
  purpose: string
  granted_at: Date
  revoked_at: Date | null
  sort_name: string
  sort_id: string
}

function toAuthorizedScope(row: AuthorizedScopeRow): AuthorizedScope {
  return {
    relationship_id: row.relationship_id,
    person_id: row.person_id,
    display_name: row.display_name,
    grant_id: row.grant_id,
    scope_code: row.scope_code,
    scope_display_name: row.scope_display_name,
    version_number: row.version_number,
    access_level: row.access_level,
    status: row.status,
    purpose: row.purpose,
    granted_at: row.granted_at.toISOString(),
    revoked_at: row.revoked_at ? row.revoked_at.toISOString() : null,
  }
}

type MyAccessEventRow = {
  id: string
  cursor_at: string
  occurred_at: string
  actor_kind: MyAccessEvent['actor']['kind']
  actor_display_name: string | null
  organization_id: string | null
  organization_display_name: string | null
  attendance: MyAccessEvent['attendance']
  access_mode: MyAccessEvent['access_mode']
  scope_code: MyAccessEvent['scope_code']
  scope_version: number | null
  resource: string
  result: MyAccessEvent['result']
  purpose?: MyAccessEvent['purpose']
}

/**
 * OP-PRV-015. One row more than the page answers whether there is another; the cursor
 * keeps PostgreSQL's microseconds, which a Date would round away and skip records with.
 */
export function createMyAccessLogDatabase(sql: postgres.Sql = database()): MyAccessLogDatabase {
  return {
    listMine: (query) =>
      measureRequestPhase('business-db', async () => {
        const rows = await sql.begin(async (transaction) => {
          await asPerson(transaction, query.personId)
          return transaction<MyAccessEventRow[]>`
            select event.*,
              to_char(event.occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
                as cursor_at
            from privacy.list_my_access_events(
              ${query.personId}::uuid, ${query.scopeCode ?? null}::text,
              ${query.limit + 1}::integer,
              ${query.cursor?.at ?? null}::timestamptz, ${query.cursor?.id ?? null}::uuid
            ) as event
          `
        })
        const visible = rows.slice(0, query.limit)
        const last = visible.at(-1)
        return {
          items: visible.map((row): MyAccessEvent => ({
            occurred_at: row.occurred_at,
            actor: { kind: row.actor_kind, display_name: row.actor_display_name },
            organization:
              row.organization_id && row.organization_display_name
                ? { id: row.organization_id, display_name: row.organization_display_name }
                : null,
            attendance: row.attendance,
            access_mode: row.access_mode,
            scope_code: row.scope_code,
            scope_version: row.scope_version,
            resource: row.resource,
            result: row.result,
            // The API deploys before the migration that adds the column.
            purpose: row.purpose ?? null,
          })),
          hasMore: rows.length > query.limit,
          last: last ? { at: last.cursor_at, id: last.id } : null,
        }
      }),
  }
}
