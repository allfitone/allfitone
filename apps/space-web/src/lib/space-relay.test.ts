import { randomBytes } from 'node:crypto'

import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'

import {
  cancelSubscription,
  listPayments,
  listPlans,
  listSubscriptions,
  readCheckout,
  readGym,
  readIdentity,
  signIn,
  signOut,
  subscribe,
  type SpaceRelaySettings,
} from './space-relay'
import {
  SESSION_COOKIE,
  sealSession,
  sessionFromCookies,
  type SpaceWebSession,
} from './space-session'

const API = 'https://api.allfit.test'
const SITE = 'https://space.allfit.test'
const KEY = randomBytes(32)
const NOW = Date.parse('2026-12-09T12:00:00Z')
const ORG = '01930000-0000-7000-8000-000000000001'
const VERSION = '01930000-0000-7000-8000-000000000002'
const SUBSCRIPTION = '01930000-0000-7000-8000-000000000003'
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const SESSION: SpaceWebSession = {
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
  accessExpiresAt: NOW + 3_600_000,
}

interface Sent {
  method: string
  path: string
  headers: Headers
  body: unknown
}

type Route = (sent: Sent) => Response | Promise<Response>

/** An API that answers by `METHOD /path` and remembers every request. */
function api(routes: Record<string, Route>, overrides: Partial<SpaceRelaySettings> = {}) {
  const sent: Sent[] = []
  const settings: SpaceRelaySettings = {
    apiUrl: API,
    siteOrigin: SITE,
    key: KEY,
    now: () => NOW,
    fetch: async (url, init) => {
      const request: Sent = {
        method: init.method ?? 'GET',
        path: `${url.pathname}${url.search}`,
        headers: new Headers(init.headers),
        body: init.body ? (JSON.parse(String(init.body)) as unknown) : undefined,
      }
      sent.push(request)
      const route = routes[`${request.method} ${url.pathname}`]
      if (!route) throw new Error(`unexpected ${request.method} ${request.path}`)
      return route(request)
    },
    ...overrides,
  }
  return { sent, settings }
}

function browser(
  method: string,
  options: {
    body?: unknown
    session?: SpaceWebSession | string | undefined
    origin?: string | null
  } = {},
): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (options.origin !== null) headers.origin = options.origin ?? SITE
  if (options.session !== undefined) {
    const value =
      typeof options.session === 'string' ? options.session : sealSession(options.session, KEY)
    headers.cookie = `${SESSION_COOKIE}=${value}`
  }
  return new Request(`${SITE}/api/space/x`, {
    method,
    headers,
    ...(options.body === undefined
      ? {}
      : { body: typeof options.body === 'string' ? options.body : JSON.stringify(options.body) }),
  })
}

const problem = (status: number, headers: Record<string, string> = {}) =>
  Response.json({ type: 'about:blank', title: 'x', status, request_id: 'r1' }, { status, headers })

/** The session the answer's cookie now holds; `null` when it was cleared or never set. */
function cookieSession(response: Response): SpaceWebSession | null {
  const header = response.headers.get('set-cookie')
  return header ? sessionFromCookies(header.split(';')[0] ?? null, KEY) : null
}

const tokens = { accessToken: 'access-1', refreshToken: 'refresh-1', expiresIn: 3600 }
const offer = {
  plan_id: '01930000-0000-7000-8000-000000000009',
  plan_version_id: VERSION,
  plan_name: 'Mensual',
  version_number: 1,
  amount_minor: 12_000_000,
  currency_code: 'COP',
  billing_period: 'month',
  published_at: '2026-12-01T00:00:00.000Z',
}
const checkout = (checkoutUrl: string | null, status = 'pending') => ({
  subscription_id: SUBSCRIPTION,
  organization_id: ORG,
  plan_version_id: VERSION,
  plan_name: 'Mensual',
  amount_minor: 12_000_000,
  currency_code: 'COP',
  billing_period: 'month',
  provider: 'mercado_pago',
  status,
  checkout_url: checkoutUrl,
})

