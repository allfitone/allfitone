import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import type { BodyRecord } from './body'
import { trendLine, weightSummary } from './progress-tab'

const es = textFor('es')
const en = textFor('en')

let next = 0
const weight = (value: number, measured_on: string): BodyRecord => {
  next += 1
  return {
    id: `019f0000-0000-7000-8000-${String(next).padStart(12, '0')}`,
    metric_code: 'body_weight',
    value,
    unit_code: 'kg',
    original_value: null,
    original_unit_code: null,
    measured_on,
    has_media: false,
    recorded_at: `${measured_on}T12:00:00.000Z`,
  }
}

describe('the weight on Progreso', () => {
  const today = '2027-01-09'

  test('T-SPC-UNIT-976 the latest weight, how much it moved and since when', () => {
    const records = [
      weight(79.6, '2026-12-12'),
      weight(79.0, '2026-12-26'),
      weight(78.4, '2027-01-08'),
    ]
    expect(weightSummary(records, today, 'kg', 'es', es)).toEqual({
      figure: '78,4',
      line: '−1,2 kg desde el 12 dic',
      moved: true,
      // Spread over its own 27 days, not over the three months read.
      trend: [
        { at: 0, value: 79.6 },
        { at: 14 / 27, value: 79.0 },
        { at: 1, value: 78.4 },
      ],
    })
    expect(weightSummary(records, today, 'lb', 'en', en)).toMatchObject({
      figure: '172.8',
      line: '−2.6 lb since Dec 12',
    })
  })

  test('T-SPC-UNIT-977 one weight says when it was recorded, and none is nothing', () => {
    expect(weightSummary([weight(78.4, '2027-01-08')], today, 'kg', 'es', es)).toEqual({
      figure: '78,4',
      line: 'Registrado el 8 ene. Con el próximo verás cómo cambia.',
      moved: false,
      trend: [{ at: 1, value: 78.4 }],
    })
    expect(weightSummary([], today, 'kg', 'es', es)).toBeUndefined()
  })

  test('T-SPC-UNIT-978 a weight older than the three months drawn is still the latest', () => {
    const summary = weightSummary([weight(80, '2026-06-01')], today, 'kg', 'es', es)
    expect(summary).toMatchObject({ figure: '80,0', moved: false, trend: [] })
  })
})

describe('the small line beside a figure', () => {
  test('T-SPC-UNIT-979 runs left to right inside its box, the heaviest on top', () => {
    const drawn = trendLine(
      [
        { at: 0, value: 80 },
        { at: 0.5, value: 79 },
        { at: 1, value: 78 },
      ],
      100,
      50,
    )
    expect(drawn).toEqual({ path: 'M6.0 6.0 L50.0 25.0 L94.0 44.0', last: [94, 44] })
  })

  test('T-SPC-UNIT-980 a flat series sits in the middle, and one reading is a point', () => {
    expect(
      trendLine(
        [
          { at: 0, value: 70 },
          { at: 1, value: 70 },
        ],
        100,
        50,
      ),
    ).toEqual({ path: 'M6.0 25.0 L94.0 25.0', last: [94, 25] })
    expect(trendLine([{ at: 1, value: 70 }], 100, 50)).toEqual({ path: '', last: [94, 25] })
    expect(trendLine([], 100, 50)).toEqual({ path: '', last: undefined })
  })
})
