/**
 * The meal the assistant puts together, for the person herself (HU-SP-135; ADR-053,
 * ADR-057).
 *
 * **Asking is two transactions with the model between them.** PostgreSQL decides first,
 * under her own lock: whether anybody answers for this capability, her plan, her consent
 * in force, her ceiling of the day. Only then does it read her day and open a run. The
 * model is asked with no transaction open, and a second transaction closes the run and
 * keeps the meal. Whatever happens after a run opens, this layer closes it: a run left
 * open would hold a place under her ceiling.
 *
 * **Which model answers is the route's to say.** PostgreSQL names it when it opens the
 * run, from the route a passed evaluation put there, and the suggester is asked as that
 * model. With no route the answer is «closed» and nothing was decided or read.
 *
 * **Nothing is made up.** When the model does not answer, or its answer breaks a rule of
 * the package that checks it, or PostgreSQL refuses what it chose, the run ends as a
 * failure and she is told no meal can be put together now. What a refused answer said is
 * never kept and never logged; the run keeps its cost.
 *
 * **Running out of options is an answer, not a failure.** With few foods logged and the
 * good combinations already offered, what is left brings little protein or repeats one.
 * Trying again would end the same, so she is told `nothing-new` and can log other foods.
 * The run is a refused one like any other, and takes no place under her ceiling.
 *
 * **Adding it is hers to do, and PostgreSQL's to record.** The device names the
 * suggestion and its zone; what was eaten is what the suggestion kept.
 */

import {
  CONTRACT,
  SuggestionError,
  readDay,
  type Language,
  type MealSuggester,
  type MealType,
  type Suggested,
} from '@allfitone/meal-suggestion'

import {
  MealCeilingReached,
  MealSuggestionDisposed,
  MealSuggestionUnavailable,
  type IntelligenceCommand,
  type MealClosing,
  type MealOpening,
  type MealSuggestion,
  type MealSuggestionAnswer,
  type MealSuggestionDatabase,
  type SuggestedMeal,
} from '../domain/index.js'

export interface MealSuggestionService {
  requestMealSuggestion(
    input: IntelligenceCommand & {
      personId: string
      timezone: string
      language: Language
      mealType: MealType
    },
  ): Promise<MealSuggestionAnswer>
  addSuggestedMeal(
    input: IntelligenceCommand & { personId: string; suggestionId: string; timezone: string },
  ): Promise<SuggestedMeal>
}

/** What PostgreSQL says of a meal it will not keep: a food withdrawn since, or a bad shape. */
const REFUSED_BY_DATABASE = new Set(['23514', '22023'])

/** Refusals that speak of the foods she has logged, and not of how the model wrote. */
const OUT_OF_OPTIONS = new Set(['too-little', 'repeated-suggestion', 'over-goal'])

export function createMealSuggestionService(
  database: MealSuggestionDatabase,
  currentConsent: string | null,
  suggester: MealSuggester,
): MealSuggestionService {
  /** What a request sent again answers: what its run became, without asking anything. */
  async function replay(
    personId: string,
    earlier: Extract<MealOpening, { state: 'replayed' }>,
  ): Promise<MealSuggestionAnswer> {
    if (earlier.outcome === 'nothing-left') return { outcome: 'nothing-left', suggestion: null }
    if (earlier.outcome === 'nothing-logged') return { outcome: 'nothing-logged', suggestion: null }
    if (earlier.outcome === 'over-ceiling') throw new MealCeilingReached(earlier.renewsAt)
    if (earlier.outcome !== 'answered') throw new MealSuggestionUnavailable(earlier.outcome)

    const suggestion = await database.readMealSuggestion({ personId, runId: earlier.runId })
    if (!suggestion) throw new MealSuggestionDisposed()
    return { outcome: 'suggested', suggestion }
  }

  return {
    async requestMealSuggestion({ language, ...asked }) {
      const opening = await database.beginMealSuggestion({
        ...asked,
        consentVersion: currentConsent,
        contract: CONTRACT,
      })
      if (opening.state === 'closed') throw new MealSuggestionUnavailable('closed')
      if (opening.state === 'over-ceiling') throw new MealCeilingReached(opening.renewsAt)
      if (opening.state === 'replayed') return replay(asked.personId, opening)

      const close = (ending: Omit<MealClosing, 'personId' | 'runId'>) =>
        database.finishMealSuggestion({ personId: asked.personId, runId: opening.runId, ...ending })

      const read = readDay(opening.day, language)
      if (read.kind !== 'ask') {
        await close({ outcome: read.kind, model: null, tokens: null, suggestion: null })
        return { outcome: read.kind, suggestion: null }
      }

      let chosen: Suggested
      try {
        chosen = await suggester.suggest(read.request, opening.model)
      } catch (cause) {
        const failed = cause instanceof SuggestionError ? cause : null
        await close({
          outcome: failed?.failure ?? 'unavailable',
          model: opening.model,
          tokens: failed?.tokens ?? null,
          suggestion: null,
        })
        // Anything but the suggester's own failure is a defect, and stays visible as one.
        if (!failed) throw cause
        if (failed.reason !== null && OUT_OF_OPTIONS.has(failed.reason)) {
          return { outcome: 'nothing-new', suggestion: null }
        }
        throw new MealSuggestionUnavailable(failed.reason ?? failed.failure)
      }

      let kept: MealSuggestion | null
      try {
        kept = await close({
          outcome: 'answered',
          model: chosen.model,
          tokens: chosen.tokens,
          suggestion: {
            localDate: opening.day.localDate,
            mealType: opening.day.mealType,
            title: chosen.suggestion.title,
            aim: read.request.target.aim,
            proteinLeftG: positive(opening.day.goal.protein.toReach),
            energyLeftKcal: opening.day.goal.energy.room,
            items: chosen.suggestion.items,
          },
        })
      } catch (cause) {
        if (!REFUSED_BY_DATABASE.has(codeOf(cause))) throw cause
        // The refusal rolled its transaction back: the run is still open, and is closed here.
        await close({
          outcome: 'refused',
          model: chosen.model,
          tokens: chosen.tokens,
          suggestion: null,
        })
        throw new MealSuggestionUnavailable('refused-by-database')
      }
      // Closed meanwhile as abandoned: its answer came too late to be kept or shown.
      if (!kept) throw new MealSuggestionUnavailable('run-closed')
      return { outcome: 'suggested', suggestion: kept }
    },

    addSuggestedMeal: (input) => database.addSuggestedMeal(input),
  }
}

const positive = (value: number | null): number | null =>
  value !== null && value > 0 ? value : null

function codeOf(cause: unknown): string {
  if (typeof cause !== 'object' || cause === null || !('code' in cause)) return ''
  return typeof cause.code === 'string' ? cause.code : ''
}
