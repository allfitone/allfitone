/**
 * What a person eats, and the goal they keep (N-1e to N-6, ADR-027, ADR-040).
 *
 * Same split as the rest of the client: this holds what must be true and stays loadable
 * by the test runner; `nutrition-transport.ts` holds the fetch.
 *
 * **Nothing here turns a missing nutrient into zero.** A total is the sum of what was
 * written, and a nutrient nobody wrote is absent; the day's «restante» is computed
 * against the goal only where both exist.
 *
 * **A save nobody answered may have landed** (TECH-425). Its command is kept as it was sent
 * and sent again before anything else about that meal: a retry answers the meal already
 * recorded instead of logging it twice, and what the person changed since goes after it, as
 * a correction. A correction names the revision it read in `If-Match`.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'
import type { CommandHeaders } from '@allfitone/contracts/commands'

import { intlLocale, textFor, type Dictionary, type Locale } from '../i18n'
import { ApiError, unreachable } from './api-error'

export type NutritionMeal = AllfitV1Schemas['NutritionMeal']
export type MealItem = NutritionMeal['items'][number]
export type MealType = AllfitV1Schemas['MealType']
export type NutrientCode = AllfitV1Schemas['NutrientCode']
export type MealCreate = AllfitV1Schemas['NutritionMealCreate']
/** `remove_photo` defaults to false in the contract, so leaving it out is allowed. */
export type MealPatch = Omit<AllfitV1Schemas['NutritionMealPatch'], 'remove_photo'> & {
  readonly remove_photo?: boolean
}
/** What to change of a meal, given the version it will replace; null when nothing is left. */
export type MealChange = (from: NutritionMeal) => MealPatch | null
export type MealPage = AllfitV1Schemas['NutritionMealPage']
export type DailySummary = AllfitV1Schemas['NutritionDailySummary']
export type DailySummaryPage = AllfitV1Schemas['NutritionDailySummaryPage']
export type GoalTarget = AllfitV1Schemas['NutritionGoalTarget']
export type GoalVersion = AllfitV1Schemas['NutritionGoalVersion']
export type Goals = AllfitV1Schemas['NutritionGoals']
export type GoalDecision = AllfitV1Schemas['NutritionGoalDecision']
export type FoodPage = AllfitV1Schemas['NutritionFoodPage']
export type FrequentFoodPage = AllfitV1Schemas['NutritionFrequentFoodPage']
export type RecognitionResult = AllfitV1Schemas['NutritionRecognition']
export type RecognitionConsentState = AllfitV1Schemas['NutritionRecognitionConsent']
export type PhotoUpload = AllfitV1Schemas['NutritionPhotoUpload']
export type MealDeletionHeld = AllfitV1Schemas['MealDeletionHeld']

/** The nutrients a goal can set; the rest are read, never aimed at. */
export const NUTRIENTS = ['energy', 'protein', 'carbohydrates', 'fat', 'fiber', 'water'] as const
export type GoalNutrient = (typeof NUTRIENTS)[number]
export type NutrientUnit = AllfitV1Schemas['NutrientValue']['unit']
export type NutrientGroup = 'macro' | 'detail' | 'vitamin' | 'mineral'

