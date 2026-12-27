import { describe, expect, test } from 'bun:test'

import { SuggestionError, type Candidate, type RefusalReason } from './port.js'
import { A_MEAL_CARRIES_G, portionsFor, worthAnswering } from './portions.js'

const chicken: Candidate = {
  ref: 'f1',
  foodId: 'chicken',
  productId: null,
  usualGrams: 150,
  proteinPer100g: 31,
  energyPer100g: 165,
}
const rice: Candidate = {
  ref: 'f2',
  foodId: 'rice',
  productId: null,
  usualGrams: 200,
  proteinPer100g: 2.7,
  energyPer100g: 130,
}
const yogurt: Candidate = {
  ref: 'f4',
  foodId: null,
  productId: 'yogurt',
  usualGrams: 100,
  proteinPer100g: 10,
  energyPer100g: 60,
}

const beans: Candidate = {
  ref: 'f5',
  foodId: 'beans',
  productId: null,
  usualGrams: 100,
  proteinPer100g: 9,
  energyPer100g: 127,
}
const avocado: Candidate = {
  ref: 'f6',
  foodId: 'avocado',
  productId: null,
  usualGrams: 120,
  proteinPer100g: 2,
  energyPer100g: 160,
}
const oats: Candidate = {
  ref: 'f7',
  foodId: 'oats',
  productId: null,
  usualGrams: 60,
  proteinPer100g: 13,
  energyPer100g: 389,
}

const grams = (
  picked: readonly Candidate[],
  proteinG: number,
  energyKcal: number | null,
): number[] => portionsFor(picked, { proteinG, energyKcal }).map((item) => item.grams)

function refusalOf(work: () => unknown): RefusalReason | null {
  try {
    work()
  } catch (cause) {
    if (cause instanceof SuggestionError) return cause.reason
    throw cause
  }
  throw new Error('it did not refuse')
}

describe('how much of each food', () => {
  test('T-MSG-UNIT-23: her usual plate when it brings what her day asks for', () => {
    // 150 g of chicken and 200 g of rice carry 51.9 g: the nearest to the 52 she lacks.
    expect(portionsFor([chicken, rice], { proteinG: 52, energyKcal: null })).toEqual([
      { foodId: 'chicken', productId: null, grams: 150 },
      { foodId: 'rice', productId: null, grams: 200 },
    ])
  })

  test('T-MSG-UNIT-24: a smaller plate when she lacks less, every food alike', () => {
    expect(grams([chicken, rice], 26, null)).toEqual([75, 100])
  })

  test('T-MSG-UNIT-25: a larger one when she lacks more, and never past what one meal carries', () => {
    // A quarter more chicken carries 64.3 g with the rice and 1 carries 51.9: sixty is nearer the first.
    expect(A_MEAL_CARRIES_G).toBe(60)
    expect(grams([chicken, rice], 117, null)).toEqual([190, 200])
    expect(grams([chicken, rice], 400, null)).toEqual([190, 200])
  })

  test('T-MSG-UNIT-26: it never passes the energy her day has room for', () => {
    // The usual plate is 507.5 kcal; with room for 400 only three quarters of it fits.
    expect(grams([chicken, rice], 117, 400)).toEqual([115, 150])
    expect(grams([chicken, rice], 117, 507.5)).toEqual([150, 200])
  })

  test('T-MSG-UNIT-27: when even half the plate passes it, there is no meal', () => {
    expect(refusalOf(() => grams([chicken, rice], 117, 200))).toBe('over-energy')
  })

  test('T-MSG-UNIT-28: a plate that brings almost no protein is not an answer to her', () => {
    // Twice the rice is 10.8 g, and a day that lacks 117 asks a meal for fifteen at least.
    expect(worthAnswering(117)).toBe(15)
    expect(refusalOf(() => grams([rice], 117, null))).toBe('too-little-protein')
    // A day that lacks twelve asks for less, and a yogurt answers it.
    expect(worthAnswering(12)).toBeCloseTo(4.8)
    expect(grams([yogurt], 12, null)).toEqual([125])
  })

  test('T-MSG-UNIT-29: grams a person can weigh: multiples of five, and never none', () => {
    const pinch: Candidate = { ...yogurt, usualGrams: 4, proteinPer100g: 80, energyPer100g: 400 }
    for (const item of portionsFor([chicken, rice, pinch], { proteinG: 40, energyKcal: null })) {
      expect(item.grams % 5).toBe(0)
      expect(item.grams).toBeGreaterThanOrEqual(5)
    }
  })

  test('T-MSG-UNIT-30: between two sizes as near, the smaller', () => {
    const even: Candidate = {
      ref: 'f1',
      foodId: 'even',
      productId: null,
      usualGrams: 100,
      proteinPer100g: 20,
      energyPer100g: 100,
    }
    // Three quarters carry 15 g and the whole 20: seventeen and a half is as far from both.
    expect(grams([even], 17.5, null)).toEqual([75])
  })

  test('T-MSG-UNIT-40: only what brings the protein grows past what she usually has', () => {
    // Twice her beans and her usual avocado: twice both was 240 g of avocado in a snack.
    expect(grams([beans, avocado], 78, null)).toEqual([200, 120])
    expect(grams([avocado, beans], 78, null)).toEqual([120, 200])
  })

  test('T-MSG-UNIT-41: with nothing rich in protein, the one that carries the most grows', () => {
    // Twice the oats carry 16 g; the avocado stays, though it has some protein too.
    expect(grams([oats, avocado], 78, null)).toEqual([120, 120])
  })
})
