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

import { bedrockProfile, bedrockRegion, createBedrockModel } from '@allfitone/ai-provider/bedrock'

import type { MealSuggester } from './port.js'
import { createMealSuggester } from './suggester.js'

/** An answer is a title and four references. One that reaches this was not one. */
const MAX_OUTPUT_TOKENS = 300

export function createMealSuggesterFromEnv(env: Record<string, string | undefined>): MealSuggester {
  const region = bedrockRegion(env, 'MEAL_SUGGESTION_REGION')
  return createMealSuggester(createBedrockModel({ region, maxOutputTokens: MAX_OUTPUT_TOKENS }), {
    named: bedrockProfile,
  })
}