let quiet: ReturnType<typeof spyOn>
beforeEach(() => {
  quiet = spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => {
  quiet.mockRestore()
})

describe('signing in', () => {
  const credentials = { email: 'persona@example.com', password: 'Secreta123' }

  test('forwards only the credentials and keeps the tokens in a sealed cookie', async () => {
    const { sent, settings } = api({ 'POST /space/v1/auth/sessions': () => Response.json(tokens) })
    const response = await signIn(
      browser('POST', { body: { ...credentials, extra: 'x' } }),
      settings,
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(sent[0]?.body).toEqual(credentials)
    const text = await response.text()
    expect(text).not.toContain('access-1')
    expect(text).not.toContain('refresh-1')
    expect(cookieSession(response)).toEqual({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      accessExpiresAt: NOW + 3_600_000,
    })
  })

  test('refused credentials are one answer, whatever the reason', async () => {
    const { settings } = api({ 'POST /space/v1/auth/sessions': () => problem(401) })
    const response = await signIn(browser('POST', { body: credentials }), settings)
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'invalid-credentials' })
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  test('too many attempts pass the wait along', async () => {
    const { settings } = api({
      'POST /space/v1/auth/sessions': () => problem(429, { 'retry-after': '120' }),
    })
    const response = await signIn(browser('POST', { body: credentials }), settings)
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('120')
  })

  test('a request from anywhere but this site never reaches the API', async () => {
    const { sent, settings } = api({})
    for (const origin of [null, 'https://evil.example']) {
      const response = await signIn(browser('POST', { body: credentials, origin }), settings)
      expect(response.status).toBe(403)
    }
    expect(sent).toHaveLength(0)
  })

  test('a body that is not credentials never reaches the API', async () => {
    const { sent, settings } = api({})
    for (const body of ['not json', { email: 'persona@example.com' }, { email: 1, password: 2 }]) {
      expect((await signIn(browser('POST', { body }), settings)).status).toBe(400)
    }
    expect(sent).toHaveLength(0)
  })

  test('without the session key or the API there is no sign-in at all', async () => {
    for (const overrides of [{ key: null }, { apiUrl: undefined }]) {
      const { sent, settings } = api({}, overrides)
      const response = await signIn(browser('POST', { body: credentials }), settings)
      expect(response.status).toBe(503)
      expect(sent).toHaveLength(0)
    }
  })

  test('an API that cannot be reached is unavailable, not a refusal', async () => {
    const { settings } = api(
      {},
      {
        fetch: () => Promise.reject(new Error('down')),
      },
    )
    const response = await signIn(browser('POST', { body: credentials }), settings)
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: 'unavailable' })
  })
})

describe('signing out', () => {
  test('clears the cookie even when the API fails', async () => {
    const { sent, settings } = api({ 'DELETE /space/v1/auth/sessions': () => problem(503) })
    const response = await signOut(browser('POST', { session: SESSION }), settings)
    expect(response.status).toBe(204)
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0')
    expect(sent[0]?.headers.get('authorization')).toBe('Bearer access-1')
  })
})

describe('the plans of a gym', () => {
  const plans = { data: [offer], page: { has_more: false, next_cursor: null } }

  test('are read as the person who signed in', async () => {
    const { sent, settings } = api({
      [`GET /space/v1/organizations/${ORG}/plans`]: () => Response.json(plans),
    })
    const response = await listPlans(browser('GET', { session: SESSION }), ORG, settings)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(plans)
    expect(sent[0]?.headers.get('authorization')).toBe('Bearer access-1')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  })

  test('without a session the person has to sign in first', async () => {
    const { sent, settings } = api({})
    for (const session of [undefined, 'forged']) {
      const response = await listPlans(browser('GET', { session }), ORG, settings)
      expect(response.status).toBe(401)
      expect(await response.json()).toEqual({ error: 'signed-out' })
    }
    expect(sent).toHaveLength(0)
  })

  test('a gym id that is not one never reaches the API', async () => {
    const { sent, settings } = api({})
    const response = await listPlans(browser('GET', { session: SESSION }), '../admin', settings)
    expect(response.status).toBe(400)
    expect(sent).toHaveLength(0)
  })

  test('a token about to lapse is refreshed first and the new pair is sealed', async () => {
    const { sent, settings } = api({
      'POST /space/v1/auth/sessions/refresh': () =>
        Response.json({ accessToken: 'access-2', refreshToken: 'refresh-2', expiresIn: 3600 }),
      [`GET /space/v1/organizations/${ORG}/plans`]: () => Response.json(plans),
    })
    const lapsing = { ...SESSION, accessExpiresAt: NOW + 10_000 }
    const response = await listPlans(browser('GET', { session: lapsing }), ORG, settings)

    expect(response.status).toBe(200)
    expect(sent[0]?.body).toEqual({ refreshToken: 'refresh-1' })
    expect(sent[1]?.headers.get('authorization')).toBe('Bearer access-2')
    expect(cookieSession(response)).toEqual({
      accessToken: 'access-2',
      refreshToken: 'refresh-2',
      accessExpiresAt: NOW + 3_600_000,
    })
  })

  test('a refused refresh ends the session', async () => {
    const { sent, settings } = api({ 'POST /space/v1/auth/sessions/refresh': () => problem(401) })
    const lapsing = { ...SESSION, accessExpiresAt: NOW - 1 }
    const response = await listPlans(browser('GET', { session: lapsing }), ORG, settings)
    expect(response.status).toBe(401)
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0')
    expect(sent).toHaveLength(1)
  })

  test('a token the API no longer accepts ends the session', async () => {
    const { settings } = api({ [`GET /space/v1/organizations/${ORG}/plans`]: () => problem(401) })
    const response = await listPlans(browser('GET', { session: SESSION }), ORG, settings)
    expect(response.status).toBe(401)
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0')
  })

  test('a gym she is not a client of is simply not found', async () => {
    for (const status of [403, 404]) {
      const { settings } = api({
        [`GET /space/v1/organizations/${ORG}/plans`]: () => problem(status),
      })
      const response = await listPlans(browser('GET', { session: SESSION }), ORG, settings)
      expect(response.status).toBe(404)
      expect(await response.json()).toEqual({ error: 'not-found' })
    }
  })
})

