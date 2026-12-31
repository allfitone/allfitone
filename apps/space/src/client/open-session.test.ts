/**
 * Leaving the open session from Inicio (TECH-460).
 *
 * Somebody without a programme has no week, and the server answers `not-found` to it. The
 * discard re-read that week before believing itself, so it was reported as failed after the
 * server had already done it: the sheet stayed up, and so did the bar behind it.
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { Today } from './execution'
import { todayWithout, weekWithout } from './open-session'
import type { WeekPlan, WeekRoutine } from './programs'

const LEFT = '019e4000-0000-7000-8000-000000000501'
const OTHER = '019e4000-0000-7000-8000-000000000502'

const today = (open: string | null, free: string | null): Today => ({
  profile: {
    given_name: 'Ana',
    primary_training_goal: null,
    training_experience: null,
    biological_sex: null,
    focus_areas: [],
  },
  current_assignment: null,
  session: null,
  open_session:
    open === null
      ? null
      : { executed_session_id: open, title: null, started_at: '2026-12-28T13:40:00Z' },
  open_free_session_id: free,
  week: { planned: 0, done: 0, days: [] } as unknown as Today['week'],
})

const routine = (open: string | null) => ({ open_execution_id: open }) as unknown as WeekRoutine
const week = (...open: (string | null)[]) =>
  ({ sessions: open.map(routine) }) as unknown as WeekPlan

describe('Inicio once the open session is left', () => {
  test('T-SPC-UNIT-1034 the bar goes with the session, and nothing has to be read again', () => {
    const left = todayWithout(today(LEFT, LEFT), LEFT)

    expect(left.open_session).toBeNull()
    expect(left.open_free_session_id).toBeNull()
  })

  test('T-SPC-UNIT-1035 another session left open is not touched', () => {
    const held = today(OTHER, OTHER)

    expect(todayWithout(held, LEFT)).toEqual(held)
  })

  test('T-SPC-UNIT-1036 its card in the week can be started again, and only its own', () => {
    const left = weekWithout(week(LEFT, OTHER, null), LEFT)

    expect(left.sessions.map((one) => one.open_execution_id)).toEqual([null, OTHER, null])
  })

  test('T-SPC-UNIT-1037 the discard waits for no read that can refuse it', () => {
    // The bar of the open session owns the discard; it lives in Entrenamiento (TECH-455).
    const bar = readFileSync(join(import.meta.dir, '../components/in-progress-bar.tsx'), 'utf8')
    const from = bar.indexOf('const discard = ')
    const body = bar.slice(from, bar.indexOf('const keepTraining = ', from))

    expect(from).toBeGreaterThan(-1)
    expect(body).toContain('training.abandon(')
    expect(body).not.toMatch(/readWeekPlan|readToday/)
  })
})
