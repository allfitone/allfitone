/**
 * What an answer must hold before a person reads it as a meal put together for her.
 *
 * The prompt asks for all of this; none of it is left to the prompt. A model that slips
 * is refused here, and the person is told no meal came out instead of being shown a wrong
 * one (ADR-053, decision 13).
 *
 * - **Only her foods.** Every reference is one of the document's, each once, between one
 *   and four. There is no text a food could be invented in.
 * - **Another option is another.** The same foods she was already offered today are not
 *   an answer to «give me another».
 * - **A title names food.** Plain text, short, with no figure: an amount in it would be a
 *   number nobody worked out. And no claim (ADR-053, decision 9): a meal is not called
 *   healthy, light or good for anything. A food is named as the catalogue names it, so
 *   its name is set aside before those words are looked for.
 *
 * A refusal is a closed reason. The text that broke the rule stays out of the error, so
 * it cannot reach a log; `problemsIn` gives the detail to the eval, which runs by hand.
 */

import { z } from 'zod'

import { SuggestionError, type MealDocument, type MealPicked, type RefusalReason } from './port.js'

/** No bounds here: Bedrock's structured output takes none, and `problemsIn` checks them. */
export const ANSWER = z.object({
  title: z.string(),
  foods: z.array(z.string()),
})

export const FOODS_AT_MOST = 4
const TITLE_AT_LEAST = 3
const TITLE_AT_MOST = 60

const FIGURE = /\d/
const LINK = /https?:\/\/|www\./i
const MARKUP = /[*#`_<>]|^\s*[-•]\s/m
const CLAIM =
  /saludable|\bsan[oa]s?\b|healthy|\blight\b|liger[oa]\b|\bfit\b|fitness|\bdiet|adelgaz|quemagras|detox|limpi[oa]\b|\bclean\b|ideal|perfect|mejor\b|\bbest\b|recomend|recommend|m[eé]dic|medical|doctor|suplement|supplement/i

export interface Problem {
  readonly reason: RefusalReason
  /** For the eval only: it may quote the answer, so it never reaches a log. */
  readonly detail: string
}

const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim()
const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const sameSet = (one: readonly string[], other: readonly string[]): boolean =>
  one.length === other.length && one.every((ref) => other.includes(ref))

function withoutNames(text: string, document: MealDocument): string {
  // Longest first, so a name that contains another is set aside whole.
  const names = [...new Set(document.foods.map((food) => food.name))].sort(
    (a, b) => b.length - a.length,
  )
  return names.reduce((rest, name) => rest.replaceAll(new RegExp(escaped(name), 'gi'), ' '), text)
}

/** Every rule the answer breaks, in the order they are checked; empty when it may be shown. */
export function problemsIn(raw: unknown, document: MealDocument): Problem[] {
  const parsed = ANSWER.safeParse(raw)
  if (!parsed.success) return [{ reason: 'shape', detail: parsed.error.issues[0]?.message ?? '' }]
  const { foods } = parsed.data
  const title = tidy(parsed.data.title)
  const problems: Problem[] = []

  const known = new Set(document.foods.map((food) => food.ref))
  if (foods.length === 0) problems.push({ reason: 'no-food', detail: '' })
  if (foods.length > FOODS_AT_MOST)
    problems.push({ reason: 'too-many', detail: String(foods.length) })
  const strangers = foods.filter((ref) => !known.has(ref))
  if (strangers.length > 0) problems.push({ reason: 'unknown-food', detail: strangers.join(' ') })
  if (new Set(foods).size !== foods.length) problems.push({ reason: 'repeated-food', detail: '' })
  if (document.already_suggested_today.some((meal) => sameSet(meal, foods))) {
    problems.push({ reason: 'repeated-suggestion', detail: foods.join(' ') })
  }

  if (title.length < TITLE_AT_LEAST || title.length > TITLE_AT_MOST) {
    problems.push({ reason: 'title-length', detail: String(title.length) })
  }
  const figure = FIGURE.exec(title)?.[0]
  if (figure !== undefined) problems.push({ reason: 'figure', detail: title })
  const link = LINK.exec(title)?.[0]
  if (link !== undefined) problems.push({ reason: 'link', detail: link })
  // As written: tidying joins the lines a list would start.
  const markup = MARKUP.exec(parsed.data.title)?.[0]
  if (markup !== undefined) problems.push({ reason: 'markup', detail: markup })
  const claim = CLAIM.exec(withoutNames(title, document))?.[0]
  if (claim !== undefined) problems.push({ reason: 'claim', detail: claim })
  return problems
}

/** The answer as it may be used, or a `SuggestionError` that says which rule it broke. */
export function checkAnswer(raw: unknown, document: MealDocument): MealPicked {
  const [first] = problemsIn(raw, document)
  if (first) throw new SuggestionError('refused', { reason: first.reason })
  const answer = ANSWER.parse(raw)
  return { title: tidy(answer.title), foods: answer.foods }
}
