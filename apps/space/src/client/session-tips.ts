/**
 * What the assistant says before the first set and between two (HU-SP-136, TECH-448): one
 * sentence at most per rest, and nothing when the set went as asked.
 *
 * **What to beat is said before the set, never after it.** After one there is only a load to
 * change or the good news that it went better than last time. Saying then how close it was
 * read as a reproach, and whoever did improve heard nothing (reported on 2027-01-02).
 *
 * **It is a rule and it runs here.** It has to arrive inside the rest and with no signal,
 * so no model and no request stand between the tick and the advice. What the phone cannot
 * know was read when the session opened (`OP-ITL-030`).
 *
 * **A load goes up by one jump and never over 5 %; it comes down between 5 and 10 %.** It
 * never goes up on an exercise held back by something that hurts, nor above what the
 * routine asks when a professional manages it.
 *
 * **It only touches a set that asks the same as the one just done.** A pyramid, a drop set
 * or a load she already typed is her plan for that set, and there it says nothing.
 *
 * The numbers are those of the owner's adjustment guide, section «Durante la sesión».
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import type { Dictionary, Locale } from '../i18n'
import { kilogramsFrom, massLabel, type MassUnit } from '../units/units'
import { typedLoad, typedReps, type WorkingExercise, type WorkingSet } from './session-form'

export type SessionTip = AllfitV1Schemas['SessionTip']
export type SessionTipContext = AllfitV1Schemas['SessionTipContext']

/** What a suggested load is a multiple of. */
const JUMP: Readonly<Record<MassUnit, number>> = { kg: 2.5, lb: 5 }
const UP_AT_MOST = 0.05
const DOWN = { least: 0.05, most: 0.1 }
/** Repetitions over or under what was asked before a load moves. */
const REPS_OFF = 2
/** So many short, and the load comes down as far as it may. */
const REPS_FAR_OFF = 4
/** From this effort on there is nothing left to add. */
const HARD = 9
/** Under this share of its rest a set fell short for lack of rest, not of strength. */
const RESTED = 2 / 3
const REST_WORTH_TAKING = 60
const DAYS_FRESH = 14
/** What the server keeps of one session. */
const TIPS_AT_MOST = 100
/** Nobody lifts it: a typo, and no advice is worth giving on one. */
const LOAD_AT_MOST = 2000

/** The rest before a set: what it was to be and what it was, in seconds. */
export interface RestTaken {
  readonly planned: number
  readonly taken: number
}

/** A tip on screen: what is kept of it, the exercise it is about and what its words need. */
export interface Advice {
  readonly tip: SessionTip
  readonly exercise: string
  /** `start` and `aim`: the repetitions of last time. */
  readonly reps?: number
  /** `improved`: what there was over last time. */
  readonly more?: { readonly load: number } | { readonly reps: number }
  readonly restSeconds?: number
}

export interface Reading {
  readonly unit: MassUnit
  readonly context: SessionTipContext
  readonly movements: readonly { readonly id: string; readonly muscles: readonly string[] }[]
  /** What was already said in this session. */
  readonly said: readonly SessionTip[]
}

/** What a row is known by across moves; a list read before ADR-034 has only places. */
export function exerciseKey(exercise: WorkingExercise): string {
  return exercise.key ?? `place-${String(exercise.position)}`
}

/** After ticking a set, or saying how hard it felt. Undefined is silence. */
export function adviceAfterSet(
  exercise: WorkingExercise,
  order: number,
  rest: RestTaken | undefined,
  reading: Reading,
): Advice | undefined {
  const set = exercise.sets.find((one) => one.order === order)
  if (!reading.context.enabled || !exercise.movementId || !set?.done || set.kind !== 'normal') {
    return undefined
  }
  const load = loadOf(set)
  const reps = typedReps(set.reps)
  if (load === undefined || !(reps > 0)) return undefined
  const about = { exercise, load, reps, target: set.targetReps, reading }
  return forNextSet(about, set, rest) ?? improved(about, set)
}

