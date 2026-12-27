/**
 * From what the database read to what a model is shown (ADR-053, decision 6).
 *
 * This is where the context contract is applied: `readDay` copies into the document only
 * the fields the contract names, so nothing else the database read can travel.
 *
 * - **A food is a candidate only when its amount can be worked out**: the catalogue must
 *   say its protein, its energy and whatever else her goal limits or the meal is for, or
 *   a meal made of it would add up to an unknown.
 * - **Her usual amount is her own.** The last grams she logged, else the catalogue's
 *   portion, else a hundred grams. What the model reads of a food is what that amount
 *   carries, so it compares foods as she eats them and not per hundred grams.
 * - **Figures are rounded the way the app shows them**: whole grams and kilocalories.
 * - **A meal is for one thing**: the first her goal still asks for, protein, then energy,
 *   then carbohydrates, then fat. The rest of her goal limits it.
 * - **A day with nothing to add has no document**, and so nothing is sent: nothing to
 *   reach, a goal already reached within what a meal is worth, or no energy left for one.
 */

import {
  MEAL_TYPES,
  NUTRIENTS,
  type Amounts,
  type Candidate,
  type DayLogged,
  type DayRead,
  type FoodInDocument,
  type FoodLogged,
  type FoodRef,
  type Language,
  type MealType,
  type Nutrient,
} from './port.js'

/** Less than this is not a meal's worth: Space offers one from here up. */
export const WORTH_A_MEAL: Readonly<Record<Nutrient, number>> = {
  protein: 10,
  energy: 100,
  carbohydrates: 15,
  fat: 5,
}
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

/** What a meal is for today, or null when her goal asks for nothing a meal would bring. */
function aimOf(goal: DayLogged['goal']): { aim: Nutrient; toReach: number } | null {
  for (const aim of NUTRIENTS) {
    // Energy she only limits is counted down to that limit, as Comida does.
    const toReach = goal[aim].toReach ?? (aim === 'energy' ? goal.energy.room : null)
    if (toReach !== null && toReach >= WORTH_A_MEAL[aim]) return { aim, toReach }
  }
  return null
}

function amounts(of: (nutrient: Nutrient) => number | null): Amounts {
  const shown = (nutrient: Nutrient): number | null => {
    const value = of(nutrient)
    return value === null ? null : whole(value)
  }
  return {
    kcal: shown('energy'),
    protein_g: shown('protein'),
    carbohydrates_g: shown('carbohydrates'),
    fat_g: shown('fat'),
  }
}

export function readDay(day: DayLogged, language: Language): DayRead {
  const { goal } = day
  const wanted = aimOf(goal)
  if (wanted === null) return { kind: 'nothing-left' }
  if (goal.energy.room !== null && goal.energy.room < ROOM_FOR_A_MEAL_KCAL) {
    return { kind: 'nothing-left' }
  }
  const needed = NUTRIENTS.filter(
    (one) => one === 'protein' || one === 'energy' || one === wanted.aim || goal[one].room !== null,
  )

  const candidates: Candidate[] = []
  const foods: FoodInDocument[] = []
  for (const food of day.foods) {
    if (candidates.length === FOODS_AT_MOST) break
    if (needed.some((one) => food.per100g[one] === null) || keyOf(food) === '') continue
    const ref = `f${String(candidates.length + 1)}`
    const grams = usualGrams(food)
    candidates.push({
      ref,
      foodId: food.foodId,
      productId: food.productId,
      usualGrams: grams,
      per100g: food.per100g,
    })
    const carries = amounts((one) => {
      const per100g = food.per100g[one]
      return per100g === null ? null : (per100g * grams) / 100
    })
    foods.push({
      ref,
      name: food.name,
      kind: food.kind,
      usual_grams: whole(grams),
      kcal: carries.kcal ?? 0,
      protein_g: carries.protein_g ?? 0,
      carbohydrates_g: carries.carbohydrates_g,
      fat_g: carries.fat_g,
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
        aim: wanted.aim,
        still_to_reach: amounts((one) => {
          const { toReach } = goal[one]
          return toReach !== null && toReach > 0 ? toReach : null
        }),
        at_most: amounts((one) => goal[one].room),
        foods,
        already_suggested_today: alreadySuggested,
      },
      candidates,
      target: {
        ...wanted,
        room: {
          protein: goal.protein.room,
          energy: goal.energy.room,
          carbohydrates: goal.carbohydrates.room,
          fat: goal.fat.room,
        },
      },
    },
  }
}