// Units and groups as `nutrition.nutrient_definitions` has them; exhaustive by type, so a
// nutrient added to the contract cannot be left without one. Names are in the dictionary.
export const UNIT_OF: Readonly<Record<NutrientCode, NutrientUnit>> = {
  energy: 'kcal',
  protein: 'g',
  carbohydrates: 'g',
  fat: 'g',
  fiber: 'g',
  water: 'ml',
  saturated_fat: 'g',
  trans_fat: 'g',
  cholesterol: 'mg',
  sodium: 'mg',
  sugars: 'g',
  vitamin_a: 'mcg',
  vitamin_c: 'mg',
  vitamin_d: 'mcg',
  vitamin_e: 'mg',
  vitamin_k: 'mcg',
  thiamin: 'mg',
  riboflavin: 'mg',
  niacin: 'mg',
  pantothenic_acid: 'mg',
  vitamin_b6: 'mg',
  vitamin_b12: 'mcg',
  folate: 'mcg',
  calcium: 'mg',
  iron: 'mg',
  magnesium: 'mg',
  phosphorus: 'mg',
  potassium: 'mg',
  zinc: 'mg',
  selenium: 'mcg',
  copper: 'mg',
}
export const NUTRIENT_GROUP: Readonly<Record<NutrientCode, NutrientGroup>> = {
  energy: 'macro',
  protein: 'macro',
  carbohydrates: 'macro',
  fat: 'macro',
  fiber: 'macro',
  water: 'macro',
  saturated_fat: 'detail',
  trans_fat: 'detail',
  cholesterol: 'detail',
  sodium: 'detail',
  sugars: 'detail',
  vitamin_a: 'vitamin',
  vitamin_c: 'vitamin',
  vitamin_d: 'vitamin',
  vitamin_e: 'vitamin',
  vitamin_k: 'vitamin',
  thiamin: 'vitamin',
  riboflavin: 'vitamin',
  niacin: 'vitamin',
  pantothenic_acid: 'vitamin',
  vitamin_b6: 'vitamin',
  vitamin_b12: 'vitamin',
  folate: 'vitamin',
  calcium: 'mineral',
  iron: 'mineral',
  magnesium: 'mineral',
  phosphorus: 'mineral',
  potassium: 'mineral',
  zinc: 'mineral',
  selenium: 'mineral',
  copper: 'mineral',
}
/**
 * Daily values for adults, Resolución 810 de 2021 art. 15 (table 9, needs; table 10,
 * maximums for saturated and trans fat, cholesterol and sodium). Sugars and water have none.
 */
const DAILY_VALUES: Readonly<Partial<Record<NutrientCode, number>>> = {
  energy: 2000,
  protein: 50,
  carbohydrates: 300,
  fat: 66,
  fiber: 28,
  saturated_fat: 20,
  trans_fat: 2.2,
  cholesterol: 300,
  sodium: 2000,
  vitamin_a: 800,
  vitamin_c: 83,
  vitamin_d: 15,
  vitamin_e: 9,
  vitamin_k: 65,
  thiamin: 1.15,
  riboflavin: 1.2,
  niacin: 15,
  pantothenic_acid: 5,
  vitamin_b6: 1.3,
  vitamin_b12: 2.4,
  folate: 400,
  calcium: 1000,
  iron: 20,
  magnesium: 310,
  phosphorus: 700,
  potassium: 4700,
  zinc: 11,
  selenium: 70,
  copper: 0.9,
}

const isGoalNutrient = (code: NutrientCode): code is GoalNutrient =>
  NUTRIENTS.some((one) => one === code)

const UNIT_TEXT: Readonly<Record<NutrientUnit, string>> = {
  kcal: 'kcal',
  g: 'g',
  mg: 'mg',
  mcg: 'µg',
  ml: 'ml',
}

/** «4,1 g», «0,32 mg», «2.456 kcal»: two decimals under one, one under ten, none above. */
export function nutrientFigure(
  value: number | undefined,
  unit: NutrientUnit,
  locale: Locale,
): string {
  if (value === undefined) return '—'
  const digits = value < 1 ? 2 : value < 10 ? 1 : 0
  const text = value.toLocaleString(intlLocale(locale), { maximumFractionDigits: digits })
  return `${text} ${UNIT_TEXT[unit]}`
}

/** What a nutrient is measured against: the person's goal for it, else the norm, else none. */
export function dailyReference(code: NutrientCode, targets: readonly GoalTarget[]): number | null {
  const target = isGoalNutrient(code)
    ? targets.find((one) => one.nutrient_code === code)
    : undefined
  return target ? goalValue(target) : (DAILY_VALUES[code] ?? null)
}
export const MEAL_TYPES: readonly MealType[] = ['breakfast', 'lunch', 'dinner', 'snack', 'other']
const figure = (value: number, locale: Locale) =>
  Math.round(value).toLocaleString(intlLocale(locale))

