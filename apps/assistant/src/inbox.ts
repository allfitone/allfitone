/**
 * What the service may ask of the database, as the role `allfit_assistant`: it holds no
 * table and executes only the functions of `intelligence` granted to it by name (ADR-057).
 */

import postgres from 'postgres'

import { reasonOf } from './reason.js'

export interface InboxState {
  /** `off`, `shadow`, `internal`, `beta` or `on`: how far the assistant is let out. */
  level: string
  pending: number
  lateSeconds: number
  /** Events that failed five times in the last day. */
  deadLastDay: number
}

/** What measuring one person changed. `failed` is why she could not be measured. */
export interface Measure {
  opened: number
  closed: number
  /** What the gate let through about her, and what it silenced. */
  proposals: number
  notices: number
  silenced: number
  failed: string | null
}

/** How the models do. A share is null while too little ended to say anything. */
export interface ModelHealth {
  /** What the role nearest to its day has spent of it. */
  spentPercent: number
  byRulePercent: number | null
  refusedPercent: number | null
  /** Models in use that may be retired within ninety days. */
  retiring: number
}

const NOTHING: Measure = {
  opened: 0,
  closed: 0,
  proposals: 0,
  notices: 0,
  silenced: 0,
  failed: null,
}

export interface Inbox {
  read(): Promise<InboxState>
  readModels(): Promise<ModelHealth>
  /** Counts the closed days nobody counted, and answers how many it counted. */
  takeCensus(): Promise<number>
  /** The next person whose events went quiet, or null when nobody waits. */
  evaluateNext(): Promise<Measure | null>
  /** The next person whose local day ended, or null when nobody is left. */
  sweepNext(): Promise<Measure | null>
  /** Says how the changes confirmed three weeks ago went, and answers how many it measured. */
  measureOutcomes(): Promise<number>
  /** Deletes what outlived its term, and answers how many rows. */
  purge(): Promise<number>
  close(): Promise<void>
}

/** The database keeps codes that start with a letter; those of PostgreSQL may not. */
export function releaseCode(error: unknown): string {
  return `sql_${reasonOf(error).toLowerCase()}`
}

/** Two connections: the reads a model asks for at once, and nothing else runs together. */
export const connect = (databaseUrl: string): postgres.Sql =>
  postgres(databaseUrl, {
    prepare: false,
    max: 2,
    connect_timeout: 10,
    connection: { application_name: 'assistant', statement_timeout: 10_000 },
    onnotice: () => undefined,
  })

export function createInbox(sql: postgres.Sql): Inbox {
  /** One transaction that says who asks, as every function of the assistant demands. */
  const ask = <Answer>(work: (transaction: postgres.TransactionSql) => Promise<Answer>) =>
    sql.begin(async (transaction) => {
      await transaction`select set_config('app.actor_kind', 'assistant', true)`
      return work(transaction)
    }) as Promise<Answer>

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
    async readModels() {
      const [row] = await ask(
        (transaction) => transaction<
          {
            spent_percent: number
            by_rule_percent: number | null
            refused_percent: number | null
            retiring: number
          }[]
        >`
          select spent_percent, by_rule_percent, refused_percent, retiring
          from intelligence.model_health()`,
      )
      if (!row) throw new Error('the models answered nothing')
      return {
        spentPercent: row.spent_percent,
        byRulePercent: row.by_rule_percent,
        refusedPercent: row.refused_percent,
        retiring: row.retiring,
      }
    },
    async takeCensus() {
      return ask(async (transaction) => {
        // It reads the people with Allfit Pro one by one, which takes longer than a look may.
        await transaction`select set_config('statement_timeout', '600000', true)`
        const [row] = await transaction<{ days: number }[]>`
          select intelligence.take_census() as days
        `
        if (!row) throw new Error('the census answered nothing')
        return row.days
      })
    },
    async evaluateNext() {
      // The claim commits by itself: if the service dies here, it ends in five minutes.
      const [claim] = await ask(
        (transaction) => transaction<{ claim_id: string }[]>`
          select claim_id from intelligence.claim_subject()`,
      )
      if (!claim) return null
      try {
        return await ask(async (transaction) => {
          const [measured] = await transaction<Omit<Measure, 'failed'>[]>`
            select opened, closed, proposals, notices, silenced from intelligence.evaluate_claim(${claim.claim_id}::uuid)`
          await transaction`select intelligence.settle_claim(${claim.claim_id}::uuid)`
          return { ...NOTHING, ...measured }
        })
      } catch (error) {
        await ask(
          (transaction) => transaction`
            select intelligence.release_claim(${claim.claim_id}::uuid, ${releaseCode(error)})`,
        )
        return { ...NOTHING, failed: reasonOf(error) }
      }
    },
    async sweepNext() {
      const [measured] = await ask(
        (transaction) => transaction<Measure[]>`
          select opened, closed, proposals, notices, silenced, failed from intelligence.sweep_next()`,
      )
      return measured ? { ...measured } : null
    },
    async measureOutcomes() {
      const [row] = await ask(
        (transaction) => transaction<{ measured: number }[]>`
          select intelligence.measure_outcomes() as measured`,
      )
      return row?.measured ?? 0
    },
    async purge() {
      const [row] = await ask(
        (transaction) => transaction<{ gone: number }[]>`select intelligence.purge() as gone`,
      )
      return row?.gone ?? 0
    },
    close: () => sql.end({ timeout: 5 }),
  }
}
