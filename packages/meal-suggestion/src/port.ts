/**
 * What putting a meal together means to Allfit, in Allfit's words (ADR-053, ADR-057).
 *
 * A person asks for a meal that brings her nearer to the protein her own goal asks of the
 * day. The database reads her day (`DayLogged`): what the goal still asks for, the energy
 * it has room for and the foods she herself has logged. This package turns that into the
 * one thing a model is shown (`MealDocument`), holds the model's answer to it and works
 * out how much of each food.
 *
 * - **`MealDocument` is the context contract** (ADR-053, decision 6), and `CONTRACT` is
 *   its version. A field that is not in it does not reach a model, whatever the database
 *   read. It holds no name of hers, no date and no identifier: a food is `f1`, and the
 *   model is told about «the person».
 * - **The model chooses; it does not count.** It answers which of her foods make a meal
 *   for that hour and what to call it. The grams come from her own usual amounts
 *   (`portions.ts`), and every figure she reads is worked out from the catalogue by the
 *   database. A number in the answer is a refused answer.
 * - **Only foods she has logged.** The platform keeps no allergy and nothing she does not
 *   eat, so what a model may choose from is what she already chose herself.
 *
 * The port test from AGENTS.md: a suggester for any vendor could be written without
 * touching this file.
 */

/** The version of the context contract a run records (ADR-053, decision 6). */
export const CONTRACT = 'meal-suggestion/1'

export const LANGUAGES = ['es', 'en'] as const
export type Language = (typeof LANGUAGES)[number]

/** The four meals of a day a suggestion can be for; «other» is nothing to plan. */
export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'] as const
export type MealType = (typeof MEAL_TYPES)[number]

// ———————————————————————————————————————— what the database read

/** A food or a product of the catalogue: exactly one of the two. */
export interface FoodRef {
  readonly foodId: string | null
  readonly productId: string | null
}

export interface FoodLogged extends FoodRef {
  readonly name: string
  readonly kind: 'ingredient' | 'dish' | 'product'
  /** How many times she has logged it. */
  readonly times: number
  readonly eatenToday: boolean
  /** The last amount she logged in grams; null when she never measured it in grams. */
  readonly lastGrams: number | null
  /** The catalogue's usual portion; null when it gives none. */
  readonly portionGrams: number | null
  /** A nutrient the catalogue does not give is unknown: null, not zero. */
  readonly per100g: {
    readonly energyKcal: number | null
    readonly proteinG: number | null
    readonly carbohydratesG: number | null
    readonly fatG: number | null
  }
  /** The meals she has had it at, the most frequent first. */
  readonly mealTypes: readonly string[]
}

export interface DayLogged {
  /** Her day, in her own time zone. */
  readonly localDate: string
  readonly mealType: MealType
  /** Null when her goal has no protein to reach. */
  readonly proteinGoalG: number | null
  /** The goal minus what she has eaten today; below zero once she is past it. */
  readonly proteinLeftG: number | null
  /** What her goal's ceiling of energy still has room for; null when it has no ceiling. */
  readonly energyLeftKcal: number | null
  /** The most logged first. */
  readonly foods: readonly FoodLogged[]
  /** The meals she was already offered today, each as its foods. */
  readonly suggestedToday: readonly (readonly FoodRef[])[]
}

// ———————————————————————————————————————— what a model is shown

export interface FoodInDocument {
  /** What the model answers with: `f1`, `f2`… An identifier never travels. */
  readonly ref: string
  readonly name: string
  readonly kind: 'ingredient' | 'dish' | 'product'
  /** The amount she usually has, in grams, and what that amount carries. */
  readonly usual_grams: number
  readonly protein_g: number
  readonly kcal: number
  readonly times_logged: number
  readonly usually_at: readonly MealType[]
  readonly eaten_today: boolean
}

export interface MealDocument {
  readonly language: Language
  readonly meal: MealType
  readonly protein_left_g: number
  /** Null when her goal sets no ceiling of energy. */
  readonly kcal_left: number | null
  readonly foods: readonly FoodInDocument[]
  /** Combinations she was already offered today, by `ref`. */
  readonly already_suggested_today: readonly (readonly string[])[]
}

/** A food the model may choose, with what working out its amount needs. */
export interface Candidate extends FoodRef {
  readonly ref: string
  /** Her last amount in grams, else the catalogue's portion, else a hundred grams. */
  readonly usualGrams: number
  readonly proteinPer100g: number
  readonly energyPer100g: number
}

/** One request: what the model is shown, and what stays here to finish the answer. */
export interface MealRequest {
  readonly document: MealDocument
  readonly candidates: readonly Candidate[]
  readonly proteinLeftG: number
  readonly energyLeftKcal: number | null
}

/**
 * - `ask`: there is a meal to put together.
 * - `nothing-left`: her goal has no protein to reach, she reached it, or her day has no
 *   energy left for a meal.
 * - `nothing-logged`: she has logged no food of the catalogue a meal could be made of.
 */
export type DayRead =
  | { readonly kind: 'ask'; readonly request: MealRequest }
  | { readonly kind: 'nothing-left' }
  | { readonly kind: 'nothing-logged' }

// ———————————————————————————————————————— what comes back

/** The model's whole answer. */
export interface MealPicked {
  readonly title: string
  readonly foods: readonly string[]
}

export interface MealItem extends FoodRef {
  /** Worked out here from her usual amount; a multiple of five. */
  readonly grams: number
}

export interface MealSuggested {
  readonly title: string
  readonly items: readonly MealItem[]
}

export interface Suggested {
  readonly suggestion: MealSuggested
  /** The exact model that chose, route included (ADR-018). */
  readonly model: string
  /** Null when the vendor did not count. */
  readonly tokens: { readonly input: number; readonly output: number } | null
}

/**
 * - `unavailable`: the model did not answer, or could not be asked; later may work.
 * - `refused`: it answered, and the answer may not be shown.
 */
export type SuggestionFailure = 'unavailable' | 'refused'

/** The rule a refused answer broke (`validate.ts`, `portions.ts`). */
export const REFUSALS = [
  'shape',
  'no-food',
  'too-many',
  'unknown-food',
  'repeated-food',
  'repeated-suggestion',
  'title-length',
  'figure',
  'link',
  'markup',
  'claim',
  'too-little-protein',
  'over-energy',
] as const
export type RefusalReason = (typeof REFUSALS)[number]

/**
 * It says which rule was broken and never what the answer said: a suggestion is about
 * what a person eats, and an error can reach a log.
 */
export class SuggestionError extends Error {
  readonly failure: SuggestionFailure
  /** Null when the model did not answer. */
  readonly reason: RefusalReason | null
  /** What the failed request consumed, when the vendor had already counted it. */
  readonly tokens: Suggested['tokens']

  constructor(
    failure: SuggestionFailure,
    options: {
      readonly reason?: RefusalReason | undefined
      readonly cause?: unknown
      readonly tokens?: Suggested['tokens'] | undefined
    } = {},
  ) {
    const reason = options.reason ?? null
    super(`meal suggestion failed: ${failure}${reason ? `: ${reason}` : ''}`, {
      cause: options.cause,
    })
    this.name = 'SuggestionError'
    this.failure = failure
    this.reason = reason
    this.tokens = options.tokens ?? null
  }
}

export interface MealSuggester {
  /**
   * `model` is the one the route names, vendor included, as a run records it. Fails
   * closed with `SuggestionError`; a made-up meal is never an answer.
   */
  suggest(request: MealRequest, model: string, signal?: AbortSignal): Promise<Suggested>
}
