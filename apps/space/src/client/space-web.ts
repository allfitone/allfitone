/**
 * Where Allfit Space's web lives, for the pages the app hands to the browser.
 *
 * Gym plans are chosen and paid there, never in the app (ADR-056): the app only opens the
 * gym's page in the language it speaks. `EXPO_PUBLIC_SPACE_WEB_URL` points a build at
 * another environment; without it, the app opens production. This is the only place the
 * address is written.
 */

import type { Locale } from '../i18n'

const DEFAULT_SPACE_WEB_URL = 'https://space.allfit.one'

export function spaceWebBaseUrl(
  configured: string | undefined = process.env.EXPO_PUBLIC_SPACE_WEB_URL,
): string {
  const base = configured?.trim() ? configured.trim() : DEFAULT_SPACE_WEB_URL
  return base.replace(/\/+$/, '')
}

/** The gym's plans page on the web, `/{lang}/gyms/{organizationId}/plans`. */
export function gymPlansUrl(
  organizationId: string,
  locale: Locale,
  base: string = spaceWebBaseUrl(),
): string {
  return `${base}/${locale}/gyms/${encodeURIComponent(organizationId)}/plans`
}
