/**
 * PostgreSQL access for erasing one's own account (`identity.erase_my_account`).
 *
 * The database answers the resolution the Backoffice reads, with the item identifiers it
 * needs; the person needs none of them, so only what she reads leaves this file.
 */

import type postgres from 'postgres'

import { database } from '../../../platform/db/index.js'
import type { AccountErasureCategory, AccountErasureDatabase } from '../domain/erasure.js'

interface ResolutionRow {
  data_classification_code: AccountErasureCategory['category']
  action: AccountErasureCategory['action']
  status: AccountErasureCategory['status']
  retained_until: string | null
}

export function createAccountErasureDatabase(): AccountErasureDatabase {
  const sql = database()

  return {
    erase: (input) =>
      asPerson(sql, input.personId, input.requestId, async (transaction) => {
        const [row] = await transaction<{ result: ResolutionRow[]; replayed: boolean }[]>`
          select * from identity.erase_my_account(
            ${input.personId}::uuid, ${input.idempotencyKey}::uuid,
            ${input.commandId}::uuid, ${input.requestHash}
          )
        `
        if (!row) throw new Error('PostgreSQL did not erase the account')
        return {
          erasure: {
            categories: row.result.map((entry) => ({
              category: entry.data_classification_code,
              action: entry.action,
              status: entry.status,
              retained_until:
                entry.action === 'retain_restricted' ? (entry.retained_until ?? null) : null,
            })),
          },
          replayed: row.replayed,
        }
      }),
  }
}

function asPerson<T>(
  sql: ReturnType<typeof database>,
  personId: string,
  requestId: string,
  operation: (transaction: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  return sql
    .begin(async (transaction) => {
      await transaction`
        select set_config('app.actor_kind', 'person', true),
               set_config('app.actor_person_id', ${personId}, true),
               set_config('app.request_id', ${requestId}, true)
      `
      return { value: await operation(transaction) }
    })
    .then((result) => result.value)
}
