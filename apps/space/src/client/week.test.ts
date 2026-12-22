import { describe, expect, it, test } from 'bun:test'

import { trainedLabel, trainedParts, weekFromToday } from './week'

describe('weekFromToday', () => {
  it('starts today and runs six days on', () => {
    // A Saturday, which is the day the approved design shows.
    const week = weekFromToday(new Date(2026, 7, 29))

    expect(week).toHaveLength(7)
    expect(week.map((day) => day.today)).toEqual([true, false, false, false, false, false, false])
  })

  it('rolls over the end of a month', () => {
    const week = weekFromToday(new Date(2026, 7, 30))

    expect(week.map((day) => day.key)).toEqual([
      '2026-8-30',
      '2026-8-31',
      '2026-9-1',
      '2026-9-2',
      '2026-9-3',
      '2026-9-4',
      '2026-9-5',
    ])
  })

  it('rolls over the end of a year', () => {
    const week = weekFromToday(new Date(2026, 11, 30))

    expect(week.at(0)?.key).toBe('2026-12-30')
    expect(week.at(-1)?.key).toBe('2027-1-5')
  })

  it('gives every day a distinct key', () => {
    const keys = new Set(weekFromToday(new Date(2026, 7, 29)).map((day) => day.key))

    expect(keys.size).toBe(7)
  })
})

describe('what a history row says', () => {
  test('T-SPC-UNIT-60 reads a week in hours only once it has one', () => {
    expect(trainedLabel(16_200)).toBe('4h 30m')
    expect(trainedLabel(2_700)).toBe('45m')
    expect(trainedLabel(0)).toBe('0m')
  })

  test('T-SPC-UNIT-781 the same time as figure parts, each number with its small unit', () => {
    expect(trainedParts(16_200)).toEqual([
      { value: '4', unit: 'h' },
      { value: '30', unit: 'm' },
    ])
    expect(trainedParts(43_500)).toEqual([
      { value: '12', unit: 'h' },
      { value: '5', unit: 'm' },
    ])
    expect(trainedParts(0)).toEqual([{ value: '0', unit: 'm' }])
  })
})
