/**
 * What was proposed and told before about the same matter, and what it means for the next
 * draft (ADR-057, decision 7; the architecture's «what was already said and decided»).
 *
 * Two uses, and they do not mix. What somebody turned down is a rule: the guide reads it
 * and the model is never offered it. How an accepted change went is judgement: the model
 * is shown it beside the choice. Labels are a closed list, so no words of anybody travel.
 */

import { z } from 'zod'

import type { ChangeKind, Tried } from './changes.js'
import { count, load, loadIn, type Figure, type LoadUnit } from './figures.js'
import { SILENCE } from './guide.js'
import type { Row } from './document.js'

const whole = z.number().int().nonnegative()
const Best = z.object({ load_kg: z.number().positive(), reps: z.number().int().positive() })

export const EarlierSchema = z.object({
  ended: z.enum(['confirmed', 'dismissed', 'expired']),
  reason: z.string().nullable(),
  by_professional: z.boolean(),
  days_ago: whole,
  changes: z.array(
    z.object({
      kind: z.enum(['target_load', 'target_reps', 'target_sets']),
      from: z.number().nullable(),
      to: z.number(),
      /** What entered the plan, when it was accepted. */
      entered: z.number().nullable(),
      unit: z.string().nullable(),
    }),
  ),
  /** Null until three weeks after it was accepted. */
  outcome: z
    .object({
      result: z.enum(['improved', 'flat', 'declined', 'unknown']),
      /** Null when a session behind them is not shared. */
      before: Best.nullable(),
      after: Best.nullable(),
    })
    .nullable(),
})
export type Earlier = z.infer<typeof EarlierSchema>

export const ToldSchema = z.object({
  days_ago: whole,
  reaction: z.enum(['useful', 'not_useful']).nullable(),
})
export type Told = z.infer<typeof ToldSchema>

/** What the guide and the choices take from it. Newest first, as it is read. */
export function decidedBefore(earlier: readonly Earlier[]): {
  daysSinceDismissal: number | null
  turnedDown: readonly ChangeKind[]
  tried: Readonly<Partial<Record<ChangeKind, Tried>>>
} {
  const dismissed = earlier.filter((one) => one.ended === 'dismissed')
  const disagreed = dismissed.filter(
    (one) => one.reason === 'disagree' && one.days_ago <= SILENCE.daysAfterDisagreement,
  )
  const tried: Partial<Record<ChangeKind, Tried>> = {}
  for (const { outcome, changes } of earlier) {
    if (!outcome || outcome.result === 'unknown') continue
    for (const { kind } of changes) {
      tried[kind] ??= outcome.result === 'improved' ? 'helped' : 'did not help'
    }
  }
  return {
    daysSinceDismissal:
      dismissed.length === 0 ? null : Math.min(...dismissed.map((one) => one.days_ago)),
    turnedDown: [...new Set(disagreed.flatMap((one) => one.changes.map(({ kind }) => kind)))],
    tried,
  }
}

const KINDS: Readonly<Record<ChangeKind, string>> = {
  target_load: 'less load',
  target_reps: 'more repetitions',
  target_sets: 'fewer sets',
}
const REASONS: Readonly<Record<string, string>> = {
  not_now: ': not now',
  disagree: ': they disagree',
  already_handled: ': they had already handled it',
  wrong_data: ': the data was wrong',
}
const RESULTS = {
  improved: ', better after',
  flat: ', no better after',
  declined: ', worse after',
  unknown: '',
} as const

/** Days while they are few; weeks, as people say it, from two on. */
const since = (days: number): Readonly<Record<string, Figure>> =>
  days < 14
    ? { days_ago: count(days, 'days') }
    : { weeks_ago: count(Math.round(days / 7), 'weeks') }

function endedOf({ ended, reason, changes }: Earlier, asTheirs: boolean): string {
  if (ended === 'expired') return 'left unanswered'
  if (ended === 'dismissed') {
    const never = changes.length === 0 ? ' and never sent' : ''
    return `turned down${never}${REASONS[reason ?? ''] ?? ''}`
  }
  const adjusted = changes.some(({ to, entered }) => entered !== null && entered !== to)
  return `accepted${asTheirs ? ' by their professional' : ''}${adjusted ? ' with another value' : ''}`
}

/** `unit` is the one of the plan, and `reader` who reads the draft. */
export function earlierRows(
  earlier: readonly Earlier[],
  unit: LoadUnit,
  reader: 'professional' | 'self',
): Row[] {
  return earlier.map((one): Row => {
    const what = one.changes.map(({ kind }) => KINDS[kind]).join(' and ')
    const ended = endedOf(one, reader === 'self' && one.by_professional)
    const figures: Record<string, Figure> = { ...since(one.days_ago) }
    for (const change of one.changes) {
      // With two changes, each figure says of which it is.
      const named = (name: string) =>
        one.changes.length > 1 ? `${KINDS[change.kind].replace(' ', '_')}_${name}` : name
      const shown = (value: number | null): Figure | null => {
        if (value === null) return null
        if (change.kind !== 'target_load') {
          return count(value, change.kind === 'target_sets' ? 'sets' : 'reps')
        }
        return change.unit === 'kg' || change.unit === 'lb' ? load(value, change.unit) : null
      }
      const [from, proposed] = [shown(change.from), shown(change.to)]
      const entered = change.entered === change.to ? null : shown(change.entered)
      if (from) figures[named('from')] = from
      if (proposed) figures[named('proposed')] = proposed
      if (entered) figures[named('entered')] = entered
    }
    const { before, after } = one.outcome ?? { before: null, after: null }
    if (before && after) {
      figures.best_load_before = loadIn(before.load_kg, unit)
      figures.best_repetitions_before = count(before.reps, 'reps')
      figures.best_load_after = loadIn(after.load_kg, unit)
      figures.best_repetitions_after = count(after.reps, 'reps')
    }
    return {
      about: `${what || 'a message to the client'}, ${ended}${RESULTS[one.outcome?.result ?? 'unknown']}`,
      figures,
    }
  })
}

export const toldRows = (told: readonly Told[]): Row[] =>
  told.map(({ days_ago, reaction }) => ({
    about:
      reaction === null
        ? 'the reader was told'
        : `the reader was told, and said it was ${reaction === 'useful' ? 'useful' : 'not useful'}`,
    figures: since(days_ago),
  }))
