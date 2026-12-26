import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import type { HistoryItem } from './history'
import { dayAhead, doneDetail, homeDay, homeWeek, type HomeDayInput } from './home-day'
import { cardsFor, type WeekPlan, type WeekRoutine } from './week-plan'

/** Wednesday 30 December 2026: the third day of its week. */
const TODAY = '2026-12-30'
const WEDNESDAY = 3

function routine(overrides: Partial<WeekRoutine> = {}): WeekRoutine {
  return {
    planned_session_id: '019e4000-0000-7000-8000-000000000401',
    template_version_id: '019e4000-0000-7000-8000-000000000501',
    title: 'Glúteo A: hip thrust',
    discipline_code: 'strength',
    status: 'scheduled',
    program_day: WEDNESDAY,
    scheduled_at: '2026-12-30T10:00:00Z',
    scheduled_on: '2026-12-30',
    exercise_count: 6,
    set_count: 20,
    done: false,
    open_execution_id: null,
    hold: null,
    last_time: null,
    ...overrides,
  }
}

const NEXT = {
  planned_session_id: '019e4000-0000-7000-8000-000000000402',
  template_version_id: '019e4000-0000-7000-8000-000000000502',
  title: 'Glúteo B: peso muerto rumano',
  scheduled_on: '2027-01-01',
}

function plan(sessions: WeekRoutine[], next: WeekPlan['next_session'] = NEXT): WeekPlan {
  return {
    assignment_id: '019e4000-0000-7000-8000-000000000301',
    program_version_id: '019e4000-0000-7000-8000-000000000201',
    program_title: 'Glúteo y pierna',
    program_week: 1,
    week_starts_on: '2026-12-28',
    sessions,
    next_session: next,
  }
}

function trained(overrides: Partial<HistoryItem> = {}): HistoryItem {
  return {
    executed_session_id: '019e4000-0000-7000-8000-000000000601',
    status: 'completed',
    started_at: '2026-12-30T15:00:00Z',
    trained_on: TODAY,
    title: 'Glúteo A: hip thrust',
    is_free: false,
    discipline_code: 'strength',
    duration_seconds: 3420,
    work_sets: 20,
    total_volume_kg: 6700,
    record_count: 2,
    thumbnail_url: null,
    source: null,
    ...overrides,
  }
}

function day(overrides: Partial<HomeDayInput> & { sessions?: WeekRoutine[] } = {}) {
  const { sessions, ...rest } = overrides
  const week = 'plan' in rest ? rest.plan : plan(sessions ?? [])
  return homeDay({
    programme: 'assigned',
    plan: week,
    cards: cardsFor(week, WEDNESDAY),
    today: WEDNESDAY,
    todayIso: TODAY,
    startsOn: '2026-12-01',
    trained: [],
    ...rest,
  })
}

describe('what Inicio says about today', () => {
  test('T-SPC-UNIT-954 waits while nobody has answered, and offers the catalogue without a programme', () => {
    expect(day({ programme: 'unknown' }).kind).toBe('loading')
    expect(day({ programme: 'none' }).kind).toBe('none')
    expect(day({ plan: undefined }).kind).toBe('loading')
  })

  test('T-SPC-UNIT-955 a session planned for today and not done is the session to do', () => {
    expect(day({ sessions: [routine()] }).kind).toBe('session')
    // Something else trained today does not close the one the plan asks for.
    expect(
      day({ sessions: [routine()], trained: [trained({ is_free: true, title: null })] }).kind,
    ).toBe('session')
  })

  test('T-SPC-UNIT-956 an attempt left open leads, whatever its day', () => {
    const open = routine({
      program_day: 1,
      open_execution_id: '019e4000-0000-7000-8000-00000000a001',
    })
    expect(day({ sessions: [open] }).kind).toBe('session')
  })

  test('T-SPC-UNIT-957 with today done it says how it went and what comes next', () => {
    const answer = day({ sessions: [routine({ done: true })], trained: [trained()] })
    expect(answer).toEqual({ kind: 'done', trained: trained(), next: NEXT })
  })

  test('T-SPC-UNIT-958 the session it reports is today’s latest trained here, never an imported one', () => {
    const imported = trained({ executed_session_id: 'imported', source: 'hevy_csv' })
    const older = trained({ executed_session_id: 'yesterday', trained_on: '2026-12-29' })
    const answer = day({ trained: [imported, trained(), older] })
    expect(answer.kind === 'done' ? answer.trained.executed_session_id : null).toBe(
      '019e4000-0000-7000-8000-000000000601',
    )
    expect(day({ trained: [imported, older] }).kind).toBe('rest')
  })

  test('T-SPC-UNIT-959 a day the plan asks for nothing is a rest day that names what follows', () => {
    // Monday's session was left behind: it keeps its place in Entrenamiento and is not suggested again.
    const monday = routine({ program_day: 1 })
    const friday = routine({ program_day: 5 })
    expect(day({ sessions: [monday, friday] })).toEqual({ kind: 'rest', next: NEXT })
    expect(day({ sessions: [routine({ program_day: 1, done: true })], plan: undefined }).kind).toBe(
      'loading',
    )
  })

  test('T-SPC-UNIT-960 a programme that has not started says when it starts and with what', () => {
    const upcoming = plan([], { ...NEXT, scheduled_on: '2027-01-04' })
    expect(day({ plan: upcoming, startsOn: '2027-01-04' })).toEqual({
      kind: 'upcoming',
      startsOn: '2027-01-04',
      next: { ...NEXT, scheduled_on: '2027-01-04' },
    })
    // The day it starts is a day of the programme, not a day before it.
    expect(day({ plan: upcoming, startsOn: TODAY }).kind).toBe('rest')
  })

  test('T-SPC-UNIT-961 a week with nothing in it and nothing ahead is a free week', () => {
    expect(day({ plan: plan([], null) }).kind).toBe('free')
    // The week had its sessions and the programme is over: a rest day with nothing to name.
    expect(day({ plan: plan([routine({ program_day: 1, done: true })], null) })).toEqual({
      kind: 'rest',
      next: null,
    })
  })

  test('T-SPC-UNIT-962 a server one release behind names nothing next and breaks nothing', () => {
    const { next_session: _absent, ...old } = plan([routine({ program_day: 5 })])
    expect(day({ plan: old as WeekPlan })).toEqual({ kind: 'rest', next: null })
  })

  test('T-SPC-UNIT-963 today done with the history still on its way waits, and falls back to the week', () => {
    const done = [routine({ done: true })]
    expect(day({ sessions: done, trained: undefined }).kind).toBe('loading')
    // The history answered and does not hold it: the card of the week still does.
    expect(day({ sessions: done, trained: [] }).kind).toBe('session')
  })
})

