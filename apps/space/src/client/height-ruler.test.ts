/**
 * The height screen opened from «Datos fitness» (TestFlight: the row went to «Cuerpo»,
 * which cannot record height). The figure stands still, the mark sits on its crown, and
 * the ruler slides under the mark; this is the arithmetic of that, with no pixels.
 */

import { describe, expect, test } from 'bun:test'
import { bodyFemaleFront } from 'react-native-body-highlighter/dist/assets/bodyFemaleFront'
import { bodyFront } from 'react-native-body-highlighter/dist/assets/bodyFront'

import { displayIn, SCALES, toCanonical } from './measures-form'
import {
  HEAD_TOP,
  TICK_GAP,
  figureSex,
  headPaths,
  heightDeclaration,
  markOffset,
  offsetFor,
  rulerLayout,
  tickFor,
  valueAt,
} from './height-ruler'

describe('the figure beside the ruler', () => {
  test('T-SPC-UNIT-825 only a declared male body draws the male outline', () => {
    expect(figureSex('male')).toBe('male')
    expect(figureSex('female')).toBe('female')
    expect(figureSex('decline')).toBe('female')
    expect(figureSex(null)).toBe('female')
  })

  test('T-SPC-UNIT-826 the mark sits on the crown of the outline that is drawn', () => {
    // Measured from the library's hair, the highest thing it draws: the outline of the body
    // stops at the ears, and the mark used to cross the figure there.
    expect(HEAD_TOP.female).toBeCloseTo(0.026, 3)
    expect(HEAD_TOP.male).toBeCloseTo(0.0666, 3)
    expect(markOffset('female', 400)).toBeCloseTo(10.4, 1)
    expect(markOffset('male', 400)).toBeCloseTo(26.64, 1)
  })

  test('T-SPC-UNIT-1062 the figure brings a head and its hair, which the outline leaves out', () => {
    for (const sex of ['female', 'male'] as const) {
      const parts = sex === 'male' ? bodyFront : bodyFemaleFront
      for (const slug of ['head', 'hair']) {
        const drawn = parts.find((part) => part.slug === slug)?.path?.common ?? []
        expect(drawn.length).toBeGreaterThan(0)
        expect(headPaths(sex)).toEqual(expect.arrayContaining([...drawn]))
      }
    }
  })
})

describe('the ruler under the mark', () => {
  test('T-SPC-UNIT-827 where the ruler rests and what it reads are the same question', () => {
    for (const value of [130, 170, 174, 215])
      expect(valueAt(offsetFor(value, 'cm'), 'cm')).toBe(value)
    for (const value of [51, 70, 85]) expect(valueAt(offsetFor(value, 'in'), 'in')).toBe(value)
    // Taller is higher up the ruler, so it is reached by scrolling less.
    expect(offsetFor(180, 'cm')).toBeLessThan(offsetFor(170, 'cm'))
    expect(offsetFor(171, 'cm') - offsetFor(172, 'cm')).toBe(TICK_GAP)
  })

  test('T-SPC-UNIT-828 a fling past either end reads the end, never a value off the scale', () => {
    expect(valueAt(-500, 'cm')).toBe(215)
    expect(valueAt(1e6, 'cm')).toBe(130)
    expect(valueAt(offsetFor(174, 'cm') + TICK_GAP * 0.4, 'cm')).toBe(174)
  })

  test('T-SPC-UNIT-829 every ten centimetres and every foot is labelled; fives are longer', () => {
    expect(tickFor(170, 'cm')).toEqual({ kind: 'major', label: '170' })
    expect(tickFor(175, 'cm')).toEqual({ kind: 'mid' })
    expect(tickFor(171, 'cm')).toEqual({ kind: 'minor' })
    expect(tickFor(72, 'in')).toEqual({ kind: 'major', label: '6′ 0″' })
    expect(tickFor(66, 'in')).toEqual({ kind: 'mid' })
    expect(tickFor(67, 'in')).toEqual({ kind: 'minor' })
  })

  test('T-SPC-UNIT-832 at either end the ruler still reaches the edge of its window', () => {
    // TestFlight: at 130 cm the ruler stopped at the mark and left a hole beside the legs.
    for (const unit of ['cm', 'in'] as const) {
      for (const sex of ['female', 'male'] as const) {
        const height = 340
        const mark = markOffset(sex, height)
        const { min, max } = SCALES[unit]
        const layout = rulerLayout(unit, mark, height)
        // Ticks, not empty padding, fill above the tallest and below the shortest.
        expect(layout.paddingTop).toBeGreaterThanOrEqual(0)
        expect(layout.paddingTop).toBeLessThan(TICK_GAP)
        expect(layout.paddingBottom).toBeGreaterThanOrEqual(0)
        expect(layout.paddingBottom).toBeLessThan(TICK_GAP)
        // The tallest still rests under the mark at offset 0, the shortest at its own offset.
        expect(layout.paddingTop + layout.above * TICK_GAP).toBeCloseTo(mark, 6)
        const rows = layout.above + (max - min + 1) + layout.below
        expect(layout.rows).toHaveLength(rows)
        expect(layout.paddingTop + rows * TICK_GAP + layout.paddingBottom).toBeCloseTo(
          offsetFor(min, unit) + height,
          6,
        )
        expect(layout.rows[0]).toEqual({ value: max + layout.above, selectable: false })
        expect(layout.rows[layout.above]).toEqual({ value: max, selectable: true })
        expect(layout.rows[rows - 1]).toEqual({ value: min - layout.below, selectable: false })
      }
    }
  })
})

describe('what is saved', () => {
  test('T-SPC-UNIT-830 the height goes as read, in the unit read, on the day given', () => {
    expect(heightDeclaration(174, 'cm', '2026-12-23')).toEqual({
      metric_code: 'body_height',
      value: 174,
      unit: 'cm',
      measured_on: '2026-12-23',
    })
    expect(heightDeclaration(toCanonical(69, 'in'), 'in', '2026-12-23')).toEqual({
      metric_code: 'body_height',
      value: 69,
      unit: 'in',
      measured_on: '2026-12-23',
    })
  })

  test('T-SPC-UNIT-831 looking in feet and back does not move the height', () => {
    const canonical = 174
    const inches = displayIn(canonical, 'in')
    expect(valueAt(offsetFor(inches, 'in'), 'in')).toBe(inches)
    expect(heightDeclaration(canonical, 'cm', '2026-12-23').value).toBe(174)
  })
})
