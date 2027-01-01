/**
 * From what `intelligence.read_signal` answers to the material of a draft (ADR-057,
 * decision 7).
 *
 * The rows keep the labels and the figures the eval was passed with: a row of another shape
 * is one nobody evaluated. Loads arrive in kilograms and leave in the unit of the plan, or
 * in the reader's when the plan has none, so a text never mixes two units.
 */

import { z } from 'zod'

import type { Situation } from './changes.js'
import { SIGNALS, type Material, type Row } from './document.js'
import { count, date, loadIn, nutrient, type LoadUnit } from './figures.js'
import { BODY_AREAS, MUSCLES, type Muscle } from './guide.js'
import type { Read } from './draft.js'
import { decidedBefore, EarlierSchema, earlierRows, ToldSchema, toldRows } from './memory.js'

const whole = z.number().int().nonnegative()
const Week = z.object({ week: z.iso.date(), planned: whole, done: whole })
const TopSet = z.object({
  week: z.iso.date(),
  load_kg: z.number().positive(),
  reps: z.number().int().positive(),
  rpe: z.number().nullable(),
  e1rm_kg: z.number().positive(),
})
const NutritionDay = z.object({
  day: z.iso.date(),
  nutrient: z.string(),
  unit: z.string(),
  total: z.number().nonnegative(),
  goal_least: z.number().nullable(),
  goal_most: z.number().nullable(),
  away: z.boolean(),
})
const Session = z.object({
  trained_on: z.iso.date(),
  sets: whole,
  best_load_kg: z.number().nullable(),
  best_reps: z.number().int().nullable(),
  top_rpe: z.number().nullable(),
})

export const ContextSchema = z.object({
  signal: z.object({
    kind: z.enum(SIGNALS),
    about: z.enum(['training', 'nutrition', 'movement', 'assignment']),
    evidence: z.record(z.string(), z.unknown()),
  }),
  recipient: z.enum(['professional', 'self']),
  accompanied: z.boolean(),
  movement: z.object({ name: z.string().min(1), muscles: z.array(z.string()) }).nullable(),
  step: z
    .object({
      planned_step_id: z.uuid(),
      assignment_id: z.uuid(),
      sets: whole.nullable(),
      reps: whole.nullable(),
      load_value: z.number().nullable(),
      load_unit: z.string().nullable(),
      changed_days_ago: whole.nullable(),
    })
    .nullish(),
  weekly_top_sets: z.array(TopSet).default([]),
  nutrition_days: z.array(NutritionDay).default([]),
  weeks: z.array(Week).default([]),
  longest_break_days: whole.nullish(),
  program: z.object({ weeks_done: whole, sessions_left: whole.nullable() }).nullish(),
  /** Absent, like the discomforts, when it is not shared with whoever reads. */
  profile: z.record(z.string(), z.array(z.string())).optional(),
  discomforts: z
    .array(
      z.object({
        type: z.enum(['pain', 'limitation', 'recovery']),
        area: z.enum(BODY_AREAS).nullable(),
      }),
    )
    .optional(),
  /** What this same reader was proposed and told of it, newest first. */
  earlier_proposals: z.array(EarlierSchema).default([]),
  already_told: z.array(ToldSchema).default([]),
  language: z.enum(['es', 'en']),
  mass_unit: z.enum(['kg', 'lb']),
})
export type Context = z.infer<typeof ContextSchema>

/** A week this far under the best counts as below it; less is an ordinary week. */
const BELOW = 0.05

function unitOf({ step, mass_unit }: Context): LoadUnit {
  const planned = step?.load_unit
  return planned === 'kg' || planned === 'lb' ? planned : mass_unit
}

const sum = (values: readonly number[]) => values.reduce((all, one) => all + one, 0)

/**
 * What a draft is written from, or null when no model should be asked: the movement has a
 * name somebody typed, or no figure backs the signal. The notice a rule writes goes out.
 */
