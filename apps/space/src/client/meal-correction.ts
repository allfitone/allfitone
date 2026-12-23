/**
 * Correcting a saved meal (N-4d, HU-SP-069): its items open as the ones being recorded do,
 * and only what changed is sent, so what the person left alone stays as it was (TECH-425).
 */

import { fromMealItem, mealItem, type CaptureItem, type Food } from './capture'
import type { MealPatch, MealType, NutritionMeal } from './nutrition'

export interface MealCorrection {
  readonly mealType: MealType
  readonly note: string
  readonly items: readonly CaptureItem[]
}

/** What the API takes as a search. */
const LONGEST_SEARCH = 80

export const itemsOf = (meal: NutritionMeal): CaptureItem[] => meal.items.map(fromMealItem)

/** What the correction changes of the meal it is held against; null when nothing. */
export function correctionOf(from: NutritionMeal, correction: MealCorrection): MealPatch | null {
  const note = correction.note.trim() || null
  const items = correction.items.map((item, at) => mealItem(item, at + 1))
  const patch: MealPatch = {
    ...(correction.mealType === from.meal_type ? {} : { meal_type: correction.mealType }),
    ...(note === from.note ? {} : { note }),
    ...(JSON.stringify(items) === JSON.stringify(from.items) ? {} : { items }),
  }
  return Object.keys(patch).length > 0 ? patch : null
}

/**
 * The catalogue foods the items name, for their measures. The API finds foods by name and
 * not by id, so each is looked up by its own name; one that does not come leaves the item
 * in grams.
 */
export async function foodsNamedBy(
  items: readonly CaptureItem[],
  search: (name: string) => Promise<{ readonly data: readonly Food[] }>,
): Promise<Food[]> {
  const named = items.filter((item) => item.ref !== null)
  const ids = new Set(named.map((item) => item.ref?.food_id ?? item.ref?.product_id))
  const names = [...new Set(named.map((item) => item.name.slice(0, LONGEST_SEARCH)))]
  const pages = await Promise.all(names.map((name) => search(name).catch(() => ({ data: [] }))))
  return pages.flatMap((page) => page.data).filter((food) => ids.has(food.id))
}
