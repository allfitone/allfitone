/**
 * `/studio/v1`: the owner connects the gym's own Mercado Pago account (`OP-PAY-001`,
 * `HU-STUDIO-073`, ADR-048 choice 1, ADR-056).
 *
 * **Start** is a form POST from Studio's billing page, so it checks the exact `Origin`, then
 * asks PostgreSQL whether the actor owns the gym before sending anybody away. The state and
 * the PKCE verifier stay in a ten-minute HttpOnly cookie scoped to the callback; only the
 * S256 challenge travels to the gateway.
 *
 * **Callback** arrives by navigation, not by `fetch`, so every outcome is a 303 back to the
 * billing page with a `gateway` flag rather than a JSON error nobody would see. The code is
 * never spent without its state cookie, and the cookie is spent on the first answer.
 *
 * **Status** tells `manage_billing` whether the gym is connected, and only that. **Disconnect**
 * is the owner's: it revokes the live connection and converges when there is none, so a
 * repeated DELETE is the same 204. The sealed tokens stay as history; the worker reads tokens
 * only of a live connection, so they are never used again.
 */

import { createHash, randomBytes } from 'node:crypto'
import { PaymentGatewayError } from '@allfitone/payment-gateway'
import type { Context, Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'

import type { StudioSessionService } from '../../identity/index.js'
import { fail } from '../../../platform/http/index.js'
import type { GatewayConnectionService } from '../application/gateway-connections.js'
import { UUID, actingPerson, isObject, studioFailure } from './studio-requests.js'

const STATE_COOKIE_PREFIX = 'allfit_gateway_state_'
const STATE_COOKIE_PATH = '/studio/v1/payment-gateway'
const STATE_TTL_SECONDS = 600
const TOKEN = /^[A-Za-z0-9_-]{43}$/

type Outcome = 'connected' | 'cancelled' | 'forbidden' | 'conflict' | 'failed' | 'unavailable'

export interface StudioGatewayRouteDependencies {
  readonly studioOrigin: string
  readonly studioWebUrl: string
  readonly connections: () => GatewayConnectionService
  readonly sessions: () => StudioSessionService
}

export function registerStudioGatewayRoutes(
  routes: Hono,
  dependencies: StudioGatewayRouteDependencies,
) {
  const { studioOrigin, studioWebUrl, connections, sessions } = dependencies
  const requestId = (c: Context) => c.req.header('x-request-id') ?? ''

  /* OP-PAY-001, start. Owner only; the refusal comes from the closed function. */
  routes.post('/organizations/:organizationId/payment-gateway', async (c) => {
    c.header('Cache-Control', 'no-store')
    if (c.req.header('origin') !== studioOrigin) {
      return fail(c, 'forbidden', 'origin is not allowed')
    }
    const organizationId = c.req.param('organizationId')
    if (!UUID.test(organizationId)) return fail(c, 'invalid-request')

    try {
      const personId = await actingPerson(c, sessions())
      if (personId instanceof Response) return personId
      const state = randomBytes(32).toString('base64url')
      const verifier = randomBytes(32).toString('base64url')
      const location = await connections().authorize(personId, {
        organizationId,
        requestId: requestId(c),
        state,
        codeChallenge: createHash('sha256').update(verifier).digest('base64url'),
        redirectUri: callbackUrl(),
      })
      setCookie(c, `${STATE_COOKIE_PREFIX}${state}`, `${organizationId}.${verifier}`, {
        httpOnly: true,
        sameSite: 'Lax',
        secure: process.env.NODE_ENV === 'production',
        path: STATE_COOKIE_PATH,
        maxAge: STATE_TTL_SECONDS,
      })
      return c.redirect(location, 303)
    } catch (error) {
      if (error instanceof PaymentGatewayError) {
        return fail(
          c,
          error.failure === 'not-configured' ? 'service-degraded' : 'upstream-unavailable',
        )
      }
      return studioFailure(c, error)
    }
  })

  /* OP-PAY-001, status. `manage_billing` reads the fact, never the account or a token. */
  routes.get('/organizations/:organizationId/payment-gateway', async (c) => {
    c.header('Cache-Control', 'private, no-store')
    if (c.req.header('origin') !== studioOrigin) {
      return fail(c, 'forbidden', 'origin is not allowed')
    }
    const organizationId = c.req.param('organizationId')
    if (!UUID.test(organizationId)) return fail(c, 'invalid-request')

    try {
      const personId = await actingPerson(c, sessions())
      if (personId instanceof Response) return personId
      const state = await connections().status(personId, {
        organizationId,
        requestId: requestId(c),
      })
      return c.json({
        status: state.status,
        connected_at: state.connectedAt ? state.connectedAt.toISOString() : null,
      })
    } catch (error) {
      return studioFailure(c, error)
    }
  })

  /* OP-PAY-001, disconnect. Owner only; converges, so a retry is the same 204. */
  routes.delete('/organizations/:organizationId/payment-gateway', async (c) => {
    c.header('Cache-Control', 'no-store')
    if (c.req.header('origin') !== studioOrigin) {
      return fail(c, 'forbidden', 'origin is not allowed')
    }
    const organizationId = c.req.param('organizationId')
    if (!UUID.test(organizationId)) return fail(c, 'invalid-request')
    if ((await c.req.text()).length !== 0) return fail(c, 'invalid-request')

    try {
      const personId = await actingPerson(c, sessions())
      if (personId instanceof Response) return personId
      await connections().disconnect(personId, { organizationId, requestId: requestId(c) })
      return c.body(null, 204)
    } catch (error) {
      return studioFailure(c, error)
    }
  })

  /* OP-PAY-001, callback. Every answer goes back to Studio by navigation. */
  routes.get('/payment-gateway/callback', async (c) => {
    c.header('Cache-Control', 'no-store')
    const state = c.req.query('state')
    const name = state && TOKEN.test(state) ? `${STATE_COOKIE_PREFIX}${state}` : undefined
    const flow = name ? parseFlow(getCookie(c, name)) : undefined
    if (!name || !flow) return c.redirect(expiredUrl(studioWebUrl), 303)
    deleteCookie(c, name, { path: STATE_COOKIE_PATH })

    const billing = (outcome: Outcome) =>
      c.redirect(billingUrl(studioWebUrl, flow.organizationId, outcome), 303)
    const code = c.req.query('code')
    if (!code) return billing('cancelled')

    try {
      const personId = await actingPerson(c, sessions())
      if (personId instanceof Response) return billing('forbidden')
      await connections().complete(personId, {
        organizationId: flow.organizationId,
        requestId: requestId(c),
        code,
        codeVerifier: flow.verifier,
        redirectUri: callbackUrl(),
      })
      return billing('connected')
    } catch (error) {
      return billing(outcomeOf(error))
    }
  })
}

function parseFlow(value: string | undefined) {
  const [organizationId, verifier, ...rest] = (value ?? '').split('.')
  if (rest.length > 0 || !organizationId || !verifier) return undefined
  if (!UUID.test(organizationId) || !TOKEN.test(verifier)) return undefined
  return { organizationId, verifier }
}

function outcomeOf(error: unknown): Outcome {
  if (error instanceof PaymentGatewayError) {
    return error.failure === 'invalid' || error.failure === 'revoked' ? 'failed' : 'unavailable'
  }
  const sqlState = isObject(error) && typeof error.code === 'string' ? error.code : undefined
  if (sqlState === '42501') return 'forbidden'
  if (sqlState === 'P0004' || sqlState === '40001' || sqlState === '23505') return 'conflict'
  console.error('[studio-payments] gateway connection failed')
  return 'unavailable'
}

function billingUrl(studioWebUrl: string, organizationId: string, outcome: Outcome): string {
  const url = new URL(`${studioWebUrl.replace(/\/$/, '')}/organizations/${organizationId}/billing`)
  url.searchParams.set('gateway', outcome)
  return url.toString()
}

function expiredUrl(studioWebUrl: string): string {
  const url = new URL(studioWebUrl)
  url.searchParams.set('gateway', 'expired')
  return url.toString()
}

function callbackUrl(): string {
  const base = process.env.API_PUBLIC_URL
  if (!base) throw new Error('API_PUBLIC_URL is not set')
  return `${base.replace(/\/$/, '')}/studio/v1/payment-gateway/callback`
}