export function materialFrom(context: Context): Material | null {
  const { signal, movement } = context
  if (signal.about === 'movement' && movement === null) return null
  const evidence = evidenceOf(context)
  if (evidence.length === 0) return null
  return {
    signal: signal.kind,
    recipient: context.recipient,
    language: context.language,
    accompanied: context.accompanied,
    movement: movement?.name ?? null,
    situation: situationOf(context),
    evidence,
    recent: recentOf(context.weeks),
    profile: context.profile ? profileOf(context.profile) : null,
    discomforts: context.discomforts ?? null,
    earlierProposals: earlierRows(context.earlier_proposals, unitOf(context), context.recipient),
    alreadyTold: toldRows(context.already_told),
  }
}

function situationOf(context: Context): Situation | null {
  const { signal, step, movement, program, weeks } = context
  if (signal.kind !== 'stalled-progress' && signal.kind !== 'performance-drop') return null
  if (!step || !movement || !program) return null
  const planned = sum(weeks.map((week) => week.planned))
  return {
    signal: signal.kind,
    decider: context.recipient,
    step: {
      sets: step.sets,
      reps: step.reps,
      load:
        step.load_value === null || step.load_unit === null
          ? null
          : { value: step.load_value, unit: step.load_unit },
      muscles: musclesOf(movement.muscles),
    },
    adherence: planned === 0 ? null : sum(weeks.map((week) => week.done)) / planned,
    weeksInProgram: program.weeks_done,
    starting: context.profile?.training_experience?.includes('starting') ?? false,
    weeksOfDrop: dropOf(context.weekly_top_sets).weeks,
    daysAway: context.longest_break_days ?? 0,
    daysSinceManualChange: step.changed_days_ago,
    ...decidedBefore(context.earlier_proposals),
    discomforts: (context.discomforts ?? []).map(({ area }) => area),
  }
}

/** One this guide does not know, or none at all, is held back by any discomfort. */
function musclesOf(codes: readonly string[]): readonly Muscle[] {
  const known = codes.filter((code): code is Muscle =>
    (MUSCLES as readonly string[]).includes(code),
  )
  return known.length === codes.length && known.length > 0 ? known : [...known, 'whole_body']
}

type Top = z.infer<typeof TopSet>

/** The best week before the latest, and how many weeks in a row stayed below it. */
function dropOf(tops: readonly Top[]): { best: Top | null; latest: Top | null; weeks: number } {
  const latest = tops.at(-1) ?? null
  const best = strongest(tops.slice(0, -1))
  if (!best) return { best, latest, weeks: 0 }
  const above = tops.findLastIndex((top) => top.e1rm_kg > best.e1rm_kg * (1 - BELOW))
  return { best, latest, weeks: tops.length - 1 - above }
}

/** The newest among equals. */
const strongest = (tops: readonly Top[]): Top | null =>
  tops.reduce<Top | null>((best, top) => (best && best.e1rm_kg > top.e1rm_kg ? best : top), null)

function profileOf(declared: Readonly<Record<string, readonly string[]>>): Material['profile'] {
  const first = (code: string) => declared[code]?.[0]
  const days = first('training_days_per_week')
  const profile: Record<string, string | number | readonly string[]> = {}
  const goal = first('primary_training_goal')
  if (goal) profile.goal = goal
  const experience = first('training_experience')
  if (experience) profile.experience = experience
  if (days) profile.days_per_week = Number(days)
  if (declared.focus_areas) profile.focus_areas = declared.focus_areas
  return profile
}

function recentOf(weeks: Context['weeks']): Row[] {
  if (weeks.length === 0) return []
  return [
    {
      about: 'the last weeks together',
      figures: {
        weeks: count(weeks.length, 'weeks'),
        planned: count(sum(weeks.map((week) => week.planned)), 'sessions'),
        done: count(sum(weeks.map((week) => week.done)), 'sessions'),
      },
    },
    ...weeks.map(({ week, planned, done }): Row => ({
      about: 'one week',
      figures: {
        week_of: date(week),
        planned: count(planned, 'sessions'),
        done: count(done, 'sessions'),
      },
    })),
  ]
}

