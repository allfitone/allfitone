import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import type { HistoryItem } from './history'
import { dayAhead, doneDetail, homeDay, homeWeek, showsWeek, type HomeDayInput } from './home-day'
import { cardsFor, type WeekPlan, type WeekRoutine } from './week-plan'

/** Wednesday 30 December 2026: the third day of the week that starts on Monday 28. */
const TODAY = '2026-12-30'
const WEDNESDAY = 3
const MONDAY = '2026-12-28'
const FRIDAY = '2027-01-01'

function routine(overrides: Partial<WeekRoutine> = {}): WeekRoutine {
  return {
    planned_session_id: '019e4000-0000-7000-8000-000000000401',
    template_version_id: '019e4000-0000-7000-8000-000000000501',
    title: 'Glúteo A: hip thrust',
    discipline_code: 'strength',
    status: 'scheduled',
    program_day: WEDNESDAY,
    scheduled_at: '2026-12-30T05:00:00Z',
    scheduled_on: TODAY,
    exercise_count: 6,
    set_count: 20,
    done: false,
    open_execution_id: null,
    hold: null,
    last_time: null,
    ...overrides,
  }
}

/** A session of another day of this week, on the day its programme wrote. */
const monday = (overrides: Partial<WeekRoutine> = {}) =>
  routine({ program_day: 1, scheduled_on: MONDAY, ...overrides })
const friday = (overrides: Partial<WeekRoutine> = {}) =>
  routine({ program_day: 5, scheduled_on: FRIDAY, ...overrides })

/** How the routine's last time reads once it was trained on a day. */
const lastTime = (trainedOn: string) => ({
  trained_on: trainedOn,
  seconds: 3420,
  sets: 20,
  tonnage_kg: 6700,
})

/** Today's session, closed today. */
const closedToday = () => routine({ done: true, last_time: lastTime(TODAY) })

const NEXT = {
  planned_session_id: '019e4000-0000-7000-8000-000000000402',
  template_version_id: '019e4000-0000-7000-8000-000000000502',
  title: 'Glúteo B: peso muerto rumano',
  scheduled_on: FRIDAY,
}

