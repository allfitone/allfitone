/**
 * What the session screen holds while somebody trains.
 *
 * The screen edits a list of sets and the server takes the session whole, so the
 * shape in the middle is this one: every planned exercise, with the sets recorded
 * against it and the target it was planned for.
 *
 * **The planned session is the skeleton, not the truth.** Somebody who does three
 * sets instead of four has done three, so the target only decides how many empty
 * rows start on screen; what is sent is what was ticked. A set nobody ticked is not a
 * set that happened.
 *
 * Set order is global across the session, not per exercise, because
 * `execution.strength_sets` is unique on `(session, set_order)` — one ladder, so two
 * exercises can never claim the same rung.
 *
 * **A load is typed in the person's unit and sent in it** (`Load` takes `kg` or `lb`,
 * and the set keeps the unit it was logged in). A set recorded in another unit opens
 * converted; left untouched, it travels back as it was recorded, so nothing drifts.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import type { PickedMovement } from './exercise-pick'
import { blockAt, chainedBy, movedTo, renumbered, settled, unchained } from './chain-order'
import { shortDate } from './pro'
import { REST_OPENING_SECONDS, type SetKind } from './set-scheme'
import { textFor, type Locale } from '../i18n'
import { isMassUnit, kilogramsFrom, massIn, massLabel, type MassUnit } from '../units/units'

export type Execution = AllfitV1Schemas['SpaceExecution']
export type ExecutionResults = AllfitV1Schemas['ExecutionResultsReplace']
export type PlannedStep = AllfitV1Schemas['SpaceProgramStep']

export interface WorkingSet {
  /** Global across the session: the database keys sets on it. */
  readonly order: number
  /** As typed, in the person's unit. */
  readonly load: string
  readonly reps: string
  readonly done: boolean
  /** What this set weighed last time, already written: "60 × 12", or "—". */
  readonly previous: string
  /** That weight alone, for filling the set when it is ticked empty. */
  readonly previousLoad?: string | undefined
  readonly previousReps?: number | undefined
  /** What the routine asks of this set, whatever was typed over it; absent asks nothing. */
  readonly targetReps?: number | undefined
  /** The load it asks for, as the field shows it. */
  readonly targetLoad?: string | undefined
  /** Proposed by the routine and changed by whoever trained it (ADR-033). */
  readonly kind: SetKind
  /** How hard it felt, 1 to 10. Absent is undeclared, never zero. */
  readonly rpe?: number | undefined
  /** Which recorded set it was when a finished session opened for editing (ADR-038). */
  readonly origin?: string | undefined
  /** The load as the server recorded it, sent back as is while `load` still shows it. */
  readonly loadOrigin?: { readonly value: number; readonly unit: MassUnit } | undefined
}

/** What one set was last time, written as its row shows it. */
export type LastTime = Pick<WorkingSet, 'previous' | 'previousLoad' | 'previousReps'>

const NO_LAST_TIME: LastTime = { previous: '—' }

/** How a working state is opened: names, and the unit and locale it reads in. */
export interface OpeningOptions {
  /** What the library calls each movement: a recorded set carries only its id. */
  readonly names?: ReadonlyMap<string, string>
  readonly unit?: MassUnit
  readonly locale?: Locale
  /** The name of an exercise nobody named. */
  readonly unnamed?: string
}

interface Reading {
  readonly unit: MassUnit
  readonly locale: Locale
}

/** A load logged in `from`, as the field shows it in `unit`: exact, or to one decimal. */
export function loadInput(value: number, from: MassUnit, unit: MassUnit): string {
  if (from === unit) return String(value)
  return String(Math.round(massIn(kilogramsFrom(value, from), unit) * 10) / 10)
}

/** A typed load, with either decimal mark; null for anything that is not one. */
export function typedLoad(text: string): number | null {
  const typed = withoutStray(text.trim())
  const value = Number(typed.replace(',', '.'))
  return typed === '' || !Number.isFinite(value) ? null : value
}

/**
 * What the repetitions field keeps: up to four digits, which the server can always hold.
 *
 * Android's number keyboard also offers the dot and the dash, and a stray one stays as a
 * stop. Dropped at once, the digit after it joined the number: «8.5» read 85.
 */