/**
 * HU-BO-033 c3: a meal a legal hold keeps was not deleted, and the person is told on what
 * ground and until when. The request stands: it is deleted once the hold ends.
 */
export function deletionHeldNote(held: MealDeletionHeld, locale: Locale): string {
  const text = textFor(locale).nutrition.held
  if (!held.hold) return text.pending
  const until = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'medium' }).format(
    new Date(held.hold.valid_to),
  )
  return text.kept(text.grounds[held.hold.reason_code], until)
}

/** The strong validator a correction carries, rebuilt from the meal's own revision. */
export const etagOf = (meal: Pick<NutritionMeal, 'id' | 'revision_number'>) =>
  `"nutrition-meal:${meal.id}:r${String(meal.revision_number)}"`

export type Totals = Partial<Record<NutrientCode, number>>

/** Each nutrient summed over what was written; one nobody wrote is absent, not zero. */
/** What a meal weighed, from the items recorded in grams. */
export const mealGrams = (items: readonly MealItem[]): number =>
  items.reduce(
    (sum, item) => sum + (item.quantity_unit === 'g' && item.quantity !== null ? item.quantity : 0),
    0,
  )

export function mealTotals(items: readonly MealItem[]): Totals {
  const totals: Totals = {}
  for (const item of items) {
    for (const nutrient of item.nutrients) {
      totals[nutrient.nutrient_code] = (totals[nutrient.nutrient_code] ?? 0) + nutrient.value
    }
  }
  return totals
}

/** What the day recorded of one nutrient; a day with nothing of it ate none of it. */
export function eatenFor(summary: DailySummary | undefined, code: NutrientCode): number {
  return summary?.nutrient_totals.find((total) => total.nutrient_code === code)?.value ?? 0
}

/** The figure a goal is read against: its exact value, its bound, or a range's top. */
export function goalValue(target: GoalTarget): number {
  return (
    (target.mode === 'exact'
      ? target.exact
      : target.mode === 'minimum'
        ? target.minimum
        : target.maximum) ?? 0
  )
}

/** That figure and how it reads: «2.300», «mín. 120», «220–260». */
export function goalFigure(
  target: GoalTarget,
  locale: Locale,
): { readonly value: number; readonly label: string } {
  const value = goalValue(target)
  const text = textFor(locale).nutrition
  switch (target.mode) {
    case 'exact':
      return { value, label: figure(value, locale) }
    case 'minimum':
      return { value, label: text.minimum(figure(value, locale)) }
    case 'maximum':
      return { value, label: text.maximum(figure(value, locale)) }
    case 'range':
      return {
        value,
        label: `${figure(target.minimum ?? 0, locale)}–${figure(value, locale)}`,
      }
  }
}

/** What is left against the goal, never below zero, and how much of it was eaten. */
export function remainingFor(
  target: GoalTarget,
  eaten: number,
): { readonly left: number; readonly share: number } {
  // A range is reached at its minimum, which is what the energy card counts down to;
  // counting to its maximum put two different «what is left» on Comida (TECH-379).
  const value = target.mode === 'range' ? (target.minimum ?? 0) : goalValue(target)
  if (value <= 0) return { left: 0, share: 1 }
  return {
    left: Math.max(0, Math.round(value - eaten)),
    share: Math.min(1, Math.round((eaten / value) * 100) / 100),
  }
}

/**
 * The line under a macro card's eaten figure: what it is measured against.
 * «De mín. 120 g» reads with the figure above it — 100 g, de mín. 120 g — and stands
 * on its own line, so it starts with a capital.
 */
export function goalLine(goal: GoalTarget | undefined, unit: string, locale: Locale): string {
  const text = textFor(locale).nutrition
  return goal ? text.goalLine(goalFigure(goal, locale).label, unit) : text.noGoal
}

