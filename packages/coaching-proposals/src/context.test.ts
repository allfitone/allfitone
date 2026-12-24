/** From the answer of the database to what the draft is written from (ADR-057, decision 7). */

import { describe, expect, test } from 'bun:test'

import { allowedChanges, silenceOf } from './changes.js'
import { ContextSchema, materialFrom, rowsOf, type Context } from './context.js'
import { count, date, load, nutrient } from './figures.js'

const ID = '019f7000-0000-7000-8000-000000000001'
const week = (at: number) => `2026-11-${String(2 + 7 * at).padStart(2, '0')}`
const top = (at: number, load_kg: number, reps: number) => ({
  week: week(at),
  load_kg,
  reps,
  rpe: 8,
  e1rm_kg: Math.round(load_kg * (1 + reps / 30) * 100) / 100,
})

const stalled = (change: Record<string, unknown> = {}): Context =>
  ContextSchema.parse({
    outcome: 'found',
    signal: {
      kind: 'stalled-progress',
      about: 'movement',
      evidence: { best_e1rm_kg: [{}, {}, {}], to_beat_kg: 101 },
    },
    recipient: 'professional',
    accompanied: true,
    today: '2026-11-25',
    movement: { name: 'Press de banca', muscles: ['chest', 'triceps'] },
    step: {
      planned_step_id: ID,
      assignment_id: ID,
      sets: 4,
      reps: 8,
      load_value: 80,
      load_unit: 'kg',
      changed_days_ago: null,
    },
    weekly_top_sets: [top(0, 80, 8), top(1, 80, 7), top(2, 80, 7), top(3, 80, 7)],
    weeks: [0, 1, 2, 3].map((at) => ({ week: week(at), planned: 3, done: at === 2 ? 2 : 3 })),
    longest_break_days: 4,
    program: { weeks_done: 9, sessions_left: 6 },
    profile: { training_experience: ['some_practice'], training_days_per_week: ['3'] },
    discomforts: [],
    language: 'es',
    mass_unit: 'kg',
    ...change,
  })

const evidenceOf = (change: Record<string, unknown>) => materialFrom(stalled(change))?.evidence
const situationOf = (change: Record<string, unknown> = {}) => {
  const situation = materialFrom(stalled(change))?.situation
  if (!situation) throw new Error('there is no situation')
  return situation
}