export function repsTyped(text: string): string {
  return /^\d{0,4}\D?/.exec(text)?.[0] ?? ''
}

/** What the load field keeps: the same, with one decimal mark. */
export function loadTyped(text: string): string {
  return /^\d*(?:[.,]\d*)?\D?/.exec(text)?.[0] ?? ''
}

/** The number without the key that stopped it: how a field reads once it is left. */
export function withoutStray(text: string): string {
  return text.replace(/\D$/, '')
}

/** Whole, because half a repetition is not done; an older copy may still hold one. */
export function typedReps(text: string): number {
  return Number(withoutStray(repsTyped(text.trim())))
}

/** What a recorded set carried, as the field and as the server keeps it. */
function recordedLoad(
  recorded: Record<string, unknown> | undefined,
  unit: MassUnit,
): Pick<WorkingSet, 'load' | 'loadOrigin'> {
  const value = recorded?.load_value
  if (typeof value !== 'number') return { load: '' }
  const code = recorded?.load_unit_code
  const from = isMassUnit(code) ? code : 'kg'
  return { load: loadInput(value, from, unit), loadOrigin: { value, unit: from } }
}

const KINDS: readonly SetKind[] = ['normal', 'warmup', 'to_failure', 'drop']

function kindOf(value: unknown): SetKind | undefined {
  return KINDS.find((kind) => kind === value)
}

function rpeOf(recorded: Record<string, unknown> | undefined): number | undefined {
  return recorded && typeof recorded.rpe === 'number' ? recorded.rpe : undefined
}

export interface WorkingExercise {
  readonly position: number
  readonly movementId: string | null
  readonly movement: string
  readonly sets: readonly WorkingSet[]
  /** Stable while the screen lives, so a row keeps its state when positions move. */
  readonly key?: string
  /** The routine step it came from; null for one added during the session. */
  readonly plannedStepId?: string | null
  readonly supersetGroup?: number
  /** Seconds to rest after its sets: today's, copied from the routine (ADR-035). */
  readonly restSeconds?: number
  /** Its sets of last time, in order; absent until the server was asked for them. */
  readonly lastTime?: readonly LastTime[] | undefined
}

interface PreviousSet {
  readonly load_value: number | null
  readonly load_unit_code?: string | null
  readonly achieved_reps: number | null
}

/** A routine step or a session exercise: whatever carries a target and a history. */
interface Source {
  readonly target: unknown
  readonly previous?: readonly PreviousSet[]
  readonly sets?: readonly {
    kind: SetKind
    target_reps: number | null
    /** Absent from a server older than the routine's loads. */
    target_load_value?: number | null
    target_load_unit_code?: string | null
  }[]
}

type Listed = Execution['exercises'][number]

const DEFAULT_SETS = 3

function targetSets(step: Source): number {
  const target = (step.target ?? {}) as Record<string, unknown>
  const sets = target.target_sets
  return typeof sets === 'number' && sets > 0 ? sets : DEFAULT_SETS
}

function targetReps(step: Source): number | undefined {
  const target = (step.target ?? {}) as Record<string, unknown>
  const reps = target.target_reps
  return typeof reps === 'number' ? reps : undefined
}

/** The load the routine asks of one set, in the unit the session is typed in (TECH-432). */
function askedLoad(
  asked: NonNullable<Source['sets']>[number] | undefined,
  unit: MassUnit,
): string | undefined {
  const value = asked?.target_load_value
  if (typeof value !== 'number' || value <= 0) return undefined
  const code = asked?.target_load_unit_code
  return loadInput(value, isMassUnit(code) ? code : 'kg', unit)
}

/**
 * The unit a previous set was logged in. Read as kilograms, a load logged in pounds came
 * back 2.2 times too heavy (TECH-397); a server older than that sends none, and then it
 * is kilograms, as it always was.
 */
function previousUnitOf({ load_unit_code: code }: PreviousSet): MassUnit {
  return isMassUnit(code) ? code : 'kg'
}

