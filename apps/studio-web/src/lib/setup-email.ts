/**
 * The invitation the last question of the setup shows over the window: the email itself,
 * kept as `content/setup-emails.json` so the page never loads what sends it.
 * `setup-email.test.ts` fails when the email changes and the copy does not.
 */
import EMAILS from '@/content/setup-emails.json'
import type { SpaceKind } from './studio-setup'

export const EMAIL_ORGANIZATION = '%ORGANIZATION%'
export const EMAIL_EXPIRY = '%EXPIRY%'

const INVITATION_LIFE_MS = 7 * 24 * 60 * 60 * 1000
const EXPIRY_FORMATTER = new Intl.DateTimeFormat('es-CO', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`)

/** The fonts travel under the names Next gives them, not under the ones an email uses. */
export function setupEmailHtml(kind: SpaceKind, organizationName: string, now: Date): string {
  const expiry = EXPIRY_FORMATTER.format(new Date(now.getTime() + INVITATION_LIFE_MS))
  return (kind === 'solo' ? EMAILS.client : EMAILS.coach)
    .replaceAll("'Barlow Condensed'", 'var(--afo-app-font-display)')
    .replaceAll("'Manrope'", 'var(--afo-app-font-body)')
    .replaceAll(EMAIL_EXPIRY, expiry)
    .replaceAll(EMAIL_ORGANIZATION, () => escapeHtml(organizationName))
}
