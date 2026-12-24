/**
 * The runs of the database, seen from the service (ADR-057, decision 5).
 *
 * Every call is one transaction that says which run it is for, and names the lease it
 * holds. The database refuses a lease that is no longer ours, a consent withdrawn or an
 * assistant switched off: that is `LetGo`, and there is nothing left to do here.
 */

import type { Request, Read } from '@allfitone/coaching-proposals'
import type postgres from 'postgres'

import { reasonOf } from './reason.js'

export type Reason =
  | 'model-unavailable'
  | 'model-rejected'
  | 'answer-refused'
  | 'out-of-turns'
  | 'out-of-time'
  | 'out-of-tokens'
  | 'guardrail'
  | 'no-model'
  | 'day-ceiling'
  | 'attempts'
  | 'not-for-a-model'
  | 'signal-over'
  | 'no-longer-allowed'

export interface Run {
  readonly id: string
  readonly lease: string
  readonly attempt: number
  /** The most it may leave. */
  readonly askedFor: 'notice' | 'proposal'
  readonly model: string | null
  /** Why no model may be asked; null when one may. */
  readonly withoutModel: Reason | null
}

export interface Written {
  readonly language: 'es' | 'en'
  readonly message: string
  readonly for_person: string | null
  readonly figures: Readonly<Record<string, unknown>>
  readonly changes: readonly { readonly kind: string; readonly to: number }[]
}

export type Left = 'proposal' | 'notice' | 'cancelled'

export interface Runs {
  /** The next run, already held, or null when there is nothing to write. */
  begin(contract: string): Promise<Run | null>
  read(
    run: Run,
    what: 'read_signal' | Exclude<Read, 'read_past_proposals'>,
    input?: Readonly<Record<string, number>>,
  ): Promise<unknown>
  keepContext(run: Run, content: object, ms: number): Promise<void>
  keepRequest(run: Run, request: Request): Promise<void>
  finish(
    run: Run,
    outcome: 'answered' | 'fallback' | 'cancelled',
    reason: Reason | null,
    written: Written | null,
  ): Promise<Left>
}

/** Another copy holds the run, it is over, or the assistant was switched off. */
export class LetGo extends Error {
  override readonly name = 'LetGo'
}
const LET_GO = new Set(['55P03', '42501'])

export function createRuns(sql: Pick<postgres.Sql, 'begin'>): Runs {
  const ask = async <Answer>(
    run: Run | null,
    work: (transaction: postgres.TransactionSql) => Promise<Answer>,
  ): Promise<Answer> => {
    try {
      return (await sql.begin(async (transaction) => {
        await transaction`
          select set_config('app.actor_kind', 'assistant', true),
                 set_config('app.actor_run_id', ${run?.id ?? ''}, true),
                 set_config('app.request_id', ${crypto.randomUUID()}, true)`
        return work(transaction)
      })) as Answer
    } catch (cause) {
      if (run && LET_GO.has(reasonOf(cause))) throw new LetGo()
      throw cause
    }
  }

  return {
    async begin(contract) {
      const [row] = await ask(
        null,
        (transaction) =>
          transaction<
            {
              run_id: string
              lease_id: string
              attempt: number
              asked_for: Run['askedFor']
              model: string | null
              without_model: Reason | null
            }[]
          >`select run_id, lease_id, attempt, asked_for, model, without_model from intelligence.begin_run(${contract})`,
      )
      return row
        ? {
            id: row.run_id,
            lease: row.lease_id,
            attempt: row.attempt,
            askedFor: row.asked_for,
            model: row.model,
            withoutModel: row.without_model,
          }
        : null
    },
    read(run, what, input = {}) {
      return ask(run, async (transaction) => {
        const [row] = await (what === 'read_signal'
          ? transaction<
              { answer: unknown }[]
            >`select intelligence.read_signal(${run.id}::uuid) as answer`
          : what === 'read_adherence'
            ? transaction<{ answer: unknown }[]>`
                select intelligence.read_adherence(${run.id}::uuid, ${input.weeks ?? null}::integer) as answer`
            : what === 'read_nutrition_days'
              ? transaction<{ answer: unknown }[]>`
                  select intelligence.read_nutrition_days(${run.id}::uuid, ${input.days ?? null}::integer) as answer`
              : transaction<{ answer: unknown }[]>`
                  select intelligence.read_movement_history(${run.id}::uuid, ${input.weeks ?? null}::integer) as answer`)
        return row?.answer
      })
    },
    async keepContext(run, content, ms) {
      await ask(
        run,
        (transaction) => transaction`
          select intelligence.record_step(${run.id}::uuid, ${run.lease}::uuid, 'context', 'read', ${ms}::integer,
            null, '{}'::jsonb, ${transaction.json(content as postgres.JSONValue)})`,
      )
    },
    async keepRequest(run, { outcome, usage, problems, ms }) {
      const used = {
        input: usage?.inputTokens ?? 0,
        output: usage?.outputTokens ?? 0,
        cache_read: usage?.cacheReadTokens ?? 0,
        cache_write: usage?.cacheWriteTokens ?? 0,
      }
      await ask(
        run,
        (transaction) => transaction`
          select intelligence.record_step(${run.id}::uuid, ${run.lease}::uuid, 'request', ${outcome}, ${ms}::integer,
            ${run.model}, ${transaction.json(used)}, ${transaction.json({ problems: [...problems] })})`,
      )
    },
    async finish(run, outcome, reason, written) {
      const [row] = await ask(
        run,
        (transaction) => transaction<{ left: Left }[]>`
          select intelligence.finish_run(${run.id}::uuid, ${run.lease}::uuid, ${outcome}, ${reason},
            ${written ? transaction.json(written as unknown as postgres.JSONValue) : null}::jsonb) as left`,
      )
      if (!row) throw new Error('the run answered nothing')
      return row.left
    },
  }
}
