/**
 * How much of each food: worked out here, never by the model.
 *
 * The model chose which of her foods make the meal. Each has the amount she usually has,
 * and the plate is made a little smaller or larger from there, so it stays the plate she
 * knows.
 *
 * - **Smaller, all its foods alike; larger, only what brings the protein.** More of the
 *   rest adds energy and hardly any protein: twice her beans with twice her avocado was
 *   240 g of avocado in a snack. With no food rich in protein, the one that carries the
 *   most of it grows.
 * - **It aims at what her day still asks for, and at no more than a meal carries.** A
 *   day that lacks ninety grams of protein is not closed in one sitting: past
 *   `A_MEAL_CARRIES_G` the aim stays there, and she can ask again for the next meal.
 * - **It never passes the energy her day has room for.** A size that would is not
 *   considered. When even the smallest does, there is no meal, and the answer is refused.
 * - **A meal that brings almost no protein is not an answer** to a person who asked for
 *   one to reach her protein, however well its foods go together.
 * - **Grams a person can weigh**: multiples of five.
 *
 * The figures here choose a size and nothing else. What she reads is worked out again by
 * the database, from the catalogue and the grams kept, the way a meal she logs is.
 */

import { SuggestionError, type Candidate, type MealItem } from './port.js'

/** From half her usual plate to twice what brings its protein. */
export const SIZES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const
/** The protein one meal is asked to carry at most, in grams. */
export const A_MEAL_CARRIES_G = 60
/** Rich in protein: a fifth of its energy or more comes from it. */
const RICH = 0.2
const KCAL_PER_PROTEIN_G = 4
const STEP_G = 5
const FOOD_AT_MOST_G = 1000

const tenth = (value: number): number => Math.round(value * 10) / 10

function gramsAt(candidate: Candidate, size: number): number {
  const stepped = Math.round((candidate.usualGrams * size) / STEP_G) * STEP_G
  return Math.min(Math.max(stepped, STEP_G), FOOD_AT_MOST_G)
}

interface Plate {
  readonly items: readonly MealItem[]
  readonly proteinG: number
  readonly energyKcal: number
}

/** The foods that grow: those rich in protein, or else the one that carries the most. */
function thatGrow(picked: readonly Candidate[]): ReadonlySet<Candidate> {
  const rich = picked.filter(
    (one) =>
      one.proteinPer100g > 0 && one.proteinPer100g * KCAL_PER_PROTEIN_G >= RICH * one.energyPer100g,
  )
  if (rich.length > 0) return new Set(rich)
  const carries = (one: Candidate): number => one.proteinPer100g * one.usualGrams
  let most: Candidate | null = null
  for (const one of picked) if (!most || carries(one) > carries(most)) most = one
  return new Set(most ? [most] : [])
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
  const carried = (per100g: (candidate: Candidate) => number): number =>
    tenth(
      picked.reduce(
        (sum, candidate, at) => sum + tenth((per100g(candidate) * (items[at]?.grams ?? 0)) / 100),
        0,
      ),
    )
  return {
    items,
    proteinG: carried((candidate) => candidate.proteinPer100g),
    energyKcal: carried((candidate) => candidate.energyPer100g),
  }
}

/** The least protein a meal must bring to be an answer, for what her day still asks. */
export function worthAnswering(proteinLeftG: number): number {
  return Math.min(15, 0.4 * Math.min(proteinLeftG, A_MEAL_CARRIES_G))
}

/** The grams of each food chosen, or a `SuggestionError` that says why there is no meal. */
export function portionsFor(
  picked: readonly Candidate[],
  left: { readonly proteinG: number; readonly energyKcal: number | null },
): readonly MealItem[] {
  const aim = Math.min(left.proteinG, A_MEAL_CARRIES_G)
  const growing = thatGrow(picked)
  const fitting = SIZES.map((size) => plateAt(picked, growing, size)).filter(
    (plate) => left.energyKcal === null || plate.energyKcal <= left.energyKcal,
  )
  // The first of the nearest: sizes go from small to large, so a tie keeps the smaller.
  let best: Plate | null = null
  for (const plate of fitting) {
    if (!best || Math.abs(plate.proteinG - aim) < Math.abs(best.proteinG - aim)) best = plate
  }
  if (!best) throw new SuggestionError('refused', { reason: 'over-energy' })
  if (best.proteinG < worthAnswering(left.proteinG)) {
    throw new SuggestionError('refused', { reason: 'too-little-protein' })
  }
  return best.items
}