describe('the week as Inicio draws it', () => {
  test('T-SPC-UNIT-964 lights the days she trained, not the days of the sessions she closed', () => {
    // Monday's session was done on Tuesday: the bar that lights is Tuesday's.
    const cards = cardsFor(
      plan([routine({ program_day: 1, done: true }), routine({ program_day: 5 })]),
      WEDNESDAY,
    )
    const week = homeWeek(cards, [trained({ trained_on: '2026-12-29' })], TODAY, WEDNESDAY)
    expect(week.sessions).toBe(1)
    expect(week.days.map((one) => one.trained)).toEqual([
      false,
      true,
      false,
      false,
      false,
      false,
      false,
    ])
    expect(week.days.map((one) => one.planned)).toEqual([
      true,
      false,
      false,
      false,
      true,
      false,
      false,
    ])
    expect(week.days.map((one) => one.today)).toEqual([
      false,
      false,
      true,
      false,
      false,
      false,
      false,
    ])
  })

  test('T-SPC-UNIT-965 counts this week only, and every session of a day once per session', () => {
    const week = homeWeek(
      [],
      [
        trained({ executed_session_id: 'a', trained_on: '2026-12-28' }),
        trained({ executed_session_id: 'b', trained_on: '2026-12-28' }),
        trained({ executed_session_id: 'c', trained_on: '2026-12-27' }),
      ],
      TODAY,
      WEDNESDAY,
    )
    expect(week.sessions).toBe(2)
    expect(week.days.filter((one) => one.trained).map((one) => one.day)).toEqual([1])
  })

  test('T-SPC-UNIT-966 until the history answers, a closed session lights its own day', () => {
    const cards = cardsFor(plan([routine({ program_day: 1, done: true })]), WEDNESDAY)
    const week = homeWeek(cards, undefined, TODAY, WEDNESDAY)
    expect(week.sessions).toBe(1)
    expect(week.days[0]?.trained).toBe(true)
  })
})

describe('the day something falls on', () => {
  const es = textFor('es').training.today
  const en = textFor('en').training.today

  test('T-SPC-UNIT-967 says the weekday and the day, and the month once the week is not enough', () => {
    // Inside the coming week the weekday already says which day; past it, it does not.
    expect(dayAhead('2027-01-01', TODAY, es)).toBe('viernes 1')
    expect(dayAhead('2027-01-18', TODAY, es)).toBe('lunes 18 de enero')
    expect(dayAhead('2027-01-01', TODAY, en)).toBe('Friday 1')
    expect(dayAhead('2027-01-18', TODAY, en)).toBe('Monday, January 18')
  })
})

describe('how a finished session reads on Inicio', () => {
  test('T-SPC-UNIT-973 says its minutes, its sets and what was lifted, and only what there is', () => {
    const words = textFor('es').session
    expect(doneDetail(trained(), 'es', 'kg', words)).toBe('57 min · 20 series · 6.700 kg')
    expect(
      doneDetail(
        trained({ duration_seconds: 20, work_sets: 0, total_volume_kg: null }),
        'es',
        'kg',
        words,
      ),
    ).toBe('1 min')
  })
})
