/**
 * The meal the assistant puts together in Space (HU-SP-135; OP-ITL-028, OP-ITL-029): the
 * rules its line on Comida and its screen branch on, apart from the transport so the test
 * runner can load them.
 *
 * **The line is silent when there is nothing to offer.** It speaks only today, to
 * somebody who authorized the assistant and has not turned it off, whose goal has protein
 * still to reach and whose day has room for a meal. The two floors are the server's own,
 * so the line does not offer what the answer would then say is not there.
 *
 * **Asking waits on a model, and a try that fails did not count.** Whatever is not a
 * meal, one of the two empty answers or a refusal with a way out is the same thing to the
 * person: nothing was kept, and the next try is a new command.
 *
 * **Every figure is the server's.** The card rounds what the answer carries; it works
 * nothing out, and a nutrient the catalogue does not give is left out, never a zero.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import { intlLocale, type Dictionary, type Locale } from '../i18n'
import { ApiError } from './api-error'
import type { AssistantLevel } from './assistant-said'
import { mealTotals, type GoalTarget, type MealType, type NutritionMeal } from './nutrition'
import type { SavedMeal } from './saved-meal'

export type MealSuggestion = AllfitV1Schemas['MealSuggestion']
export type MealSuggestionAnswer = AllfitV1Schemas['MealSuggestionAnswer']
export type SuggestedMealType = AllfitV1Schemas['SuggestedMealType']

/** Less protein than this is not a meal's worth: the server answers «nothing left». */
export const WORTH_A_MEAL_G = 10
/** Less room than this fits no meal, whatever it is made of. */
export const ROOM_FOR_A_MEAL_KCAL = 100

const SUGGESTED: readonly string[] = ['breakfast', 'lunch', 'dinner', 'snack']

export function isSuggestedMeal(value: unknown): value is SuggestedMealType {
  return typeof value === 'string' && SUGGESTED.includes(value)
}

// ———————————————————————————————————————— the line on Comida

export interface MealOfferInput {
  /** The day drawn is today: nobody plans a meal for yesterday. */
  readonly onToday: boolean
  readonly consented: boolean
  /** Undefined until it has answered: nothing is said before it has. */
  readonly level: AssistantLevel | undefined
  readonly protein: GoalTarget | undefined
  readonly energy: GoalTarget | undefined
  readonly eaten: { readonly protein: number; readonly energy: number }
  /** The meal the hour is asking for. */
  readonly type: MealType
}

export interface MealOffer {
  readonly type: SuggestedMealType
  readonly leftG: number
  readonly line: string
}

export function mealOffer(input: MealOfferInput, text: Dictionary): MealOffer | null {
  if (!input.onToday || !input.consented) return null
  if (input.level === undefined || input.level === 'off') return null

  // What a goal asks to reach: its minimum or its exact figure. A ceiling asks nothing.
  const reach = input.protein?.minimum ?? input.protein?.exact ?? null
  if (reach === null) return null
  // Read before rounding, as the server reads it: 9.6 g left is not a meal's worth.
  const left = reach - input.eaten.protein
  if (left < WORTH_A_MEAL_G) return null
  const leftG = Math.round(left)

  // The most her day takes; a goal that is only a minimum has no top.
  const top = input.energy?.maximum ?? input.energy?.exact ?? null
  if (top !== null && top - input.eaten.energy < ROOM_FOR_A_MEAL_KCAL) return null

  const type = isSuggestedMeal(input.type) ? input.type : 'snack'
  const words = text.assistant.meal
  return { type, leftG, line: words.offer(String(leftG), words.nouns[type]) }
}

// ———————————————————————————————————————— asking

export type MealOutcome =
  | { readonly kind: 'suggested'; readonly suggestion: MealSuggestion }
  | { readonly kind: 'nothing-left' }
  | { readonly kind: 'nothing-logged' }
  /** Her foods give no other option: trying again would end the same. */
  | { readonly kind: 'nothing-new' }
  | { readonly kind: 'needs-consent' }
  | { readonly kind: 'needs-plan' }
  | { readonly kind: 'ceiling' }
  /** Nothing was kept and the try did not count. The next one is a new command. */
  | { readonly kind: 'failed' }