describe('subscribing to a plan', () => {
  test('sends a fresh command and remembers it in the session', async () => {
    const { sent, settings } = api({
      'POST /space/v1/subscriptions': () => Response.json(checkout(null), { status: 201 }),
    })
    const response = await subscribe(
      browser('POST', { session: SESSION, body: { plan_version_id: VERSION, price: 1 } }),
      settings,
    )

    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({
      subscription_id: SUBSCRIPTION,
      status: 'pending',
      checkout_url: null,
    })
    const request = sent[0]
    expect(request?.body).toEqual({ plan_version_id: VERSION })
    expect(request?.headers.get('idempotency-key')).toMatch(UUID_V4)
    expect(request?.headers.get('command-id')).toMatch(UUID_V7)
    expect(cookieSession(response)?.checkout).toEqual({
      subscriptionId: SUBSCRIPTION,
      planVersionId: VERSION,
      idempotencyKey: request?.headers.get('idempotency-key') ?? '',
      commandId: request?.headers.get('command-id') ?? '',
    })
  })

  test('is refused from anywhere but this site', async () => {
    const { sent, settings } = api({})
    const response = await subscribe(
      browser('POST', { session: SESSION, body: { plan_version_id: VERSION }, origin: null }),
      settings,
    )
    expect(response.status).toBe(403)
    expect(sent).toHaveLength(0)
  })

  test('a body without a plan version never reaches the API', async () => {
    const { sent, settings } = api({})
    for (const body of [{}, { plan_version_id: 'nope' }]) {
      const response = await subscribe(browser('POST', { session: SESSION, body }), settings)
      expect(response.status).toBe(400)
    }
    expect(sent).toHaveLength(0)
  })

  test('a gym that cannot take payments, or one she already pays, is a conflict', async () => {
    const { settings } = api({ 'POST /space/v1/subscriptions': () => problem(409) })
    const response = await subscribe(
      browser('POST', { session: SESSION, body: { plan_version_id: VERSION } }),
      settings,
    )
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'conflict' })
  })
})

