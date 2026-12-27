/**
 * The items of a meal on screen, whether it is being recorded (R-F, R-A, ADR-041) or
 * corrected (N-4d).
 *
 * **Every number on screen is the catalogue's**, scaled to the grams: a recognised item
 * only brings a name, an amount and where it sits; its nutrients are its food's per
 * 100 g. What the person types over a value is theirs — «Editado por ti» — and survives a
 * change of amount; «Volver a lo calculado» drops it. With no catalogue food, the model's
 * estimate stands in, scaled the same way and said as «Estimado con IA» (ADR-041 as
 * amended); with neither, the item shows nothing rather than zero and asks to be chosen.
 *
 * **An item of a saved meal is what was saved until it changes** (TECH-425): it goes back
 * word for word. Another amount scales what the meal recorded, not today's catalogue.
 *
 * Kept free of React and fetch so the test runner can hold it to that.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'
import { nutrientValue } from '@allfitone/contracts/nutrients'

import type { Locale } from '../i18n'
import {
  choiceFor,
  formatAmount,
  readServing,
  servingText,
  storedServing,
  toGrams,
  type AmountMode,
  type UnitChoice,
} from './amount'
import type { MealCreate, MealItem, MealType, NutrientCode } from './nutrition'

export type Food = AllfitV1Schemas['NutritionFood']
export type FrequentFood = AllfitV1Schemas['NutritionFrequentFood']
export type Recognition = AllfitV1Schemas['NutritionRecognition']
export type RecognitionConsent = AllfitV1Schemas['NutritionRecognitionConsent']
export type Values = Partial<Record<NutrientCode, number>>

type FoodRef = Required<Pick<MealItem, 'food_id' | 'product_id'>>

export interface CaptureItem {
  readonly key: string
  readonly name: string
  readonly food: Food | null
  /** The catalogue food a saved item names, known before the food itself is read. */
  readonly ref: FoodRef | null
  /** Values per 100 g ahead of the food's: the model's guess, or what a saved meal recorded. */
  readonly per100g: Values | null
  /** The item as its meal has it, until something of it changes. */
  readonly saved: MealItem | null
  /** A DS food icon: the food's, else the group the model saw, else the generic one. */
  readonly icon: string
  readonly grams: number
  /** How much, in which unit and written how: what the grams came from and read back as. */
  readonly amount: number
  readonly unit: UnitChoice
  readonly mode: AmountMode
  readonly origin: NonNullable<MealItem['origin']>
  /** Asks «¿Es esto?»: unsure, unmatched, or a whole dish beside its parts. */
  readonly review: boolean
  readonly at: { readonly x: number; readonly y: number } | null
  /** What the person typed over the calculated values. */
  readonly edited: Values
}

const tenth = (value: number) => Math.round(value * 10) / 10
let sequence = 0
const nextKey = () => `item-${String((sequence += 1))}`

const capitalised = (name: string) => name.charAt(0).toLocaleUpperCase('es-CO') + name.slice(1)

/** Grams in the food's measure when they fit one, written as a fraction there, else in grams. */
function measured(food: Food | null, grams: number) {
  const { amount, unit } = choiceFor(food, grams)
  return { grams, amount, unit, mode: unit.countable ? ('fraction' as const) : ('number' as const) }
}

/** A food's values for some grams, to a tenth. */
export function calculated(food: Food | null, grams: number): Values {
  const values: Values = {}
  for (const nutrient of food?.nutrients ?? []) {
    values[nutrient.nutrient_code] = tenth((nutrient.value_per_100g * grams) / 100)
  }
  return values
}

const GENERIC_ICON = 'nutrition'

const entriesOf = (values: Values) => Object.entries(values) as [NutrientCode, number][]

export const inCatalogue = (item: CaptureItem): boolean => item.food !== null || item.ref !== null

/** The model guessed its values; what a person typed into a saved meal is not a guess. */
export const isEstimated = (item: CaptureItem): boolean =>
  item.origin === 'photo' && !inCatalogue(item) && item.per100g !== null

/** An item's values for its grams: as saved, else per 100 g of its own, else its food's. */
export function itemCalculated(item: CaptureItem): Values {
  if (item.saved) return valuesOf(item.saved)
  if (item.grams === 0) return {}
  if (!item.per100g) return calculated(item.food, item.grams)
  const values: Values = {}
  for (const [code, value] of entriesOf(item.per100g)) {
    values[code] = tenth((value * item.grams) / 100)
  }
  return values
}

/** What an item shows: the calculated values, with what the person typed on top. */
export const shownValues = (item: CaptureItem): Values => ({
  ...itemCalculated(item),
  ...item.edited,
})

type RecognizedItem = Recognition['items'][number]

/** The estimate the API sent for the recognised grams, brought back to 100 g. */
function estimatePer100g(item: RecognizedItem): Values | null {
  if (!item.estimated || item.nutrients.length === 0) return null
  const values: Values = {}
  for (const nutrient of item.nutrients) {
    values[nutrient.nutrient_code] = (nutrient.value * 100) / item.grams
  }
  return values
}