/** "60 kg × 12", or an em dash for a set with no load or no repetitions. */
function previousLabel(entry: PreviousSet, reading: Reading): string {
  if (entry.load_value === null || entry.achieved_reps === null) return NO_LAST_TIME.previous
  const kilograms = kilogramsFrom(entry.load_value, previousUnitOf(entry))
  const load = massLabel(kilograms, reading.unit, reading.locale)
  return `${load} × ${String(entry.achieved_reps)}`
}

function lastTimeOf(source: Source, reading: Reading): readonly LastTime[] {
  return (source.previous ?? []).map((entry) => ({
    previous: previousLabel(entry, reading),
    previousLoad:
      entry.load_value === null
        ? undefined
        : loadInput(entry.load_value, previousUnitOf(entry), reading.unit),
    previousReps: entry.achieved_reps ?? undefined,
  }))
}

/**
 * Builds the working state from what was planned and what is already recorded.
 *
 * A recorded set wins over its planned row: coming back to a session in progress has
 * to show what was actually done, not the plan it started from.
 *
 * **Recorded sets are matched to an exercise by movement, not by position in the
 * ladder.** Adding a set to the first exercise renumbers every set after it, so an
 * order-based match would hand the wrong numbers to the wrong exercise the moment
 * somebody reopened the session.
 *
 * **The row count is whichever is larger, the plan or what was recorded.** Somebody
 * who did five sets of four has done five, and rebuilding from the plan alone would
 * quietly drop the fifth.
 */
export function workingStateFrom(
  execution: Execution,
  extra: OpeningOptions = {},
): readonly WorkingExercise[] {
  const reading: Reading = { unit: extra.unit ?? 'kg', locale: extra.locale ?? 'es' }
  const unnamed = extra.unnamed ?? textFor('es').session.exercise
  if (execution.exercises.length > 0) return fromList(execution, extra.names, reading, unnamed)

  const byMovement = new Map<string, Record<string, unknown>[]>()
  const unattributed: Record<string, unknown>[] = []
  for (const entry of [...execution.results].sort(orderOf)) {
    const value = entry as Record<string, unknown>
    if (value.family !== 'strength') continue
    const movement = value.movement_id
    if (typeof movement !== 'string') {
      unattributed.push(value)
      continue
    }
    const list = byMovement.get(movement)
    if (list) list.push(value)
    else byMovement.set(movement, [value])
  }

  let order = 0
  const planned = execution.planned.map((step) => {
    const done = step.movement_id ? (byMovement.get(step.movement_id) ?? []) : unattributed
    const sets = rowsFor(step, done, order, reading)
    order += sets.length
    return {
      position: step.position,
      movementId: step.movement_id,
      movement: step.movement ?? unnamed,
      lastTime: lastTimeOf(step, reading),
      sets,
    }
  })

  // Whatever the plan never had, in the order it was first logged.
  const inPlan = new Set(execution.planned.map((step) => step.movement_id))
  const extras = [...byMovement.keys()].filter((id) => !inPlan.has(id))

  const last = planned.at(-1)?.position ?? 0
  return [
    ...planned,
    ...extras.map((id, index) => {
      const done = byMovement.get(id) ?? []
      const rows = Math.max(DEFAULT_SETS, done.length)
      const sets: WorkingSet[] = []
      for (let row = 0; row < rows; row += 1) {
        order += 1
        const recorded = done[row]
        sets.push({
          order,
          ...recordedLoad(recorded, reading.unit),
          reps:
            recorded && typeof recorded.achieved_reps === 'number'
              ? String(recorded.achieved_reps)
              : '',
          done: recorded !== undefined,
          ...NO_LAST_TIME,
          kind: kindOf(recorded?.kind) ?? 'normal',
          rpe: rpeOf(recorded),
        })
      }
      return {
        position: last + index + 1,
        movementId: id,
        movement: extra.names?.get(id) ?? unnamed,
        sets,
      }
    }),
  ]
}

/**
 * One exercise's rows: the routine's own sets when it wrote them, else its summary,
 * and never fewer than what was recorded. A recorded set wins over its planned row.
 */
