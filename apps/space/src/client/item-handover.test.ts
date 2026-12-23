import { describe, expect, test } from 'bun:test'

import { fromFood, type Food } from './capture'
import {
  chooseFood,
  keepItem,
  openFoodSearch,
  openItem,
  openedItem,
  removeItem,
  takeItemOutcome,
} from './item-handover'

const rice: Food = {
  id: '019f1300-0000-7000-8000-000000000301',
  name: 'Arroz blanco',
  kind: 'ingredient',
  brand: null,
  icon: 'grain',
  grams_per_ml: null,
  nutrients: [{ nutrient_code: 'energy', value_per_100g: 130, unit: 'kcal' }],
  portions: [{ label: '1 taza', grams: 160, is_default: true }],
}
const pasta: Food = { ...rice, id: '019f1300-0000-7000-8000-000000000302', name: 'Pasta' }

describe('an item handed between the capture and its own screen (R-F4, R-A3)', () => {
  test('T-SPC-UNIT-245 an edited item comes back however the screen was left, once', () => {
    const item = fromFood(rice)
    openItem({ item, targets: [], mode: 'edit', mealType: 'dinner' })
    expect(openedItem()?.item).toBe(item)
    const more = { ...item, grams: 320 }
    keepItem(more)
    expect(takeItemOutcome()).toEqual({ kind: 'kept', item: more })
    expect(takeItemOutcome()).toBeNull()
  })

  test('T-SPC-UNIT-246 a food from the search is added only when the person says so', () => {
    const item = fromFood(rice)
    openItem({ item, targets: [], mode: 'add', mealType: 'dinner' })
    keepItem({ ...item, grams: 80 })
    expect(takeItemOutcome()).toBeNull()
    chooseFood(item, { targets: [], mealType: 'dinner' })
    expect(takeItemOutcome()).toEqual({ kind: 'added', item })
  })

  test('T-SPC-UNIT-247 removing the food says which item, and replaces what was kept', () => {
    const item = fromFood(rice)
    openItem({ item, targets: [], mode: 'edit', mealType: 'dinner' })
    keepItem({ ...item, grams: 10 })
    removeItem(item)
    expect(takeItemOutcome()).toEqual({ kind: 'removed', key: item.key })
  })

  test('T-SPC-UNIT-865 changing a food is cancelled by going back, and keeps what was adjusted (TECH-425)', () => {
    const adjusted = { ...fromFood(rice), grams: 320 }
    const search = { targets: [], mealType: 'dinner' as const, changing: adjusted }
    openFoodSearch(search)
    // Another food is opened and moved about, and the person goes back without choosing it.
    openItem({ ...search, item: fromFood(pasta), mode: 'add', overSearch: true })
    keepItem(fromFood(pasta, 90))
    expect(takeItemOutcome()).toEqual({ kind: 'kept', item: adjusted })
  })

  test('T-SPC-UNIT-866 the food chosen for another takes its place in the meal (TECH-425)', () => {
    const changing = fromFood(rice)
    const search = { targets: [], mealType: 'dinner' as const, changing }
    openFoodSearch(search)
    chooseFood(fromFood(pasta, 90), search)
    expect(takeItemOutcome()).toMatchObject({
      kind: 'kept',
      item: { key: changing.key, name: 'Pasta', grams: 90 },
    })
  })
})
