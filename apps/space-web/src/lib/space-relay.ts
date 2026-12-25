/**
 * space-web's server half of paying a gym's plan (ADR-056): the one place that talks to
 * the API's Space routes on a person's behalf.
 *
 * The API has no CORS and answers Space's tokens in the body, so the browser never calls it
 * and never holds a token. It calls this app, and this module:
 *
 * - signs in with the person's email and password and keeps the token pair sealed in the
 *   session cookie (`space-session.ts`), refreshing it here when it is about to lapse;
 * - reads the gym's in-person plans (OP-PAY-011) and subscribes (OP-PAY-012) as that person;
 * - reads her name for the greeting (OP-IDN-012) and a gym's name from her relationships
 *   (OP-REL-012), because the plans name no gym;
 * - reads what she pays (OP-PAY-013) and the charges of one plan (OP-PAY-014), and cancels
 *   one (OP-PAY-015). The API has no operation to change plan, so neither does this module;
 * - lets the return page wait for the payment page with OP-PAY-027, which needs no
 *   idempotency key, so "finish paying" works from any browser she signs in on. Once the
 *   subscription is no longer pending, what she pays (OP-PAY-013) says where it stands.
 *
 * State-changing requests need this site's exact `Origin`. The browser hears the status
 * and, on a failure, one word it can act on; nothing about tokens or request ids reaches it.
 * A payment page that is not https is never handed to the browser.
 */

import { randomBytes, randomUUID } from 'node:crypto'

import {
  clearedSessionCookie,
  isExactOrigin,
  needsRefresh,
  sealSession,
  sessionCookie,
  sessionFromCookies,
  type SpaceWebSession,
} from './space-session'

export interface SpaceRelaySettings {
  apiUrl: string | undefined
  /** This site's own origin, the only one allowed to change anything. */
  siteOrigin: string
  key: Buffer | null
  now: () => number
  // Only what the relay calls, so a test can answer without the whole fetch API.
  fetch: (url: URL, init: RequestInit) => Promise<Response>
}

/** What a page is told when something fails, beyond the status. */
export type SpaceProblem =
  | 'invalid-request'
  | 'invalid-credentials'
  | 'signed-out'
  | 'forbidden'
  | 'not-found'
  | 'conflict'
  | 'rate-limited'
  | 'unavailable'

/** What the pages need from a checkout: never the plan's internals or the provider. */
export interface CheckoutView {
  subscription_id: string
  status: string
  checkout_url: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface AnswerOptions {
  cache?: string
  headers?: Record<string, string>
  cookie?: string | undefined
}

function answer(status: number, body: unknown, options: AnswerOptions = {}): Response {
  const response = body === null ? new Response(null, { status }) : Response.json(body, { status })
  response.headers.set('cache-control', options.cache ?? 'no-store')
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    response.headers.set(name, value)
  }
  if (options.cookie) response.headers.append('set-cookie', options.cookie)
  return response
}

function problem(status: number, error: SpaceProblem, options: AnswerOptions = {}): Response {
  return answer(status, { error }, options)
}

interface Configured {
  apiUrl: string
  key: Buffer
}

/** Without the API or the session key nothing is relayed: the pages fail closed. */
function configured(settings: SpaceRelaySettings): Configured | null {
  const { apiUrl, key } = settings
  if (!apiUrl || !key) {
    console.error('space-web: relay is not configured', {
      apiUrl: Boolean(apiUrl),
      key: Boolean(key),
    })
    return null
  }
  return { apiUrl, key }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function readJson(source: { json: () => Promise<unknown> }): Promise<unknown> {
  try {
    return await source.json()
  } catch {
    return undefined
  }
}

interface Call {
  token?: string
  body?: unknown
  headers?: Record<string, string>
}

/** `null` when the API could not be reached at all. */
async function call(
  settings: SpaceRelaySettings,
  apiUrl: string,
  method: string,
  path: string,
  { token, body, headers = {} }: Call = {},
): Promise<Response | null> {
  try {
    return await settings.fetch(new URL(path, withSlash(apiUrl)), {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: 'no-store',
    })
  } catch (cause) {
    console.error('space-web: the API could not be reached', { method, cause })
    return null
  }
}

interface TokenPair {
  accessToken: string
  refreshToken: string
  expiresIn: number
}

function tokenPair(value: unknown): TokenPair | null {
  if (!isObject(value)) return null
  const { accessToken, refreshToken, expiresIn } = value
  if (
    typeof accessToken !== 'string' ||
    typeof refreshToken !== 'string' ||
    typeof expiresIn !== 'number' ||
    !Number.isInteger(expiresIn) ||
    expiresIn < 1
  ) {
    return null
  }
  return { accessToken, refreshToken, expiresIn }
}

function fromTokens(tokens: TokenPair, now: number) {
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    accessExpiresAt: now + tokens.expiresIn * 1000,
  }
}

