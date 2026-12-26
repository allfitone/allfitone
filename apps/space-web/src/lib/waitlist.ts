/**
 * The Allfit Space waitlist: the first 100 people who join and confirm their email
 * are its Founding Members, numbered #001 to #100 in the order they confirm. They
 * get the number, the early access and the founder price. The list had referral
 * links, levels and rewards too, until the owner dropped them in December 2026.
 *
 * The rules that need a database (the confirmation email, the numbering) belong
 * to the API. This module only holds what the page shows and sends.
 *
 * Ported from www.allfit.one, where the form was first built, when the owner
 * moved the waitlist here in November 2026. The two copies are not shared: www
 * now only links to this one.
 */

import type { Locale } from './locale'

/** The waitlist page, under each locale: `/es/waitlist`, `/en/waitlist`. */
export const WAITLIST_PATH = '/waitlist'

/**
 * The pages the waitlist emails link to, with the token in the fragment (`#token=…`).
 * The worker writes these exact paths (`apps/worker/src/waitlist-emails.ts`).
 */
export const CONFIRM_PATH = `${WAITLIST_PATH}/confirm`
export const PLACE_PATH = `${WAITLIST_PATH}/place`
export const LEAVE_PATH = `${WAITLIST_PATH}/leave`

/**
 * Where the pages post: `/api/waitlist/<operation>`, a route handler of this app that
 * forwards to the API from the server (`waitlist-relay.ts`), so the API stays off the browser.
 */
export const WAITLIST_ENDPOINT = '/api/waitlist'

/** Loose on purpose: the confirmation email proves the address; this only catches typos. */
export function isPlausibleEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)
}

/** Where a visitor came from, as the `utm_*` parameters of the link they opened say. */
export interface Campaign {
  source?: string
  medium?: string
  campaign?: string
}

/** The API keeps up to 64 characters of each; a longer value is dropped, never cut. */
export function campaignFrom(search: URLSearchParams): Campaign {
  const read = (name: string) => {
    const value = search.get(name)?.trim()
    return value && value.length <= 64 ? value : undefined
  }
  const source = read('utm_source')
  const medium = read('utm_medium')
  const campaign = read('utm_campaign')
  return {
    ...(source ? { source } : {}),
    ...(medium ? { medium } : {}),
    ...(campaign ? { campaign } : {}),
  }
}

export interface WaitlistEntry {
  /** First name only, for the greeting in the emails. */
  name: string
  email: string
  /** Ley 1581 de 2012: the person authorized processing their data under the privacy policy. */
  consent: true
  campaign: Campaign
  /** The language of the page they joined from, for the emails that follow. */
  locale: Locale
}

/** What joining answers: a new address, or one that was already on the list. */
export interface WaitlistJoinResult {
  status: 'joined' | 'already_listed'
}

/** What a private link shows: whether the person confirmed, and the number they hold. */
export interface WaitlistLink {
  confirmed: boolean
  /** Their Founding Member number, 1 to 100, when they hold one. */
  foundingNumber: number | null
}

/** What confirming answers: whether it confirmed now or before, and the number held. */
export interface WaitlistConfirmation {
  status: 'confirmed' | 'already_confirmed'
  foundingNumber: number | null
}

/** Why a request failed, as far as a page can act on it. */
export type WaitlistFailureReason = 'disposable-email' | 'rate-limited' | 'unavailable'

export class WaitlistRequestError extends Error {
  constructor(readonly reason: WaitlistFailureReason) {
    super(`waitlist: ${reason}`)
    this.name = 'WaitlistRequestError'
  }
}

const fieldsOf = (body: unknown): Record<string, unknown> =>
  typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}

/** One of the hundred numbers, or `null` for anything else the answer carries there. */
function foundingNumberOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 100
    ? value
    : null
}

/**
 * «#037»: three digits. The emails write it the same way (`packages/notifications`),
 * a copy kept on purpose: that package is server code this page cannot load.
 */
export function foundingNumberLabel(value: number): string {
  return `#${String(value).padStart(3, '0')}`
}

/** Reads joining's answer, refusing anything that is not one of its two outcomes. */
export function parseJoin(body: unknown): WaitlistJoinResult {
  const { status } = fieldsOf(body)
  if (status === 'joined' || status === 'already_listed') return { status }
  throw new WaitlistRequestError('unavailable')
}

