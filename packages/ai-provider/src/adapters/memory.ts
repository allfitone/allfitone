/**
 * A model for tests: answers what it was told, or fails the way it was told, and keeps
 * every request it received. The answer still goes through the request's schema, so a
 * test sees exactly what a real adapter would let through.
 */

import {
  ModelError,
  type ConversingModel,
  type LanguageModel,
  type ModelFailure,
  type ModelRequest,
  type ToolCall,
  type TurnRequest,
  type Usage,
} from '../port.js'
import { shapeReason } from '../reason.js'
import { checkTools, readCalls } from '../turn.js'

export interface MemoryModel extends LanguageModel, ConversingModel {
  readonly seen: ModelRequest<unknown>[]
  readonly turnsSeen: TurnRequest<unknown>[]
  /** What one more turn gets: turns are served in the order they were told. */
  willCall(...calls: readonly Omit<ToolCall, 'id'>[]): void
  /** What the next requests get, before their schema checks it, and what each one spends. */
  willAnswer(raw: unknown, usage?: Usage): void
  failNext(failure: ModelFailure): void
}

export function createMemoryModel(): MemoryModel {
  let raw: unknown = null
  let spent: Usage | null = null
  let failure: ModelFailure | null = null
  const seen: ModelRequest<unknown>[] = []
  const turnsSeen: TurnRequest<unknown>[] = []
  const script: ToolCall[][] = []
  let made = 0
  return {
    seen,
    turnsSeen,
    willCall(...calls) {
      script.push(calls.map((call) => ({ ...call, id: `call_${String(++made)}` })))
    },
    willAnswer(next, usage) {
      raw = next
      spent = usage ?? null
    },
    failNext(next) {
      failure = next
    },
    answer(request) {
      seen.push(request)
      if (failure) {
        const thrown = new ModelError(failure)
        failure = null
        return Promise.reject(thrown)
      }
      const parsed = request.schema.safeParse(raw)
      return parsed.success
        ? Promise.resolve({ value: parsed.data, usage: spent })
        : Promise.reject(
            new ModelError(
              'invalid-answer',
              shapeReason(parsed.error),
              spent && { ...spent, cacheReadTokens: 0, cacheWriteTokens: 0 },
            ),
          )
    },
    async turn(request) {
      await Promise.resolve()
      turnsSeen.push(request)
      if (failure) {
        const thrown = new ModelError(failure)
        failure = null
        throw thrown
      }
      checkTools(request)
      return readCalls(request, script.shift() ?? [], null)
    },
  }
}