interface Signed {
  session: SpaceWebSession
  /** True when the token pair was refreshed and the cookie has to be sealed again. */
  changed: boolean
}

/** The person behind the cookie, refreshing her tokens first when they are about to lapse. */
async function signedIn(
  request: Request,
  settings: SpaceRelaySettings,
  { apiUrl, key }: Configured,
): Promise<Signed | Response> {
  const session = sessionFromCookies(request.headers.get('cookie'), key)
  if (!session) return problem(401, 'signed-out')
  if (!needsRefresh(session, settings.now())) return { session, changed: false }

  const response = await call(settings, apiUrl, 'POST', 'space/v1/auth/sessions/refresh', {
    body: { refreshToken: session.refreshToken },
  })
  if (!response) return problem(502, 'unavailable')
  if (response.status === 400 || response.status === 401) {
    return problem(401, 'signed-out', { cookie: clearedSessionCookie() })
  }
  const tokens = response.ok ? tokenPair(await readJson(response)) : null
  if (!tokens) {
    console.error('space-web: the session could not be refreshed', { status: response.status })
    return problem(502, 'unavailable')
  }
  return { session: { ...session, ...fromTokens(tokens, settings.now()) }, changed: true }
}

function cookieFor(signed: Signed, key: Buffer): string | undefined {
  return signed.changed ? sessionCookie(sealSession(signed.session, key)) : undefined
}

/** Translates a refusal of an authenticated call; a 401 ends the session here too. */
function apiFailure(response: Response, cookie: string | undefined): Response {
  switch (response.status) {
    case 401:
      return problem(401, 'signed-out', { cookie: clearedSessionCookie() })
    case 403:
    case 404:
      // A gym she is not a client of is not found: knowing it has prices is already a leak.
      return problem(404, 'not-found', { cookie })
    case 409:
      return problem(409, 'conflict', { cookie })
    case 400:
    case 422:
      return problem(400, 'invalid-request', { cookie })
    case 429:
      return problem(429, 'rate-limited', {
        cookie,
        headers: { 'retry-after': response.headers.get('retry-after') ?? '60' },
      })
    default:
      console.error('space-web: the API failed', { status: response.status })
      return problem(502, 'unavailable', { cookie })
  }
}

/** `POST /api/space/session`: email and password in, a sealed session cookie out. */
export async function signIn(request: Request, settings: SpaceRelaySettings): Promise<Response> {
  const config = configured(settings)
  if (!config) return problem(503, 'unavailable')
  if (!isExactOrigin(request, settings.siteOrigin)) return problem(403, 'forbidden')

  const body = await readJson(request)
  const email = isObject(body) ? body.email : undefined
  const password = isObject(body) ? body.password : undefined
  if (
    typeof email !== 'string' ||
    typeof password !== 'string' ||
    email.length === 0 ||
    email.length > 254 ||
    password.length === 0 ||
    password.length > 256
  ) {
    return problem(400, 'invalid-request')
  }

  const response = await call(settings, config.apiUrl, 'POST', 'space/v1/auth/sessions', {
    body: { email, password },
  })
  if (!response) return problem(502, 'unavailable')

  if (response.ok) {
    const tokens = tokenPair(await readJson(response))
    if (!tokens) {
      console.error('space-web: the API answered a sign-in without a token pair')
      return problem(502, 'unavailable')
    }
    const sealed = sealSession(fromTokens(tokens, settings.now()), config.key)
    return answer(200, { signed_in: true }, { cookie: sessionCookie(sealed) })
  }

  switch (response.status) {
    case 401:
      // One answer for a wrong password, an unknown address and an unverified one.
      return problem(401, 'invalid-credentials')
    case 400:
      return problem(400, 'invalid-request')
    case 429:
      return problem(429, 'rate-limited', {
        headers: { 'retry-after': response.headers.get('retry-after') ?? '60' },
      })
    default:
      console.error('space-web: sign-in failed', { status: response.status })
      return problem(502, 'unavailable')
  }
}

