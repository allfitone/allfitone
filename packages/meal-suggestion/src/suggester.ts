/**
 * The meal suggestion as a task over the model port (ADR-045, ADR-053, ADR-057).
 *
 * The task owns what makes it this task: the prompt, the answer's shape, the checks on
 * what a person may be shown, the amounts and the eval. Which vendor answers is the
 * port's business, so the same suggester runs in production and in the eval.
 *
 * - **The route names the model, request by request.** Nothing here is configured with
 *   one: the database says which model passed its evaluation for the contract in use,
 *   and `named` turns that name into the one the adapter asks. A name the adapter cannot
 *   ask is a model that does not answer.
 * - **The answer is checked twice**: by the model port, for shape, and by `checkAnswer`,
 *   for what it chose against the day it was given. Then the amounts are worked out,
 *   which can refuse it too.
 * - **A model that fails is a suggestion that fails.** No other model answers in its
 *   place and nothing is retried here: the person may ask again (ADR-053, decision 13).
 * - **A failure still says what it cost.** A refused answer was paid for, and its run
 *   records the tokens like any other.
 */

import { ModelError, type LanguageModel, type Usage } from '@allfitone/ai-provider'

import {
  SuggestionError,
  type Candidate,
  type MealRequest,
  type MealSuggester,
  type MealSuggested,
  type Suggested,
} from './port.js'
import { portionsFor } from './portions.js'
import { promptFor } from './prompt.js'
import { ANSWER, checkAnswer } from './validate.js'

export interface SuggesterSettings {
  /** The adapter's own id for a model the route names; null when it cannot ask that one. */
  readonly named: (routed: string) => string | null
  readonly timeoutMs?: number | undefined
}

const TIMEOUT_MS = 25_000

const tokensOf = (usage: Usage | null): Suggested['tokens'] =>
  usage && { input: usage.inputTokens, output: usage.outputTokens }

/** What the checked answer becomes: the title, and each food chosen with its grams. */
export function suggestionOf(raw: unknown, request: MealRequest): MealSuggested {
  const picked = checkAnswer(raw, request.document)
  const byRef = new Map(request.candidates.map((candidate) => [candidate.ref, candidate]))
  const chosen = picked.foods
    .map((ref) => byRef.get(ref))
    .filter((candidate): candidate is Candidate => candidate !== undefined)
  // `checkAnswer` knows the document's references; a request whose halves disagree is ours.
  if (chosen.length !== picked.foods.length) {
    throw new SuggestionError('refused', { reason: 'unknown-food' })
  }
  const items = portionsFor(chosen, request.target)
  return { title: picked.title, items }
}

export function createMealSuggester(
  model: LanguageModel,
  settings: SuggesterSettings,
): MealSuggester {
  const timeoutMs = settings.timeoutMs ?? TIMEOUT_MS
  return {
    async suggest(request, routed, signal) {
      const asked = settings.named(routed)
      if (asked === null) throw new SuggestionError('unavailable')
      let value: unknown
      let tokens: Suggested['tokens']
      try {
        const answer = await model.answer({
          model: asked,
          parts: [{ kind: 'text', text: promptFor(request.document) }],
          schema: ANSWER,
          timeoutMs,
          signal,
        })
        value = answer.value
        tokens = tokensOf(answer.usage)
      } catch (cause) {
        const malformed = cause instanceof ModelError && cause.failure === 'invalid-answer'
        throw malformed
          ? new SuggestionError('refused', {
              reason: 'shape',
              cause,
              tokens: tokensOf(cause.usage),
            })
          : new SuggestionError('unavailable', { cause })
      }
      try {
        return { suggestion: suggestionOf(value, request), model: routed, tokens }
      } catch (cause) {
        if (!(cause instanceof SuggestionError)) throw cause
        throw new SuggestionError(cause.failure, { reason: cause.reason ?? undefined, tokens })
      }
    },
  }
}
