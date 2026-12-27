/**
 * A recogniser for tests: answers what it was told, or fails the way it was told, and
 * remembers what it was shown and the model it was asked as. The answer still goes through
 * `checkAnswer`, so a test sees exactly what the real adapter would let through.
 */

import {
  RecognitionError,
  type FoodRecognizer,
  type RecognitionFailure,
  type Tokens,
} from '../port.js'
import { checkAnswer } from '../validate.js'

export interface MemoryRecognizer extends FoodRecognizer {
  readonly seen: { readonly jpeg: Uint8Array; readonly model: string }[]
  /** What the next requests get, before the checks; `tokens` is what each one cost. */
  answer(raw: unknown, tokens?: Tokens | null): void
  failNext(failure: RecognitionFailure): void
}

export function createMemoryRecognizer(): MemoryRecognizer {
  let raw: unknown = { dish: null, items: [] }
  let cost: Tokens | null = null
  let failure: RecognitionFailure | null = null
  const seen: MemoryRecognizer['seen'] = []
  return {
    seen,
    answer(next, tokens = null) {
      raw = next
      cost = tokens
    },
    failNext(next) {
      failure = next
    },
    recognize(jpeg, model) {
      seen.push({ jpeg, model })
      if (failure) {
        const thrown = new RecognitionError(failure)
        failure = null
        return Promise.reject(thrown)
      }
      try {
        return Promise.resolve({ ...checkAnswer(raw), model, tokens: cost })
      } catch (cause) {
        const failed = cause instanceof RecognitionError ? cause.failure : 'invalid-answer'
        return Promise.reject(new RecognitionError(failed, { tokens: cost }))
      }
    },
  }
}
