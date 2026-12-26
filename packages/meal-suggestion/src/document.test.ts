import { describe, expect, test } from 'bun:test'

import { CHICKEN, EGG, RICE, YOGURT, day, food } from './day.fixture.js'
import { readDay } from './document.js'
import type { MealRequest } from './port.js'

function asked(read: ReturnType<typeof readDay>): MealRequest {
  if (read.kind !== 'ask') throw new Error(`the day was read as ${read.kind}`)
  return read.request
}

describe('the day a model is shown', () => {
  test('T-MSG-UNIT-01: a goal with no protein to reach has nothing left', () => {
    expect(readDay(day({ proteinGoalG: null, proteinLeftG: null }), 'es')).toEqual({
      kind: 'nothing-left',
    })
  })

  test('T-MSG-UNIT-02: less protein left than a meal is worth is nothing left; from ten grams it is asked', () => {
    expect(readDay(day({ proteinLeftG: 9.9 }), 'es').kind).toBe('nothing-left')
    expect(readDay(day({ proteinLeftG: -12 }), 'es').kind).toBe('nothing-left')
    expect(readDay(day({ proteinLeftG: 10 }), 'es').kind).toBe('ask')
  })

  test('T-MSG-UNIT-03: a day with no energy left for a meal has nothing left, and one with no ceiling is asked', () => {
    expect(readDay(day({ energyLeftKcal: 99 }), 'es').kind).toBe('nothing-left')
    expect(readDay(day({ energyLeftKcal: 100 }), 'es').kind).toBe('ask')
    expect(asked(readDay(day({ energyLeftKcal: null }), 'es')).document.kcal_left).toBeNull()
  })

  test('T-MSG-UNIT-04: with no food whose protein and energy the catalogue gives, nothing is logged', () => {
    const unknown = day({
      foods: [
        food({
          foodId: CHICKEN,
          name: 'Sin proteína',
          per100g: { energyKcal: 165, proteinG: null, carbohydratesG: null, fatG: null },
        }),
        food({
          foodId: RICE,
          name: 'Sin energía',
          per100g: { energyKcal: null, proteinG: 3, carbohydratesG: null, fatG: null },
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
      protein_left_g: 117,
      kcal_left: 1985,
      foods: [],
      already_suggested_today: [],
    })
    const sent = JSON.stringify(document)
    for (const hidden of [CHICKEN, RICE, EGG, YOGURT, '2026-12-26', '140']) {
      expect(sent).not.toContain(hidden)
    }
  })

  test('T-MSG-UNIT-07: what stays here finishes the answer: each reference with its food and its exact figures', () => {
    const request = asked(readDay(day({ proteinLeftG: 116.6, energyLeftKcal: 1984.5 }), 'es'))
    expect(request.candidates).toEqual([
      {
        ref: 'f1',
        foodId: CHICKEN,
        productId: null,
        usualGrams: 150,
        proteinPer100g: 31,
        energyPer100g: 165,
      },
      {
        ref: 'f2',
        foodId: RICE,
        productId: null,
        usualGrams: 200,
        proteinPer100g: 2.7,
        energyPer100g: 130,
      },
      {
        ref: 'f3',
        foodId: EGG,
        productId: null,
        usualGrams: 50,
        proteinPer100g: 13,
        energyPer100g: 155,
      },
      {
        ref: 'f4',
        foodId: null,
        productId: YOGURT,
        usualGrams: 100,
        proteinPer100g: 10,
        energyPer100g: 60,
      },
    ])
    expect([request.proteinLeftG, request.energyLeftKcal]).toEqual([116.6, 1984.5])
    expect([request.document.protein_left_g, request.document.kcal_left]).toEqual([117, 1985])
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
})
