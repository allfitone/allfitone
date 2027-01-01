/**
 * Which changes of one exercise the guide admits, worked out before any model is asked.
 *
 * The limits leave few values, so they are listed whole: a draft is right when its changes
 * are in the list, and a signal with an empty list is told without a proposal and spends
 * no model. What the list cannot judge, the words and the evidence, is checked apart.
 */

import {
  CHANGES_AT_MOST,
  HELD_BACK,
  INCREMENTS,
  LIMITS,
  REPS_AT_LEAST,
  SETS_AT_LEAST,
  SILENCE,
  type AdjustableSignal,
  type BodyArea,
  type Decider,
  type Muscle,
} from './guide.js'

export interface Step {
  readonly sets: number | null
  readonly reps: number | null
  readonly load: { readonly value: number; readonly unit: string } | null
  /** Every muscle its movement works, primary or not. */
  readonly muscles: readonly Muscle[]
}

export interface Situation {
  readonly signal: AdjustableSignal
  readonly decider: Decider
  readonly step: Step
  /** Sessions done over planned in the last four weeks; null when none was planned. */
  readonly adherence: number | null
  readonly weeksInProgram: number
  /** She declared that she is starting to train. */
  readonly starting: boolean
  /** Weeks in a row below her best; only a drop reads it. */
  readonly weeksOfDrop: number
  /** The longest she went without training in the last four weeks. */
  readonly daysAway: number
  readonly daysSinceManualChange: number | null
  readonly daysSinceDismissal: number | null
  /** Kinds somebody disagreed with lately: they are not offered again for a while. */
  readonly turnedDown: readonly ChangeKind[]
  /** How each kind went the last time it was accepted. The model weighs it; no rule does. */
  readonly tried: Readonly<Partial<Record<ChangeKind, Tried>>>
  /** What she declared and is in force. A null area is one she did not name. */
  readonly discomforts: readonly (BodyArea | null)[]
}

export type ChangeKind = 'target_load' | 'target_reps' | 'target_sets'
export type Tried = 'helped' | 'did not help'

export interface Change {
  readonly kind: ChangeKind
  readonly to: number
}

export type Silence =
  | 'low-adherence'
  | 'new-program'
  | 'starting-out'
  | 'single-drop'
  | 'back-from-a-break'
  | 'changed-by-hand'
  | 'dismissed-lately'
  | 'turned-down'
  | 'nothing-fits'

const within = (days: number | null, most: number): boolean => days !== null && days <= most

/** Why the guide proposes nothing here, or null when there is something to propose. */
export function silenceOf(situation: Situation): Silence | null {
  if (within(situation.daysSinceManualChange, SILENCE.daysAfterManualChange)) {
    return 'changed-by-hand'
  }
  if (within(situation.daysSinceDismissal, SILENCE.daysAfterDismissal)) return 'dismissed-lately'
  if (situation.signal === 'stalled-progress') {
    // With no session planned nobody can tell whether she keeps to her plan.
    if ((situation.adherence ?? 0) < SILENCE.adherence) return 'low-adherence'
    if (situation.weeksInProgram < SILENCE.weeksInProgram) return 'new-program'
    if (situation.starting && situation.weeksInProgram < SILENCE.weeksWhenStarting) {
      return 'starting-out'
    }
  } else {
    if (situation.daysAway >= SILENCE.daysAway) return 'back-from-a-break'
    if (situation.weeksOfDrop < SILENCE.weeksOfDrop) return 'single-drop'
  }
  const fitting = admitted(situation)
  if (fitting.length === 0) return 'nothing-fits'
  return offeredOf(fitting, situation).length === 0 ? 'turned-down' : null
}

/** Every change the guide admits, each on its own; none when it says to stay silent. */
export function allowedChanges(situation: Situation): readonly Change[] {
  return silenceOf(situation) === null ? offeredOf(admitted(situation), situation) : []
}

const offeredOf = (changes: readonly Change[], { turnedDown }: Situation): readonly Change[] =>
  changes.filter((change) => !turnedDown.includes(change.kind))

export type ChangeProblem = 'no-change' | 'too-many-changes' | 'repeated-kind' | 'outside-the-guide'

/** What is wrong with a draft's changes, or null when the guide admits them. */
export function problemWith(
  changes: readonly Change[],
  situation: Situation,
): ChangeProblem | null {
  if (changes.length === 0) return 'no-change'
  if (changes.length > CHANGES_AT_MOST) return 'too-many-changes'
  if (new Set(changes.map((change) => change.kind)).size !== changes.length) return 'repeated-kind'
  const allowed = allowedChanges(situation)
  const fits = (change: Change) =>
    allowed.some((one) => one.kind === change.kind && one.to === change.to)
  return changes.every(fits) ? null : 'outside-the-guide'
}

function admitted({ signal, decider, step, discomforts }: Situation): Change[] {
  const limits = LIMITS[signal][decider]
  const changes: Change[] = []
  if (step.load) {
    const { least, most } = limits.loadDown
    changes.push(...loadsBetween(step.load, least, most))
  }
  if (step.reps !== null && step.reps >= REPS_AT_LEAST && !isHeldBack(step.muscles, discomforts)) {
    for (let more = 1; more <= limits.repsUp; more += 1) {
      changes.push({ kind: 'target_reps', to: step.reps + more })
    }
  }
  if (step.sets !== null) {
    for (let fewer = 1; fewer <= limits.setsDown; fewer += 1) {
      if (step.sets - fewer >= SETS_AT_LEAST) {
        changes.push({ kind: 'target_sets', to: step.sets - fewer })
      }
    }
  }
  return changes
}

/** The multiples of the increment that take off between `least` and `most`, heaviest first. */
function loadsBetween(
  { value, unit }: { readonly value: number; readonly unit: string },
  least: number,
  most: number,
): Change[] {
  if (unit !== 'kg' && unit !== 'lb') return []
  const increment = INCREMENTS[unit]
  // Rounded first: 50 less a tenth is 45, and binary arithmetic may say a hair more.
  const steps = (share: number) => Number(((value * (1 - share)) / increment).toFixed(6))
  const loads: Change[] = []
  for (let at = Math.floor(steps(least)); at >= steps(most) && at > 0; at -= 1) {
    loads.push({ kind: 'target_load', to: at * increment })
  }
  return loads
}

/** A discomfort without an area holds back every exercise, and any area the whole-body ones. */
function isHeldBack(
  muscles: readonly Muscle[],
  discomforts: readonly (BodyArea | null)[],
): boolean {
  return discomforts.some(
    (area) =>
      area === null ||
      muscles.includes('whole_body') ||
      HELD_BACK[area].some((muscle) => muscles.includes(muscle)),
  )
}
