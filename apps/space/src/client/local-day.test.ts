import { describe, expect, test } from 'bun:test'

import { localDay, programDayOn } from './local-day'

describe('today as her zone counts it', () => {
  test('T-SPC-UNIT-981 reads the date and the programme’s weekday in the zone, from one instant', () => {
    // Three in the morning in Greenwich is still Wednesday night in Bogotá.
    const instant = new Date('2026-12-31T03:00:00Z')
    expect(localDay(instant, 'America/Bogota')).toEqual({ iso: '2026-12-30', programDay: 3 })
    expect(localDay(instant, 'Europe/Madrid')).toEqual({ iso: '2026-12-31', programDay: 4 })
    // The programme counts from Monday, so Sunday is its seventh day and not its first.
    expect(programDayOn('2027-01-03')).toBe(7)
    expect(programDayOn('2026-12-28')).toBe(1)
  })
})