/** Signing out never fails: the cookie is cleared whatever the API answers. */
export async function signOut(request: Request, settings: SpaceRelaySettings): Promise<Response> {
  const { apiUrl, key } = settings
  const session = key ? sessionFromCookies(request.headers.get('cookie'), key) : null
  if (apiUrl && session) {
    await call(settings, apiUrl, 'DELETE', 'space/v1/auth/sessions', {
      token: session.accessToken,
    })
  }
  return answer(204, null, { cookie: clearedSessionCookie() })
}

/** OP-PAY-011 as the person who signed in. Which plans come back is the API's decision. */
export async function listPlans(
  request: Request,
  organizationId: string,
  settings: SpaceRelaySettings,
): Promise<Response> {
  const config = configured(settings)
  if (!config) return problem(503, 'unavailable')
  if (!UUID.test(organizationId)) return problem(400, 'invalid-request')
  return readAs(request, settings, config, `space/v1/organizations/${organizationId}/plans`, true)
}

/** OP-PAY-013: every live subscription of the person who signed in. Not paginated. */
export async function listSubscriptions(
  request: Request,
  settings: SpaceRelaySettings,
): Promise<Response> {
  const config = configured(settings)
  if (!config) return problem(503, 'unavailable')
  return readAs(request, settings, config, 'space/v1/subscriptions', false)
}

/** OP-PAY-014: the charges of one of her subscriptions; somebody else's is not found. */
export async function listPayments(
  request: Request,
  subscriptionId: string,
  settings: SpaceRelaySettings,
): Promise<Response> {
  const config = configured(settings)
  if (!config) return problem(503, 'unavailable')
  if (!UUID.test(subscriptionId)) return problem(400, 'invalid-request')
  return readAs(
    request,
    settings,
    config,
    `space/v1/subscriptions/${subscriptionId}/payments`,
    true,
  )
}

/** OP-PAY-015. Cancelling converges, so a fresh command per attempt never does harm. */
export async function cancelSubscription(
  request: Request,
  subscriptionId: string,
  settings: SpaceRelaySettings,
): Promise<Response> {
  const config = configured(settings)
  if (!config) return problem(503, 'unavailable')
  if (!isExactOrigin(request, settings.siteOrigin)) return problem(403, 'forbidden')
  if (!UUID.test(subscriptionId)) return problem(400, 'invalid-request')

  const signed = await signedIn(request, settings, config)
  if (signed instanceof Response) return signed
  const cookie = cookieFor(signed, config.key)

  const response = await call(
    settings,
    config.apiUrl,
    'POST',
    `space/v1/subscriptions/${subscriptionId}/cancellation`,
    {
      token: signed.session.accessToken,
      headers: { 'idempotency-key': randomUUID(), 'command-id': uuidV7(settings.now()) },
    },
  )
  if (!response) return problem(502, 'unavailable', { cookie })
  if (!response.ok) return apiFailure(response, cookie)

  const body = await readJson(response)
  const answered = isObject(body) ? body.subscription_id : undefined
  const status = isObject(body) ? body.status : undefined
  if (answered !== subscriptionId || typeof status !== 'string') {
    console.error('space-web: the API answered a cancellation this page cannot trust')
    return problem(502, 'unavailable', { cookie })
  }
  return answer(200, { subscription_id: answered, status }, { cookie })
}

/** A GET as the person who signed in, passing on only the paging the API documents. */
async function readAs(
  request: Request,
  settings: SpaceRelaySettings,
  config: Configured,
  path: string,
  paged: boolean,
): Promise<Response> {
  const signed = await signedIn(request, settings, config)
  if (signed instanceof Response) return signed
  const cookie = cookieFor(signed, config.key)

  const query = new URLSearchParams()
  if (paged) {
    const incoming = new URL(request.url).searchParams
    for (const name of ['limit', 'cursor']) {
      const value = incoming.get(name)
      if (value) query.set(name, value)
    }
  }
  const search = query.toString()
  const response = await call(
    settings,
    config.apiUrl,
    'GET',
    `${path}${search ? `?${search}` : ''}`,
    {
      token: signed.session.accessToken,
    },
  )
  if (!response) return problem(502, 'unavailable', { cookie })
  if (!response.ok) return apiFailure(response, cookie)

  const page = await readJson(response)
  if (!isObject(page)) {
    console.error('space-web: the API answered a read that is not JSON')
    return problem(502, 'unavailable', { cookie })
  }
  return answer(200, page, { cache: 'private, no-store', cookie })
}

