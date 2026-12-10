/**
 * `T-PAY-API-07` — the owner connects the gym's Mercado Pago account from Studio (`OP-PAY-001`).
 *
 * Start: exact `Origin`, the owner checked before anybody is sent away, and the state and the
 * PKCE verifier kept in a short HttpOnly cookie, never in the URL. Callback: the code is never
 * spent without its state cookie, the cookie is spent once, and every outcome lands back on
 * the Studio billing page, because the owner arrives here by navigation, not by `fetch`.
 */

import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, test } from 'bun:test'
import { PaymentGatewayError } from '@allfitone/payment-gateway'
import { Hono } from 'hono'

import type { StudioSessionService } from '../../identity/index.js'
import type { GatewayConnectionService } from '../application/gateway-connections.js'
import { studioPaymentRoutes } from './studio.js'

const ORGANIZATION = '019c3300-0000-7000-8000-000000000101'
const STUDIO = 'https://studio.example.test'
const CALLBACK = 'https://api.example.test/studio/v1/payment-gateway/callback'
const GATEWAY_PAGE = 'https://gateway.example.test/authorization?x=1'
const START = `/studio/v1/organizations/${ORGANIZATION}/payment-gateway`
const BILLING = `${STUDIO}/organizations/${ORGANIZATION}/billing`
const HEADERS = { origin: STUDIO, cookie: 'allfit_studio_session=opaque' }

function sessions(): StudioSessionService {
  const personId = 'person'
  return {
    completeCode: async () => ({ opaqueToken: 'opaque' }),
    signInWithPassword: async () => ({ opaqueToken: 'opaque' }),
    register: async () => undefined,
    verifyRegistration: async () => ({ opaqueToken: 'opaque' }),
    requestPasswordReset: async () => undefined,
    readSession: async () => ({
      authenticated: true,
      registration_status: 'complete',
      identity: { given_name: 'Olivia', family_name: 'Owner' },
    }),
    resolveActor: async () => ({ accountId: 'account', personId }),
    resolveAccountIdentity: async () => ({
      actor: { accountId: 'account', personId },
      identity: { givenName: 'Olivia', familyName: 'Owner', verifiedEmail: 'o@example.test' },
    }),
    logout: async () => ({ redirectUrl: STUDIO, outcome: 'already-absent' }),
  }
}

type Seen = {
  authorize: Record<string, unknown>[]
  complete: Record<string, unknown>[]
  status: Record<string, unknown>[]
  disconnect: Record<string, unknown>[]
}

function connections(
  overrides: Partial<GatewayConnectionService> = {},
  seen: Seen = { authorize: [], complete: [], status: [], disconnect: [] },
) {
  let live = true
  const service: GatewayConnectionService = {
    authorize: async (personId, input) => {
      seen.authorize.push({ personId, ...input })
      return GATEWAY_PAGE
    },
    complete: async (personId, input) => {
      seen.complete.push({ personId, ...input })
      return { connectionId: 'connection', created: true }
    },
    status: async (personId, input) => {
      seen.status.push({ personId, ...input })
      return live
        ? { status: 'connected', connectedAt: new Date('2026-11-01T10:00:00.000Z') }
        : { status: 'revoked', connectedAt: null }
    },
    disconnect: async (personId, input) => {
      seen.disconnect.push({ personId, ...input })
      const revoked = live
      live = false
      return revoked
    },
    ...overrides,
  }
  return { service, seen }
}

function app(gatewayConnections: GatewayConnectionService, session = sessions()): Hono {
  const routes = new Hono()
  routes.route('/studio/v1', studioPaymentRoutes({ gatewayConnections, sessions: session }))
  return routes
}

function sqlError(code: string) {
  return Object.assign(new Error(`sql ${code}`), { code })
}

function stateCookie(response: Response) {
  const header = response.headers.get('set-cookie') ?? ''
  const match = /(allfit_gateway_state_([A-Za-z0-9_-]{43}))=([^;]+)/.exec(header)
  if (!match) throw new Error(`no state cookie in ${header}`)
  return { header, name: match[1] ?? '', state: match[2] ?? '', value: match[3] ?? '' }
}

async function started(service: GatewayConnectionService) {
  const response = await app(service).request(START, { method: 'POST', headers: HEADERS })
  return stateCookie(response)
}

function callback(service: GatewayConnectionService, query: string, cookie: string) {
  return app(service).request(`/studio/v1/payment-gateway/callback?${query}`, {
    headers: { cookie: `allfit_studio_session=opaque; ${cookie}` },
  })
}

beforeEach(() => {
  process.env.STUDIO_WEB_URL = STUDIO
  process.env.API_PUBLIC_URL = 'https://api.example.test/'
})