/** Where the day stands against an energy range, and the arc that draws it. */
export type RangeProgress = {
  /** Where the eaten, the minimum and the maximum fall on the arc, from 0 to 1. */
  readonly eatenAt: number
  readonly lowAt: number
  readonly highAt: number
} & (
  | { readonly state: 'below'; readonly fromLow: number; readonly fromHigh: number }
  | { readonly state: 'within'; readonly fromHigh: number }
  | { readonly state: 'above'; readonly over: number }
)

/**
 * A range goal against what was eaten; null for any other kind of goal.
 *
 * The arc puts the maximum at four fifths of its length, so a day that goes past the
 * range still has somewhere to be drawn instead of pinning at the end.
 */
export function rangeProgress(target: GoalTarget, eaten: number): RangeProgress | null {
  if (target.mode !== 'range' || target.minimum === null || target.maximum === null) return null
  const low = target.minimum
  const high = target.maximum
  const length = high / 0.8
  const at = (value: number) => (length <= 0 ? 0 : Math.min(1, Math.max(0, value / length)))
  const marks = { eatenAt: at(eaten), lowAt: at(low), highAt: at(high) }
  if (eaten < low) {
    return {
      ...marks,
      state: 'below',
      fromLow: Math.round(low - eaten),
      fromHigh: Math.round(high - eaten),
    }
  }
  if (eaten <= high) return { ...marks, state: 'within', fromHigh: Math.round(high - eaten) }
  return { ...marks, state: 'above', over: Math.round(eaten - high) }
}

export interface RangeCardCopy {
  /** The one figure that matters now: missing, margin or excess, in kcal. */
  readonly figure: string
  readonly line: string
  /** Inside the ring: share of the minimum, «En meta», or the excess. */
  readonly center: string
  readonly centerLabel: string
  readonly detail: string
  readonly over: boolean
}

/**
 * What the range card says (NE-2). The big figure answers the question of the moment and
 * the range is said once, in the detail line, so an empty day does not repeat it.
 */
export function rangeCardCopy(
  target: GoalTarget,
  eaten: number,
  range: RangeProgress,
  locale: Locale,
): RangeCardCopy {
  const figure = (value: number) => Math.round(value).toLocaleString(intlLocale(locale))
  const text = textFor(locale).nutrition
  const low = target.minimum ?? 0
  const high = target.maximum ?? 0
  const span = `${figure(low)}–${figure(high)}`
  const detail = text.goal(span)
  if (range.state === 'below') {
    const share = low > 0 ? Math.round((eaten / low) * 100) : 0
    return {
      figure: figure(range.fromLow),
      line: text.range.belowLine,
      center: `${String(share)}%`,
      centerLabel: text.range.belowCenter,
      detail,
      over: false,
    }
  }
  if (range.state === 'within') {
    return {
      figure: figure(range.fromHigh),
      line: text.range.withinLine,
      center: text.range.withinCenter,
      centerLabel: span,
      detail: text.range.eaten(figure(eaten)),
      over: false,
    }
  }
  return {
    figure: figure(range.over),
    line: text.range.aboveLine,
    center: `+${figure(range.over)}`,
    centerLabel: text.range.aboveCenter,
    detail,
    over: true,
  }
}

const localHour = (iso: string, timeZone: string) =>
  Number(
    new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(
      new Date(iso),
    ),
  )