const asCount = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null

/** What backs the signal, as rows of figures; empty when nothing measured was read. */
export function evidenceOf(context: Context): Row[] {
  const { signal, weekly_top_sets: tops, weeks, program } = context
  const unit = unitOf(context)
  const said = (name: string) => asCount(signal.evidence[name])
  switch (signal.kind) {
    case 'stalled-progress': {
      const compared = signal.evidence.best_e1rm_kg
      const stuck = Array.isArray(compared) ? compared.length : 0
      const loads = tops.slice(-stuck).map((top) => top.load_kg)
      const [same] = loads
      const latest = loads.at(-1)
      if (stuck === 0 || same === undefined || latest === undefined) return []
      const still = loads.every((one) => one === same)
      return [
        {
          about: 'no improvement',
          figures: {
            weeks_without_improving: count(stuck, 'weeks'),
            ...(still
              ? { load_all_those_weeks: loadIn(same, unit) }
              : { latest_load: loadIn(latest, unit) }),
          },
        },
      ]
    }
    case 'performance-drop': {
      if (signal.about === 'training') {
        const abandoned = said('abandoned_in_a_row')
        return abandoned === null
          ? []
          : [
              {
                about: 'sessions left unfinished in a row',
                figures: { unfinished: count(abandoned, 'sessions') },
              },
            ]
      }
      const { best, latest, weeks: below } = dropOf(tops)
      if (!best || !latest) return []
      return [
        {
          about: 'below the best',
          figures: {
            best_load: loadIn(best.load_kg, unit),
            latest_load: loadIn(latest.load_kg, unit),
            // With the same load, what fell is the repetitions.
            ...(best.load_kg === latest.load_kg
              ? {
                  best_repetitions: count(best.reps, 'reps'),
                  latest_repetitions: count(latest.reps, 'reps'),
                }
              : {}),
            weeks_below: count(below, 'weeks'),
            days_without_training_before:
              context.longest_break_days == null ? null : count(context.longest_break_days, 'days'),
          },
        },
      ]
    }
    case 'progress': {
      if (signal.about === 'training') {
        const kept = said('weeks_kept')
        return kept === null
          ? []
          : [{ about: 'weeks keeping the whole plan', figures: { weeks: count(kept, 'weeks') } }]
      }
      if (signal.about === 'nutrition') {
        const [met, of] = [said('days_on_goal'), said('of_days')]
        return met === null || of === null
          ? []
          : [
              {
                about: 'days on the nutrition goal',
                figures: { days_met: count(met, 'days'), of_days: count(of, 'days') },
              },
            ]
      }
      const record = strongest(tops)
      if (!record) return []
      const before = strongest(tops.filter((top) => top.week < record.week))
      return [
        {
          about: 'new best',
          figures: {
            new_best: loadIn(record.load_kg, unit),
            ...(before && before.load_kg < record.load_kg
              ? { best_before: loadIn(before.load_kg, unit) }
              : {}),
            ...(before?.load_kg === record.load_kg
              ? {
                  repetitions: count(record.reps, 'reps'),
                  repetitions_before: count(before.reps, 'reps'),
                }
              : {}),
          },
        },
      ]
    }
    case 'missed-sessions': {
      const idle = said('days_without_training')
      const planned = sum(weeks.map((week) => week.planned))
      const done = sum(weeks.map((week) => week.done))
      const lastFull = weeks.findLastIndex((week) => week.done >= week.planned)
      const rows: Row[] = []
      if (planned > 0) {
        rows.push({
          about: 'sessions of the last weeks',
          figures: {
            planned: count(planned, 'sessions'),
            done: count(done, 'sessions'),
            missed: count(Math.max(0, planned - done), 'sessions'),
            latest_weeks_below_plan: count(weeks.length - 1 - lastFull, 'weeks'),
          },
        })
      }
      if (idle !== null) {
        rows.push({ about: 'since the last session', figures: { days: count(idle, 'days') } })
      }
      return rows
    }
    case 'nutrition-gap':
      return nutritionOf(context.nutrition_days, said('days_not_logged'))
    case 'plan-ending': {
      const ends = z.iso.date().safeParse(signal.evidence.ends_on)
      if (!ends.success) return []
      return [
        {
          about: 'the plan ends',
          figures: {
            ends_on: date(ends.data),
            sessions_left:
              program?.sessions_left == null ? null : count(program.sessions_left, 'sessions'),
            weeks_done: program ? count(program.weeks_done, 'weeks') : null,
          },
        },
      ]
    }
  }
}

