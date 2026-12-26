/**
 * The suggester production asks: Amazon Bedrock, with the API's own role.
 *
 * There is no switch here. Whether the capability is open, and which model answers, is
 * the route's to say (`intelligence.model_routes`): a model is named there only after
 * `bun run eval` passed with it for the contract in use (ADR-057, decision 6). With no
 * route nobody is asked, and this suggester is never reached.
 *
 * - **Only `bedrock/<us. inference profile>` is asked**, in `MEAL_SUGGESTION_REGION` or
 *   `us-east-1`. Every capability of the assistant is asked on Bedrock with processing in
 *   the United States (ADR-053, decision 11), and such a profile keeps the request inside
 *   the country (ADR-042). A route that names anything else is not asked.
 * - **A region outside the United States is a configuration error**, said at once.
 */

import { createBedrockModel } from '@allfitone/ai-provider/bedrock'

import type { MealSuggester } from './port.js'
import { createMealSuggester } from './suggester.js'

const BEDROCK = 'bedrock/'
const BEDROCK_REGION = 'us-east-1'
/** An answer is a title and four references. One that reaches this was not one. */
const MAX_OUTPUT_TOKENS = 300

/** The adapter's id of a routed model, or null when Bedrock in the United States is not it. */
export function bedrockProfile(routed: string): string | null {
  return /^bedrock\/us\.[a-z0-9-]+\.[a-z0-9.-]+$/.test(routed) ? routed.slice(BEDROCK.length) : null
}

export function createMealSuggesterFromEnv(env: Record<string, string | undefined>): MealSuggester {
  const region = env.MEAL_SUGGESTION_REGION?.trim() || BEDROCK_REGION
  if (!/^us-[a-z]+-[0-9]$/.test(region)) {
    throw new Error(
      'MEAL_SUGGESTION_REGION must be a us- region: the assistant is asked on Amazon Bedrock in the United States',
    )
  }
  return createMealSuggester(createBedrockModel({ region, maxOutputTokens: MAX_OUTPUT_TOKENS }), {
    named: bedrockProfile,
  })
}