/** The meal the hour is asking for, and what the day still has room for. */
export function mealPrompt(
  now: string,
  timeZone: string,
  left: Partial<Record<'energy' | 'protein', number | null>>,
  logged: readonly MealType[],
  locale: Locale,
): { readonly type: MealType; readonly title: string; readonly detail: string | null } {
  const hour = localHour(now, timeZone)
  const text = textFor(locale).nutrition.prompt
  const byHour: MealType =
    hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : hour < 19 ? 'snack' : 'dinner'
  const [type, title]: readonly [MealType, string] =
    byHour !== 'snack' && logged.includes(byHour)
      ? ['snack', text.more]
      : hour < 11
        ? ['breakfast', text.breakfast]
        : hour < 16
          ? ['lunch', text.lunch]
          : hour < 19
            ? ['snack', text.snack]
            : ['dinner', text.dinner]
  const parts = [
    typeof left.energy === 'number' ? `${figure(left.energy, locale)} kcal` : null,
    typeof left.protein === 'number' ? text.protein(figure(left.protein, locale)) : null,
  ].filter((part): part is string => part !== null)
  return { type, title, detail: parts.length > 0 ? text.left(parts.join(' · ')) : null }
}

/** The mean over the days with something recorded: an empty day is no evidence. */
export function averageOfLogged(
  days: readonly DailySummary[],
  code: NutrientCode,
): { readonly value: number | null; readonly days: number } {
  const logged = days.filter((one) => (one.meal_count ?? 0) > 0)
  const values = logged
    .map((one) => one.nutrient_totals.find((total) => total.nutrient_code === code)?.value)
    .filter((value): value is number => value !== undefined)
  if (values.length === 0) return { value: null, days: logged.length }
  return {
    value: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length),
    days: logged.length,
  }
}