describe('waiting for the payment page', () => {
  const READ = `GET /space/v1/subscriptions/${SUBSCRIPTION}/checkout`
  const PAGE = 'https://www.mercadopago.com.co/subscriptions/checkout?x=1'
  const listed = (status: string) =>
    Response.json({ data: [{ subscription_id: SUBSCRIPTION, status }] })

  test('any browser of hers reads the page, with no remembered command and no replay', async () => {
    const { sent, settings } = api({ [READ]: () => Response.json({ checkout_url: PAGE }) })
    const response = await readCheckout(
      browser('GET', { session: SESSION }),
      SUBSCRIPTION,
      settings,
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      subscription_id: SUBSCRIPTION,
      status: 'pending',
      checkout_url: PAGE,
    })
    expect(sent).toHaveLength(1)
    expect(sent[0]?.path).toBe(`/space/v1/subscriptions/${SUBSCRIPTION}/checkout`)
    expect(sent[0]?.headers.get('authorization')).toBe('Bearer access-1')
    expect(sent[0]?.headers.get('idempotency-key')).toBeNull()
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  test('a page the worker has not prepared yet keeps her waiting', async () => {
    const { settings } = api({ [READ]: () => problem(503, { 'retry-after': '2' }) })
    const response = await readCheckout(
      browser('GET', { session: SESSION }),
      SUBSCRIPTION,
      settings,
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      subscription_id: SUBSCRIPTION,
      status: 'pending',
      checkout_url: null,
    })
  })

  test("somebody else's subscription is not found", async () => {
    const { settings } = api({ [READ]: () => problem(404) })
    const response = await readCheckout(
      browser('GET', { session: SESSION }),
      SUBSCRIPTION,
      settings,
    )
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'not-found' })
  })

  test('an id that is not a UUID never reaches the API', async () => {
    const { sent, settings } = api({})
    const response = await readCheckout(browser('GET', { session: SESSION }), 'nope', settings)
    expect(response.status).toBe(400)
    expect(sent).toHaveLength(0)
  })

  test('a payment page that is not https is never handed to the browser', async () => {
    const { settings } = api({
      [READ]: () => Response.json({ checkout_url: 'http://phish.example/pay' }),
    })
    const response = await readCheckout(
      browser('GET', { session: SESSION }),
      SUBSCRIPTION,
      settings,
    )
    expect(response.status).toBe(502)
  })

  test('once paid, the status comes from what she pays and there is no page to open', async () => {
    const { settings } = api({
      [READ]: () => problem(409),
      'GET /space/v1/subscriptions': () => listed('active'),
    })
    const response = await readCheckout(
      browser('GET', { session: SESSION }),
      SUBSCRIPTION,
      settings,
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      subscription_id: SUBSCRIPTION,
      status: 'active',
      checkout_url: null,
    })
  })

  test('a subscription no longer listed has ended', async () => {
    const { settings } = api({
      [READ]: () => problem(409),
      'GET /space/v1/subscriptions': () => Response.json({ data: [] }),
    })
    const response = await readCheckout(
      browser('GET', { session: SESSION }),
      SUBSCRIPTION,
      settings,
    )
    expect(await response.json()).toEqual({
      subscription_id: SUBSCRIPTION,
      status: 'ended',
      checkout_url: null,
    })
  })
})

describe('what she pays', () => {
  const subscription = {
    subscription_id: SUBSCRIPTION,
    organization_id: ORG,
    organization_name: 'Gimnasio Norte',
    plan_name: 'Mensual',
    plan_version_id: VERSION,
    amount_minor: 12_000_000,
    currency_code: 'COP',
    billing_period: 'month',
    status: 'active',
    current_period_end: '2027-01-09',
    started_at: '2026-11-09T15:00:00.000Z',
    suspended_at: null,
    blocked_since: null,
  }

  test('is read as the person who signed in, with nothing passed along', async () => {
    const { sent, settings } = api({
      'GET /space/v1/subscriptions': () => Response.json({ data: [subscription] }),
    })
    const request = new Request(`${SITE}/api/space/subscriptions?limit=5&admin=1`, {
      headers: { cookie: `${SESSION_COOKIE}=${sealSession(SESSION, KEY)}` },
    })
    const response = await listSubscriptions(request, settings)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ data: [subscription] })
    expect(sent[0]?.path).toBe('/space/v1/subscriptions')
    expect(sent[0]?.headers.get('authorization')).toBe('Bearer access-1')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  })

  test('without a session the person has to sign in first', async () => {
    const { sent, settings } = api({})
    const response = await listSubscriptions(browser('GET'), settings)
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'signed-out' })
    expect(sent).toHaveLength(0)
  })

  test('an API that fails is unavailable', async () => {
    const { settings } = api({ 'GET /space/v1/subscriptions': () => problem(503) })
    const response = await listSubscriptions(browser('GET', { session: SESSION }), settings)
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: 'unavailable' })
  })
})

