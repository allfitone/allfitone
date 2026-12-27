/**
 * From what the database read to what a model is shown (ADR-053, decision 6).
 *
 * This is where the context contract is applied: `readDay` copies into the document only
 * the fields the contract names, so nothing else the database read can travel.
 *
 * - **A food is a candidate only when its amount can be worked out**: the catalogue must
 *   say its protein and its energy, or a meal made of it would add up to an unknown.
 * - **Her usual amount is her own.** The last grams she logged, else the catalogue's
 *   portion, else a hundred grams. What the model reads of a food is what that amount
 *   carries, so it compares foods as she eats them and not per hundred grams.
 * - **Figures are rounded the way the app shows them**: whole grams and kilocalories.
 * - **A day with nothing to add has no document**, and so nothing is sent: no protein to
 *   reach, a goal already reached within what a meal is worth, or no energy left for one.
 */

import {
  MEAL_TYPES,
  type Candidate,
  type DayLogged,
  type DayRead,
  type FoodInDocument,
  type FoodLogged,
  type FoodRef,
  type Language,
  type MealType,
} from './port.js'

/** Less protein than this is not a meal's worth: Space offers one from here up. */
export const WORTH_A_MEAL_G = 10
/** Less room than this fits no meal, whatever it is made of. */
export const ROOM_FOR_A_MEAL_KCAL = 100
/** The model reads her most logged foods; more would be noise, not choice. */
const FOODS_AT_MOST = 30
const WITHOUT_A_PORTION_G = 100

const whole = (value: number): number => Math.round(value)
const isMealType = (value: string): value is MealType =>
  (MEAL_TYPES as readonly string[]).includes(value)
const keyOf = (food: FoodRef): string => food.foodId ?? food.productId ?? ''

function usualGrams(food: FoodLogged): number {
  const grams = food.lastGrams ?? food.portionGrams ?? WITHOUT_A_PORTION_G
  return grams > 0 ? grams : WITHOUT_A_PORTION_G
}

export function readDay(day: DayLogged, language: Language): DayRead {
  if (day.proteinLeftG === null || day.proteinLeftG < WORTH_A_MEAL_G)
    return { kind: 'nothing-left' }
  if (day.energyLeftKcal !== null && day.energyLeftKcal < ROOM_FOR_A_MEAL_KCAL) {
    return { kind: 'nothing-left' }
  }

  const candidates: Candidate[] = []
  const foods: FoodInDocument[] = []
  for (const food of day.foods) {
    if (candidates.length === FOODS_AT_MOST) break
    const { proteinG, energyKcal } = food.per100g
    if (proteinG === null || energyKcal === null || keyOf(food) === '') continue
    const ref = `f${String(candidates.length + 1)}`
    const grams = usualGrams(food)
    candidates.push({
      ref,
      foodId: food.foodId,
      productId: food.productId,
      usualGrams: grams,
      proteinPer100g: proteinG,
      energyPer100g: energyKcal,
    })
    foods.push({
      ref,
      name: food.name,
      kind: food.kind,
      usual_grams: whole(grams),
      protein_g: whole((proteinG * grams) / 100),
      kcal: whole((energyKcal * grams) / 100),
      times_logged: food.times,
      usually_at: food.mealTypes.filter(isMealType),
      eaten_today: food.eatenToday,
    })
  }
  if (candidates.length === 0) return { kind: 'nothing-logged' }

  const refs = new Map(candidates.map((candidate) => [keyOf(candidate), candidate.ref]))
  const alreadySuggested = day.suggestedToday.flatMap((meal) => {
    const named = meal.map((food) => refs.get(keyOf(food)))
    // One made with a food that is no candidate any more cannot be answered again.
    return named.every((ref): ref is string => ref !== undefined) && named.length > 0 ? [named] : []
  })

  return {
    kind: 'ask',
    request: {
      document: {
        language,
        meal: day.mealType,
        protein_left_g: whole(day.proteinLeftG),
        kcal_left: day.energyLeftKcal === null ? null : whole(day.energyLeftKcal),
        foods,
        already_suggested_today: alreadySuggested,
      },
      candidates,
      proteinLeftG: day.proteinLeftG,
      energyLeftKcal: day.energyLeftKcal,
    },
  }
}