function plan(sessions: WeekRoutine[], next: WeekPlan['next_session'] = NEXT): WeekPlan {
  return {
    assignment_id: '019e4000-0000-7000-8000-000000000301',
    program_version_id: '019e4000-0000-7000-8000-000000000201',
    program_title: 'Glúteo y pierna',
    program_week: 1,
    week_starts_on: MONDAY,
    finished: false,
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

/** A session off the plan, trained today after everything else. */
const free = () =>
  trained({
    executed_session_id: '019e4000-0000-7000-8000-000000000602',
    started_at: '2026-12-30T22:00:00Z',
    title: null,
    is_free: true,
    duration_seconds: 900,
    work_sets: 4,
    record_count: 0,
  })

function day(overrides: Partial<HomeDayInput> & { sessions?: WeekRoutine[] } = {}) {
  const { sessions, ...rest } = overrides
  const week = 'plan' in rest ? rest.plan : plan(sessions ?? [])
  return homeDay({
    programme: 'assigned',
    plan: week,
    cards: cardsFor(week, WEDNESDAY),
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
    expect(day({ sessions: [routine()], trained: [free()] }).kind).toBe('session')
    // Nor does it wait for the history: there is something to start whatever it says.
    expect(day({ sessions: [routine()], trained: undefined }).kind).toBe('session')
  })

  test('T-SPC-UNIT-956 an attempt left open leads, whatever its day', () => {
    const open = monday({ open_execution_id: '019e4000-0000-7000-8000-00000000a001' })
    expect(day({ sessions: [open] }).kind).toBe('session')
    expect(day({ sessions: [open], trained: undefined }).kind).toBe('session')
  })

  test('T-SPC-UNIT-957 with today done it says how it went, on which card, and what comes next', () => {
    const answer = day({ sessions: [closedToday()], trained: [trained()] })
    expect(answer).toEqual({
      kind: 'done',
      trained: trained(),
      card: '019e4000-0000-7000-8000-000000000401',
      next: NEXT,
    })
  })

  test('T-SPC-UNIT-958 without a card of the week, it reports today’s latest trained here, never an imported one', () => {
    const imported = trained({ executed_session_id: 'imported', source: 'hevy_csv' })
    const older = trained({ executed_session_id: 'yesterday', trained_on: '2026-12-29' })
    expect(day({ trained: [imported, free(), trained(), older] })).toEqual({
      kind: 'done',
      trained: free(),
      card: null,
      next: NEXT,
    })
    expect(day({ trained: [imported, older] }).kind).toBe('rest')
  })

  test('T-SPC-UNIT-959 a day the plan asks for nothing is a rest day that names what follows', () => {
    // Monday's session was left behind: it keeps its place in Entrenamiento and is not suggested again.
    expect(day({ sessions: [monday(), friday()] })).toEqual({ kind: 'rest', next: NEXT })
    expect(day({ sessions: [monday({ done: true })], plan: undefined }).kind).toBe('loading')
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
    // The last week is still open: a rest day with nothing to name.
    expect(day({ plan: plan([monday({ done: true })], null) })).toEqual({
      kind: 'rest',
      next: null,
    })
  })

  test('T-SPC-UNIT-1070 a programme that is over is not a free week, and what she trained today comes first', () => {
    const over = { ...plan([], null), finished: true }
    expect(day({ plan: over })).toEqual({ kind: 'finished' })
    // Finished on Monday of this same week: the week keeps its cards and is over just the same.
    const thisWeek = { ...plan([monday({ done: true })], null), finished: true }
    expect(day({ plan: thisWeek })).toEqual({ kind: 'finished' })
    // The day she closes the last one, Inicio reports that session.
    const last = { ...plan([closedToday()], null), finished: true }
    expect(day({ plan: last, trained: [trained()] }).kind).toBe('done')
    expect(day({ plan: over, trained: undefined }).kind).toBe('loading')
  })

  test('T-SPC-UNIT-962 a server one release behind names nothing next and breaks nothing', () => {
    const { next_session: _absent, ...old } = plan([friday()])
    expect(day({ plan: old as WeekPlan })).toEqual({ kind: 'rest', next: null })
    // Nor does it say that a programme is over: the week reads as a free one, as it did.
    const { finished: _unsaid, ...older } = plan([], null)
    expect(day({ plan: older as WeekPlan }).kind).toBe('free')
  })

  test('T-SPC-UNIT-963 today done with the history still on its way waits, and falls back to the week', () => {
    expect(day({ sessions: [closedToday()], trained: undefined }).kind).toBe('loading')
    // The history answered and does not hold it: the card of the week still does.
    expect(day({ sessions: [closedToday()], trained: [] }).kind).toBe('session')
  })

  test('T-SPC-UNIT-982 today’s session is the one the week put today, whatever day the programme wrote', () => {
    // Taken on a Wednesday: the first week moved Monday's session to the day it started.
    const moved = monday({ scheduled_on: TODAY })
    expect(day({ sessions: [moved, friday()] }).kind).toBe('session')
    // And one her coach moved to Friday is not today's, though the programme wrote Wednesday.
    expect(day({ sessions: [routine({ scheduled_on: FRIDAY })] })).toEqual({
      kind: 'rest',
      next: NEXT,
    })
  })

  test('T-SPC-UNIT-983 before the programme starts nothing is today’s, even with its week on the calendar', () => {
    // Assigned on Wednesday to start on Friday: the week's sessions wait on the start day.
    const waiting = [monday({ scheduled_on: FRIDAY }), friday()]
    expect(day({ sessions: waiting, startsOn: FRIDAY })).toEqual({
      kind: 'upcoming',
      startsOn: FRIDAY,
      next: NEXT,
    })
    // A programme without an end plants each session on its own day, the start aside.
    expect(day({ sessions: [routine(), friday()], startsOn: FRIDAY }).kind).toBe('upcoming')
  })

  test('T-SPC-UNIT-984 the card done today reports its own session, not one trained after it', () => {
    const answer = day({ sessions: [closedToday()], trained: [free(), trained()] })
    expect(answer.kind === 'done' ? answer.trained.executed_session_id : null).toBe(
      '019e4000-0000-7000-8000-000000000601',
    )
    expect(answer.kind === 'done' ? answer.card : null).toBe('019e4000-0000-7000-8000-000000000401')
  })

  test('T-SPC-UNIT-985 a session of today that closes no card of the week stands on its own', () => {
    // Today's session was closed on Monday; what she trained today is something else.
    const early = routine({ done: true, last_time: lastTime(MONDAY) })
    expect(day({ sessions: [early], trained: [free()] })).toEqual({
      kind: 'done',
      trained: free(),
      card: null,
      next: NEXT,
    })
    // Nothing trained today: the week still shows that card as done.
    expect(day({ sessions: [early], trained: [] }).kind).toBe('session')
    expect(day({ sessions: [early], trained: undefined }).kind).toBe('loading')
  })

  test('T-SPC-UNIT-986 a day that asks for nothing waits for the history before it says so', () => {
    // A free session of today would make it a day done, and a rest card first is a wrong card.
    expect(day({ sessions: [monday(), friday()], trained: undefined }).kind).toBe('loading')
    expect(day({ plan: plan([], null), trained: undefined }).kind).toBe('loading')
    expect(day({ plan: plan([]), startsOn: '2027-01-04', trained: undefined }).kind).toBe('loading')
  })
})

describe('the week as Inicio draws it', () => {
  test('T-SPC-UNIT-964 lights the days she trained, not the days of the sessions she closed', () => {
    // Monday's session was done on Tuesday: the bar that lights is Tuesday's.
    const cards = cardsFor(plan([monday({ done: true }), friday()]), WEDNESDAY)
    const week = homeWeek(cards, [trained({ trained_on: '2026-12-29' })], TODAY)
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
    )
    expect(week.sessions).toBe(2)
    expect(week.days.filter((one) => one.trained).map((one) => one.day)).toEqual([1])
  })

  test('T-SPC-UNIT-966 until the history answers, a closed session lights its own day', () => {
    const cards = cardsFor(plan([monday({ done: true })]), WEDNESDAY)
    const week = homeWeek(cards, undefined, TODAY)
    expect(week.sessions).toBe(1)
    expect(week.days[0]?.trained).toBe(true)
  })

  test('T-SPC-UNIT-987 outlines the day the week put each session, not the day the programme wrote', () => {
    // Monday's session waits on Wednesday, the day the programme started.
    const cards = cardsFor(plan([monday({ scheduled_on: TODAY }), friday()]), WEDNESDAY)
    const week = homeWeek(cards, [], TODAY)
    expect(week.days.filter((one) => one.planned).map((one) => one.day)).toEqual([3, 5])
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

describe('when Entrenamiento shows the cards of the week', () => {
  const STARTED = '2026-12-01'
  const LATER = '2027-01-04'

  test('T-SPC-UNIT-1054 every day of a programme in course, rest days included', () => {
    const rest = day({ sessions: [monday(), friday()] })

    expect(rest.kind).toBe('rest')
    expect(showsWeek(rest, STARTED, TODAY)).toBe(true)
    expect(
      showsWeek(day({ sessions: [closedToday()], trained: [trained()] }), STARTED, TODAY),
    ).toBe(true)
    expect(showsWeek({ kind: 'loading' }, STARTED, TODAY)).toBe(false)
    expect(showsWeek({ kind: 'none' }, undefined, TODAY)).toBe(false)
  })

  test('T-SPC-UNIT-1055 not before the programme starts, except to go back to an open session', () => {
    // She trained freely today, and the programme starts on Monday: nothing of it is offered.
    const done = day({ sessions: [friday()], startsOn: LATER, trained: [free()] })

    expect(done.kind).toBe('done')
    expect(showsWeek(done, LATER, TODAY)).toBe(false)
    expect(showsWeek({ kind: 'session' }, LATER, TODAY)).toBe(true)
  })
})