const dateOf = (iso: string) => {
  const [year = 1970, month = 1, day = 1] = iso.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

/** Whole days from `date` to `today`: 0 is today, 1 is yesterday. */
export function daysBefore(date: string, today: string): number {
  return Math.round((dateOf(today).getTime() - dateOf(date).getTime()) / 86_400_000)
}

/** «Hoy», «Ayer», «Domingo 27». */
export function dayTitle(date: string, today: string, locale: Locale): string {
  const text = textFor(locale).nutrition
  const days = daysBefore(date, today)
  if (days === 0) return text.today
  if (days === 1) return text.yesterday
  const at = dateOf(date)
  return text.dayTitle(text.weekdays[at.getUTCDay()] ?? '', at.getUTCDate())
}

/**
 * The food tab's title: its own name, then the day it shows. «Hoy» alone read as the
 * first tab, which is called that (TECH-407).
 */
export function foodTitle(date: string, today: string, locale: Locale): string {
  return `${textFor(locale).training.tabs.food} · ${dayTitle(date, today, locale)}`
}

/**
 * What the camera says when a photo was not recognised. A day of recognitions used up is
 * not a failure: the API answers 429 past thirty in 24 hours (TECH-405), and the person
 * logs the meal by hand meanwhile.
 */
export function recognitionFailure(
  cause: unknown,
  words: Pick<Dictionary['nutrition']['capture'], 'quotaReached' | 'recognitionFailed'>,
): string {
  return cause instanceof ApiError && cause.failure === 'rate-limited'
    ? words.quotaReached
    : words.recognitionFailed
}

/** Days before today with nothing recorded: one is named, several are counted. */
export function emptyDaysNote(
  days: readonly DailySummary[],
  today: string,
  locale: Locale,
): string | null {
  const text = textFor(locale).nutrition
  const empty = days.filter((one) => one.meal_count === 0 && one.local_date < today)
  const [only] = empty
  if (!only) return null
  if (empty.length > 1) return text.emptyDays(empty.length)
  return text.emptyDay(text.weekdays[dateOf(only.local_date).getUTCDay()] ?? '')
}

/** The day before and after taking one meal out of it, for what both recorded. */
export function dayAfterDeleting(
  summary: DailySummary | undefined,
  meal: NutritionMeal,
): Partial<Record<NutrientCode, { readonly before: number; readonly after: number }>> {
  const removed = mealTotals(meal.items)
  const outcome: Partial<Record<NutrientCode, { before: number; after: number }>> = {}
  for (const total of summary?.nutrient_totals ?? []) {
    const minus = removed[total.nutrient_code]
    if (minus === undefined) continue
    outcome[total.nutrient_code] = {
      before: Math.round(total.value),
      after: Math.max(0, Math.round(total.value - minus)),
    }
  }
  return outcome
}

// ———————————————————————————————————————— the goal form (N-6)

export type FormMode = 'exact' | 'minimum' | 'maximum' | 'range' | 'none'
export interface FormTarget {
  readonly mode: FormMode
  /** The exact value or the minimum. */
  readonly low: number | null
  /** The maximum. */
  readonly high: number | null
}
export type GoalForm = Readonly<Record<GoalNutrient, FormTarget>>

/** The form's targets as the contract takes them; «sin meta» leaves the nutrient out. */
export function targetsFromForm(form: GoalForm): GoalTarget[] {
  const targets: GoalTarget[] = []
  for (const code of NUTRIENTS) {
    const { mode, low, high } = form[code]
    const base = {
      nutrient_code: code,
      unit: UNIT_OF[code],
      minimum: null,
      maximum: null,
      exact: null,
    }
    if (mode === 'exact' && low !== null) targets.push({ ...base, mode, exact: low } as GoalTarget)
    if (mode === 'minimum' && low !== null)
      targets.push({ ...base, mode, minimum: low } as GoalTarget)
    if (mode === 'maximum' && high !== null)
      targets.push({ ...base, mode, maximum: high } as GoalTarget)
    if (mode === 'range' && low !== null && high !== null) {
      targets.push({ ...base, mode, minimum: low, maximum: high } as GoalTarget)
    }
  }
  return targets
}

/** A published goal opened in the form: what it has not, it has no goal for. */
export function formFromGoal(targets: readonly GoalTarget[]): GoalForm {
  const form = {} as Record<NutrientCode, FormTarget>
  for (const code of NUTRIENTS) {
    const target = targets.find((one) => one.nutrient_code === code)
    form[code] = !target
      ? { mode: 'none', low: null, high: null }
      : target.mode === 'exact'
        ? { mode: 'exact', low: target.exact, high: null }
        : target.mode === 'maximum'
          ? { mode: 'maximum', low: null, high: target.maximum }
          : { mode: target.mode, low: target.minimum, high: target.maximum }
  }
  return form
}

// ———————————————————————————————————————— the flow

export interface NutritionTransport {
  recordMeal(command: CommandHeaders, meal: MealCreate): Promise<NutritionMeal>
  readMeal(mealId: string): Promise<NutritionMeal>
  listMeals(from: string, to: string): Promise<MealPage>
  reviseMeal(
    command: CommandHeaders,
    mealId: string,
    ifMatch: string,
    patch: MealPatch,
  ): Promise<NutritionMeal>
  /** Null once deleted; what keeps it otherwise. */
  deleteMeal(command: CommandHeaders, mealId: string): Promise<MealDeletionHeld | null>
  readDays(from: string, to: string, timezone: string): Promise<DailySummaryPage>
  readGoals(): Promise<Goals>
  publishGoal(command: CommandHeaders, targets: readonly GoalTarget[]): Promise<GoalVersion>
  decideGoal(
    command: CommandHeaders,
    goalVersionId: string,
    decision: 'accepted' | 'rejected',
  ): Promise<GoalDecision>
  searchFoods(query: string): Promise<FoodPage>
  frequentFoods(): Promise<FrequentFoodPage>
  recognize(photo: PhotoUpload): Promise<RecognitionResult>
  readConsent(): Promise<RecognitionConsentState>
  acceptConsent(command: CommandHeaders, version: string): Promise<RecognitionConsentState>
}

export interface NutritionFlow {
  /** `draft` names what is being saved, so a retry reuses its key and records it once. */
  recordMeal(draft: string, meal: MealCreate): Promise<NutritionMeal>
  readMeal(mealId: string): Promise<NutritionMeal>
  listMeals(from: string, to: string): Promise<MealPage>
  /** Corrects the meal as it was read; a 409 means that part of it changed somewhere else. */
  reviseMeal(read: NutritionMeal, change: MealChange): Promise<NutritionMeal>
  /** Null once deleted; a legal hold may keep it, and then it says why and until when. */
  deleteMeal(mealId: string): Promise<MealDeletionHeld | null>
  readDays(from: string, to: string, timezone: string): Promise<DailySummaryPage>
  readGoals(): Promise<Goals>
  publishGoal(targets: readonly GoalTarget[]): Promise<GoalVersion>
  decideGoal(goalVersionId: string, decision: 'accepted' | 'rejected'): Promise<GoalDecision>
  searchFoods(query: string): Promise<FoodPage>
  frequentFoods(): Promise<FrequentFoodPage>
  /** Nothing is stored: the person reviews what comes back and saves a meal (ADR-041). */
  recognize(photo: PhotoUpload): Promise<RecognitionResult>
  readConsent(): Promise<RecognitionConsentState>
  acceptConsent(version: string): Promise<RecognitionConsentState>
}

interface Recording {
  readonly command: CommandHeaders
  readonly meal: MealCreate
  /** A change was sent after it, so the meal may no longer be the one recorded. */
  readonly corrected: boolean
}
interface Revision {
  readonly command: CommandHeaders
  readonly read: NutritionMeal
  readonly patch: MealPatch
}

const same = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other)
const isConflict = (cause: unknown) => cause instanceof ApiError && cause.failure === 'conflict'
/** The API said no, so nothing was saved; without an answer nobody knows. */
const refused = (cause: unknown) => cause instanceof ApiError && !unreachable(cause)

