/**
 * space-web's server half of the waitlist: the one place that talks to the API's
 * waitlist routes (`/space/v1/waitlist/*`, OP-WL-001 to OP-WL-005; ADR-050).
 *
 * The browser never reaches the API for this. It posts to this app
 * (`/api/waitlist/<operation>`), and this module forwards the request from the server
 * with what only the server has:
 *
 * - **The shared secret** (`WAITLIST_SPACE_WEB_SECRET`). Without it the API answers 404
 *   to every waitlist route, and so does this module before asking: a deployment that
 *   lost the setting closes the waitlist instead of opening it.
 * - **The visitor's address.** The API limits attempts per connection and trusts this
 *   header only because the secret comes with it. It is read from `X-Forwarded-For`,
 *   where each hop appends the address it saw: CloudFront appends the visitor's, then
 *   the load balancer appends CloudFront's. Anything to the left of the visitor's entry
 *   is whatever the visitor chose to send, and is never read.
 *
 * It sets no cookie. While the list had referrals it kept a device identifier in one, to
 * discard repeated invitations; nothing has read it since they ended in December 2026.
 *
 * The browser hears less than the API says: the status and, on a failure, one word it
 * can act on. Nothing about the secret, the API or its request ids reaches it.
 */

import { isIP } from 'node:net'

/** What the pages ask for, named as the API names its routes. */
export const WAITLIST_OPERATIONS = [
  'signups',
  'email-requests',
  'confirmations',
  'link-reads',
  'departures',
] as const
export type WaitlistOperation = (typeof WAITLIST_OPERATIONS)[number]

/**
 * The privacy policy a person authorizes by joining: the text on www.allfit.one that
 * describes the waitlist, as of 15 November 2026. Change it whenever that text changes.
 */
export const PRIVACY_POLICY_VERSION = '2026-11-15'

/** The API rejects a shorter secret as if none were set; this module does the same. */
const MIN_SECRET_LENGTH = 32

/** Only CloudFront sends it, and the load balancer drops any request without it. */
const CDN_HEADER = 'x-origin-verify'

/** The fields each operation forwards. Anything else the browser sends is dropped. */
const FIELDS: Record<WaitlistOperation, readonly string[]> = {
  signups: ['name', 'email', 'language', 'consent', 'utm_source', 'utm_medium', 'utm_campaign'],
  'email-requests': ['email'],
  confirmations: ['token'],
  'link-reads': ['token'],
  departures: ['token'],
}

/** What a page is told when something fails, beyond the status. */
export type WaitlistProblem =
  'invalid-request' | 'not-found' | 'disposable-email' | 'rate-limited' | 'unavailable'

export interface RelaySettings {
  apiUrl: string | undefined
  secret: string | undefined
  // Only what the relay calls, so a test can answer without the whole fetch API.
  fetch: (url: URL, init: RequestInit) => Promise<Response>
}

export function isWaitlistOperation(value: string): value is WaitlistOperation {
  return (WAITLIST_OPERATIONS as readonly string[]).includes(value)
}

/**
 * The visitor's address, or `null` when the request does not say it. Behind CloudFront
 * it is the second entry from the right; reached directly, as in development, the last.
 */
export function visitorAddress(headers: Headers): string | null {
  const entries = (headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  const address = entries.at(headers.has(CDN_HEADER) ? -2 : -1)
  return address && isIP(address) !== 0 ? address : null
}

function answer(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  const response = body === null ? new Response(null, { status }) : Response.json(body, { status })
  response.headers.set('cache-control', 'no-store')
  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value)
  return response
}

function problem(status: number, error: WaitlistProblem, headers: Record<string, string> = {}) {
  return answer(status, { error }, headers)
}

/** `undefined` when the text is not JSON: the API always answers JSON or nothing. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await request.json()
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function forwardedBody(operation: WaitlistOperation, body: Record<string, unknown>) {
  const picked = Object.fromEntries(
    FIELDS[operation].filter((field) => field in body).map((field) => [field, body[field]]),
  )
  return operation === 'signups' ? { ...picked, policy_version: PRIVACY_POLICY_VERSION } : picked
}

/** The API's problem detail, when it names one; `disposable-email` is the only one used. */
async function problemDetail(response: Response): Promise<string | undefined> {
  try {
    const body: unknown = await response.json()
    if (typeof body !== 'object' || body === null) return undefined
    const { detail } = body as Record<string, unknown>
    return typeof detail === 'string' ? detail : undefined
  } catch {
    return undefined
  }
}

/** Forwards one waitlist request to the API and translates its answer for the page. */
export async function relayWaitlist(
  operation: string,
  request: Request,
  settings: RelaySettings,
): Promise<Response> {
  if (!isWaitlistOperation(operation)) return problem(404, 'not-found')

  const { apiUrl, secret } = settings
  const address = visitorAddress(request.headers)
  if (!apiUrl || !secret || secret.length < MIN_SECRET_LENGTH || !address) {
    console.error('waitlist: relay is not configured or the visitor address is missing', {
      operation,
      apiUrl: Boolean(apiUrl),
      secret: Boolean(secret && secret.length >= MIN_SECRET_LENGTH),
      address: Boolean(address),
    })
    return problem(503, 'unavailable')
  }

  const body = await readBody(request)
  if (!body) return problem(400, 'invalid-request')

  let response: Response
  try {
    response = await settings.fetch(new URL(`space/v1/waitlist/${operation}`, withSlash(apiUrl)), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-allfit-waitlist-secret': secret,
        'x-allfit-visitor-address': address,
      },
      body: JSON.stringify(forwardedBody(operation, body)),
      cache: 'no-store',
    })
  } catch (cause) {
    console.error('waitlist: the API could not be reached', { operation, cause })
    return problem(502, 'unavailable')
  }

  if (response.ok) {
    const text = await response.text()
    const parsed = text ? parseJson(text) : null
    if (parsed === undefined) {
      console.error('waitlist: the API answered something that is not JSON', { operation })
      return problem(502, 'unavailable')
    }
    return answer(response.status, parsed)
  }

  switch (response.status) {
    case 400:
      return problem(400, 'invalid-request')
    case 404:
      return problem(404, 'not-found')
    case 422:
      return (await problemDetail(response)) === 'disposable-email'
        ? problem(422, 'disposable-email')
        : problem(400, 'invalid-request')
    case 429:
      return problem(429, 'rate-limited', {
        'retry-after': response.headers.get('retry-after') ?? '3600',
      })
    default:
      console.error('waitlist: the API failed', { operation, status: response.status })
      return problem(502, 'unavailable')
  }
}

function withSlash(url: string): string {
  return url.endsWith('/') ? url : `${url}/`
}