/** OP-PAY-012 with a fresh command, which the session remembers for the return page. */
export async function subscribe(request: Request, settings: SpaceRelaySettings): Promise<Response> {
  const config = configured(settings)
  if (!config) return problem(503, 'unavailable')
  if (!isExactOrigin(request, settings.siteOrigin)) return problem(403, 'forbidden')

  const body = await readJson(request)
  const planVersionId = isObject(body) ? body.plan_version_id : undefined
  if (typeof planVersionId !== 'string' || !UUID.test(planVersionId)) {
    return problem(400, 'invalid-request')
  }

  const signed = await signedIn(request, settings, config)
  if (signed instanceof Response) return signed

  return sendCheckout(settings, config, signed, {
    planVersionId,
    idempotencyKey: randomUUID(),
    commandId: uuidV7(settings.now()),
  })
}

/** The return page's poll (OP-PAY-027): any browser of hers, with no command to replay. */
export async function readCheckout(
  request: Request,
  subscriptionId: string,
  settings: SpaceRelaySettings,
): Promise<Response> {
  const config = configured(settings)
  if (!config) return problem(503, 'unavailable')
  if (!UUID.test(subscriptionId)) return problem(400, 'invalid-request')

  const signed = await signedIn(request, settings, config)
  if (signed instanceof Response) return signed
  const cookie = cookieFor(signed, config.key)
  const token = signed.session.accessToken
  const view = (status: string, checkoutUrl: string | null): Response => {
    const body: CheckoutView = {
      subscription_id: subscriptionId,
      status,
      checkout_url: checkoutUrl,
    }
    return answer(200, body, { cookie })
  }

  const response = await call(
    settings,
    config.apiUrl,
    'GET',
    `space/v1/subscriptions/${subscriptionId}/checkout`,
    { token },
  )
  if (!response) return problem(502, 'unavailable', { cookie })
  // Pending, but the worker has not stored the page yet: the return page keeps polling.
  if (response.status === 503) return view('pending', null)
  if (response.status === 409) {
    // No longer pending: what she pays (OP-PAY-013) says where it stands; unlisted is ended.
    const listed = await call(settings, config.apiUrl, 'GET', 'space/v1/subscriptions', { token })
    if (!listed) return problem(502, 'unavailable', { cookie })
    if (!listed.ok) return apiFailure(listed, cookie)
    const page = await readJson(listed)
    if (!isObject(page) || !Array.isArray(page.data)) {
      console.error('space-web: the API answered subscriptions this page cannot trust')
      return problem(502, 'unavailable', { cookie })
    }
    const item: unknown = page.data.find(
      (entry: unknown) => isObject(entry) && entry.subscription_id === subscriptionId,
    )
    return view(isObject(item) && typeof item.status === 'string' ? item.status : 'ended', null)
  }
  if (!response.ok) return apiFailure(response, cookie)

  const body = await readJson(response)
  const url = isObject(body) ? body.checkout_url : undefined
  if (!isHttps(url)) {
    console.error('space-web: the API answered a checkout this page cannot trust')
    return problem(502, 'unavailable', { cookie })
  }
  return view('pending', url)
}

interface Command {
  planVersionId: string
  idempotencyKey: string
  commandId: string
}

async function sendCheckout(
  settings: SpaceRelaySettings,
  config: Configured,
  signed: Signed,
  command: Command,
  expected?: string,
): Promise<Response> {
  const cookie = cookieFor(signed, config.key)
  const response = await call(settings, config.apiUrl, 'POST', 'space/v1/subscriptions', {
    token: signed.session.accessToken,
    body: { plan_version_id: command.planVersionId },
    headers: { 'idempotency-key': command.idempotencyKey, 'command-id': command.commandId },
  })
  if (!response) return problem(502, 'unavailable', { cookie })
  if (!response.ok) return apiFailure(response, cookie)

  const view = checkoutView(await readJson(response))
  if (!view || (expected !== undefined && view.subscription_id !== expected)) {
    console.error('space-web: the API answered a checkout this page cannot trust')
    return problem(502, 'unavailable', { cookie })
  }
  const session: SpaceWebSession = {
    ...signed.session,
    checkout: { subscriptionId: view.subscription_id, ...command },
  }
  return answer(response.status === 201 ? 201 : 200, view, {
    cookie: sessionCookie(sealSession(session, config.key)),
  })
}