const CONTENT = ['meal_type', 'note', 'items'] as const
// The address is signed again on every read; the photo is what comes before the signature.
const photoOf = (meal: NutritionMeal) => meal.photo?.url.split('?')[0]

/** Whether what a patch replaces is still as it was read, though the meal has moved on. */
function stillStands(patch: MealPatch, read: NutritionMeal, now: NutritionMeal): boolean {
  const replacesContent = CONTENT.some((part) => part in patch)
  const replacesPhoto = 'photo' in patch || patch.remove_photo === true
  return (
    (!replacesContent || CONTENT.every((part) => same(read[part], now[part]))) &&
    (!replacesPhoto || photoOf(read) === photoOf(now))
  )
}

const contentOf = ({ meal_type, note = null, items, recognized_by }: MealCreate): MealPatch => ({
  meal_type,
  note,
  items,
  ...(recognized_by ? { recognized_by } : {}),
})

export function createNutritionFlow(dependencies: {
  readonly transport: NutritionTransport
  readonly newCommand: () => CommandHeaders
}): NutritionFlow {
  const { transport, newCommand } = dependencies
  // Held until the command lands: creating twice, deleting twice or deciding twice is
  // never what a retry over a dropped connection means.
  const held = new Map<string, CommandHeaders>()
  const once = async <T>(id: string, send: (command: CommandHeaders) => Promise<T>): Promise<T> => {
    const command = held.get(id) ?? newCommand()
    held.set(id, command)
    const answer = await send(command)
    held.delete(id)
    return answer
  }

  const recordings = new Map<string, Recording>()
  const revisions = new Map<string, Revision>()

  // A meal's photo goes up on its own and moves the revision: that is not another device.
  const sendRevision = async ({ command, read, patch }: Revision): Promise<NutritionMeal> => {
    let from = read
    for (;;) {
      try {
        return await transport.reviseMeal(command, read.id, etagOf(from), patch)
      } catch (cause) {
        if (!isConflict(cause)) throw cause
        const now = await transport.readMeal(read.id)
        const moved = now.revision_number !== from.revision_number
        if (!moved || !stillStands(patch, read, now)) throw cause
        from = now
      }
    }
  }

  const settleRevision = async (revision: Revision): Promise<NutritionMeal> => {
    const { id } = revision.read
    revisions.set(id, revision)
    try {
      const revised = await sendRevision(revision)
      revisions.delete(id)
      return revised
    } catch (cause) {
      if (refused(cause)) revisions.delete(id)
      throw cause
    }
  }

  const reviseMeal = async (read: NutritionMeal, change: MealChange): Promise<NutritionMeal> => {
    const unanswered = revisions.get(read.id)
    const settled = unanswered ? await settleRevision(unanswered) : undefined
    if (settled && same(unanswered?.patch, change(read))) return settled
    const from = settled ?? read
    const patch = change(from)
    return patch ? settleRevision({ command: newCommand(), read: from, patch }) : from
  }

  const recordMeal = async (draft: string, meal: MealCreate): Promise<NutritionMeal> => {
    const first = recordings.get(draft) ?? { command: newCommand(), meal, corrected: false }
    recordings.set(draft, first)
    let recorded: NutritionMeal
    try {
      recorded = await transport.recordMeal(first.command, first.meal)
    } catch (cause) {
      // Kept on a conflict: the command may still be on its way, and a new one logs it twice.
      if (refused(cause) && !isConflict(cause)) recordings.delete(draft)
      throw cause
    }
    if (first.corrected || !same(first.meal, meal)) {
      recordings.set(draft, { ...first, corrected: true })
      recorded = await reviseMeal(recorded, () => contentOf(meal))
    }
    recordings.delete(draft)
    return recorded
  }

  return {
    recordMeal,
    readMeal: (mealId) => transport.readMeal(mealId),
    listMeals: (from, to) => transport.listMeals(from, to),
    reviseMeal,
    deleteMeal: (mealId) =>
      once(`delete:${mealId}`, (command) => transport.deleteMeal(command, mealId)),
    readDays: (from, to, timezone) => transport.readDays(from, to, timezone),
    readGoals: () => transport.readGoals(),
    publishGoal: (targets) => transport.publishGoal(newCommand(), targets),
    decideGoal: (goalVersionId, decision) =>
      once(`decide:${goalVersionId}`, (command) =>
        transport.decideGoal(command, goalVersionId, decision),
      ),
    searchFoods: (query) => transport.searchFoods(query),
    frequentFoods: () => transport.frequentFoods(),
    recognize: (photo) => transport.recognize(photo),
    readConsent: () => transport.readConsent(),
    acceptConsent: (version) =>
      once(`consent:${version}`, (command) => transport.acceptConsent(command, version)),
  }
}

