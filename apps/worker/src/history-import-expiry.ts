/**
 * `OP-SYS-012`: a history nobody confirmed in seven days stops waiting (ADR-044 §4).
 *
 * A staging area holds everything a person trained, read from the file she uploaded.
 * It was only emptied when she uploaded another, so somebody who never came back left
 * it there for good. The rule is the database's (`execution.expire_history_imports`),
 * which expires the import and deletes what waited, and it is the one thing the worker
 * may touch in an import: it sees no staging area younger than that and none of an
 * import already under way. This only runs it on the minute job, as the worker. Until
 * it runs she already reads the import as expired, so a late sweep changes no answer.
 */

import type postgres from 'postgres'

export interface HistoryImportExpiryResult {
  claimed: number
  deadOrDelayed: number
  expired: number
}

// Each import is a few hundred staged rows; a backlog drains over a few minutes.
const BATCH = 50

export function createHistoryImportExpiryProcessor(
  sql: postgres.Sql,
): () => Promise<HistoryImportExpiryResult> {
  return async () => {
    const expired = await sql.begin(async (transaction) => {
      await transaction`select set_config('app.actor_kind', 'worker', true)`
      const [row] = await transaction<
        { expired: number }[]
      >`select execution.expire_history_imports(${BATCH}::integer) as expired`
      if (!row) throw new Error('PostgreSQL did not answer the history import sweep')
      return row.expired
    })
    return { claimed: expired, deadOrDelayed: 0, expired }
  }
}