export function mealOutcome(answer: MealSuggestionAnswer): MealOutcome {
  if (answer.outcome !== 'suggested') return { kind: answer.outcome }
  return answer.suggestion
    ? { kind: 'suggested', suggestion: answer.suggestion }
    : { kind: 'failed' }
}

export function mealFailure(cause: unknown): MealOutcome {
  if (!(cause instanceof ApiError)) return { kind: 'failed' }
  if (cause.failure === 'consent-required') return { kind: 'needs-consent' }
  if (cause.failure === 'plan-limit') return { kind: 'needs-plan' }
  if (cause.failure === 'rate-limited') return { kind: 'ceiling' }
  return { kind: 'failed' }
}

// ———————————————————————————————————————— the card

export type MealAction = 'add' | 'another' | 'retry' | 'log' | 'authorize' | 'upgrade'

export interface MealView {
  /** The state the assistant's mark is drawn in; none is its rest. */
  readonly mark: 'thinking' | 'alert' | undefined
  readonly label: string
  readonly title: string
  readonly body: string | null
  readonly actions: readonly MealAction[]
}

export interface MealInput {
  readonly asking: boolean
  /** What the last try answered; undefined before the first one has. */
  readonly outcome: MealOutcome | undefined
  readonly type: SuggestedMealType
}

/** One sentence and the way out it has: every state of the screen. */
export function mealView(input: MealInput, text: Dictionary): MealView {
  const words = text.assistant.meal
  const label = words.label(text.nutrition.meals[input.type])
  const outcome = input.outcome
  if (input.asking || outcome === undefined) {
    return { mark: 'thinking', label, ...words.asking, actions: [] }
  }
  const plain = { mark: undefined, label } as const
  switch (outcome.kind) {
    case 'suggested':
      return {
        ...plain,
        title: outcome.suggestion.title,
        body: null,
        actions: outcome.suggestion.added_at === null ? ['add', 'another'] : ['another'],
      }
    case 'nothing-left':
      return { ...plain, ...words.nothingLeft, actions: [] }
    case 'nothing-logged':
      return { ...plain, ...said(words.nothingLogged), actions: ['log'] }
    case 'nothing-new':
      return { ...plain, ...words.nothingNew, actions: ['log'] }
    case 'needs-consent':
      return { ...plain, ...said(words.needsConsent), actions: ['authorize'] }
    case 'needs-plan':
      return { ...plain, ...said(words.locked), actions: ['upgrade'] }
    case 'ceiling':
      return { ...plain, ...words.ceiling, actions: [] }
    case 'failed':
      return { ...plain, mark: 'alert', ...said(words.failed), actions: ['retry'] }
  }
}

const said = ({ title, body }: { title: string; body: string }) => ({ title, body })

export interface MealFigures {
  /** «Unos 50 g de proteína · 354 kcal». */
  readonly summary: string
  readonly rows: readonly { readonly key: string; readonly name: string; readonly amount: string }[]
}

export function mealFigures(
  suggestion: MealSuggestion,
  text: Dictionary,
  locale: Locale,
): MealFigures {
  const words = text.assistant.meal
  const whole = (value: number) => Math.round(value).toLocaleString(intlLocale(locale))
  const { protein_g: protein, energy_kcal: energy } = suggestion.totals
  return {
    summary: words.figures(whole(protein ?? 0), energy === null ? null : whole(energy)),
    rows: suggestion.items.map((item) => ({
      key: String(item.position),
      name: item.name,
      amount: words.grams(whole(item.grams)),
    })),
  }
}

// ———————————————————————————————————————— adding it

/** What Comida is handed once the suggestion is a meal: «Cena guardada · 354 kcal». */
export function savedFrom(meal: NutritionMeal): SavedMeal {
  return { id: meal.id, type: meal.meal_type, kcal: mealTotals(meal.items).energy ?? null }
}

/** Already a meal, another day, or gone: none can be added again, so another is asked for. */
export function addFailure(cause: unknown, text: Dictionary): string {
  const words = text.assistant.meal
  const gone =
    cause instanceof ApiError && (cause.failure === 'conflict' || cause.failure === 'not-found')
  return gone ? words.addGone : words.addFailed
}