describe('starting the connection', () => {
  test('another origin is refused before anything is asked', async () => {
    const { service, seen } = connections()
    const response = await app(service).request(START, {
      method: 'POST',
      headers: { ...HEADERS, origin: 'https://evil.example.test' },
    })
    expect(response.status).toBe(403)
    expect(seen.authorize).toEqual([])
  })

  test('a malformed organization is a bad request', async () => {
    const { service } = connections()
    const response = await app(service).request('/studio/v1/organizations/nope/payment-gateway', {
      method: 'POST',
      headers: HEADERS,
    })
    expect(response.status).toBe(400)
  })

  test('without a session nobody is sent to the gateway', async () => {
    const { service, seen } = connections()
    const response = await app(service).request(START, {
      method: 'POST',
      headers: { origin: STUDIO },
    })
    expect(response.status).toBe(401)
    expect(seen.authorize).toEqual([])
  })

  test('anybody but the owner is refused, with no state cookie', async () => {
    const { service } = connections({
      authorize: () => Promise.reject(sqlError('42501')),
    })
    const response = await app(service).request(START, { method: 'POST', headers: HEADERS })
    expect(response.status).toBe(403)
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  test('the owner is sent to the gateway with PKCE, and the verifier stays in a cookie', async () => {
    const { service, seen } = connections()
    const response = await app(service).request(START, { method: 'POST', headers: HEADERS })

    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe(GATEWAY_PAGE)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const cookie = stateCookie(response)
    expect(cookie.header).toContain('HttpOnly')
    expect(cookie.header).toContain('SameSite=Lax')
    expect(cookie.header).toContain('Max-Age=600')
    expect(cookie.header).toContain('Path=/studio/v1/payment-gateway')

    const [asked] = seen.authorize
    expect(asked?.personId).toBe('person')
    expect(asked?.organizationId).toBe(ORGANIZATION)
    expect(asked?.state).toBe(cookie.state)
    expect(asked?.redirectUri).toBe(CALLBACK)
    const verifier = decodeURIComponent(cookie.value).split('.')[1] ?? ''
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(asked?.codeChallenge).toBe(createHash('sha256').update(verifier).digest('base64url'))
    expect(GATEWAY_PAGE).not.toContain(verifier)
  })

  test('an environment with no gateway says so', async () => {
    const { service } = connections({
      authorize: () => Promise.reject(new PaymentGatewayError('not-configured')),
    })
    const response = await app(service).request(START, { method: 'POST', headers: HEADERS })
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: { code: 'service-degraded' } })
  })
})

describe('coming back from the gateway', () => {
  test('the code is spent with the verifier, and the owner lands on billing', async () => {
    const { service, seen } = connections()
    const cookie = await started(service)

    const response = await callback(
      service,
      `code=the-code&state=${cookie.state}`,
      `${cookie.name}=${cookie.value}`,
    )

    expect(response.status).toBe(303)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('location')).toBe(`${BILLING}?gateway=connected`)
    expect(response.headers.get('set-cookie')).toContain(`${cookie.name}=;`)
    const [spent] = seen.complete
    expect(spent).toEqual({
      personId: 'person',
      organizationId: ORGANIZATION,
      requestId: '',
      code: 'the-code',
      codeVerifier: decodeURIComponent(cookie.value).split('.')[1],
      redirectUri: CALLBACK,
    })
  })

  test('without the state cookie the code is never used', async () => {
    const { service, seen } = connections()
    const cookie = await started(service)

    const response = await callback(service, `code=the-code&state=${cookie.state}`, '')

    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe(`${STUDIO}/?gateway=expired`)
    expect(seen.complete).toEqual([])
  })

  test('a cookie for another flow does not open this one', async () => {
    const { service, seen } = connections()
    const first = await started(service)
    const second = await started(service)

    const response = await callback(
      service,
      `code=the-code&state=${second.state}`,
      `${first.name}=${first.value}`,
    )

    expect(response.headers.get('location')).toBe(`${STUDIO}/?gateway=expired`)
    expect(seen.complete).toEqual([])
  })

  test('declining at the gateway spends the cookie and changes nothing', async () => {
    const { service, seen } = connections()
    const cookie = await started(service)

    const response = await callback(
      service,
      `error=access_denied&state=${cookie.state}`,
      `${cookie.name}=${cookie.value}`,
    )

    expect(response.headers.get('location')).toBe(`${BILLING}?gateway=cancelled`)
    expect(response.headers.get('set-cookie')).toContain(`${cookie.name}=;`)
    expect(seen.complete).toEqual([])
  })

  const refusals: [string, unknown, string][] = [
    ['not the owner any more', sqlError('42501'), 'forbidden'],
    ['another account is live', sqlError('P0004'), 'conflict'],
    ['a second lost race', sqlError('40001'), 'conflict'],
    ['the gateway refused the code', new PaymentGatewayError('invalid'), 'failed'],
    ['the gateway did not answer', new PaymentGatewayError('unavailable'), 'unavailable'],
    ['no gateway in this environment', new PaymentGatewayError('not-configured'), 'unavailable'],
    ['anything else', new Error('boom'), 'unavailable'],
  ]

  for (const [name, error, outcome] of refusals) {
    test(`${name} lands on billing as ${outcome}`, async () => {
      const { service } = connections({ complete: () => Promise.reject(error) })
      const cookie = await started(service)

      const response = await callback(
        service,
        `code=the-code&state=${cookie.state}`,
        `${cookie.name}=${cookie.value}`,
      )

      expect(response.status).toBe(303)
      expect(response.headers.get('location')).toBe(`${BILLING}?gateway=${outcome}`)
    })
  }
})

