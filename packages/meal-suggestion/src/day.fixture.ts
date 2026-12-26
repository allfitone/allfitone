/** A day for the tests of this package: invented, and written the way the database answers. */

import type { DayLogged, FoodLogged } from './port.js'

export const CHICKEN = '019f6d00-0000-7000-8000-000000000101'
export const RICE = '019f6d00-0000-7000-8000-000000000102'
export const EGG = '019f6d00-0000-7000-8000-000000000103'
export const YOGURT = '019f6d00-0000-7000-8000-000000000201'

export function food(over: Partial<FoodLogged> & Pick<FoodLogged, 'name'>): FoodLogged {
  return {
    foodId: null,
    productId: null,
    kind: 'ingredient',
    times: 1,
    eatenToday: false,
    lastGrams: null,
    portionGrams: null,
    per100g: { energyKcal: 100, proteinG: 10, carbohydratesG: null, fatG: null },
    mealTypes: ['lunch'],
    ...over,
  }
}

/** f1 chicken, f2 rice, f3 egg, f4 a yogurt she scanned and measured in millilitres. */
export function day(over: Partial<DayLogged> = {}): DayLogged {
  return {
    localDate: '2026-12-26',
    mealType: 'dinner',
    proteinGoalG: 140,
    proteinLeftG: 117,
    energyLeftKcal: 1985,
    foods: [
      food({
        foodId: CHICKEN,
        name: 'Pechuga de pollo',
        times: 12,
        lastGrams: 150,
        portionGrams: 120,
        per100g: { energyKcal: 165, proteinG: 31, carbohydratesG: 0, fatG: 3.6 },
        mealTypes: ['lunch', 'dinner'],
      }),
      food({
        foodId: RICE,
        name: 'Arroz blanco',
        times: 9,
        lastGrams: 200,
        portionGrams: 160,
        per100g: { energyKcal: 130, proteinG: 2.7, carbohydratesG: 28, fatG: 0.3 },
      }),
      food({
        foodId: EGG,
        name: 'Huevo',
        times: 7,
        eatenToday: true,
        portionGrams: 50,
        per100g: { energyKcal: 155, proteinG: 13, carbohydratesG: 1.1, fatG: 11 },
        mealTypes: ['breakfast', 'other'],
      }),
      food({
        productId: YOGURT,
        name: 'Yogur griego light',
        kind: 'product',
        times: 3,
        per100g: { energyKcal: 60, proteinG: 10, carbohydratesG: null, fatG: null },
        mealTypes: ['snack'],
      }),
    ],
    suggestedToday: [],
    ...over,
  }
}