/** The load of the next set, when it asks the same as the one just done. */
function forNextSet(
  about: About,
  set: WorkingSet,
  rest: RestTaken | undefined,
): Advice | undefined {
  const next = nextWorking(about.exercise)
  if (!next || !sameAsk(set, next, about.load)) return undefined
  const hard = (set.rpe ?? 0) >= HARD
  const short = set.targetReps === undefined ? 0 : set.targetReps - (about.reps ?? 0)

  if (short >= REPS_OFF) {
    return cutShort(rest) && !saidBefore(about, 'rest')
      ? { ...advice(about, 'rest', null), restSeconds: rest.planned }
      : lighter(about, short)
  }
  if (short > 0) return undefined
  if (set.targetReps !== undefined && hard) {
    return saidBefore(about, 'hold') ? undefined : advice(about, 'hold', null)
  }
  if (hard) return undefined
  const heavier = short <= -REPS_OFF ? raised(about, set) : undefined
  return heavier === undefined ? undefined : advice(about, 'raise', heavier)
}

/** More than the set of last time beside it: the same load more times, or more of it no fewer. */
function improved(about: About, set: WorkingSet): Advice | undefined {
  const { exercise, reading, load, reps = 0 } = about
  const before = lastTimeBeside(set, exercise, reading)
  if (!before || heldBack(exercise, reading)) return undefined
  const heavier = tidy(load - before.load)
  const further = reps - before.reps
  if (heavier < 0 || further < 0 || (heavier === 0 && further === 0)) return undefined
  return {
    ...advice(about, 'improved', null),
    more: heavier > 0 ? { load: heavier } : { reps: further },
  }
}

/** As an exercise opens, before its first set. */
export function adviceAtStart(
  exercise: WorkingExercise,
  now: number,
  reading: Reading,
): Advice | undefined {
  const { context, said } = reading
  const { movementId } = exercise
  if (!context.enabled || !movementId || exercise.sets.some((set) => set.done)) return undefined
  if (said.some((tip) => tip.movement_id === movementId)) return undefined
  const last = context.movements.find((one) => one.movement_id === movementId)
  const next = nextWorking(exercise)
  if (!last || !next) return undefined
  if (now - Date.parse(last.last_trained_at) > DAYS_FRESH * 86_400_000) return undefined
  return heavierStart(exercise, next, last, reading) ?? oneMore(exercise, next, reading)
}

/** A jump over a load made in every set of last time. */
function heavierStart(
  exercise: WorkingExercise,
  next: WorkingSet,
  last: LastLift,
  reading: Reading,
): Advice | undefined {
  const { unit } = reading
  const [first, ...others] = last.last_sets
  if (!first || others.length === 0 || first.load_unit_code !== unit) return undefined
  const alike = others.every(
    (one) => one.load_value === first.load_value && one.load_unit_code === unit,
  )
  const reps = Math.min(...last.last_sets.map((one) => one.reps))
  // With nothing asked, only the same count in every set says that load is mastered.
  const met =
    next.targetReps === undefined
      ? last.last_sets.every((one) => one.reps === first.reps)
      : reps >= next.targetReps
  if (!alike || !met || !sameLoad(next, first.load_value)) return undefined

  const about = {
    exercise,
    load: first.load_value,
    reps: undefined,
    target: next.targetReps,
    reading,
  }
  const heavier = raised(about, next)
  return heavier === undefined ? undefined : { ...advice(about, 'start', heavier), reps }
}

/** With no jump to suggest, one repetition over the set of last time beside the first one. */
function oneMore(
  exercise: WorkingExercise,
  next: WorkingSet,
  reading: Reading,
): Advice | undefined {
  const before = lastTimeBeside(next, exercise, reading)
  if (!before || heldBack(exercise, reading) || !sameLoad(next, before.load)) return undefined
  const asked = next.targetReps
  const goal = before.reps + 1
  // That far under the routine the set would be answered with «baja»; over it is the coach's call.
  if (asked !== undefined && asked - goal >= REPS_OFF) return undefined
  if (asked !== undefined && reading.context.managed && goal > asked) return undefined
  const about = { exercise, load: before.load, reps: undefined, target: asked, reading }
  return { ...advice(about, 'aim', null), reps: before.reps }
}

/** Adds what was just said, over an unanswered one of the same moment. */
export function withTip(said: readonly SessionTip[], tip: SessionTip): readonly SessionTip[] {
  return [...withoutMoment(said, tip.movement_id, tip.after_set), tip].slice(0, TIPS_AT_MOST)
}

