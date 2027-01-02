/**
 * The training line of Inicio (TECH-455).
 *
 * Inicio is the summary of the whole day, so training is one line of it: what it is, one
 * thing to say about it, and at most one button. These hold which session the line is
 * about, what it opens and when it may start something.
 */
import { describe, expect, test } from 'bun:test'

import type { HistoryItem } from './history'
import type { HomeDay } from './home-day'
import { homeLine, openCaption, sessionCount, type HomeLineInput } from './home-line'
import { cardsFor, type WeekPlan, type WeekRoutine } from './week-plan'

/** Wednesday 30 December 2026: the third day of the week that starts on Monday 28. */
const TODAY = '2026-12-30'
const WEDNESDAY = 3
const FRIDAY = '2027-01-01'
const OPEN = '019e4000-0000-7000-8000-000000000501'

function routine(overrides: Partial<WeekRoutine> = {}): WeekRoutine {
  return {
    planned_session_id: '019e4000-0000-7000-8000-000000000401',
    template_version_id: '019e4000-0000-7000-8000-000000000511',
    title: 'Pierna completa: sentadilla y prensa',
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

const monday = (overrides: Partial<WeekRoutine> = {}) =>
  routine({
    planned_session_id: '019e4000-0000-7000-8000-000000000400',
    title: 'Glúteo A: hip thrust',
    program_day: 1,
    scheduled_on: '2026-12-28',
    ...overrides,
  })

const cards = (...sessions: WeekRoutine[]) =>
  cardsFor({ sessions } as unknown as WeekPlan, WEDNESDAY)

const NEXT = {
  planned_session_id: '019e4000-0000-7000-8000-000000000402',
  template_version_id: '019e4000-0000-7000-8000-000000000512',
  title: 'Glúteo B: peso muerto rumano',
  scheduled_on: FRIDAY,
}

const trained = (overrides: Partial<HistoryItem> = {}): HistoryItem => ({
  executed_session_id: '019e4000-0000-7000-8000-000000000601',
  status: 'completed',
  started_at: '2026-12-30T15:00:00Z',
  trained_on: TODAY,
  title: 'Pierna completa: sentadilla y prensa',
  is_free: false,
  discipline_code: 'strength',
  duration_seconds: 3420,
  work_sets: 20,
  total_volume_kg: 6700,
  record_count: 2,
  thumbnail_url: 'https://media.test/legs.webp',
  source: null,
  ...overrides,
})

const line = (day: HomeDay, rest: Partial<HomeLineInput> = {}) =>
  homeLine(
    { day, cards: [], open: null, todayIso: TODAY, programTitle: 'Glúteo y pierna', ...rest },
    'es',
  )

describe('the training line of Inicio', () => {
  test('T-SPC-UNIT-1038 today asks for a session: what it holds, and a button that starts it', () => {
    const week = cards(monday(), routine())
    const card = week.find((one) => one.routine.scheduled_on === TODAY)
    if (!card) throw new Error('the week has no session today')

    expect(line({ kind: 'session' }, { cards: week })).toEqual({
      mark: 'routine',
      version: '019e4000-0000-7000-8000-000000000511',
      coverUrl: null,
      title: 'Pierna completa: sentadilla y prensa',
      caption: '6 ejercicios · 20 series',
      tone: 'plain',
      openSince: null,
      opens: { kind: 'training' },
      action: { kind: 'start', card },
    })
  })

  test('T-SPC-UNIT-1039 a session the gym holds says so and offers nothing to press', () => {
    const held = routine({ hold: { state: 'paused', cause: 'subscription_suspension' } })
    const shown = line({ kind: 'session' }, { cards: cards(held) })

    expect(shown?.title).toBe('Pierna completa: sentadilla y prensa')
    expect(shown?.caption).toBe('En pausa')
    expect(shown?.action).toBeNull()
    expect(shown?.opens).toEqual({ kind: 'training' })
  })

  test('T-SPC-UNIT-1040 a session left open comes before anything else, with or without a programme', () => {
    const open = {
      executed_session_id: OPEN,
      title: 'Pierna completa: sentadilla y prensa',
      started_at: '2026-12-30T14:00:00Z',
    }
    const week = cards(monday(), routine({ open_execution_id: OPEN }))

    expect(line({ kind: 'session' }, { cards: week, open })).toEqual({
      mark: 'routine',
      version: '019e4000-0000-7000-8000-000000000511',
      coverUrl: null,
      title: 'Pierna completa: sentadilla y prensa',
      caption: null,
      tone: 'live',
      openSince: '2026-12-30T14:00:00Z',
      opens: { kind: 'training' },
      action: { kind: 'resume', executionId: OPEN },
    })
    expect(line({ kind: 'none' }, { open: { ...open, title: null } })).toMatchObject({
      mark: 'free',
      title: 'Entrenamiento libre',
      action: { kind: 'resume', executionId: OPEN },
    })
    // Known before the week is: the way back does not wait for it.
    expect(line({ kind: 'loading' }, { open })?.action).toEqual({
      kind: 'resume',
      executionId: OPEN,
    })
  })

  test('T-SPC-UNIT-1041 an attempt only the week knows about is still the way back to it', () => {
    const week = cards(routine({ open_execution_id: OPEN }))

    expect(line({ kind: 'session' }, { cards: week })).toMatchObject({
      caption: 'En curso',
      tone: 'live',
      openSince: null,
      action: { kind: 'resume', executionId: OPEN },
    })
  })

  test('T-SPC-UNIT-1042 done today it says how long it took and opens its summary', () => {
    const day: HomeDay = { kind: 'done', trained: trained(), card: null, next: NEXT }

    expect(line(day)).toEqual({
      mark: 'routine',
      version: null,
      coverUrl: 'https://media.test/legs.webp',
      title: 'Pierna completa: sentadilla y prensa',
      caption: 'Hecha · 57 min',
      tone: 'done',
      openSince: null,
      opens: { kind: 'summary', executionId: '019e4000-0000-7000-8000-000000000601' },
      action: null,
    })
    const free = trained({ title: null, is_free: true, duration_seconds: 20, thumbnail_url: null })
    expect(line({ ...day, trained: free })).toMatchObject({
      mark: 'free',
      title: 'Entrenamiento libre',
      caption: 'Hecha · 1 min',
    })
  })

  test('T-SPC-UNIT-1043 the picture of a session done is the one of the card it closed', () => {
    const week = cards(routine({ done: true }))
    const day: HomeDay = {
      kind: 'done',
      trained: trained(),
      card: '019e4000-0000-7000-8000-000000000401',
      next: null,
    }

    expect(line(day, { cards: week })?.version).toBe('019e4000-0000-7000-8000-000000000511')
  })

  test('T-SPC-UNIT-1044 closed according to the week alone, it says done and starts nothing', () => {
    const week = cards(monday(), routine({ done: true }))

    expect(line({ kind: 'session' }, { cards: week })).toMatchObject({
      title: 'Pierna completa: sentadilla y prensa',
      caption: 'Hecha',
      tone: 'done',
      opens: { kind: 'training' },
      action: null,
    })
  })

  test('T-SPC-UNIT-1045 a rest day names what follows: tomorrow by its name, later by its day', () => {
    const rest = (scheduled_on: string) =>
      line({ kind: 'rest', next: { ...NEXT, scheduled_on } })?.caption

    expect(line({ kind: 'rest', next: NEXT })).toMatchObject({
      mark: 'rest',
      title: 'Hoy descansas',
      opens: { kind: 'training' },
      action: null,
    })
    expect(rest('2026-12-31')).toBe('Mañana, Glúteo B: peso muerto rumano')
    expect(rest(FRIDAY)).toBe('Viernes 1, Glúteo B: peso muerto rumano')
    expect(line({ kind: 'rest', next: null })?.caption).toBeNull()
  })

  test('T-SPC-UNIT-1046 a programme that has not started says which one and when', () => {
    expect(line({ kind: 'upcoming', startsOn: '2027-01-04', next: NEXT })).toMatchObject({
      mark: 'programme',
      title: 'Glúteo y pierna',
      caption: 'Empieza el lunes 4',
      opens: { kind: 'training' },
      action: null,
    })
  })

  test('T-SPC-UNIT-1047 without a programme it offers to choose one; a free week says it is free', () => {
    expect(line({ kind: 'none' })).toMatchObject({
      mark: 'choose',
      title: 'Elige tu programa',
      caption: 'Los que encajan con lo que nos contaste',
      opens: { kind: 'training' },
      action: null,
    })
    expect(line({ kind: 'free' })).toMatchObject({ mark: 'rest', title: 'Semana libre' })
  })

  test('T-SPC-UNIT-1071 a programme that is over is said by its name, with the way on', () => {
    expect(line({ kind: 'finished' })).toMatchObject({
      mark: 'finished',
      title: 'Terminaste Glúteo y pierna',
      caption: 'Repítelo o elige otro',
      tone: 'plain',
      opens: { kind: 'training' },
      action: null,
    })
  })

  test('T-SPC-UNIT-1048 while the day is on its way there is no line to draw', () => {
    expect(line({ kind: 'loading' })).toBeUndefined()
  })

  test('T-SPC-UNIT-1049 how long a session has been open, in words that stay readable', () => {
    const since = '2026-12-30T14:00:00Z'
    const after = (minutes: number) =>
      openCaption(since, Date.parse(since) + minutes * 60_000, 'es')

    expect(after(0.4)).toBe('En curso · 1 min')
    expect(after(24.9)).toBe('En curso · 24 min')
    expect(after(65)).toBe('En curso · 1 h 5 min')
    expect(after(26 * 60)).toMatch(/^En curso · Desde el /)
  })
})

describe('the count beside the week of training', () => {
  const week = (planned: number, completed: number) => ({
    sessions_planned: planned,
    sessions_completed: completed,
  })

  test('T-SPC-UNIT-1050 against the plan, a plain count without one, and nothing for nobody yet', () => {
    expect(sessionCount(week(3, 1), 1, 'es')).toBe('1 de 3')
    expect(sessionCount(week(3, 0), 0, 'es')).toBe('0 de 3')
    expect(sessionCount(week(0, 0), 2, 'es')).toBe('2 sesiones')
    expect(sessionCount(week(0, 0), 0, 'es')).toBeNull()
  })
})
