/**
 * How much of each food: worked out here, never by the model.
 *
 * The model chose which of her foods make the meal. Each has the amount she usually has,
 * and the plate is made a little smaller or larger from there, so it stays the plate she
 * knows.
 *
 * - **Smaller, all its foods alike; larger, only what brings the aim.** More of the rest
 *   adds energy and hardly any of what she lacks: twice her beans with twice her avocado,
 *   for protein, was 240 g of avocado in a snack. With no food rich in the aim, the one
 *   that carries the most of it grows. When the aim is energy itself, every food grows.
 * - **It aims at what her day still asks for, and at no more than a meal carries.** A
 *   day that lacks ninety grams of protein is not closed in one sitting: past
 *   `A_MEAL_CARRIES` the aim stays there, and she can ask again for the next meal.
 * - **It never passes what her day has room for**, of energy or of any nutrient her goal
 *   limits. A size that would is not considered. When even the smallest does, there is no
 *   meal, and the answer is refused.
 * - **A meal that brings almost none of the aim is not an answer** to a person who asked
 *   for one to reach her goal, however well its foods go together.
 * - **Grams a person can weigh**: multiples of five.
 *
 * The figures here choose a size and nothing else. What she reads is worked out again by
 * the database, from the catalogue and the grams kept, the way a meal she logs is.
 */

import {
  NUTRIENTS,
  SuggestionError,
  type Candidate,
  type MealItem,
  type MealTarget,
  type Nutrient,
} from './port.js'

/** From half her usual plate to twice what brings the aim. */
export const SIZES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const
/** When every food grows, twice the plate is nobody's plate. */
const WHOLE_PLATE_AT_MOST = 1.5
/** The most one meal is asked to carry of its aim: kilocalories, or grams. */
export const A_MEAL_CARRIES: Readonly<Record<Nutrient, number>> = {
  protein: 60,
  energy: 800,
  carbohydrates: 100,
  fat: 30,
}
/** Bringing this much is an answer however much is lacking. */
const ENOUGH: Readonly<Record<Nutrient, number>> = {
  protein: 15,
  energy: 200,
  carbohydrates: 25,
  fat: 8,
}
/** The share of a food's energy that makes it rich in a nutrient; of energy, any. */
const RICH: Readonly<Record<Nutrient, number>> = {
  protein: 0.2,
  energy: 0,
  carbohydrates: 0.45,
  fat: 0.35,
}
const KCAL: Readonly<Record<Nutrient, number>> = { protein: 4, energy: 1, carbohydrates: 4, fat: 9 }
const STEP_G = 5
const FOOD_AT_MOST_G = 1000

const tenth = (value: number): number => Math.round(value * 10) / 10
/** A nutrient nobody needs for this meal may be unknown, and then it is not counted. */
const per100g = (candidate: Candidate, nutrient: Nutrient): number =>
  candidate.per100g[nutrient] ?? 0

function gramsAt(candidate: Candidate, size: number): number {
  const stepped = Math.round((candidate.usualGrams * size) / STEP_G) * STEP_G
  return Math.min(Math.max(stepped, STEP_G), FOOD_AT_MOST_G)
}

/** The foods that grow: those rich in the aim, or else the one that carries the most. */
function thatGrow(picked: readonly Candidate[], aim: Nutrient): ReadonlySet<Candidate> {
  const rich = picked.filter(
    (one) =>
      per100g(one, aim) > 0 && per100g(one, aim) * KCAL[aim] >= RICH[aim] * per100g(one, 'energy'),
  )
  if (rich.length > 0) return new Set(rich)
  const carries = (one: Candidate): number => per100g(one, aim) * one.usualGrams
  let most: Candidate | null = null
  for (const one of picked) if (!most || carries(one) > carries(most)) most = one
  return new Set(most ? [most] : [])
}

interface Plate {
  readonly items: readonly MealItem[]
  readonly carries: Readonly<Record<Nutrient, number>>
}

function plateAt(
  picked: readonly Candidate[],
  growing: ReadonlySet<Candidate>,
  size: number,
): Plate {
  const items = picked.map((candidate) => ({
    foodId: candidate.foodId,
    productId: candidate.productId,
    grams: gramsAt(candidate, growing.has(candidate) ? size : Math.min(size, 1)),
  }))
  // Each food to one decimal and then added: the way the database will add them.
  const carried = (nutrient: Nutrient): number =>
    tenth(
      picked.reduce(
        (sum, candidate, at) =>
          sum + tenth((per100g(candidate, nutrient) * (items[at]?.grams ?? 0)) / 100),
        0,
      ),
    )
  return {
    items,
    carries: {
      protein: carried('protein'),
      energy: carried('energy'),
      carbohydrates: carried('carbohydrates'),
      fat: carried('fat'),
    },
  }
}

/** The least a meal must bring of its aim to be an answer, for what her day still asks. */
export function worthAnswering(aim: Nutrient, toReach: number): number {
  return Math.min(ENOUGH[aim], 0.4 * Math.min(toReach, A_MEAL_CARRIES[aim]))
}

/** The grams of each food chosen, or a `SuggestionError` that says why there is no meal. */
export function portionsFor(
  picked: readonly Candidate[],
  { aim, toReach, room }: MealTarget,
): readonly MealItem[] {
  const wanted = Math.min(toReach, A_MEAL_CARRIES[aim])
  const growing = thatGrow(picked, aim)
  const sizes = SIZES.filter((size) => aim !== 'energy' || size <= WHOLE_PLATE_AT_MOST)
  const fitting = sizes
    .map((size) => plateAt(picked, growing, size))
    .filter((plate) =>
      NUTRIENTS.every((one) => {
        const most = room[one]
        return most === null || plate.carries[one] <= most
      }),
    )
  const off = (plate: Plate): number => Math.abs(plate.carries[aim] - wanted)
  // The first of the nearest: sizes go from small to large, so a tie keeps the smaller.
  let best: Plate | null = null
  for (const plate of fitting) if (!best || off(plate) < off(best)) best = plate
  if (!best) throw new SuggestionError('refused', { reason: 'over-goal' })
  if (best.carries[aim] < worthAnswering(aim, toReach)) {
    throw new SuggestionError('refused', { reason: 'too-little' })
  }
  return best.items
}
