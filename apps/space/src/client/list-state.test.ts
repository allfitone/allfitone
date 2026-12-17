/**
 * An empty list is only empty once it has arrived (TECH-395).
 *
 * The screen used to start its routines as `[]`, so a slow or failed read said «No hay
 * rutinas aún» to somebody with routines.
 */

import { describe, expect, test } from 'bun:test'

import { knownEmpty } from './list-state'

describe('knownEmpty', () => {
  test('T-SPC-UNIT-794 a list still on its way is not empty', () => {
    expect(knownEmpty(undefined, false)).toBe(false)
  })

  test('T-SPC-UNIT-795 a list whose read failed is not empty, whatever it held before', () => {
    expect(knownEmpty(undefined, true)).toBe(false)
    expect(knownEmpty([], true)).toBe(false)
  })

  test('T-SPC-UNIT-796 only a list that arrived with nothing in it is empty', () => {
    expect(knownEmpty([], false)).toBe(true)
    expect(knownEmpty(['routine'], false)).toBe(false)
  })
})