/** Reads a private link's answer, refusing anything that does not say whether they confirmed. */
export function parseLink(body: unknown): WaitlistLink {
  const { confirmed, founding_number: founding } = fieldsOf(body)
  if (typeof confirmed !== 'boolean') throw new WaitlistRequestError('unavailable')
  return { confirmed, foundingNumber: foundingNumberOf(founding) }
}

/** Reads confirming's answer, refusing anything that is not one of its two outcomes. */
export function parseConfirmation(body: unknown): WaitlistConfirmation {
  const { status, founding_number: founding } = fieldsOf(body)
  if (status !== 'confirmed' && status !== 'already_confirmed') {
    throw new WaitlistRequestError('unavailable')
  }
  return { status, foundingNumber: foundingNumberOf(founding) }
}

/** The failure a page shows for an answer it did not expect. */
export function failureOf(status: number, body: unknown): WaitlistRequestError {
  const { error } = fieldsOf(body)
  if (status === 422 && error === 'disposable-email') {
    return new WaitlistRequestError('disposable-email')
  }
  if (status === 429) return new WaitlistRequestError('rate-limited')
  return new WaitlistRequestError('unavailable')
}

async function post(operation: string, body: unknown): Promise<{ status: number; body: unknown }> {
  let response: Response
  try {
    response = await fetch(`${WAITLIST_ENDPOINT}/${operation}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new WaitlistRequestError('unavailable')
  }
  const text = await response.text()
  try {
    return { status: response.status, body: text ? (JSON.parse(text) as unknown) : null }
  } catch {
    return { status: response.status, body: null }
  }
}

/** Adds a person to the list. It throws on any failure, and the form says which. */
export async function joinWaitlist(entry: WaitlistEntry): Promise<WaitlistJoinResult> {
  const { campaign } = entry
  const { status, body } = await post('signups', {
    name: entry.name,
    email: entry.email,
    language: entry.locale,
    consent: entry.consent,
    ...(campaign.source ? { utm_source: campaign.source } : {}),
    ...(campaign.medium ? { utm_medium: campaign.medium } : {}),
    ...(campaign.campaign ? { utm_campaign: campaign.campaign } : {}),
  })
  if (status === 201 || status === 202) return parseJoin(body)
  throw failureOf(status, body)
}

/** Asks for the waitlist email again. The answer is the same whether the address is listed. */
export async function requestWaitlistEmail(email: string): Promise<void> {
  const { status, body } = await post('email-requests', { email })
  if (status !== 202) throw failureOf(status, body)
}

/** Confirms the email a confirmation link was sent to; `invalid` for a link that is not one. */
export async function confirmWaitlistEmail(
  token: string,
): Promise<WaitlistConfirmation | 'invalid'> {
  const { status, body } = await post('confirmations', { token })
  if (status === 404) return 'invalid'
  if (status === 200) return parseConfirmation(body)
  throw failureOf(status, body)
}

/** Reads what a private link shows; `invalid` for a link that is not, or no longer, one. */
export async function readWaitlistLink(token: string): Promise<WaitlistLink | 'invalid'> {
  const { status, body } = await post('link-reads', { token })
  if (status === 404) return 'invalid'
  if (status === 200) return parseLink(body)
  throw failureOf(status, body)
}

/** Deletes the sign-up a private link belongs to. It cannot be undone. */
export async function leaveWaitlist(token: string): Promise<'left' | 'invalid'> {
  const { status, body } = await post('departures', { token })
  if (status === 204) return 'left'
  if (status === 404) return 'invalid'
  throw failureOf(status, body)
}

/** A link token is 43 base64url characters; anything else is not one of ours. */
const LINK_TOKEN = /^[A-Za-z0-9_-]{43}$/

export function isLinkToken(value: unknown): value is string {
  return typeof value === 'string' && LINK_TOKEN.test(value)
}

/** The token an email link carries in its fragment: `#token=…`. */
export function tokenFromFragment(hash: string): string | null {
  const token = new URLSearchParams(hash.replace(/^#/, '')).get('token')
  return isLinkToken(token) ? token : null
}