describe('the charges of one plan', () => {
  const charges = {
    data: [
      {
        payment_id: '01930000-0000-7000-8000-000000000010',
        subscription_id: SUBSCRIPTION,
        amount_minor: 12_000_000,
        currency_code: 'COP',
        result: 'succeeded',
        failure_code: null,
        occurred_at: '2026-12-09T15:00:00.000Z',
      },
    ],
    page: { has_more: false, next_cursor: null },
  }

  test('are read with only the documented paging', async () => {
    const { sent, settings } = api({
      [`GET /space/v1/subscriptions/${SUBSCRIPTION}/payments`]: () => Response.json(charges),
    })
    const request = new Request(
      `${SITE}/api/space/subscriptions/${SUBSCRIPTION}/payments?limit=10&cursor=abcdefghijklmnop&x=1`,
      { headers: { cookie: `${SESSION_COOKIE}=${sealSession(SESSION, KEY)}` } },
    )
    const response = await listPayments(request, SUBSCRIPTION, settings)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(charges)
    expect(sent[0]?.path).toBe(
      `/space/v1/subscriptions/${SUBSCRIPTION}/payments?limit=10&cursor=abcdefghijklmnop`,
    )
  })

  test("somebody else's subscription is simply not found", async () => {
    const { settings } = api({
      [`GET /space/v1/subscriptions/${SUBSCRIPTION}/payments`]: () => problem(404),
    })
    const response = await listPayments(
      browser('GET', { session: SESSION }),
      SUBSCRIPTION,
      settings,
    )
    expect(response.status).toBe(404)
  })

  test('an id that is not one never reaches the API', async () => {
    const { sent, settings } = api({})
    const response = await listPayments(browser('GET', { session: SESSION }), '../x', settings)
    expect(response.status).toBe(400)
    expect(sent).toHaveLength(0)
  })
})

describe('cancelling a plan', () => {
  const path = `/space/v1/subscriptions/${SUBSCRIPTION}/cancellation`

  test('sends a command and answers only where the subscription stands', async () => {
    const { sent, settings } = api({
      [`POST ${path}`]: () => Response.json({ subscription_id: SUBSCRIPTION, status: 'ended' }),
    })
    const response = await cancelSubscription(
      browser('POST', { session: SESSION }),
      SUBSCRIPTION,
      settings,
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ subscription_id: SUBSCRIPTION, status: 'ended' })
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(sent[0]?.headers.get('authorization')).toBe('Bearer access-1')
    expect(sent[0]?.headers.get('idempotency-key')).toMatch(UUID_V4)
    expect(sent[0]?.headers.get('command-id')).toMatch(UUID_V7)
  })

  test('is refused from anywhere but this site', async () => {
    const { sent, settings } = api({})
    for (const origin of [null, 'https://evil.example']) {
      const response = await cancelSubscription(
        browser('POST', { session: SESSION, origin }),
        SUBSCRIPTION,
        settings,
      )
      expect(response.status).toBe(403)
    }
    expect(sent).toHaveLength(0)
  })

  test('an id that is not one never reaches the API', async () => {
    const { sent, settings } = api({})
    const response = await cancelSubscription(browser('POST', { session: SESSION }), 'x', settings)
    expect(response.status).toBe(400)
    expect(sent).toHaveLength(0)
  })

  test('an answer about another subscription is not trusted', async () => {
    const { settings } = api({
      [`POST ${path}`]: () =>
        Response.json({ subscription_id: '01930000-0000-7000-8000-0000000000ff', status: 'ended' }),
    })
    const response = await cancelSubscription(
      browser('POST', { session: SESSION }),
      SUBSCRIPTION,
      settings,
    )
    expect(response.status).toBe(502)
  })

  test("somebody else's subscription is not found", async () => {
    const { settings } = api({ [`POST ${path}`]: () => problem(404) })
    const response = await cancelSubscription(
      browser('POST', { session: SESSION }),
      SUBSCRIPTION,
      settings,
    )
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'not-found' })
  })
})

