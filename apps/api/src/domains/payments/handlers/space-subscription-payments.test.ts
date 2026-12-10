/**
 * `T-PAY-API-08` — a person reads the charges of one of her subscriptions (`OP-PAY-014`).
 *
 * Who may read them, and that somebody else's subscription reads as absent, is decided in
 * PostgreSQL (`T-PAY-HISTORY-01`). What this layer owns is the shape: exactly the declared
 * fields, newest first as the database gave them, a cursor it reads back, and each refusal
 * reaching the caller as its status.
 */

import { describe, expect, test } from 'bun:test'
import { allfitV1ContractSchemas } from '@allfitone/contracts'
import Ajv2020 from 'ajv/dist/2020'
import addFormats from 'ajv-formats'
import { Hono } from 'hono'

import type { VerifiedToken } from '@allfitone/auth-provider'
import type { SpaceActorResolver } from '../../identity/index.js'
import type { SubscriptionService } from '../application/subscriptions.js'
import type { SubscriptionPayment } from '../domain/subscriptions.js'
import { spacePaymentRoutes } from './space-subscriptions.js'

const validator = new Ajv2020({ strict: false, allErrors: true })
addFormats(validator)
validator.addSchema({ $id: 'allfit-v1', components: { schemas: allfitV1ContractSchemas } })

const PERSON = '019c4000-0000-7000-8000-000000000002'
const SUBSCRIPTION = '019c4000-0000-7000-8000-000000000601'
const PAYMENT = '019c4000-0000-7000-8000-000000000701'
const PATH = `/space/v1/subscriptions/${SUBSCRIPTION}/payments`
const AUTH = { authorization: 'Bearer token' }

const verifier = async (): Promise<VerifiedToken> =>
  ({ subject: 'auth0|carla', sessionId: 'session' }) as VerifiedToken

const actors: SpaceActorResolver = {
  actorFor: async () => ({ accountId: 'account', personId: PERSON }),
  personFor: async () => PERSON,
}

function charge(overrides: Partial<SubscriptionPayment> = {}): SubscriptionPayment {
  return {
    payment_id: PAYMENT,
    subscription_id: SUBSCRIPTION,
    amount_minor: 12000000,
    currency_code: 'COP',
    result: 'failed',
    failure_code: 'cc_rejected_insufficient_amount',
    occurred_at: '2026-11-01T10:00:00.000Z',
    ...overrides,
  }
}

const unused = async () => {
  throw new Error('not part of this test')
}

function service(listMyPayments: SubscriptionService['listMyPayments']): SubscriptionService {
  return {
    listOrganizationPlans: unused,
    subscribe: unused,
    readMine: unused,
    listMyPayments,
    readMyCheckout: unused,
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

function sqlError(code: string) {
  return Object.assign(new Error(`sql ${code}`), { code })
}

describe('my payments', () => {
  test('returns her charges with exactly the declared fields', async () => {
    const inputs: Record<string, unknown>[] = []
    const response = await app(
      service(async (personId, input) => {
        inputs.push({ personId, ...input })
        return { items: [charge()], hasMore: false }
      }),
    ).request(PATH, { headers: AUTH })

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    const body = await response.json()
    expect(body).toEqual({ data: [charge()], page: { has_more: false, next_cursor: null } })
    const validate = validator.getSchema('allfit-v1#/components/schemas/SubscriptionPaymentPage')
    expect(validate?.(body)).toBe(true)
    expect(inputs).toEqual([
      { personId: PERSON, subscriptionId: SUBSCRIPTION, limit: 50, requestId: '' },
    ])
  })

  test('reads its own cursor back', async () => {
    const inputs: Record<string, unknown>[] = []
    const subscriptions = service(async (_personId, input) => {
      inputs.push(input as unknown as Record<string, unknown>)
      return { items: [charge()], hasMore: true }
    })

    const first = await app(subscriptions).request(`${PATH}?limit=1`, { headers: AUTH })
    const { page } = (await first.json()) as { page: { next_cursor: string } }
    await app(subscriptions).request(`${PATH}?cursor=${page.next_cursor}`, { headers: AUTH })

    expect(inputs.at(-1)).toMatchObject({
      cursorOccurredAt: '2026-11-01T10:00:00.000Z',
      cursorPaymentId: PAYMENT,
    })
  })

  test('an unreadable cursor is refused rather than serving page one', async () => {
    const response = await app(service(async () => ({ items: [], hasMore: false }))).request(
      `${PATH}?cursor=AAAAAAAAAAAAAAAAAAAA`,
      { headers: AUTH },
    )
    expect(response.status).toBe(422)
  })

  test('a limit past the maximum is refused', async () => {
    const response = await app(service(async () => ({ items: [], hasMore: false }))).request(
      `${PATH}?limit=101`,
      { headers: AUTH },
    )
    expect(response.status).toBe(422)
  })

  test('a malformed subscription id is a bad request', async () => {
    const response = await app(service(async () => ({ items: [], hasMore: false }))).request(
      '/space/v1/subscriptions/nope/payments',
      { headers: AUTH },
    )
    expect(response.status).toBe(400)
  })

  test('without a bearer token nothing is read', async () => {
    let called = false
    const response = await app(
      service(async () => {
        called = true
        return { items: [], hasMore: false }
      }),
    ).request(PATH)
    expect(response.status).toBe(401)
    expect(called).toBe(false)
  })

  test("somebody else's subscription is not found", async () => {
    const response = await app(service(() => Promise.reject(sqlError('P0002')))).request(PATH, {
      headers: AUTH,
    })
    expect(response.status).toBe(404)
  })

  test('acting under another name is forbidden', async () => {
    const response = await app(service(() => Promise.reject(sqlError('42501')))).request(PATH, {
      headers: AUTH,
    })
    expect(response.status).toBe(403)
  })
})
