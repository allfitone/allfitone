/**
 * One draft, from the document to a checked answer (ADR-057, decisions 5, 7 and 9).
 *
 * The model may read, then answers, and gets one turn to correct what the check refused.
 * Past any limit there is no draft: the caller falls back to the notice a rule writes, so
 * a failure here is a result and not an exception. Every request is reported as it ends,
 * with what it cost, whether or not it served.
 */

import {
  ModelError,
  type ConversingModel,
  type Tool,
  type ToolCall,
  type ToolResult,
  type Turn,
  type TurnAnswer,
  type TurnUsage,
} from '@allfitone/ai-provider'
import { z } from 'zod'

import { answerFor, check, type Answer, type Draft, type Problem } from './check.js'
import { prepare, shownRows, type Material, type Row } from './document.js'
import type { Figures } from './figures.js'
import { opening, SYSTEM } from './prompt.js'

export const BUDGET = {
  turns: 3,
  reads: 4,
  outputTokens: 1_500,
  inputTokens: 20_000,
  callMs: 25_000,
  runMs: 45_000,
} as const

const weeks = (most: number) => z.object({ weeks: z.number().int().min(1).max(most) })

export const READS = {
  read_exercise_history: {
    description:
      'The sessions of the movement of this signal, newest first: date, sets, repetitions, load and effort.',
    input: weeks(12),
  },
  read_adherence: {
    description: 'Sessions planned, done and abandoned in each week.',
    input: weeks(8),
  },
  read_nutrition_days: {
    description: "The totals of each day logged beside the person's own goal.",
    input: z.object({ days: z.number().int().min(1).max(14) }),
  },
  read_past_proposals: {
    description: 'Earlier proposals about this movement, what was decided and how it went after.',
    input: z.object({}),
  },
} as const
export type Read = keyof typeof READS

export interface Reader {
  /** Null when it is not shared or does not exist: the model cannot tell which. */
  read(name: Read, input: Readonly<Record<string, number>>): Promise<readonly Row[] | null>
}

const TOOLS: readonly Tool[] = Object.entries(READS).map(([name, read]) => ({ name, ...read }))

export interface Request {
  readonly outcome: TurnAnswer<unknown>['kind'] | ModelError['failure'] | 'refused'
  readonly usage: TurnUsage | null
  readonly ms: number
  readonly problems: readonly Problem[]
}

export type Fallback =
  | 'model-unavailable'
  | 'model-rejected'
  | 'answer-refused'
  | 'out-of-turns'
  | 'out-of-time'
  | 'out-of-tokens'

export type Drafted = { readonly requests: readonly Request[]; readonly figures: Figures } & (
  | { readonly kind: 'draft'; readonly draft: Draft }
  | { readonly kind: 'fallback'; readonly reason: Fallback }
)

export interface DraftSettings {
  readonly model: string
  readonly signal?: AbortSignal | undefined
  /** Waited for before going on, so nothing is asked that was not written down. */
  readonly onRequest?: ((request: Request) => Promise<void>) | undefined
}

export async function draftFor(
  model: ConversingModel,
  reader: Reader,
  material: Material,
  settings: DraftSettings,
): Promise<Drafted> {
  const schema = answerFor(material)
  const prepared = prepare(material)
  const { ledger } = prepared
  const turns: Turn[] = [
    { role: 'user', parts: [{ kind: 'text', text: opening(prepared.document) }] },
  ]
  const requests: Request[] = []
  const started = performance.now()
  let readsLeft: number = BUDGET.reads
  let inputSpent = 0
  let refused = false
  const fallback = (reason: Fallback): Drafted => ({
    kind: 'fallback',
    reason,
    requests,
    figures: ledger.figures,
  })

  for (let turn = 1; turn <= BUDGET.turns; turn += 1) {
    const timeLeft = Math.floor(BUDGET.runMs - (performance.now() - started))
    if (timeLeft <= 0) return fallback('out-of-time')
    if (inputSpent >= BUDGET.inputTokens) return fallback('out-of-tokens')

    const asked = performance.now()
    const report = async (
      outcome: Request['outcome'],
      usage: TurnUsage | null,
      problems: readonly Problem[] = [],
    ): Promise<void> => {
      const request = { outcome, usage, problems, ms: Math.round(performance.now() - asked) }
      requests.push(request)
      if (usage) inputSpent += usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
      await settings.onRequest?.(request)
    }

    let answer: TurnAnswer<Answer>
    try {
      answer = await model.turn({
        model: settings.model,
        system: SYSTEM,
        tools: TOOLS,
        turns,
        schema,
        // A refused draft is corrected, not researched again.
        mustAnswer: refused || turn === BUDGET.turns || readsLeft === 0,
        cache: 'prefix',
        maxOutputTokens: BUDGET.outputTokens,
        timeoutMs: Math.min(BUDGET.callMs, timeLeft),
        signal: settings.signal,
      })
    } catch (cause) {
      if (!(cause instanceof ModelError)) throw cause
      await report(cause.failure, cause.usage)
      // Cut short or out of form: there is no call to correct.
      if (cause.failure === 'invalid-answer') return fallback('answer-refused')
      return fallback(cause.failure === 'rejected' ? 'model-rejected' : 'model-unavailable')
    }

    let results: ToolResult[]
    if (answer.kind === 'calls') {
      await report('calls', answer.usage)
      const calls = answer.calls
      results = await Promise.all(calls.map((call, at) => run(call, at < readsLeft)))
      readsLeft = Math.max(0, readsLeft - calls.length)
    } else if (answer.kind === 'malformed') {
      await report('malformed', answer.usage)
      const { calls, reason } = answer
      results = calls.map(({ id }) => ({ id, value: reason, failed: true }))
      refused = true
    } else {
      const checked = check(answer.value, prepared)
      if (checked.draft) {
        await report('final', answer.usage)
        return { kind: 'draft', draft: checked.draft, requests, figures: ledger.figures }
      }
      await report('refused', answer.usage, checked.problems)
      const value = { correct_and_answer_again: checked.corrections }
      results = answer.calls.map(({ id }) => ({ id, value, failed: true }))
      refused = true
    }
    turns.push({ role: 'model', calls: answer.calls }, { role: 'tools', results })
  }
  return fallback(refused ? 'answer-refused' : 'out-of-turns')

  async function run(call: ToolCall, affordable: boolean): Promise<ToolResult> {
    if (!affordable) return { id: call.id, value: 'no readings left: answer now', failed: true }
    const rows = await reader.read(call.name as Read, call.input as Record<string, number>)
    return { id: call.id, value: rows ? shownRows(rows, ledger) : 'not available' }
  }
}
