import { describe, expect, test } from 'bun:test'

import { CHICKEN, EGG, RICE, YOGURT, day, food, goal } from './day.fixture.js'
import { readDay } from './document.js'
import type { MealRequest } from './port.js'

function asked(read: ReturnType<typeof readDay>): MealRequest {
  if (read.kind !== 'ask') throw new Error(`the day was read as ${read.kind}`)
  return read.request
}

describe('the day a model is shown', () => {
  test('T-MSG-UNIT-01: no goal, or one that only limits, has nothing left', () => {
    const nothing = { kind: 'nothing-left' } as const
    expect(readDay(day({ goal: goal({}) }), 'es')).toEqual(nothing)
    expect(readDay(day({ goal: goal({ fat: [null, 40] }) }), 'es')).toEqual(nothing)
  })

  test('T-MSG-UNIT-02: less protein left than a meal is worth is nothing left; from ten grams it is asked', () => {
    expect(readDay(day({ goal: goal({ protein: [9.9, null] }) }), 'es').kind).toBe('nothing-left')
    expect(readDay(day({ goal: goal({ protein: [-12, null] }) }), 'es').kind).toBe('nothing-left')
    expect(readDay(day({ goal: goal({ protein: [10, null] }) }), 'es').kind).toBe('ask')
  })

  test('T-MSG-UNIT-03: a day with no energy left for a meal has nothing left, and one with no ceiling is asked', () => {
    expect(readDay(day({ goal: goal({ protein: [80, null], energy: [99, 99] }) }), 'es').kind).toBe(
      'nothing-left',
    )
    expect(
      readDay(day({ goal: goal({ protein: [80, null], energy: [100, 100] }) }), 'es').kind,
    ).toBe('ask')
    expect(
      asked(readDay(day({ goal: goal({ protein: [80, null] }) }), 'es')).document.at_most.kcal,
    ).toBeNull()
  })

  test('T-MSG-UNIT-04: with no food whose protein and energy the catalogue gives, nothing is logged', () => {
    const unknown = day({
      foods: [
        food({
          foodId: CHICKEN,
          name: 'Sin proteína',
          per100g: { energy: 165, protein: null, carbohydrates: null, fat: null },
        }),
        food({
          foodId: RICE,
          name: 'Sin energía',
          per100g: { energy: null, protein: 3, carbohydrates: null, fat: null },
        }),
      ],
    })
    expect(readDay(unknown, 'es')).toEqual({ kind: 'nothing-logged' })
    expect(readDay(day({ foods: [] }), 'es')).toEqual({ kind: 'nothing-logged' })
  })

  test('T-MSG-UNIT-05: a food says the amount she usually has and what that amount carries, in whole figures', () => {
    const { document } = asked(readDay(day(), 'es'))
    expect(document.foods).toEqual([
      // Her last grams, before the catalogue's portion.
      {
        ref: 'f1',
        name: 'Pechuga de pollo',
        kind: 'ingredient',
        usual_grams: 150,
        protein_g: 47,
        carbohydrates_g: 0,
        fat_g: 5,
        kcal: 248,
        times_logged: 12,
        usually_at: ['lunch', 'dinner'],
        eaten_today: false,
      },
      {
        ref: 'f2',
        name: 'Arroz blanco',
        kind: 'ingredient',
        usual_grams: 200,
        protein_g: 5,
        carbohydrates_g: 56,
        fat_g: 1,
        kcal: 260,
        times_logged: 9,
        usually_at: ['lunch'],
        eaten_today: false,
      },
      // The portion when she never measured it in grams; «other» is no meal to plan.
      {
        ref: 'f3',
        name: 'Huevo',
        kind: 'ingredient',
        usual_grams: 50,
        protein_g: 7,
        carbohydrates_g: 1,
        fat_g: 6,
        kcal: 78,
        times_logged: 7,
        usually_at: ['breakfast'],
        eaten_today: true,
      },
      // A hundred grams when the catalogue gives no portion either.
      {
        ref: 'f4',
        name: 'Yogur griego light',
        kind: 'product',
        usual_grams: 100,
        protein_g: 10,
        carbohydrates_g: null,
        fat_g: null,
        kcal: 60,
        times_logged: 3,
        usually_at: ['snack'],
        eaten_today: false,
      },
    ])
  })

  test('T-MSG-UNIT-06: the document says her meal, her language and what is left, and nothing that identifies her or a food', () => {
    const { document } = asked(readDay(day(), 'en'))
    expect({ ...document, foods: [] }).toEqual({
      language: 'en',
      meal: 'dinner',
      aim: 'protein',
      still_to_reach: { protein_g: 117, kcal: 1985, carbohydrates_g: null, fat_g: null },
      at_most: { protein_g: null, kcal: 1985, carbohydrates_g: null, fat_g: null },
      foods: [],
      already_suggested_today: [],
    })
    const sent = JSON.stringify(document)
    for (const hidden of [CHICKEN, RICE, EGG, YOGURT, '2026-12-26', '140']) {
      expect(sent).not.toContain(hidden)
    }
  })

  test('T-MSG-UNIT-07: what stays here finishes the answer: each reference with its food and its exact figures', () => {
    const request = asked(
      readDay(day({ goal: goal({ protein: [116.6, null], energy: [1984.5, 1984.5] }) }), 'es'),
    )
    expect(request.candidates).toEqual([
      {
        ref: 'f1',
        foodId: CHICKEN,
        productId: null,
        usualGrams: 150,
        per100g: { energy: 165, protein: 31, carbohydrates: 0, fat: 3.6 },
      },
      {
        ref: 'f2',
        foodId: RICE,
        productId: null,
        usualGrams: 200,
        per100g: { energy: 130, protein: 2.7, carbohydrates: 28, fat: 0.3 },
      },
      {
        ref: 'f3',
        foodId: EGG,
        productId: null,
        usualGrams: 50,
        per100g: { energy: 155, protein: 13, carbohydrates: 1.1, fat: 11 },
      },
      {
        ref: 'f4',
        foodId: null,
        productId: YOGURT,
        usualGrams: 100,
        per100g: { energy: 60, protein: 10, carbohydrates: null, fat: null },
      },
    ])
    expect(request.target).toEqual({
      aim: 'protein',
      toReach: 116.6,
      room: { protein: null, energy: 1984.5, carbohydrates: null, fat: null },
    })
    expect(request.document.still_to_reach.protein_g).toBe(117)
    expect(request.document.at_most.kcal).toBe(1985)
  })

  test('T-MSG-UNIT-08: the model reads her thirty most logged foods, in the order they were read', () => {
    const many = Array.from({ length: 40 }, (_, at) =>
      food({
        foodId: `019f6d00-0000-7000-8000-${String(at + 1).padStart(12, '0')}`,
        name: `Alimento ${String(at + 1)}`,
      }),
    )
    const { document, candidates } = asked(readDay(day({ foods: many }), 'es'))
    expect(document.foods).toHaveLength(30)
    expect(candidates).toHaveLength(30)
    expect([document.foods[0]?.name, document.foods[29]?.name]).toEqual([
      'Alimento 1',
      'Alimento 30',
    ])
  })

  test('T-MSG-UNIT-09: what she was already offered today travels by reference; one made with a food that is no candidate is left out', () => {
    const { document } = asked(
      readDay(
        day({
          suggestedToday: [
            [
              { foodId: CHICKEN, productId: null },
              { foodId: RICE, productId: null },
            ],
            [{ foodId: null, productId: YOGURT }],
            [
              { foodId: CHICKEN, productId: null },
              { foodId: '019f6d00-0000-7000-8000-000000000999', productId: null },
            ],
            [],
          ],
        }),
        'es',
      ),
    )
    expect(document.already_suggested_today).toEqual([['f1', 'f2'], ['f4']])
  })

  test('T-MSG-UNIT-42: a meal is for the first thing her goal still asks for: protein, energy, carbohydrates, fat', () => {
    const aimOf = (said: Parameters<typeof goal>[0]) => {
      const read = readDay(day({ goal: goal(said) }), 'es')
      return read.kind === 'ask'
        ? [read.request.target.aim, read.request.target.toReach]
        : read.kind
    }
    // Only calories, as many goals are, and one whose protein is already reached.
    expect(aimOf({ energy: [1823, 1823] })).toEqual(['energy', 1823])
    expect(aimOf({ protein: [-4, null], energy: [800, 800] })).toEqual(['energy', 800])
    expect(aimOf({ protein: [30, null], energy: [800, 800] })).toEqual(['protein', 30])
    // A ceiling of energy alone is counted down to; once its minimum is reached, nothing is.
    expect(aimOf({ energy: [null, 1400] })).toEqual(['energy', 1400])
    expect(aimOf({ energy: [-50, 300] })).toBe('nothing-left')
    expect(aimOf({ energy: [40, 300], carbohydrates: [90, null], fat: [20, null] })).toEqual([
      'carbohydrates',
      90,
    ])
    expect(aimOf({ carbohydrates: [14, null], fat: [20, null] })).toEqual(['fat', 20])
    expect(aimOf({ carbohydrates: [14, null], fat: [4, null] })).toBe('nothing-left')
  })

  test('T-MSG-UNIT-43: a food whose carbohydrates are unknown is no candidate once her goal limits them', () => {
    const limited = goal({ protein: [80, null], carbohydrates: [null, 50] })
    const { document } = asked(readDay(day({ goal: limited }), 'es'))
    expect(document.foods.map((one) => one.name)).toEqual([
      'Pechuga de pollo',
      'Arroz blanco',
      'Huevo',
    ])
    expect(document.at_most.carbohydrates_g).toBe(50)
  })
})
