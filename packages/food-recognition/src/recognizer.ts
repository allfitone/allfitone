/**
 * Recognition as a task over the model port (ADR-041, ADR-045).
 *
 * The task owns what makes it this task: the prompt, the answer's shape, the checks on
 * what may reach a diary and the eval. Which vendor answers is the port's business, so
 * the same recogniser runs in production and in the eval, whatever vendor each asks.
 *
 * - **The route names the model, photo by photo.** The database says which one passed its
 *   evaluation for `CONTRACT`, and `named` turns that name into the one the adapter asks. A
 *   name the adapter cannot ask is a model that does not answer.
 * - **The schema is checked twice**: by the model port, for shape, and by `checkAnswer`,
 *   for what may reach a diary.
 * - **Where each food sits** is asked on a 0–1000 grid, which Gemini answers far more
 *   reliably than fractions, and turned into fractions here: the grid is part of the
 *   prompt, not of any vendor.
 * - **The detail of an estimate is asked as a list** of code and amount, and turned into
 *   the estimate's own fields here. Twenty-six optional fields are more than Bedrock's
 *   structured output takes in a schema (12); a list has none, so one shape serves
 *   every vendor.
 * - **A model failure is a recognition failure.** A refused request is `unavailable` to
 *   the person, who searches instead; the API logs only that closed value.
 * - **A failure still says what it cost.** A photo with no food in it was paid for, and its
 *   run records the tokens like any other.
 */

import { ModelError, type LanguageModel, type Usage } from '@allfitone/ai-provider'
import { z } from 'zod'

import {
  DETAIL_CODES,
  FOOD_GROUPS,
  RecognitionError,
  type FoodRecognizer,
  type Tokens,
} from './port.js'
import { RECOGNITION_PROMPT } from './prompt.js'
import { checkAnswer } from './validate.js'

export interface RecognizerSettings {
  /** The adapter's own id for a model the route names; null when it cannot ask that one. */
  readonly named: (routed: string) => string | null
  readonly timeoutMs?: number | undefined
}

const ANSWER = z.object({
  dish: z.string().nullable(),
  items: z.array(
    z.object({
      name: z.string(),
      units: z.number(),
      grams: z.number(),
      confidence: z.number(),
      at: z.object({ x: z.number(), y: z.number() }),
      icon: z.enum(FOOD_GROUPS),
      estimate: z.object({
        energy: z.number(),
        protein: z.number(),
        carbohydrates: z.number(),
        fat: z.number(),
        // The model lists what it can say; what it cannot stays out of the list.
        detail: z.array(z.object({ code: z.enum(DETAIL_CODES), amount: z.number() })),
      }),
    }),
  ),
})

const tokensOf = (usage: Usage | null): Tokens | null =>
  usage && { input: usage.inputTokens, output: usage.outputTokens }

export function createFoodRecognizer(
  model: LanguageModel,
  settings: RecognizerSettings,
): FoodRecognizer {
  const timeoutMs = settings.timeoutMs ?? 15_000
  return {
    async recognize(jpeg, routed, signal) {
      const asked = settings.named(routed)
      if (asked === null) throw new RecognitionError('unavailable')
      let answer: z.infer<typeof ANSWER>
      let tokens: Tokens | null
      try {
        const { value, usage } = await model.answer({
          model: asked,
          parts: [
            { kind: 'image', media: 'image/jpeg', bytes: jpeg },
            { kind: 'text', text: RECOGNITION_PROMPT },
          ],
          schema: ANSWER,
          timeoutMs,
          signal,
        })
        answer = value
        tokens = tokensOf(usage)
      } catch (cause) {
        const failed = cause instanceof ModelError ? cause : null
        throw new RecognitionError(
          failed?.failure === 'invalid-answer' ? 'invalid-answer' : 'unavailable',
          { cause, tokens: tokensOf(failed?.usage ?? null) },
        )
      }
      const ours = {
        ...answer,
        items: answer.items.map(({ estimate: { detail, ...whole }, ...item }) => ({
          ...item,
          at: { x: item.at.x / 1000, y: item.at.y / 1000 },
          estimate: {
            ...whole,
            ...Object.fromEntries(detail.map((one) => [one.code, one.amount])),
          },
        })),
      }
      try {
        return { ...checkAnswer(ours), model: routed, tokens }
      } catch (cause) {
        if (!(cause instanceof RecognitionError)) throw cause
        throw new RecognitionError(cause.failure, { tokens })
      }
    },
  }
}
