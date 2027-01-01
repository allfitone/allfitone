/**
 * The adjustment guide, version 2 (ADR-057, decision 9).
 *
 * Which changes fit each signal, how large, and when to propose none. The model reads it,
 * the check takes its limits from it and the eval its expected answers, so the three
 * cannot disagree. It is data: a number changes here and nowhere else.
 *
 * Its shares are of the value in the plan. A load only ever goes down in this version.
 * The second version reads what was decided before: a kind somebody disagreed with rests.
 */

/** The prompt, the checks and this guide together. It changes when any of them does. */
export const CONTRACT = 'signal-response/2'
export const GUIDE_VERSION = 'adjustment-guide/2'

export const BODY_AREAS = [
  'neck',
  'shoulder',
  'upper_back',
  'lower_back',
  'chest',
  'abdomen',
  'arm',
  'elbow',
  'wrist_hand',
  'hip',
  'thigh',
  'knee',
  'lower_leg',
  'ankle_foot',
] as const
export type BodyArea = (typeof BODY_AREAS)[number]

/** The codes of `catalog.muscles`. */
export const MUSCLES = [
  'chest',
  'upper_back',
  'lats',
  'lower_back',
  'trapezius',
  'shoulders',
  'biceps',
  'triceps',
  'forearm',
  'neck',
  'abs',
  'glutes',
  'quadriceps',
  'hamstrings',
  'adductors',
  'calves',
  'cardio',
  'whole_body',
] as const
export type Muscle = (typeof MUSCLES)[number]

/** Who decides: the professional, or the person when she trains alone. */
export type Decider = 'professional' | 'self'

/** The two signals a change of the plan may answer; the others are told and change nothing. */
export type AdjustableSignal = 'stalled-progress' | 'performance-drop'

export interface Limits {
  /** How much of the load may come off, as shares of it. */
  readonly loadDown: { readonly least: number; readonly most: number }
  readonly repsUp: number
  readonly setsDown: number
}

export const LIMITS: Readonly<Record<AdjustableSignal, Readonly<Record<Decider, Limits>>>> = {
  'stalled-progress': {
    professional: { loadDown: { least: 0.05, most: 0.1 }, repsUp: 2, setsDown: 0 },
    self: { loadDown: { least: 0.05, most: 0.075 }, repsUp: 1, setsDown: 0 },
  },
  'performance-drop': {
    professional: { loadDown: { least: 0.05, most: 0.1 }, repsUp: 0, setsDown: 1 },
    self: { loadDown: { least: 0.05, most: 0.075 }, repsUp: 0, setsDown: 1 },
  },
}

/** What a proposed load is a multiple of. A load in any other unit is left alone. */
export const INCREMENTS = { kg: 2.5, lb: 5 } as const

export const CHANGES_AT_MOST = 2
export const SETS_AT_LEAST = 2
export const REPS_AT_LEAST = 3

export const SILENCE = {
  /** Below this share of her sessions the matter is showing up, not the load. */
  adherence: 0.75,
  weeksInProgram: 6,
  weeksWhenStarting: 12,
  /** Back from this many days away, a drop is expected. */
  daysAway: 14,
  weeksOfDrop: 2,
  daysAfterManualChange: 7,
  daysAfterDismissal: 14,
  /** How long a kind of change rests after somebody said they disagree with it. */
  daysAfterDisagreement: 56,
} as const

const LEG = ['quadriceps', 'hamstrings', 'glutes', 'calves'] as const
const ARM = ['biceps', 'triceps', 'forearm', 'chest', 'upper_back', 'lats'] as const

/** The muscles whose exercises never go up while she declares something in that area. */
export const HELD_BACK: Readonly<Record<BodyArea, readonly Muscle[]>> = {
  neck: ['neck', 'trapezius', 'shoulders'],
  shoulder: ['shoulders', 'chest', 'upper_back', 'lats', 'triceps'],
  upper_back: ['upper_back', 'lats', 'trapezius', 'shoulders'],
  lower_back: ['lower_back', 'glutes', 'hamstrings', 'quadriceps'],
  chest: ['chest', 'shoulders', 'triceps'],
  abdomen: ['abs', 'lower_back'],
  arm: ARM,
  elbow: ARM,
  wrist_hand: ARM,
  hip: ['glutes', 'hamstrings', 'quadriceps', 'adductors'],
  thigh: LEG,
  knee: LEG,
  lower_leg: ['calves', 'quadriceps'],
  ankle_foot: ['calves', 'quadriceps'],
}
