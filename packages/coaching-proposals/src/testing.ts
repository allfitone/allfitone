/** What the tests share: a stall as the database answers it. Not exported from the package. */

import { ContextSchema, type Context } from './context.js'

const ID = '019f7000-0000-7000-8000-000000000001'
export const week = (at: number) => `2026-11-${String(2 + 7 * at).padStart(2, '0')}`
export const top = (at: number, load_kg: number, reps: number) => ({
  week: week(at),
  load_kg,
  reps,
  rpe: 8,
  e1rm_kg: Math.round(load_kg * (1 + reps / 30) * 100) / 100,
})

export const stalled = (change: Record<string, unknown> = {}): Context =>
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

/** One earlier proposal, as the database answers it. */
export const proposed = (change: Record<string, unknown>): Record<string, unknown> => {
  const { entered = null, ...rest } = change
  return {
    reason: null,
    by_professional: true,
    outcome: null,
    changes: [{ kind: 'target_load', from: 80, to: 75, entered, unit: 'kg' }],
    ...rest,
  }
}