function rowsFor(
  source: Source,
  done: readonly Record<string, unknown>[],
  after: number,
  reading: Reading,
): WorkingSet[] {
  const reps = targetReps(source)
  const prescribed = source.sets ?? []
  const rows = Math.max(prescribed.length || targetSets(source), done.length)
  const lastTime = lastTimeOf(source, reading)
  const sets: WorkingSet[] = []
  for (let index = 0; index < rows; index += 1) {
    const recorded = done[index]
    const asked = prescribed[index]
    const askedReps = asked ? (asked.target_reps ?? undefined) : reps
    const load = askedLoad(asked, reading.unit)
    sets.push({
      order: after + index + 1,
      ...(recorded ? recordedLoad(recorded, reading.unit) : { load: load ?? '' }),
      targetReps: askedReps,
      targetLoad: load,
      reps:
        recorded && typeof recorded.achieved_reps === 'number'
          ? String(recorded.achieved_reps)
          : askedReps === undefined
            ? ''
            : String(askedReps),
      done: recorded !== undefined,
      ...(lastTime[index] ?? NO_LAST_TIME),
      kind: kindOf(recorded?.kind) ?? asked?.kind ?? 'normal',
      rpe: rpeOf(recorded),
    })
  }
  return sets
}

/**
 * The session's own list, in its order (ADR-034).
 *
 * Each set says which exercise it belongs to, so the same movement twice keeps two sets
 * of its own. A set from before the list existed lands on the first exercise of its
 * movement, which is where the backfill put it too.
 */
function fromList(
  execution: Execution,
  names: ReadonlyMap<string, string> | undefined,
  reading: Reading,
  unnamed: string,
): readonly WorkingExercise[] {
  const exercises = [...execution.exercises].sort((one, other) => one.position - other.position)
  const byExercise = new Map<number, Record<string, unknown>[]>()
  for (const entry of [...execution.results].sort(orderOf)) {
    const value = entry as Record<string, unknown>
    if (value.family !== 'strength') continue
    const owner =
      typeof value.exercise_position === 'number'
        ? value.exercise_position
        : exercises.find((one) => one.movement_id === value.movement_id)?.position
    if (owner === undefined) continue
    byExercise.set(owner, [...(byExercise.get(owner) ?? []), value])
  }

  let order = 0
  return exercises.map((listed: Listed) => {
    const sets = rowsFor(listed, byExercise.get(listed.position) ?? [], order, reading)
    order += sets.length
    return {
      key: `listed-${listed.position}`,
      position: listed.position,
      movementId: listed.movement_id,
      movement:
        listed.movement ??
        (listed.movement_id ? names?.get(listed.movement_id) : undefined) ??
        unnamed,
      plannedStepId: listed.planned_step_id,
      ...(listed.superset_group === null ? {} : { supersetGroup: listed.superset_group }),
      ...(listed.rest_seconds === null ? {} : { restSeconds: listed.rest_seconds }),
      lastTime: lastTimeOf(listed, reading),
      sets,
    }
  })
}

/** The ladder is one per session: any change to the list renumbers it top to bottom. */
function laddered(exercises: readonly WorkingExercise[]): readonly WorkingExercise[] {
  let order = 0
  return exercises.map((exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set) => ({ ...set, order: (order += 1) })),
  }))
}

/** Takes an exercise out, closes the gap, and dissolves a superset left with one. */
export function withoutExercise(
  exercises: readonly WorkingExercise[],
  position: number,
): readonly WorkingExercise[] {
  return laddered(settled(renumbered(exercises.filter((one) => one.position !== position))))
}

/** A drag, with a superset travelling whole: the editor's rule, from `chain-order`. */
export function movedExercise(
  exercises: readonly WorkingExercise[],
  from: number,
  to: number,
): readonly WorkingExercise[] {
  return laddered(movedTo(exercises, from, to))
}

export function chainedExercise(
  exercises: readonly WorkingExercise[],
  position: number,
  mate: number,
): readonly WorkingExercise[] {
  return laddered(chainedBy(exercises, position, mate, (one) => one.key ?? one.position))
}

export function unchainedExercise(
  exercises: readonly WorkingExercise[],
  position: number,
): readonly WorkingExercise[] {
  return laddered(unchained(exercises, position))
}