export function fromRecognition(recognition: Recognition): CaptureItem[] {
  return recognition.items.map((item) => ({
    key: nextKey(),
    name: item.food?.name ?? capitalised(item.name),
    food: item.food,
    ref: null,
    per100g: item.food ? null : estimatePer100g(item),
    saved: null,
    icon: item.food?.icon ?? item.icon ?? GENERIC_ICON,
    ...measured(item.food, item.grams),
    origin: 'photo',
    review: item.needs_review,
    at: item.at,
    edited: {},
  }))
}

/** A food picked from the catalogue, at its default portion unless an amount is given. */
export function fromFood(food: Food, grams?: number): CaptureItem {
  const portion = food.portions.find((one) => one.is_default) ?? food.portions[0]
  return {
    key: nextKey(),
    name: food.name,
    food,
    ref: null,
    per100g: null,
    saved: null,
    icon: food.icon,
    ...measured(food, grams ?? portion?.grams ?? 100),
    origin: 'catalog',
    review: false,
    at: null,
    edited: {},
  }
}

const valuesOf = (item: MealItem): Values =>
  Object.fromEntries(item.nutrients.map((nutrient) => [nutrient.nutrient_code, nutrient.value]))

/** An item of a saved meal. Without a weight there is nothing to scale: its values stay put. */
export function fromMealItem(item: MealItem): CaptureItem {
  const grams = item.quantity_unit === 'g' ? (item.quantity ?? 0) : 0
  const values = valuesOf(item)
  const per100g: Values = {}
  for (const [code, value] of entriesOf(values)) per100g[code] = (value * 100) / grams
  const { food_id = null, product_id = null } = item
  return {
    key: nextKey(),
    name: item.name,
    food: null,
    ref: food_id || product_id ? { food_id, product_id } : null,
    per100g: grams > 0 ? per100g : null,
    saved: item,
    icon: GENERIC_ICON,
    ...measured(null, grams),
    origin: item.origin ?? 'typed',
    review: false,
    at: null,
    edited: grams > 0 ? {} : values,
  }
}

/** The food a saved item names, once read: it brings its measures, never other values. */
export function withKnownFood(item: CaptureItem, foods: readonly Food[]): CaptureItem {
  const food = foods.find((one) => one.id === (item.ref?.food_id ?? item.ref?.product_id))
  if (!food) return item
  if (!item.saved) return { ...item, food, icon: food.icon }
  const today = calculated(food, item.grams)
  const per100g = { ...item.per100g }
  // The meal keeps a tenth of a unit; where the food still says the same, its value is exact.
  for (const nutrient of food.nutrients) {
    const code = nutrient.nutrient_code
    if (valuesOf(item.saved)[code] === today[code]) per100g[code] = nutrient.value_per_100g
  }
  const said = item.saved.serving ? readServing(food, item.grams, item.saved.serving) : null
  return {
    ...item,
    food,
    icon: food.icon,
    per100g: item.per100g ? per100g : null,
    ...(said ?? measured(food, item.grams)),
  }
}

export const withGrams = (item: CaptureItem, grams: number): CaptureItem => ({
  ...item,
  ...measured(item.food, grams),
  saved: null,
})

/** An amount typed in a unit: the grams follow, and it reads back as it was typed. */
export const withAmount = (
  item: CaptureItem,
  amount: number,
  unit: UnitChoice,
  mode: AmountMode,
): CaptureItem => ({ ...item, amount, unit, mode, grams: toGrams(amount, unit), saved: null })
export const withEdit = (item: CaptureItem, code: NutrientCode, value: number): CaptureItem => ({
  ...item,
  edited: { ...item.edited, [code]: value },
  saved: null,
})
export const restoreCalculated = (item: CaptureItem): CaptureItem => ({
  ...item,
  edited: {},
  saved: null,
})

/** Whether anything is calculated under what the person typed; else restoring only loses it. */
export const canRestore = (item: CaptureItem): boolean =>
  Object.keys(item.edited).length > 0 &&
  Object.keys(itemCalculated(restoreCalculated(item))).length > 0

/** Another food for the same item: every value was about the old one, and goes. */
export const withFood = (item: CaptureItem, food: Food): CaptureItem => ({
  ...item,
  name: food.name,
  food,
  ref: null,
  per100g: null,
  saved: null,
  icon: food.icon,
  ...measured(food, item.grams),
  // A photo is never matched to a packaged product: that one was chosen from the catalogue.
  origin: item.origin === 'photo' && food.kind !== 'product' ? 'photo' : 'catalog',
  review: false,
  edited: {},
})

/** The item with the food and the amount of the one chosen for it, in its same place. */
export const replacedBy = (item: CaptureItem, chosen: CaptureItem): CaptureItem =>
  chosen.food
    ? {
        ...withAmount(withFood(item, chosen.food), chosen.amount, chosen.unit, chosen.mode),
        edited: chosen.edited,
      }
    : item

