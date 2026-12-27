import { describe, expect, test } from 'bun:test'

import { calendarDayOf, dateOfCalendarDay, formatCalendarDay, writtenDay } from './calendar-day'

/*
 * The test this function never had, written when it moved out of the
 * relationship screen. The bug it exists to prevent is off by exactly one day
 * and only west of Greenwich, so it reads as a correct screen to anybody
 * testing in Europe.
 */
describe('a day in the gym calendar', () => {
  test('is shown as that day, not the one before', () => {
    expect(formatCalendarDay('2026-03-12')).toContain('12')
  })

  test('the first of a month keeps its month', () => {
    // `new Date('2026-03-01')` is 7pm on February 28th in Bogotá, so this is
    // where the bug used to move both the day and the month.
    const formatted = formatCalendarDay('2026-03-01')
    expect(formatted).toContain('1')
    expect(formatted).not.toContain('feb')
  })

  test('the first of January keeps its year', () => {
    expect(formatCalendarDay('2026-01-01')).toContain('2026')
  })

  test('something that is not a day is handed back untouched', () => {
    expect(formatCalendarDay('')).toBe('')
    expect(formatCalendarDay('pronto')).toBe('pronto')
  })
})

describe('a day between the form and the calendar', () => {
  test('comes back as the day it was', () => {
    for (const day of ['2026-01-01', '2026-03-01', '2026-12-31', '2028-02-29']) {
      const date = dateOfCalendarDay(day)
      expect(date && calendarDayOf(date)).toBe(day)
    }
  })

  test('is still that day late in the evening', () => {
    // 11:30 p.m. in Bogotá is already tomorrow in UTC.
    expect(calendarDayOf(new Date(2026, 6, 20, 23, 30))).toBe('2026-07-20')
  })

  test('is nothing when the text names no day', () => {
    for (const text of ['', 'pronto', '2026-02-31', '2026-13-01', '20/07/2026']) {
      expect(dateOfCalendarDay(text)).toBeUndefined()
    }
  })

  test('is written the way the field is typed', () => {
    expect(writtenDay('2026-07-09')).toBe('09/07/2026')
  })
})