// ———————————————————————————————————————— a proposal (N-3b)

const UNIT_LABEL = { kcal: 'kcal', g: 'g', mg: 'mg', mcg: 'µg', ml: 'ml' } as const

/** «2.300 kcal», «mín. 150 g», «220–260 g». */
export function targetText(target: GoalTarget, locale: Locale): string {
  return `${goalFigure(target, locale).label} ${UNIT_LABEL[target.unit]}`
}

const sameTarget = (one: GoalTarget, other: GoalTarget) =>
  one.mode === other.mode &&
  one.minimum === other.minimum &&
  one.maximum === other.maximum &&
  one.exact === other.exact

/** What a nutrient is now against what the proposal would make it. */
export function compareTarget(
  now: GoalTarget | undefined,
  proposed: GoalTarget | undefined,
  locale: Locale,
): string {
  const text = textFor(locale).nutrition
  if (!now && proposed) return text.compare.added(targetText(proposed, locale))
  if (now && !proposed) return text.compare.dropped(targetText(now, locale))
  if (!now || !proposed) return text.noGoal
  if (sameTarget(now, proposed)) return text.compare.unchanged(targetText(now, locale))
  return `${goalFigure(now, locale).label} → ${targetText(proposed, locale)}`
}

/** Whether the proposal leaves a nutrient's goal exactly as it is now. */
export const unchangedTarget = (
  now: GoalTarget | undefined,
  proposed: GoalTarget | undefined,
): boolean => now !== undefined && proposed !== undefined && sameTarget(now, proposed)