/** Today's rest for one exercise; the routine keeps its own (ADR-035). */
export function withRest(
  exercises: readonly WorkingExercise[],
  position: number,
  seconds: number | undefined,
): readonly WorkingExercise[] {
  return exercises.map((exercise) => {
    if (exercise.position !== position) return exercise
    const { restSeconds: _dropped, ...rest } = exercise
    return seconds === undefined ? rest : { ...rest, restSeconds: seconds }
  })
}

/**
 * The rest that follows ticking a set of this exercise, or nothing to count.
 *
 * Every exercise rests its own, inside a superset too: the transition is still time, and
 * a bar that only says «next» leaves somebody guessing how long they have (ADR-035). A
 * routine that never said rests the editor's opening value: a timer that never appears
 * reads as broken.
 */
export function restAfter(
  exercises: readonly WorkingExercise[],
  position: number,
): number | undefined {
  const exercise = exercises.find((one) => one.position === position)
  if (!exercise) return undefined
  // Unsaid is the opening rest, the editor's own; only «Ninguno» (0) rests nothing.
  const seconds = exercise.restSeconds ?? REST_OPENING_SECONDS
  return seconds > 0 ? seconds : undefined
}

/**
 * What comes after the rest.
 *
 * Mid-chain, the chain's next exercise. Otherwise this exercise again, or the first of
 * its superset for another round — unless that was the last set, and then the next
 * exercise still to do after it; nothing, once the session has nothing left.
 */
export function resumesWith(
  exercises: readonly WorkingExercise[],
  position: number,
): { readonly movement: string; readonly chained: boolean } {
  const exercise = exercises.find((one) => one.position === position)
  const following = exercises.find((one) => one.position === position + 1)
  if (
    exercise?.supersetGroup !== undefined &&
    following?.supersetGroup === exercise.supersetGroup
  ) {
    return { movement: following.movement, chained: true }
  }
  const block = blockAt(exercises, position)
  const members = exercises.filter((one) => block.includes(one.position))
  const finished = (one: WorkingExercise) => one.sets.every((set) => set.done)
  if (!members.every(finished)) {
    const first = members[0]
    return { movement: first?.movement ?? '', chained: false }
  }
  const last = block.at(-1) ?? position
  const next = exercises.find((one) => one.position > last && !finished(one))
  return { movement: next?.movement ?? '', chained: false }
}

/**
 * Appends what the picker handed back, each with three empty rows, and renumbers.
 *
 * It joins the session's list, which the screen saves at once, so an added exercise
 * with nothing ticked survives a restart like any other (ADR-034).
 */
export function withAddedExercises(
  exercises: readonly WorkingExercise[],
  picked: readonly PickedMovement[],
): readonly WorkingExercise[] {
  const present = new Set(exercises.map((exercise) => exercise.movementId))
  const last = exercises.at(-1)?.position ?? 0
  const appended = picked
    .filter((one) => !present.has(one.id))
    .map((one, index) => ({
      key: `added-${one.id}-${last + index + 1}`,
      position: last + index + 1,
      movementId: one.id,
      movement: one.name,
      plannedStepId: null,
      sets: Array.from({ length: DEFAULT_SETS }, () => ({
        order: 0,
        load: '',
        reps: '',
        done: false,
        ...NO_LAST_TIME,
        kind: 'normal' as const,
      })),
    }))
  let order = 0
  return [...exercises, ...appended].map((exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set) => ({ ...set, order: (order += 1) })),
  }))
}

/** Whether an exercise still waits for its last time: one added since the session opened. */
export function lacksLastTime(exercises: readonly WorkingExercise[]): boolean {
  return exercises.some((exercise) => exercise.movementId !== null && !exercise.lastTime)
}

/**
 * Fills the last time of the exercises that lack it from the session as the server has it.
 *
 * Nothing else changes: what was typed or ticked while the answer came is hers, and an
 * exercise the server does not list yet goes on waiting.
 */