type Eaten = z.infer<typeof NutritionDay>
const isShown = (day: Eaten): day is Eaten & { unit: 'g' | 'kcal' } =>
  day.unit === 'g' || day.unit === 'kcal'
const goalOf = (day: Eaten): number | null => day.goal_least ?? day.goal_most

/** The nutrient that strayed on more days, and the silence when that is the news. */
function nutritionOf(days: readonly Eaten[], silent: number | null): Row[] {
  const rows: Row[] = []
  const shown = days.filter(isShown)
  const strayed = (name: string) => shown.filter((day) => day.nutrient === name && day.away).length
  const [worst] = [...new Set(shown.map((day) => day.nutrient))].sort(
    (one, other) => strayed(other) - strayed(one),
  )
  const eaten = shown.filter((day) => day.nutrient === worst)
  const [any] = eaten
  const goal = any ? goalOf(any) : null
  if (any && goal !== null && strayed(any.nutrient) > 0) {
    const below = eaten.filter((day) => day.away && day.total < goal).length
    const above = strayed(any.nutrient) - below
    rows.push({
      about: `${any.nutrient} against the goal, a day`,
      figures: {
        goal: nutrient(Math.round(goal), any.unit),
        average: nutrient(Math.round(sum(eaten.map((day) => day.total)) / eaten.length), any.unit),
        days_logged: count(eaten.length, 'days'),
        ...(below > 0 ? { days_below: count(below, 'days') } : {}),
        ...(above > 0 ? { days_above: count(above, 'days') } : {}),
      },
    })
  }
  if (silent !== null && silent > 0) {
    rows.push({ about: 'days in a row without logging', figures: { days: count(silent, 'days') } })
  }
  return rows
}

const NOT_AVAILABLE = z.object({ outcome: z.literal('not_available') })
const Answers = {
  read_exercise_history: z.object({ sessions: z.array(Session) }),
  read_adherence: z.object({ weeks: z.array(Week) }),
  read_nutrition_days: z.object({ days: z.array(NutritionDay) }),
} as const

/** What a tool shows of the answer of its read; null is «not available». */
export function rowsOf(read: Read, answer: unknown, context: Context): readonly Row[] | null {
  if (NOT_AVAILABLE.safeParse(answer).success) return null
  switch (read) {
    case 'read_adherence':
      return recentOf(Answers.read_adherence.parse(answer).weeks)
    case 'read_nutrition_days':
      return Answers.read_nutrition_days
        .parse(answer)
        .days.filter(isShown)
        .map((day) => {
          const goal = goalOf(day)
          return {
            about: `${day.nutrient} of one day: goal ${day.away ? 'not met' : 'met'}`,
            figures: {
              day: date(day.day),
              [day.nutrient]: nutrient(Math.round(day.total), day.unit),
              goal: goal === null ? null : nutrient(Math.round(goal), day.unit),
            },
          }
        })
    case 'read_exercise_history': {
      const unit = unitOf(context)
      return Answers.read_exercise_history.parse(answer).sessions.map((session) => ({
        about: 'best set of one session',
        figures: {
          day: date(session.trained_on),
          load: session.best_load_kg === null ? null : loadIn(session.best_load_kg, unit),
          repetitions: session.best_reps === null ? null : count(session.best_reps, 'reps'),
          effort: session.top_rpe === null ? null : count(session.top_rpe, 'effort'),
        },
      }))
    }
  }
}