/** Takes back what she did not answer about a set that changed. */
export function withoutMoment(
  said: readonly SessionTip[],
  movementId: string,
  afterSet: number,
): readonly SessionTip[] {
  return said.filter(
    (one) => one.answer !== null || one.movement_id !== movementId || one.after_set !== afterSet,
  )
}

export function withAnswer(
  said: readonly SessionTip[],
  tip: SessionTip,
  answer: 'used' | 'kept',
): readonly SessionTip[] {
  return said.map((one) =>
    one.movement_id === tip.movement_id &&
    one.after_set === tip.after_set &&
    one.kind === tip.kind &&
    one.answer === null
      ? { ...one, answer }
      : one,
  )
}

/** The suggested load in what is left of the exercise, but not where she asked for another. */
export function withSuggestedLoad(
  exercises: readonly WorkingExercise[],
  { tip, exercise: key }: Advice,
): readonly WorkingExercise[] {
  const suggested = tip.suggested_load_value
  if (suggested === null) return exercises
  return exercises.map((exercise) =>
    exerciseKey(exercise) !== key
      ? exercise
      : {
          ...exercise,
          sets: exercise.sets.map((set) =>
            !set.done && set.kind === 'normal' && sameLoad(set, tip.load_value)
              ? { ...set, load: String(suggested) }
              : set,
          ),
        },
  )
}

/** The working sets done in an exercise: when a tip was said. */
export function workingDone(exercise: WorkingExercise): number {
  return exercise.sets.filter((set) => set.done && set.kind === 'normal').length
}

export interface TipWords {
  readonly title: string
  /** The two answers of a change of load; the others are only read. */
  readonly use?: string
  readonly keep?: string
}

export function tipWords(advised: Advice, text: Dictionary, locale: Locale): TipWords {
  const words = text.assistant.tips
  const { tip, reps = 0, restSeconds = 0, more = { reps: 0 } } = advised
  const unit = tip.load_unit_code
  const mass = (value: number) => massLabel(kilogramsFrom(value, unit), unit, locale)
  const load = mass(tip.load_value)
  if (tip.kind === 'hold') return { title: words.hold(load) }
  if (tip.kind === 'rest') return { title: words.rest(words.restOf(restSeconds), load) }
  if (tip.kind === 'aim') return { title: words.aim(load, reps) }
  if (tip.kind === 'improved') {
    return {
      title: 'load' in more ? words.improvedLoad(mass(more.load)) : words.improvedReps(more.reps),
    }
  }

  const suggested = mass(tip.suggested_load_value ?? tip.load_value)
  const answers = { use: words.use(suggested), keep: words.keep(load) }
  if (tip.kind === 'start') return { title: words.start(load, reps, suggested), ...answers }
  if (tip.kind === 'lower') {
    return { title: words.lower(suggested, tip.target_reps ?? 0), ...answers }
  }
  const spare = (tip.achieved_reps ?? 0) - (tip.target_reps ?? 0)
  return { title: words.raise(spare, suggested), ...answers }
}

/**
 * Sends the list when it changed, one request at a time and in order. A failure is quiet:
 * the next save of the session carries the whole list again.
 */
export function createTipsSender(
  put: (tips: readonly SessionTip[]) => Promise<unknown>,
): (tips: readonly SessionTip[]) => Promise<void> {
  let sent = '[]'
  let queue: Promise<void> = Promise.resolve()
  return (tips) => {
    queue = queue.then(async () => {
      const written = JSON.stringify(tips)
      if (written === sent) return
      try {
        await put(tips)
        sent = written
      } catch {
        // Asked again with the next save.
      }
    })
    return queue
  }
}

type LastLift = SessionTipContext['movements'][number]

interface About {
  readonly exercise: WorkingExercise
  readonly load: number
  readonly reps: number | undefined
  readonly target: number | undefined
  readonly reading: Reading
}