export function withLastTime(
  exercises: readonly WorkingExercise[],
  execution: Execution,
  reading: Reading,
): readonly WorkingExercise[] {
  return exercises.map((exercise) => {
    if (exercise.lastTime || exercise.movementId === null) return exercise
    const listed = execution.exercises.find((one) => one.movement_id === exercise.movementId)
    if (!listed) return exercise
    const lastTime = lastTimeOf(listed, reading)
    return {
      ...exercise,
      lastTime,
      sets: exercise.sets.map((set, index) => ({ ...set, ...(lastTime[index] ?? NO_LAST_TIME) })),
    }
  })
}

function orderOf(left: unknown, right: unknown): number {
  const a = (left as { set_order?: number }).set_order ?? 0
  const b = (right as { set_order?: number }).set_order ?? 0
  return a - b
}

/**
 * Removes one set and renumbers the ladder.
 *
 * The last row of an exercise stays. An exercise with no rows at all has nowhere to
 * record anything, and getting it back would mean reopening the session.
 */
export function withoutSet(
  exercises: readonly WorkingExercise[],
  position: number,
  order: number,
): readonly WorkingExercise[] {
  let rung = 0
  return exercises.map((exercise) => {
    const keep =
      exercise.position === position && exercise.sets.length > 1
        ? exercise.sets.filter((set) => set.order !== order)
        : exercise.sets
    return { ...exercise, sets: keep.map((set) => ({ ...set, order: (rung += 1) })) }
  })
}

/**
 * Adds a set to one exercise and renumbers the ladder.
 *
 * The order is global and unique per session, so a set inserted in the middle pushes
 * every set after it up one. Renumbering here rather than at the edges is what keeps
 * `execution.strength_sets` from rejecting the write.
 */
export function withExtraSet(
  exercises: readonly WorkingExercise[],
  position: number,
): readonly WorkingExercise[] {
  let order = 0
  return exercises.map((exercise) => {
    const last = exercise.sets.at(-1)
    const rows =
      exercise.position === position
        ? [
            ...exercise.sets,
            // The next set usually repeats the last one, so it arrives ready to tick;
            // after a warmup it is the work that follows, not more warming up.
            {
              order: 0,
              load: last?.load ?? '',
              reps: last?.reps ?? '',
              done: false,
              ...(exercise.lastTime?.[exercise.sets.length] ?? NO_LAST_TIME),
              targetReps: last?.kind === 'warmup' ? undefined : last?.targetReps,
              targetLoad: last?.kind === 'warmup' ? undefined : last?.targetLoad,
              kind: last === undefined || last.kind === 'warmup' ? ('normal' as const) : last.kind,
            },
          ]
        : exercise.sets
    return { ...exercise, sets: rows.map((set) => ({ ...set, order: (order += 1) })) }
  })
}

/** How many working sets are ticked, and how many the session holds. A warmup is not one. */
export function setsProgress(exercises: readonly WorkingExercise[]): {
  done: number
  planned: number
} {
  return exercises.reduce(
    (total, exercise) => {
      const working = exercise.sets.filter((set) => set.kind !== 'warmup')
      return {
        done: total.done + working.filter((set) => set.done).length,
        planned: total.planned + working.length,
      }
    },
    { done: 0, planned: 0 },
  )
}

/**
 * Ticks a set, or unticks it, and fills an empty weight on the way in.
 *
 * Somebody who ticks without typing lifted something, and it was most likely what
 * they lifted last time, or else what the set above carried. A warmup lends nothing to
 * a working set: its weight is the light one on purpose.
 */
export function withTick(
  exercises: readonly WorkingExercise[],
  position: number,
  order: number,
): readonly WorkingExercise[] {
  return exercises.map((exercise) => {
    if (exercise.position !== position) return exercise
    const index = exercise.sets.findIndex((set) => set.order === order)
    const set = exercise.sets[index]
    if (!set) return exercise
    const done = !set.done
    const above = exercise.sets
      .slice(0, index)
      .reverse()
      .find((one) => one.load !== '' && (set.kind === 'warmup' || one.kind !== 'warmup'))
    const load = done && set.load === '' ? (set.previousLoad ?? above?.load ?? '') : set.load
    return {
      ...exercise,
      sets: exercise.sets.map((one) => (one.order === order ? { ...one, done, load } : one)),
    }
  })
}