/** The meal's total, of what every item shows; a nutrient nobody shows stays absent. */
export function captureTotals(items: readonly CaptureItem[]): Values {
  const totals: Values = {}
  for (const item of items) {
    for (const [code, value] of entriesOf(shownValues(item))) {
      totals[code] = tenth((totals[code] ?? 0) + value)
    }
  }
  return totals
}

/** How the amount reads: «1 ½ tazas», «210 ml», «75 g»; empty when nobody said it. */
export function portionText(item: CaptureItem, locale: Locale): string {
  if (item.saved?.serving) return item.saved.serving
  if (item.saved?.quantity && item.saved.quantity_unit !== 'g') {
    return `${formatAmount(item.saved.quantity, 'number', locale)} ${item.saved.quantity_unit ?? ''}`
  }
  return item.grams > 0 ? servingText(item.amount, item.unit, item.mode, locale) : ''
}

/** An item as the meal stores it: one nobody changed goes back exactly as it was. */
export function mealItem(item: CaptureItem, position: number): MealItem {
  if (item.saved) return { ...item.saved, position }
  const { food } = item
  const said =
    item.grams > 0
      ? {
          quantity: item.grams,
          quantity_unit: 'g',
          serving: storedServing(item.amount, item.unit, item.mode),
        }
      : { quantity: null, quantity_unit: null, serving: null }
  return {
    position,
    name: item.name,
    ...said,
    origin: item.origin,
    food_id: food ? (food.kind === 'product' ? null : food.id) : (item.ref?.food_id ?? null),
    product_id: food ? (food.kind === 'product' ? food.id : null) : (item.ref?.product_id ?? null),
    nutrients: entriesOf(shownValues(item))
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([code, value]) => nutrientValue(code, value)),
  }
}

/** The meal as `OP-NUT-001` takes it: each item with its origin, food, grams and values. */
export function mealFromCapture(input: {
  readonly items: readonly CaptureItem[]
  readonly mealType: MealType
  readonly occurredAt: string
  readonly timezone: string
  readonly recognizedBy: string | null
}): MealCreate {
  return {
    occurred_at: input.occurredAt,
    timezone: input.timezone,
    meal_type: input.mealType,
    ...(input.recognizedBy ? { recognized_by: input.recognizedBy } : {}),
    items: input.items.map((item, at) => mealItem(item, at + 1)),
  }
}

/** Open Food Facts (ODbL) is credited wherever one of its products shows. */
export const creditsOpenFoodFacts = (foods: readonly (Food | null)[]): boolean =>
  foods.some((food) => food?.kind === 'product')

interface Box {
  readonly width: number
  readonly height: number
}

/**
 * Where each label sits over the photo, in points: at what the model pointed to, pulled
 * inside the area, and stepped down below any label it would cover.
 */
export function placeLabels(
  points: readonly { readonly x: number; readonly y: number }[],
  area: Box,
  size: Box,
  gap: number,
): { left: number; top: number }[] {
  const wanted = points.map((point) => ({
    left: Math.max(0, Math.min(point.x * area.width, area.width - size.width)),
    top: Math.max(0, Math.min(point.y * area.height, area.height - size.height)),
  }))
  const order = wanted
    .map((_, at) => at)
    .sort((a, b) => (wanted[a]?.top ?? 0) - (wanted[b]?.top ?? 0))
  const placed: { left: number; top: number }[] = []
  const result = [...wanted]
  for (const at of order) {
    const spot = { ...(wanted[at] ?? { left: 0, top: 0 }) }
    const covers = (other: { left: number; top: number }) =>
      Math.abs(other.left - spot.left) < size.width &&
      Math.abs(other.top - spot.top) < size.height + gap
    for (let other = placed.find(covers); other; other = placed.find(covers)) {
      spot.top = other.top + size.height + gap
    }
    spot.top = Math.min(spot.top, area.height - size.height)
    placed.push(spot)
    result[at] = spot
  }
  return result
}

/** The meal the hour suggests: what the pill shows before anyone touches it. */
/**
 * What to ask before a photo is recognised: nothing to whoever authorized the assistant,
 * whose text speaks of this photo. A consent version is a text, the one that goes with where
 * the photo is sent, so a build that does not hold the current text cannot ask for it.
 */
export function consentToAsk(
  consent: RecognitionConsent,
  texts: Readonly<Record<string, string>>,
): 'accepted' | 'unknown' | { readonly version: string; readonly text: string } {
  if (consent.covered_by_assistant || consent.accepted_version === consent.current_version) {
    return 'accepted'
  }
  const text = Object.hasOwn(texts, consent.current_version)
    ? texts[consent.current_version]
    : undefined
  return text ? { version: consent.current_version, text } : 'unknown'
}

export function mealTypeForHour(hour: number): MealType {
  if (hour < 11) return 'breakfast'
  if (hour < 16) return 'lunch'
  if (hour < 19) return 'snack'
  return 'dinner'
}
