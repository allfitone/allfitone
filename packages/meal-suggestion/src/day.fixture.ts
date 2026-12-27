/** A day for the tests of this package: invented, and written the way the database answers. */

import type { DayLogged, FoodLogged, GoalToday, Nutrient } from './port.js'

export const CHICKEN = '019f6d00-0000-7000-8000-000000000101'
export const RICE = '019f6d00-0000-7000-8000-000000000102'
export const EGG = '019f6d00-0000-7000-8000-000000000103'
export const YOGURT = '019f6d00-0000-7000-8000-000000000201'

type Said = readonly [toReach: number | null, room: number | null]

/** What her goal says of each nutrient today; of one left out, nothing. */
export function goal(said: Partial<Record<Nutrient, Said>>): Record<Nutrient, GoalToday> {
  const of = ([toReach, room]: Said = [null, null]): GoalToday => ({ toReach, room })
  return {
    protein: of(said.protein),
    energy: of(said.energy),
    carbohydrates: of(said.carbohydrates),
    fat: of(said.fat),
  }
}

export function food(over: Partial<FoodLogged> & Pick<FoodLogged, 'name'>): FoodLogged {
  return {
    foodId: null,
    productId: null,
    kind: 'ingredient',
    times: 1,
    eatenToday: false,
    lastGrams: null,
    portionGrams: null,
    per100g: { energy: 100, protein: 10, carbohydrates: null, fat: null },
    mealTypes: ['lunch'],
    ...over,
  }
}

/** f1 chicken, f2 rice, f3 egg, f4 a yogurt she scanned and measured in millilitres. */
export function day(over: Partial<DayLogged> = {}): DayLogged {
  return {
    localDate: '2026-12-26',
    mealType: 'dinner',
    goal: goal({ protein: [117, null], energy: [1985, 1985] }),
    foods: [
      food({
        foodId: CHICKEN,
        name: 'Pechuga de pollo',
        times: 12,
        lastGrams: 150,
        portionGrams: 120,
        per100g: { energy: 165, protein: 31, carbohydrates: 0, fat: 3.6 },
        mealTypes: ['lunch', 'dinner'],
      }),
      food({
        foodId: RICE,
        name: 'Arroz blanco',
        times: 9,
        lastGrams: 200,
        portionGrams: 160,
        per100g: { energy: 130, protein: 2.7, carbohydrates: 28, fat: 0.3 },
      }),
      food({
        foodId: EGG,
        name: 'Huevo',
        times: 7,
        eatenToday: true,
        portionGrams: 50,
        per100g: { energy: 155, protein: 13, carbohydrates: 1.1, fat: 11 },
        mealTypes: ['breakfast', 'other'],
      }),
      food({
        productId: YOGURT,
        name: 'Yogur griego light',
        kind: 'product',
        times: 3,
        per100g: { energy: 60, protein: 10, carbohydrates: null, fat: null },
        mealTypes: ['snack'],
      }),
    ],
    suggestedToday: [],
    ...over,
  }
}
