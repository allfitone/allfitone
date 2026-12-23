/**
 * What the service may ask of the database, as the role `allfit_assistant`: it holds no
 * table and executes only the functions of `intelligence` granted to it by name (ADR-057).
 */

import postgres from 'postgres'

export interface InboxState {
  /** `off`, `shadow`, `internal`, `beta` or `on`: how far the assistant is let out. */
  level: string
  pending: number
  lateSeconds: number
  /** Events that failed five times in the last day. */
  deadLastDay: number
}

export interface Inbox {
  read(): Promise<InboxState>
  /** Counts the closed days nobody counted, and answers how many it counted. */
  takeCensus(): Promise<number>
  close(): Promise<void>
}

export function createInbox(databaseUrl: string): Inbox {
  // One connection: the service looks at one thing at a time.
  const sql = postgres(databaseUrl, {
    prepare: false,
    max: 1,
    connect_timeout: 10,
    connection: { application_name: 'assistant', statement_timeout: 10_000 },
    onnotice: () => undefined,
  })

  return {
    async read() {
      return sql.begin('read only', async (transaction) => {
        await transaction`select set_config('app.actor_kind', 'assistant', true)`
        const [row] = await transaction<
          { level: string; pending: number; late_seconds: number; dead_last_day: number }[]
        >`
          select intelligence.exposure_level() as level, pending, late_seconds, dead_last_day
          from intelligence.inbox_health()
        `
        if (!row) throw new Error('the inbox answered nothing')
        return {
          level: row.level,
          pending: row.pending,
          lateSeconds: row.late_seconds,
          deadLastDay: row.dead_last_day,
        }
      })
    },
    async takeCensus() {
      return sql.begin(async (transaction) => {
        // It reads the people with Allfit Pro one by one, which no look has to wait ten seconds for.
        await transaction`select set_config('app.actor_kind', 'assistant', true),
                                 set_config('statement_timeout', '600000', true)`
        const [row] = await transaction<{ days: number }[]>`
          select intelligence.take_census() as days
        `
        if (!row) throw new Error('the census answered nothing')
        return row.days
      })
    },
    close: () => sql.end({ timeout: 5 }),
  }
}
