/**
 * A suggester for tests: answers what it was told, or fails the way it was told, and
 * remembers every request it was shown and the model it was asked as. The answer still
 * goes through the checks and the amounts, so a test sees exactly what the real
 * suggester would keep.
 */

import {
  SuggestionError,
  type MealRequest,
  type MealSuggester,
  type Suggested,
  type SuggestionFailure,
} from '../port.js'
import { suggestionOf } from '../suggester.js'

export interface MemorySuggester extends MealSuggester {
  readonly seen: { readonly request: MealRequest; readonly model: string }[]
  /** What the next requests get, before the checks; `tokens` is what each one cost. */
  answer(raw: unknown, tokens?: Suggested['tokens']): void
  failNext(failure: SuggestionFailure): void
}

export function createMemorySuggester(): MemorySuggester {
  let raw: unknown = null
  let cost: Suggested['tokens'] = null
  let failure: SuggestionFailure | null = null
  const seen: MemorySuggester['seen'] = []
  return {
    seen,
    answer(next, tokens = null) {
      raw = next
      cost = tokens
    },
    failNext(next) {
      failure = next
    },
    suggest(request, model) {
      seen.push({ request, model })
      if (failure) {
        const thrown = new SuggestionError(failure)
        failure = null
        return Promise.reject(thrown)
      }
      try {
        return Promise.resolve({ suggestion: suggestionOf(raw, request), model, tokens: cost })
      } catch (cause) {
        const reason = cause instanceof SuggestionError ? (cause.reason ?? undefined) : undefined
        return Promise.reject(new SuggestionError('refused', { reason, tokens: cost }))
      }
    },
  }
}