describe('the material of a draft', () => {
  test('T-CPR-UNIT-25 a stall says how long, with which load, and offers what the guide admits', () => {
    expect(evidenceOf({})).toEqual([
      {
        about: 'no improvement',
        figures: {
          weeks_without_improving: count(3, 'weeks'),
          load_all_those_weeks: load(80, 'kg'),
        },
      },
    ])
    const situation = situationOf()
    expect(situation.adherence).toBeCloseTo(11 / 12)
    expect(allowedChanges(situation).map((change) => change.to)).toContain(75)
  })

  test('T-CPR-UNIT-26 every load is in the unit of the plan, whatever the reader prefers', () => {
    const pounds = {
      step: { ...stalled().step, load_value: 185, load_unit: 'lb' },
      weekly_top_sets: [83.91, 83.91, 83.91].map((kg, at) => top(at, kg, 7)),
    }
    expect(evidenceOf(pounds)?.[0]?.figures.load_all_those_weeks).toEqual(load(185, 'lb'))
    expect(evidenceOf({ step: null, mass_unit: 'lb' })?.[0]?.figures.load_all_those_weeks).toEqual(
      load(176.5, 'lb'),
    )
  })

  test('T-CPR-UNIT-27 a movement somebody named, or a signal with no figure, reaches no model', () => {
    expect(materialFrom(stalled({ movement: null }))).toBeNull()
    expect(materialFrom(stalled({ weekly_top_sets: [] }))).toBeNull()
  })

  test('T-CPR-UNIT-28 without a step there is something to tell and nothing to change', () => {
    const material = materialFrom(stalled({ step: null }))
    expect(material?.situation).toBeNull()
    expect(material?.evidence).toHaveLength(1)
  })

  test('T-CPR-UNIT-29 what is not shared is absent, which is not the same as none', () => {
    const { discomforts, profile, ...rest } = stalled()
    expect([discomforts, profile]).not.toContain(undefined)
    const hidden = materialFrom(ContextSchema.parse({ ...rest, outcome: 'found' }))
    expect([hidden?.discomforts, hidden?.profile]).toEqual([null, null])
    expect(materialFrom(stalled())?.discomforts).toEqual([])
  })

  test('T-CPR-UNIT-30 a muscle the guide does not know is held back by any discomfort', () => {
    const more = (muscles: string[], area: string | null) =>
      allowedChanges(
        situationOf({
          movement: { name: 'Press', muscles },
          discomforts: area ? [{ type: 'pain', area }] : [],
        }),
      ).some((change) => change.kind === 'target_reps')
    expect(more(['chest'], null)).toBe(true)
    expect(more(['chest'], 'knee')).toBe(true)
    expect(more(['chest'], 'shoulder')).toBe(false)
    expect(more(['chest', 'something_new'], 'knee')).toBe(false)
    expect(more([], 'knee')).toBe(false)
  })

  test('T-CPR-UNIT-31 the guide stays silent for the reasons the context gives', () => {
    const because = (change: Record<string, unknown>) => silenceOf(situationOf(change))
    expect(because({})).toBeNull()
    expect(because({ weeks: [{ week: week(0), planned: 4, done: 2 }] })).toBe('low-adherence')
    expect(because({ weeks: [] })).toBe('low-adherence')
    expect(because({ program: { weeks_done: 3, sessions_left: null } })).toBe('new-program')
    expect(because({ profile: { training_experience: ['starting'] } })).toBe('starting-out')
    expect(because({ step: { ...stalled().step, changed_days_ago: 2 } })).toBe('changed-by-hand')
  })

  test('T-CPR-UNIT-32 a drop counts the weeks below the best, and an ordinary week is not one', () => {
    const drop = (tops: readonly unknown[]) => ({
      signal: { kind: 'performance-drop', about: 'movement', evidence: {} },
      weekly_top_sets: tops,
    })
    const two = drop([top(0, 80, 8), top(1, 79, 8), top(2, 70, 8), top(3, 70, 7)])
    expect(situationOf(two).weeksOfDrop).toBe(2)
    expect(evidenceOf(two)?.[0]?.figures).toMatchObject({
      best_load: load(80, 'kg'),
      latest_load: load(70, 'kg'),
      weeks_below: count(2, 'weeks'),
    })
    expect(silenceOf(situationOf(drop([top(0, 80, 8), top(1, 80, 8), top(2, 70, 8)])))).toBe(
      'single-drop',
    )
    const fewer = evidenceOf(drop([top(0, 80, 8), top(1, 80, 3)]))?.[0]?.figures
    expect(fewer).toMatchObject({
      best_repetitions: count(8, 'reps'),
      latest_repetitions: count(3, 'reps'),
    })
  })

  test('T-CPR-UNIT-33 a new best is set beside the one before, in what grew', () => {
    const best = (tops: readonly unknown[]) =>
      evidenceOf({
        signal: { kind: 'progress', about: 'movement', evidence: {} },
        weekly_top_sets: tops,
      })?.[0]?.figures
    expect(best([top(0, 77.5, 8), top(1, 80, 8), top(2, 75, 8)])).toEqual({
      new_best: load(80, 'kg'),
      best_before: load(77.5, 'kg'),
    })
    expect(best([top(0, 80, 6), top(1, 80, 8)])).toEqual({
      new_best: load(80, 'kg'),
      repetitions: count(8, 'reps'),
      repetitions_before: count(6, 'reps'),
    })
    expect(best([top(0, 90, 3), top(1, 85, 8)])).toEqual({ new_best: load(85, 'kg') })
  })

  test('T-CPR-UNIT-34 missed sessions say the weeks, or only the days when no plan has any', () => {
    const missed = { kind: 'missed-sessions', about: 'training' }
    const weeks = [3, 2, 0, 0].map((done, at) => ({ week: week(at), planned: 3, done }))
    expect(
      evidenceOf({ signal: { ...missed, evidence: { days_without_training: 15 } }, weeks }),
    ).toEqual([
      {
        about: 'sessions of the last weeks',
        figures: {
          planned: count(12, 'sessions'),
          done: count(5, 'sessions'),
          missed: count(7, 'sessions'),
          latest_weeks_below_plan: count(3, 'weeks'),
        },
      },
      { about: 'since the last session', figures: { days: count(15, 'days') } },
    ])
    const none = { signal: { ...missed, evidence: { days_without_training: 9 } }, weeks: [] }
    expect(evidenceOf(none)).toHaveLength(1)
    expect(materialFrom(stalled(none))?.recent).toEqual([])
  })

  test('T-CPR-UNIT-35 meals are told by the nutrient that strayed, below or above', () => {
    const ate = (nutrient: string, total: number, away: boolean, at: number) => ({
      day: `2026-11-2${String(at)}`,
      nutrient,
      unit: nutrient === 'energy' ? 'kcal' : 'g',
      total,
      goal_least: nutrient === 'fat' ? null : 140,
      goal_most: nutrient === 'fat' ? 60 : null,
      away,
    })
    const gap = (nutrition_days: readonly unknown[], evidence = {}) =>
      evidenceOf({
        signal: { kind: 'nutrition-gap', about: 'nutrition', evidence },
        nutrition_days,
      })
    const low = [
      ate('fat', 50, false, 1),
      ate('protein', 90, true, 1),
      ate('protein', 150, false, 2),
    ]
    expect(gap(low)?.[0]).toEqual({
      about: 'protein against the goal, a day',
      figures: {
        goal: nutrient(140, 'g'),
        average: nutrient(120, 'g'),
        days_logged: count(2, 'days'),
        days_below: count(1, 'days'),
      },
    })
    expect(gap([ate('fat', 90, true, 1)])?.[0]?.figures.days_above).toEqual(count(1, 'days'))
    expect(gap([], { days_not_logged: 4 })).toEqual([
      { about: 'days in a row without logging', figures: { days: count(4, 'days') } },
    ])
  })

  test('T-CPR-UNIT-36 a plan that ends, weeks kept and sessions left unfinished have their row', () => {
    expect(
      evidenceOf({
        signal: { kind: 'plan-ending', about: 'assignment', evidence: { ends_on: '2026-11-29' } },
      }),
    ).toEqual([
      {
        about: 'the plan ends',
        figures: {
          ends_on: date('2026-11-29'),
          sessions_left: count(6, 'sessions'),
          weeks_done: count(9, 'weeks'),
        },
      },
    ])
    const training = (kind: string, evidence: object) =>
      evidenceOf({ signal: { kind, about: 'training', evidence } })?.[0]?.figures
    expect(training('progress', { weeks_kept: 4 })).toEqual({ weeks: count(4, 'weeks') })
    expect(training('performance-drop', { abandoned_in_a_row: 2 })).toEqual({
      unfinished: count(2, 'sessions'),
    })
  })

  test('T-CPR-UNIT-37 what a tool reads takes the same shape, and «not available» is null', () => {
    const context = stalled()
    expect(rowsOf('read_adherence', { outcome: 'not_available' }, context)).toBeNull()
    expect(rowsOf('read_adherence', { outcome: 'found', weeks: context.weeks }, context)).toEqual(
      materialFrom(context)?.recent ?? [],
    )
    const session = {
      trained_on: '2026-11-20',
      sets: 4,
      best_load_kg: 80,
      best_reps: 7,
      top_rpe: null,
    }
    expect(
      rowsOf('read_exercise_history', { outcome: 'found', weeks: 4, sessions: [session] }, context),
    ).toEqual([
      {
        about: 'best set of one session',
        figures: {
          day: date('2026-11-20'),
          load: load(80, 'kg'),
          repetitions: count(7, 'reps'),
          effort: null,
        },
      },
    ])
    expect(() => rowsOf('read_adherence', { outcome: 'found' }, context)).toThrow()
  })
})
