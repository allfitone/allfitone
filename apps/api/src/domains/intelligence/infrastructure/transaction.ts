/**
 * The transaction every call of the assistant's domain runs in: it names the person as
 * the actor and carries the request id an audited read needs. Commands pass no request
 * id, because their receipt is what records them.
 */

import type postgres from 'postgres'

import type { database } from '../../../platform/db/index.js'
import { measureStudioRequestPhase } from '../../../platform/observability/index.js'
import { ConsentRequired } from '../domain/index.js'

export function transact<T>(
  sql: ReturnType<typeof database>,
  personId: string,
  requestId: string,
  operation: (transaction: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  return measureStudioRequestPhase('business-db', async () => {
    const result = await sql.begin(async (transaction) => {
      // Transaction-local: session-scoped config does not survive the pooler.
      await transaction`
        select set_config('app.actor_kind', 'person', true),
               set_config('app.actor_person_id', ${personId}, true),
               set_config('app.request_id', ${requestId}, true)
      `
      return { value: await operation(transaction) }
    })
    return result.value
  })
}

/** AF432 is «she does not hold the consent in force»; every other failure keeps its own. */
export function nameConsentRefusal(cause: unknown): never {
  if (typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === 'AF432') {
    throw new ConsentRequired()
  }
  throw cause
}
