/**
 * The summariser production asks: Amazon Bedrock, with the API's own role.
 *
 * There is no switch here. Whether the capability is open, and which model answers, is the
 * route's to say (`intelligence.model_routes`): a model is named there only after
 * `bun run eval` passed with it for the contract in use (ADR-057, decision 6). With no route
 * nobody is asked, and this summariser is never reached.
 *
 * Every capability of the assistant is asked on Bedrock with processing in the United States
 * (ADR-053, decision 11), so only `bedrock/<us. inference profile>` is asked, in
 * `WEEKLY_SUMMARY_REGION` or `us-east-1`. A route that names anything else is not asked, and a
 * region outside the country is a configuration error, said at once.
 */

import { bedrockProfile, bedrockRegion, createBedrockModel } from '@allfitone/ai-provider/bedrock'

import type { WeeklySummarizer } from './port.js'
import { createWeeklySummarizer } from './summarizer.js'

/** A summary is four short texts. An answer that reaches this was not one. */
const MAX_OUTPUT_TOKENS = 1_500

export function createWeeklySummarizerFromEnv(
  env: Record<string, string | undefined>,
): WeeklySummarizer {
  const region = bedrockRegion(env, 'WEEKLY_SUMMARY_REGION')
  return createWeeklySummarizer(
    createBedrockModel({ region, maxOutputTokens: MAX_OUTPUT_TOKENS }),
    { named: bedrockProfile },
  )
}
