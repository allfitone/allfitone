/**
 * The setup shows the real invitation, so its copy has to follow the email that goes out.
 * After changing the email: `UPDATE_SETUP_EMAILS=1 bun test src/lib/setup-email.test.ts`.
 */
import {
  EMAIL_FILES,
  renderClientInvitationEmail,
  renderTeamInvitationEmail,
} from '@allfitone/notifications'
import { expect, test } from 'bun:test'
import { existsSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import EMAILS from '../content/setup-emails.json'
import { EMAIL_EXPIRY, EMAIL_ORGANIZATION, setupEmailHtml } from './setup-email'

const EXPIRES = new Date('2027-01-07T12:00:00.000Z')
const EXPIRES_WORDS = '7 de enero de 2027'
const common = {
  organizationName: EMAIL_ORGANIZATION,
  invitationUrl: 'https://space.allfit.one',
  brandAssetUrl: 'https://studio.allfit.one/email/logo.png',
  expiresAt: EXPIRES,
}

/** The card of the message: no document around it, no footer, and nothing to click. */
function card(html: string): string {
  const outlookOnly = '<tr><td><![endif]-->'
  const start = html.indexOf(outlookOnly) + outlookOnly.length
  const end = html.lastIndexOf('<table', html.indexOf('class="afo-footer"'))
  return html
    .slice(start, end)
    .trim()
    .replace(/ (?:href|target)="[^"]*"/g, '')
    .replace(/<img src="[^"]*"/, `<img src="/email/${EMAIL_FILES.logo}"`)
    .replaceAll(EXPIRES_WORDS, EMAIL_EXPIRY)
    .replace(/>\s+</g, '><')
    .replace(/\s+/g, ' ')
}

const current = {
  client: card(renderClientInvitationEmail(common).html),
  coach: card(renderTeamInvitationEmail({ ...common, proposedRoleCode: 'coach' }).html),
}

test('the setup shows the invitation that goes out', () => {
  if (process.env.UPDATE_SETUP_EMAILS) {
    const path = fileURLToPath(new URL('../content/setup-emails.json', import.meta.url))
    writeFileSync(path, `${JSON.stringify(current, null, 2)}\n`)
    return
  }
  expect(EMAILS).toEqual(current)
})

test('its picture is a file Studio serves', () => {
  const path = new URL(`../../public/email/${EMAIL_FILES.logo}`, import.meta.url)
  expect(existsSync(fileURLToPath(path))).toBe(true)
})

test('it carries the name as text and a date seven days away', () => {
  const html = setupEmailHtml('solo', '<b>Fuerza & Norte</b>', new Date('2026-12-31T15:00:00Z'))

  expect(html).toContain('&#60;b&#62;Fuerza &#38; Norte&#60;/b&#62; quiere entrenarte')
  expect(html).not.toContain('<b>')
  expect(html).toContain('7 de enero de 2027')
  expect(html).not.toMatch(/%[A-Z]+%/)
})
