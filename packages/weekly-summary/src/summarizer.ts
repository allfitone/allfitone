/**
 * The weekly summary as a task over the model port (ADR-045, ADR-053).
 *
 * The task owns what makes it this task: the prompt, the answer's shape, the checks on
 * what a person may be shown and the eval. Which vendor answers is the port's business,
 * so the same summariser runs in production and in the eval.
 *
 * - **The route names the model, request by request.** The database says which one passed its
 *   evaluation for `CONTRACT`, and `named` turns that name into the one the adapter asks. A
 *   name the adapter cannot ask is a model that does not answer.
 * - **The answer is checked twice**: by the model port, for shape, and by `checkSummary`,
 *   for what it says against the week it was given.
 * - **A model that fails is a summary that fails.** No other model answers in its place
 *   and nothing is retried here: the person sees her week without a summary and may ask
 *   again (ADR-053, decision 13).
 * - **A failure still says what it cost.** A refused answer was paid for, and its run
 *   records the tokens like any other.
 */

import { ModelError, type LanguageModel, type Usage } from '@allfitone/ai-provider'

import { SummaryError, type Summarised, type WeeklySummarizer } from './port.js'
import { promptFor } from './prompt.js'
import { ANSWER, checkSummary } from './validate.js'

export interface SummarizerSettings {
  /** The adapter's own id for a model the route names; null when it cannot ask that one. */
  readonly named: (routed: string) => string | null
  readonly timeoutMs?: number | undefined
}

const TIMEOUT_MS = 25_000

const tokensOf = (usage: Usage | null): Summarised['tokens'] =>
  usage && { input: usage.inputTokens, output: usage.outputTokens }

export function createWeeklySummarizer(
  model: LanguageModel,
  settings: SummarizerSettings,
): WeeklySummarizer {
  const timeoutMs = settings.timeoutMs ?? TIMEOUT_MS
  return {
    async summarize(document, routed, signal) {
      const asked = settings.named(routed)
      if (asked === null) throw new SummaryError('unavailable')
      let value: unknown
      let tokens: Summarised['tokens']
      try {
        const answer = await model.answer({
          model: asked,
          parts: [{ kind: 'text', text: promptFor(document) }],
          schema: ANSWER,
          timeoutMs,
          signal,
        })
        value = answer.value
        tokens = tokensOf(answer.usage)
      } catch (cause) {
        const malformed = cause instanceof ModelError && cause.failure === 'invalid-answer'
        throw malformed
          ? new SummaryError('refused', { reason: 'shape', cause, tokens: tokensOf(cause.usage) })
          : new SummaryError('unavailable', { cause })
      }
      try {
        return { summary: checkSummary(value, document), model: routed, tokens }
      } catch (cause) {
        if (!(cause instanceof SummaryError)) throw cause
        throw new SummaryError(cause.failure, { reason: cause.reason ?? undefined, tokens })
      }
    },
  }
}
