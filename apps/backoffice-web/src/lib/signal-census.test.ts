import { describe, expect, test } from 'bun:test'

import {
  censusDay,
  censusHeadline,
  dayStanding,
  figure,
  ruleLabel,
  share,
  thresholdsPhrase,
  type SignalCensus,
  type SignalCensusDay,
} from './signal-census'

const day = (overrides: Partial<SignalCensusDay> = {}): SignalCensusDay => ({
  census_on: '2026-12-22',
  availability: 'available',
  counts: true,
  people_evaluated: 20,
  people_active: 16,
  people_open: 5,
  signals_opened: 4,
  people_unread: 0,
  ...overrides,
})

const census = (
  summary: Partial<SignalCensus['summary']>,
  days: SignalCensusDay[],
): SignalCensus => ({
  generated_at: '2026-12-23T12:00:00.000Z',
  minimum_aggregate: 5,
  days_needed: 14,
  signals_per_person_week_limit: 3,
  people_share_limit: 0.25,
  summary: { days_counted: 0, signals_per_person_week: null, verdict: 'waiting', ...summary },
  rules: [],
  days,
})

describe('what the census lets the team do', () => {
  test('with nobody on Allfit Pro it says so instead of counting days', () => {
    const nobody = day({ counts: false, people_evaluated: 0 })
    expect(censusHeadline(census({}, [nobody])).title).toBe('Todavía no hay nadie con Allfit Pro')
    expect(censusHeadline(census({}, [])).title).toBe('Todavía no hay nadie con Allfit Pro')
  })

  test('a small group is people, so it never reads as nobody', () => {
    const small = day({ counts: false, availability: 'below_threshold', people_evaluated: null })
    expect(censusHeadline(census({}, [small])).title).toBe('Faltan 14 días por medir')
  })

  test('counts what is missing, one day in the singular', () => {
    expect(censusHeadline(census({ days_counted: 13 }, [day()])).title).toBe(
      'Falta 1 día por medir',
    )
  })

  test('tells the two answers apart', () => {
    const met = censusHeadline(census({ days_counted: 14, verdict: 'met' }, [day()]))
    const exceeded = censusHeadline(census({ days_counted: 14, verdict: 'exceeded' }, [day()]))
    expect([met.variant, exceeded.variant]).toEqual(['success', 'warning'])
  })
})

describe('a figure', () => {
  test('that is not there is a dash and never a zero', () => {
    expect([figure(null), figure(0), figure(1.4)]).toEqual(['—', '0', '1,4'])
    expect([share(null), share(0), share(0.225)]).toEqual(['—', '0\u00a0%', '22,5\u00a0%'])
  })

  test('is dated by its own day, whatever the time zone of the reader', () => {
    expect(censusDay('2026-12-22')).toBe('22 dic 2026')
  })
})

describe('why a day does not count', () => {
  test('is one of three reasons', () => {
    expect(dayStanding(day())).toBe('Cuenta')
    expect(dayStanding(day({ counts: false }))).toBe('Umbrales anteriores')
    expect(dayStanding(day({ counts: false, people_evaluated: 0 }))).toBe('Nadie con Pro')
    expect(
      dayStanding(day({ counts: false, availability: 'below_threshold', people_evaluated: null })),
    ).toBe('Grupo muy pequeño')
  })
})

describe('a rule', () => {
  test('is said with its own numbers', () => {
    expect(ruleLabel('missed-sessions')).toBe('Sesiones perdidas')
    expect(
      thresholdsPhrase('missed-sessions', {
        sessions_in_a_row: 2,
        idle_days: 9,
        idle_days_most: 28,
      }),
    ).toBe('2 sesiones seguidas sin hacer, o 9 días sin entrenar')
    expect(thresholdsPhrase('performance-drop', { drop: 0.1, abandoned_in_a_row: 2 })).toBe(
      'Baja del 10\u00a0% en un ejercicio principal, o 2 sesiones seguidas a medias',
    )
  })

  test('that arrives without a number says nothing rather than half a sentence', () => {
    expect(thresholdsPhrase('plan-ending', {})).toBeNull()
  })
})
