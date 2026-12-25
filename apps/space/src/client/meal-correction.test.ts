import { describe, expect, test } from 'bun:test'

import { fromFood, withGrams, type Food } from './capture'
import { correctionOf, foodsNamedBy, itemsOf } from './meal-correction'
import type { NutritionMeal } from './nutrition'

const rice: Food = {
  id: '019f1300-0000-7000-8000-000000000401',
  name: 'Arroz blanco',
  kind: 'ingredient',
  brand: null,
  icon: 'grain',
  grams_per_ml: null,
  nutrients: [
    { nutrient_code: 'energy', value_per_100g: 130, unit: 'kcal' },
    { nutrient_code: 'iron', value_per_100g: 0.2, unit: 'mg' },
  ],
  portions: [{ label: '1 taza', grams: 158, is_default: true }],
}

const saved = (at: number, name: string, foodId: string | null) => ({
  position: at,
  name,
  quantity: 100,
  quantity_unit: 'g',
  serving: '100 g',
  origin: foodId ? ('catalog' as const) : ('typed' as const),
  food_id: foodId,
  product_id: null,
  nutrients: [
    { nutrient_code: 'energy' as const, value: 130, unit: 'kcal' as const },
    { nutrient_code: 'iron' as const, value: 0.2, unit: 'mg' as const },
  ],
})

const lunch: NutritionMeal = {
  id: '019f1000-0000-7000-8000-000000000101',
  occurred_at: '2026-12-22T17:10:00.000Z',
  local_date: '2026-12-22',
  timezone: 'America/Bogota',
  meal_type: 'lunch',
  note: 'En la oficina',
  revision_number: 2,
  items: [saved(1, 'Arroz blanco', rice.id), saved(2, 'Pollo', null), saved(3, 'Papa', null)],
  photo: null,
  applied_scopes: [],
}
const opened = { mealType: lunch.meal_type, note: 'En la oficina', items: itemsOf(lunch) }

describe('correcting a saved meal (N-4d, TECH-425)', () => {
  test('T-SPC-UNIT-857 only what changed is sent: a note alone leaves the foods out', () => {
    expect(correctionOf(lunch, opened)).toBeNull()
    expect(correctionOf(lunch, { ...opened, note: ' En la oficina ' })).toBeNull()
    expect(correctionOf(lunch, { ...opened, note: 'En casa' })).toEqual({ note: 'En casa' })
    expect(correctionOf(lunch, { ...opened, note: '  ' })).toEqual({ note: null })
    expect(correctionOf(lunch, { ...opened, mealType: 'dinner' })).toEqual({ meal_type: 'dinner' })
  })

  test('T-SPC-UNIT-858 adding, changing or taking one food never changes another', () => {
    const [first, second, third] = opened.items
    if (!first || !second || !third) throw new Error('three items')

    const added = correctionOf(lunch, { ...opened, items: [...opened.items, fromFood(rice)] })
    expect(added?.items?.slice(0, 3)).toEqual(lunch.items)
    expect(added?.items?.[3]).toMatchObject({ name: 'Arroz blanco', quantity: 158, position: 4 })

    const more = correctionOf(lunch, { ...opened, items: [first, withGrams(second, 200), third] })
    expect(more?.items?.[0]).toEqual(lunch.items[0])
    expect(more?.items?.[1]).toMatchObject({ name: 'Pollo', quantity: 200 })
    expect(more?.items?.[2]).toEqual(lunch.items[2])

    const fewer = correctionOf(lunch, { ...opened, items: [first, third] })
    expect(fewer?.items).toEqual([saved(1, 'Arroz blanco', rice.id), saved(2, 'Papa', null)])
  })

  test('T-SPC-UNIT-859 the foods a meal names are matched by who they are, not by their name', async () => {
    const asked: string[] = []
    const namesake = { ...rice, id: '019f1300-0000-7000-8000-000000000499' }
    const found = await foodsNamedBy(opened.items, async (name) => {
      asked.push(name)
      return { data: [namesake, rice] }
    })
    expect(asked).toEqual(['Arroz blanco'])
    expect(found).toEqual([rice])
    expect(await foodsNamedBy(opened.items, () => Promise.reject(new Error('offline')))).toEqual([])
  })
})
