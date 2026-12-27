/**
 * The recogniser production asks: Amazon Bedrock, with the API's own role.
 *
 * There is no switch here. Whether photos are read, and by which model, is the route's to say
 * (`intelligence.model_routes`): a model is named there only after `bun run eval` passed with
 * it for the contract in use (ADR-057, decision 6).
 *
 * **The consent goes with where a photo is sent.** Its text says that an external AI analyses
 * the photo, and the privacy policy names it: Anthropic, in the United States. So only a
 * `us.anthropic.` profile is asked under it, from a `us-` region: such a profile keeps a photo
 * inside the country (ADR-042). A route that names anything else is not asked, so a photo never
 * reaches a vendor the person did not accept. Another vendor is another text, and a new version
 * here. The assistant's own consent speaks of this photo and of this vendor too.
 */

import { bedrockProfile, bedrockRegion, createBedrockModel } from '@allfitone/ai-provider/bedrock'

import type { FoodRecognizer } from './port.js'
import { createFoodRecognizer } from './recognizer.js'

export interface FoodRecognition {
  readonly recognizer: FoodRecognizer
  /** The version of the consent text that goes with where this recogniser sends a photo. */
  readonly consent: string
}

const CONSENT = '2026-12-26'
/** Sonnet 4.6 took up to 11.7 s a photo in the eval, and a schema not seen for a day adds two. */
const TIMEOUT_MS = 20_000

/** The adapter's id of a routed model, or null when the consent does not speak of its vendor. */
export function consentedProfile(routed: string): string | null {
  const profile = bedrockProfile(routed)
  return profile?.startsWith('us.anthropic.') ? profile : null
}

export function createFoodRecognitionFromEnv(
  env: Record<string, string | undefined>,
): FoodRecognition {
  const model = createBedrockModel({ region: bedrockRegion(env, 'FOOD_RECOGNITION_REGION') })
  return {
    recognizer: createFoodRecognizer(model, { named: consentedProfile, timeoutMs: TIMEOUT_MS }),
    consent: CONSENT,
  }
}