function checkoutView(value: unknown): CheckoutView | null {
  if (!isObject(value)) return null
  const { subscription_id, status, checkout_url } = value
  if (typeof subscription_id !== 'string' || !UUID.test(subscription_id)) return null
  if (typeof status !== 'string') return null
  if (checkout_url !== null && !isHttps(checkout_url)) return null
  return { subscription_id, status, checkout_url }
}

function isHttps(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * Duplicated on purpose from `@allfitone/contracts/commands` (eight lines), so this app
 * does not take a workspace dependency for one function.
 */
function uuidV7(now: number): string {
  const bytes = randomBytes(16)
  let remaining = Math.floor(now)
  for (let index = 5; index >= 0; index -= 1) {
    bytes[index] = remaining & 0xff
    remaining = Math.floor(remaining / 256)
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function withSlash(url: string): string {
  return url.endsWith('/') ? url : `${url}/`
}

/** OP-IDN-012, cut down to the name the greeting needs: never her email or how she signs in. */
export async function readIdentity(
  request: Request,
  settings: SpaceRelaySettings,
): Promise<Response> {
  const config = configured(settings)
  if (!config) return problem(503, 'unavailable')
  const signed = await signedIn(request, settings, config)
  if (signed instanceof Response) return signed
  const cookie = cookieFor(signed, config.key)

  const response = await call(settings, config.apiUrl, 'GET', 'space/v1/me', {
    token: signed.session.accessToken,
  })
  if (!response) return problem(502, 'unavailable', { cookie })
  if (!response.ok) return apiFailure(response, cookie)

  const body = await readJson(response)
  const given = isObject(body) ? body.given_name : undefined
  const family = isObject(body) ? body.family_name : undefined
  if (typeof given !== 'string' || typeof family !== 'string') {
    console.error('space-web: the API answered an identity this page cannot trust')
    return problem(502, 'unavailable', { cookie })
  }
  return answer(
    200,
    { given_name: given, family_name: family },
    { cache: 'private, no-store', cookie },
  )
}

/** Pages of 100 relationships read before giving up on finding one gym. */
const RELATIONSHIP_PAGES = 5

/** A gym's name from her relationships (OP-REL-012), since the plans carry none. */
export async function readGym(
  request: Request,
  organizationId: string,
  settings: SpaceRelaySettings,
): Promise<Response> {
  const config = configured(settings)
  if (!config) return problem(503, 'unavailable')
  if (!UUID.test(organizationId)) return problem(400, 'invalid-request')
  const signed = await signedIn(request, settings, config)
  if (signed instanceof Response) return signed
  const cookie = cookieFor(signed, config.key)

  // Newest first: an active bond wins, else the latest ended one names the gym.
  let ended: string | null = null
  let cursor: string | null = null
  for (let index = 0; index < RELATIONSHIP_PAGES; index += 1) {
    const query = new URLSearchParams({ limit: '100' })
    if (cursor) query.set('cursor', cursor)
    const response = await call(
      settings,
      config.apiUrl,
      'GET',
      `space/v1/relationships?${query.toString()}`,
      {
        token: signed.session.accessToken,
      },
    )
    if (!response) return problem(502, 'unavailable', { cookie })
    if (!response.ok) return apiFailure(response, cookie)

    const page = await readJson(response)
    if (!isObject(page) || !Array.isArray(page.data)) {
      console.error('space-web: the API answered relationships this page cannot trust')
      return problem(502, 'unavailable', { cookie })
    }
    for (const item of page.data) {
      if (!isObject(item) || item.organization_id !== organizationId) continue
      const name = item.organization_name
      if (typeof name !== 'string' || name.length === 0) continue
      if (item.status === 'active') {
        return answer(
          200,
          { organization_id: organizationId, organization_name: name },
          {
            cache: 'private, no-store',
            cookie,
          },
        )
      }
      ended ??= name
    }
    const paging = page.page
    cursor =
      isObject(paging) && paging.has_more === true && typeof paging.next_cursor === 'string'
        ? paging.next_cursor
        : null
    if (!cursor) break
  }
  return ended
    ? answer(
        200,
        { organization_id: organizationId, organization_name: ended },
        {
          cache: 'private, no-store',
          cookie,
        },
      )
    : problem(404, 'not-found', { cookie })
}