describe('reading the connection status', () => {
  test('another origin is refused before anything is asked', async () => {
    const { service, seen } = connections()
    const response = await app(service).request(START, {
      headers: { ...HEADERS, origin: 'https://evil.example.test' },
    })
    expect(response.status).toBe(403)
    expect(seen.status).toEqual([])
  })

  test('without a session nothing is read', async () => {
    const { service, seen } = connections()
    const response = await app(service).request(START, { headers: { origin: STUDIO } })
    expect(response.status).toBe(401)
    expect(seen.status).toEqual([])
  })

  test('a malformed organization is a bad request', async () => {
    const { service } = connections()
    const response = await app(service).request('/studio/v1/organizations/nope/payment-gateway', {
      headers: HEADERS,
    })
    expect(response.status).toBe(400)
  })

  test('billing managers read the fact and nothing else, never from cache', async () => {
    const { service, seen } = connections()
    const response = await app(service).request(START, { headers: HEADERS })

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(await response.json()).toEqual({
      status: 'connected',
      connected_at: '2026-11-01T10:00:00.000Z',
    })
    expect(seen.status).toEqual([
      { personId: 'person', organizationId: ORGANIZATION, requestId: '' },
    ])
  })

  test('anybody without manage_billing is refused', async () => {
    const { service } = connections({ status: () => Promise.reject(sqlError('42501')) })
    const response = await app(service).request(START, { headers: HEADERS })
    expect(response.status).toBe(403)
  })
})

describe('disconnecting', () => {
  const remove = (service: GatewayConnectionService, headers: Record<string, string> = HEADERS) =>
    app(service).request(START, { method: 'DELETE', headers })

  test('another origin is refused before anything is changed', async () => {
    const { service, seen } = connections()
    const response = await remove(service, { ...HEADERS, origin: 'https://evil.example.test' })
    expect(response.status).toBe(403)
    expect(seen.disconnect).toEqual([])
  })

  test('without a session nothing is changed', async () => {
    const { service, seen } = connections()
    const response = await remove(service, { origin: STUDIO })
    expect(response.status).toBe(401)
    expect(seen.disconnect).toEqual([])
  })

  test('a body is not part of the command', async () => {
    const { service, seen } = connections()
    const response = await app(service).request(START, {
      method: 'DELETE',
      headers: HEADERS,
      body: '{}',
    })
    expect(response.status).toBe(400)
    expect(seen.disconnect).toEqual([])
  })

  test('the owner disconnects, and the answer is not cached', async () => {
    const { service, seen } = connections()
    const response = await remove(service)
    expect(response.status).toBe(204)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(seen.disconnect).toEqual([
      { personId: 'person', organizationId: ORGANIZATION, requestId: '' },
    ])
  })

  test('IDEM: a repeated disconnect converges on the same 204 and the gym reads revoked', async () => {
    const { service, seen } = connections()
    const first = await remove(service)
    const second = await remove(service)

    expect([first.status, second.status]).toEqual([204, 204])
    expect(seen.disconnect).toHaveLength(2)
    const status = await app(service).request(START, { headers: HEADERS })
    expect(await status.json()).toEqual({ status: 'revoked', connected_at: null })
  })

  test('anybody but the owner is refused', async () => {
    const { service } = connections({ disconnect: () => Promise.reject(sqlError('42501')) })
    const response = await remove(service)
    expect(response.status).toBe(403)
  })

  test('the preflight allows DELETE from Studio', async () => {
    const { service } = connections()
    const response = await app(service).request(START, {
      method: 'OPTIONS',
      headers: { origin: STUDIO, 'access-control-request-method': 'DELETE' },
    })
    expect(response.headers.get('access-control-allow-methods')).toContain('DELETE')
  })
})