describe('her name for the greeting', () => {
  const me = {
    given_name: 'Ana',
    family_name: 'Restrepo',
    username: 'ana',
    active_since: '2026-03-01T00:00:00.000Z',
    founding_member_number: null,
    email: { address: 'persona@example.com', verified: true, pending: null },
    phone: { number: '+573001234567', verified: false },
    accounts: [{ provider: 'password', linked_at: '2026-03-01T00:00:00.000Z' }],
  }

  test('passes on only the name, never her email, phone or accounts', async () => {
    const { sent, settings } = api({ 'GET /space/v1/me': () => Response.json(me) })
    const response = await readIdentity(browser('GET', { session: SESSION }), settings)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ given_name: 'Ana', family_name: 'Restrepo' })
    expect(sent[0]?.headers.get('authorization')).toBe('Bearer access-1')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  })

  test('without a session the person has to sign in first', async () => {
    const { sent, settings } = api({})
    const response = await readIdentity(browser('GET'), settings)
    expect(response.status).toBe(401)
    expect(sent).toHaveLength(0)
  })

  test('an answer without a name is not trusted', async () => {
    const { settings } = api({ 'GET /space/v1/me': () => Response.json({ given_name: 3 }) })
    const response = await readIdentity(browser('GET', { session: SESSION }), settings)
    expect(response.status).toBe(502)
  })

  test('an API that fails is unavailable', async () => {
    const { settings } = api({ 'GET /space/v1/me': () => problem(503) })
    const response = await readIdentity(browser('GET', { session: SESSION }), settings)
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: 'unavailable' })
  })
})

describe('the name of a gym', () => {
  const OTHER_ORG = '01930000-0000-7000-8000-000000000008'
  const bond = (organizationId: string, name: string, status = 'active') => ({
    relationship_id: '01930000-0000-7000-8000-000000000011',
    holder_name: null,
    organization_id: organizationId,
    organization_name: name,
    organization_type_code: 'gym',
    status,
    started_at: '2026-03-01T00:00:00.000Z',
    ended_at: status === 'active' ? null : '2026-06-01T00:00:00.000Z',
    previous_relationship_id: null,
  })
  const page = (data: unknown[], next: string | null = null) => ({
    data,
    page: { has_more: next !== null, next_cursor: next },
  })

  test('comes from her active relationship with it', async () => {
    const { sent, settings } = api({
      'GET /space/v1/relationships': () =>
        Response.json(page([bond(OTHER_ORG, 'Gimnasio Norte'), bond(ORG, 'Box Centro')])),
    })
    const response = await readGym(browser('GET', { session: SESSION }), ORG, settings)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ organization_id: ORG, organization_name: 'Box Centro' })
    expect(sent[0]?.path).toBe('/space/v1/relationships?limit=100')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  })

  test('follows the pages until it finds the gym', async () => {
    const cursor = 'cursor-0123456789abcdef'
    const { sent, settings } = api({
      'GET /space/v1/relationships': (request) =>
        Response.json(
          request.path.includes('cursor=')
            ? page([bond(ORG, 'Box Centro')])
            : page([bond(OTHER_ORG, 'Gimnasio Norte')], cursor),
        ),
    })
    const response = await readGym(browser('GET', { session: SESSION }), ORG, settings)
    expect(await response.json()).toEqual({ organization_id: ORG, organization_name: 'Box Centro' })
    expect(sent[1]?.path).toBe(`/space/v1/relationships?limit=100&cursor=${cursor}`)
  })

  test('an active bond wins over an ended one', async () => {
    const { settings } = api({
      'GET /space/v1/relationships': () =>
        Response.json(page([bond(ORG, 'Nombre viejo', 'terminated'), bond(ORG, 'Box Centro')])),
    })
    const response = await readGym(browser('GET', { session: SESSION }), ORG, settings)
    expect(await response.json()).toEqual({ organization_id: ORG, organization_name: 'Box Centro' })
  })

  test('a gym she has no bond with is not found', async () => {
    const { settings } = api({
      'GET /space/v1/relationships': () => Response.json(page([bond(OTHER_ORG, 'Gimnasio Norte')])),
    })
    const response = await readGym(browser('GET', { session: SESSION }), ORG, settings)
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'not-found' })
  })

  test('a gym id that is not one never reaches the API', async () => {
    const { sent, settings } = api({})
    const response = await readGym(browser('GET', { session: SESSION }), '../admin', settings)
    expect(response.status).toBe(400)
    expect(sent).toHaveLength(0)
  })

  test('an answer that is not a page is not trusted', async () => {
    const { settings } = api({ 'GET /space/v1/relationships': () => Response.json({ data: 1 }) })
    const response = await readGym(browser('GET', { session: SESSION }), ORG, settings)
    expect(response.status).toBe(502)
  })
})