/** Changes one set's kind. Reps stay: what was done to failure still has a count. */
export function withSetKind(
  exercises: readonly WorkingExercise[],
  position: number,
  order: number,
  kind: SetKind,
): readonly WorkingExercise[] {
  return changeSet(exercises, position, order, (set) => ({ ...set, kind }))
}

/** Marks how hard one set felt, or takes it back. */
export function withSetRpe(
  exercises: readonly WorkingExercise[],
  position: number,
  order: number,
  rpe: number | undefined,
): readonly WorkingExercise[] {
  return changeSet(exercises, position, order, (set) => ({ ...set, rpe }))
}

function changeSet(
  exercises: readonly WorkingExercise[],
  position: number,
  order: number,
  change: (set: WorkingSet) => WorkingSet,
): readonly WorkingExercise[] {
  return exercises.map((exercise) =>
    exercise.position !== position
      ? exercise
      : {
          ...exercise,
          sets: exercise.sets.map((set) => (set.order === order ? change(set) : set)),
        },
  )
}

const MARKS: Readonly<Record<Exclude<SetKind, 'normal'>, string>> = {
  warmup: 'W',
  drop: 'D',
  to_failure: 'F',
}

/**
 * What the set's cell says: its number, or the letter of its kind.
 *
 * A warmup does not take a number, so the first working set is still the first; the
 * letters are the ones Strong and Hevy use, so nobody has to learn a new code.
 */
export function setMark(sets: readonly WorkingSet[], index: number): string {
  const set = sets[index]
  if (!set) return ''
  if (set.kind !== 'normal') return MARKS[set.kind]
  return String(sets.slice(0, index + 1).filter((one) => one.kind !== 'warmup').length)
}

/**
 * Total load moved, in kilos, from loads typed in `unit`.
 *
 * Only ticked sets count, and only those with both a load and a repetition count: a
 * set with no weight is bodyweight, which is real training and not volume anybody can
 * add up.
 */
export function totalVolumeKg(exercises: readonly WorkingExercise[], unit: MassUnit): number {
  return exercises.reduce(
    (total, exercise) =>
      total +
      exercise.sets.reduce((inner, set) => {
        if (!set.done || set.kind === 'warmup') return inner
        const load = typedLoad(set.load) ?? 0
        const reps = typedReps(set.reps)
        if (load <= 0 || reps <= 0) return inner
        return inner + kilogramsFrom(load, unit) * reps
      }, 0),
    0,
  )
}

/** What a ticked set's load sends: as recorded while it still shows that, else as typed. */
function loadSent(set: WorkingSet, unit: MassUnit): { value: number; unit: MassUnit } | null {
  const typed = typedLoad(set.load)
  if (typed === null || typed <= 0) return null
  const origin = set.loadOrigin
  if (origin && loadInput(origin.value, origin.unit, unit) === String(typed)) return origin
  return { value: typed, unit }
}

