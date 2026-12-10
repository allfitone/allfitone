/**
 * The relay's settings from this deployment's environment, read per request so a route
 * never caches a key. `SPACE_WEB_ORIGIN` exists for development, where the site is not
 * served from its public address; production leaves it unset.
 */

import type { SpaceRelaySettings } from './space-relay'
import { sessionKeyFromEnv } from './space-session'
import { SITE_URL } from './site'

export function relaySettings(): SpaceRelaySettings {
  return {
    apiUrl: process.env.NEXT_PUBLIC_API_URL,
    siteOrigin: process.env.SPACE_WEB_ORIGIN ?? SITE_URL,
    key: sessionKeyFromEnv(process.env),
    now: () => Date.now(),
    fetch,
  }
}