function advice(about: About, kind: SessionTip['kind'], suggested: number | null): Advice {
  return {
    exercise: exerciseKey(about.exercise),
    tip: {
      movement_id: about.exercise.movementId ?? '',
      kind,
      after_set: workingDone(about.exercise),
      load_value: about.load,
      suggested_load_value: suggested,
      load_unit_code: about.reading.unit,
      target_reps: about.target ?? null,
      achieved_reps: about.reps ?? null,
      answer: null,
    },
  }
}

function lighter(about: About, short: number): Advice | undefined {
  if (declined(about, ['lower'])) return undefined
  const jump = JUMP[about.reading.unit]
  const least = Math.ceil(tidy((about.load * (1 - DOWN.most)) / jump)) * jump
  const most = Math.floor(tidy((about.load * (1 - DOWN.least)) / jump)) * jump
  // A light load has no multiple in between, and then there is nothing honest to say.
  if (least > most || least <= 0) return undefined
  return advice(about, 'lower', short >= REPS_FAR_OFF ? least : most)
}

function raised(about: About, set: WorkingSet): number | undefined {
  const { reading, load, exercise } = about
  if (heldBack(exercise, reading) || declined(about, ['raise', 'start'])) return undefined
  const jump = JUMP[reading.unit]
  const next = (Math.floor(tidy(load / jump)) + 1) * jump
  if (next > load * (1 + UP_AT_MOST)) return undefined
  const asked = set.targetLoad === undefined ? null : typedLoad(set.targetLoad)
  return reading.context.managed && asked !== null && next > asked ? undefined : next
}

/**
 * The set of last time her row shows, if the server counts it as work in this unit: the
 * column also shows a warmup, and the other unit's loads rounded.
 */
function lastTimeBeside(
  set: WorkingSet,
  exercise: WorkingExercise,
  { context, unit }: Reading,
): { readonly load: number; readonly reps: number } | undefined {
  const load = typedLoad(set.previousLoad ?? '')
  const reps = set.previousReps
  if (load === null || reps === undefined) return undefined
  const last = context.movements.find((one) => one.movement_id === exercise.movementId)
  const counted = last?.last_sets.some(
    (one) => one.load_unit_code === unit && one.load_value === load && one.reps === reps,
  )
  return counted ? { load, reps } : undefined
}

function nextWorking(exercise: WorkingExercise): WorkingSet | undefined {
  const next = exercise.sets.find((set) => !set.done && set.kind !== 'warmup')
  return next?.kind === 'normal' ? next : undefined
}

function sameAsk(set: WorkingSet, next: WorkingSet, load: number): boolean {
  return next.targetReps === set.targetReps && sameLoad(next, load)
}

/** Nothing typed yet, or the very load the advice is about. */
function sameLoad(set: WorkingSet, load: number): boolean {
  return set.load.trim() === '' || typedLoad(set.load) === load
}

function loadOf(set: WorkingSet): number | undefined {
  const typed = typedLoad(set.load)
  if (typed === null || typed <= 0 || typed > LOAD_AT_MOST) return undefined
  return Math.round(typed * 100) / 100
}

function cutShort(rest: RestTaken | undefined): rest is RestTaken {
  return (
    rest !== undefined && rest.planned >= REST_WORTH_TAKING && rest.taken < rest.planned * RESTED
  )
}

function saidBefore(about: About, kind: SessionTip['kind']): boolean {
  return about.reading.said.some(
    (tip) => tip.kind === kind && tip.movement_id === about.exercise.movementId,
  )
}

/** She went on as she was: not asked again in this session. */
function declined(about: About, kinds: readonly SessionTip['kind'][]): boolean {
  return about.reading.said.some(
    (tip) =>
      tip.answer === 'kept' &&
      kinds.includes(tip.kind) &&
      tip.movement_id === about.exercise.movementId,
  )
}

/** An exercise nobody curated is held back by anything that hurts. */
function heldBack(exercise: WorkingExercise, { context, movements }: Reading): boolean {
  if (context.hold_everything) return true
  if (context.held_muscles.length === 0) return false
  const muscles = movements.find((one) => one.id === exercise.movementId)?.muscles ?? []
  return muscles.length === 0 || muscles.some((muscle) => context.held_muscles.includes(muscle))
}

/** 57.00000000000001 / 2.5 must not round to the next multiple. */
function tidy(value: number): number {
  return Math.round(value * 1e6) / 1e6
}