/** `mm:ss`, or `h:mm:ss` once a session runs past the hour. */
export function elapsedLabel(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  const pad = (value: number) => String(value).padStart(2, '0')
  const minutes = Math.floor(whole / 60) % 60
  const hours = Math.floor(whole / 3600)
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(whole % 60)}` : `${minutes}:${pad(whole % 60)}`
}

const DAY_SECONDS = 86_400

/** How long a session has been open: its clock, or the day it started once that is no help. */
export function openFor(
  startedAt: string,
  now: number,
  locale: Locale,
): { readonly shown: string; readonly spoken: string } {
  const words = textFor(locale).training.today
  const seconds = (now - Date.parse(startedAt)) / 1000
  if (seconds >= DAY_SECONDS) {
    const since = words.since(shortDate(startedAt, locale))
    return { shown: since, spoken: since }
  }
  const clock = elapsedLabel(seconds)
  return { shown: clock, spoken: words.elapsed(clock) }
}

/** How many muscles the line under the session's name may name before it is a list. */
const MUSCLES_NAMED = 3

/**
 * «Cuádriceps · Espalda · Pecho»: what the session trains, most worked first.
 *
 * Each exercise counts its sets for its main muscle, the rule Hoy's preview uses, so the
 * two never disagree about what a routine is. An exercise the catalogue has not curated
 * adds nothing: inventing an «otros» would be inventing a muscle group.
 */
export function musclesLine(
  exercises: readonly WorkingExercise[],
  movements: readonly { readonly id: string; readonly muscles: readonly string[] }[],
  muscles: readonly { readonly code: string; readonly name: string }[],
): string {
  const mainOf = new Map(movements.map((movement) => [movement.id, movement.muscles[0]]))
  const named = new Map(muscles.map((muscle) => [muscle.code, muscle.name]))
  const load = new Map<string, number>()
  for (const exercise of exercises) {
    const code = exercise.movementId ? mainOf.get(exercise.movementId) : undefined
    if (code === undefined) continue
    load.set(code, (load.get(code) ?? 0) + exercise.sets.length)
  }
  return (
    [...load.entries()]
      .map(([code, sets]) => ({ name: named.get(code) ?? code, sets }))
      // The name breaks ties, so two muscles with the same sets do not swap places.
      .sort((one, other) => other.sets - one.sets || one.name.localeCompare(other.name, 'es'))
      .slice(0, MUSCLES_NAMED)
      .map((one) => one.name)
      .join(' · ')
  )
}

/**
 * The clock split for a scoreboard that leads with what is read from a distance.
 *
 * Past an hour the lead is hours and minutes and the seconds sit aside, smaller; under
 * an hour the minutes and seconds are the whole clock.
 */
export function clockParts(seconds: number): { readonly lead: string; readonly tail: string } {
  const whole = Math.max(0, Math.floor(seconds))
  const pad = (value: number) => String(value).padStart(2, '0')
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor(whole / 60) % 60
  return hours > 0
    ? { lead: `${hours}:${pad(minutes)}`, tail: `:${pad(whole % 60)}` }
    : { lead: `${minutes}:${pad(whole % 60)}`, tail: '' }
}

/**
 * What travels to the server: the ticked sets, and nothing else.
 *
 * No `segments`, and so no `segment_position`. The activity type was frozen onto the
 * execution when the attempt started, from the template it came from; declaring one
 * here could only contradict what is already recorded.
 */
export function resultsFrom(
  exercises: readonly WorkingExercise[],
  unit: MassUnit,
): ExecutionResults {
  const listed = exercises.map((exercise) => ({
    position: exercise.position,
    movement_id: exercise.movementId,
    planned_step_id: exercise.plannedStepId ?? null,
    superset_group: exercise.supersetGroup ?? null,
    rest_seconds: exercise.restSeconds ?? null,
  }))
  const strength = exercises.flatMap((exercise) =>
    exercise.sets
      .filter((set) => set.done)
      .map((set) => {
        const load = loadSent(set, unit)
        const reps = typedReps(set.reps)
        return {
          order: set.order,
          ...(exercise.movementId ? { movement_id: exercise.movementId } : {}),
          ...(reps > 0 ? { achieved_reps: reps } : {}),
          ...(load ? { load } : {}),
          ...(set.rpe === undefined ? {} : { rpe: set.rpe }),
          kind: set.kind,
          exercise_position: exercise.position,
        }
      }),
  )
  return { strength_sets: strength, exercises: listed }
}

/**
 * How many ticked sets of `now` the server does not hold as they are.
 *
 * Counted by what each set says and not by its place: removing one renumbers the rest.
 */
export function unsentSets(now: ExecutionResults, held: ExecutionResults): number {
  const left = (held.strength_sets ?? []).map(setContent)
  return (now.strength_sets ?? []).filter((set) => {
    const at = left.indexOf(setContent(set))
    if (at === -1) return true
    left.splice(at, 1)
    return false
  }).length
}

type SentSet = NonNullable<ExecutionResults['strength_sets']>[number]

const setContent = ({ movement_id, achieved_reps, load, rpe, kind }: SentSet) =>
  JSON.stringify([movement_id, achieved_reps, load?.value, load?.unit, rpe, kind])

/** Nothing ticked is nothing to close, which is what the server refuses. */
export function canFinish(exercises: readonly WorkingExercise[]): boolean {
  return setsProgress(exercises).done > 0
}
