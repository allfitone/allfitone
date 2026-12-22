/**
 * `T-PAY-API-09` — a person reads the payment page of her own pending subscription
 * (`OP-PAY-027`).
 *
 * It exists so the Space web can resume a checkout from any browser, without replaying
 * `OP-PAY-012` with a key that lives in one browser's cookie. Who may read it is decided in
 * PostgreSQL (`T-PAY-CHECKOUT-03`); this layer owns the shape and how each answer reaches
 * the caller:
 *
 * * somebody else's subscription and one that does not exist answer the same 404;
 * * her own subscription that is no longer pending is a 409;
 * * pending with no page yet is a retryable 503, because the worker has not prepared it.
 */

import { describe, expect, test } from 'bun:test'
import { allfitV1ContractSchemas } from '@allfitone/contracts'
import Ajv2020 from 'ajv/dist/2020'
import addFormats from 'ajv-formats'
import { Hono } from 'hono'

import type { VerifiedToken } from '@allfitone/auth-provider'
import type { SpaceActorResolver } from '../../identity/index.js'
import type { SubscriptionService } from '../application/subscriptions.js'
import { spacePaymentRoutes } from './space-subscriptions.js'

const validator = new Ajv2020({ strict: false, allErrors: true })
addFormats(validator)
validator.addSchema({ $id: 'allfit-v1', components: { schemas: allfitV1ContractSchemas } })

const PERSON = '019c4000-0000-7000-8000-000000000002'
const SUBSCRIPTION = '019c4000-0000-7000-8000-000000000601'
const UNKNOWN = '019c4000-0000-7000-8000-000000000699'
const PATH = `/space/v1/subscriptions/${SUBSCRIPTION}/checkout`
const AUTH = { authorization: 'Bearer token' }
const PAGE = 'https://checkout.example.test/carla'

const verifier = async (): Promise<VerifiedToken> =>
  ({ subject: 'auth0|carla', sessionId: 'session' }) as VerifiedToken

const actors: SpaceActorResolver = {
  actorFor: async () => ({ accountId: 'account', personId: PERSON }),
  personFor: async () => PERSON,
}

const unused = async () => {
  throw new Error('not part of this test')
}

function service(readMyCheckout: SubscriptionService['readMyCheckout']): SubscriptionService {
  return {
    listOrganizationPlans: unused,
    subscribe: unused,
    readMine: unused,
    readMyCheckout,
    listMyPayments: unused,
    cancel: unused,
    listOrganizationSubscriptions: unused,
    suspend: unused,
    reactivate: unused,
    end: unused,
  }
}

function app(subscriptions: SubscriptionService): Hono {
  const routes = new Hono()
  routes.route('/space/v1', spacePaymentRoutes(subscriptions, verifier, actors))
  return routes
}

function notFound() {
  return Object.assign(new Error('subscription not found'), { code: 'P0002' })
}

describe('the payment page of my pending subscription', () => {
  test('the holder of a pending subscription gets its page and nothing else', async () => {
    const inputs: Record<string, unknown>[] = []
    const response = await app(
      service(async (personId, input) => {
        inputs.push({ personId, ...input })
        return { status: 'pending', checkout_url: PAGE }
      }),
    ).request(PATH, { headers: AUTH })

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const body = await response.json()
    expect(body).toEqual({ checkout_url: PAGE })
    const validate = validator.getSchema('allfit-v1#/components/schemas/SubscriptionCheckoutLink')
    expect(validate?.(body)).toBe(true)
    expect(inputs).toEqual([{ personId: PERSON, subscriptionId: SUBSCRIPTION, requestId: '' }])
  })

  test('somebody else’s subscription and an unknown id answer the very same 404', async () => {
    const stranger = await app(
      service(async () => {
        throw notFound()
      }),
    ).request(PATH, { headers: AUTH })
    const unknown = await app(
      service(async () => {
        throw notFound()
      }),
    ).request(`/space/v1/subscriptions/${UNKNOWN}/checkout`, { headers: AUTH })

    expect(stranger.status).toBe(404)
    expect(unknown.status).toBe(404)
    expect(stranger.headers.get('Cache-Control')).toBe('no-store')
    expect(await stranger.json()).toEqual(await unknown.json())
  })

  test('her own subscription that is no longer pending is a conflict', async () => {
    for (const status of ['active', 'suspended', 'expired', 'ended'] as const) {
      const response = await app(service(async () => ({ status, checkout_url: null }))).request(
        PATH,
        { headers: AUTH },
      )

      expect(response.status).toBe(409)
      expect(response.headers.get('Cache-Control')).toBe('no-store')
      expect(await response.json()).toEqual({ error: { code: 'conflict' } })
    }
  })

  test('pending with no page yet is retryable, because the worker has not prepared it', async () => {
    const response = await app(
      service(async () => ({ status: 'pending', checkout_url: null })),
    ).request(PATH, { headers: AUTH })

    expect(response.status).toBe(503)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(response.headers.get('Retry-After')).toBe('2')
    expect(await response.json()).toEqual({ error: { code: 'upstream-unavailable' } })
  })

  test('a malformed subscription id is a bad request', async () => {
    const response = await app(service(unused)).request('/space/v1/subscriptions/nope/checkout', {
      headers: AUTH,
    })
    expect(response.status).toBe(400)
  })

  test('a request with no bearer token is unauthenticated', async () => {
    const response = await app(service(unused)).request(PATH)
    expect(response.status).toBe(401)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })
})
