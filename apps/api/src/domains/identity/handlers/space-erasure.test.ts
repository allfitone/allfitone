/**
 * `POST /space/v1/erasure-requests` (TECH-398, `OP-PRV-008`, whole account).
 *
 * The categories' fate is decided and tested in PostgreSQL (T-PRV-ERASE-01, -02). What is
 * proved here is the edge: only the whole account is asked for, the answer is what the
 * contract publishes, and the two refusals reach the app as codes it can explain.
 */
import { describe, expect, test } from 'bun:test'
import type { VerifiedToken } from '@allfitone/auth-provider'
import { allfitV1ContractSchemas } from '@allfitone/contracts'
import Ajv2020 from 'ajv/dist/2020'
import addFormats from 'ajv-formats'

import type { AccountErasureService } from '../application/erasure.js'
import type { SpaceActorResolver } from '../application/space-actor.js'
import type { AccountErasure } from '../domain/erasure.js'
import { spaceErasureRoutes } from './space-erasure.js'

const validator = new Ajv2020({ strict: false, allErrors: true })
addFormats(validator)
validator.addSchema({ $id: 'allfit-v1', components: { schemas: allfitV1ContractSchemas } })

const PERSON = '019f1000-0000-7000-8000-000000000001'
const erased: AccountErasure = {
  categories: [
    { category: 'health', action: 'delete', status: 'executed', retained_until: null },
    {
      category: 'operational',
      action: 'retain_restricted',
      status: 'executed',
      retained_until: '2036-12-18T12:00:00.000Z',
    },
  ],
}
const commanded = {
  authorization: 'Bearer token',
  'content-type': 'application/json',
  'idempotency-key': '2b4f0d4e-2f3c-4c1d-9a4b-6f1e2d3c4b5a',
  'command-id': '019f1000-0000-7000-8000-0000000000e1',
}
const token: VerifiedToken = {
  subject: 'subject',
  sessionId: 'sid',
  surface: 'space',
  authenticatedAt: null,
}

function harness(erase: AccountErasureService['erase']) {
  const actors: SpaceActorResolver = {
    actorFor: async () => ({ accountId: 'account', personId: PERSON }),
    personFor: async () => PERSON,
  }
  return spaceErasureRoutes({ erase }, async () => token, actors)
}

const refusedWith = (detail: string) => async () => {
  throw Object.assign(new Error('refused'), { code: 'AF412', detail })
}

describe('/space/v1/erasure-requests', () => {
  test('T-IDN-API-ERASE-01 erases the whole account and answers the published resolution', async () => {
    const asked: unknown[] = []
    const response = await harness(async (input) => {
      asked.push(input.personId)
      return { erasure: erased, replayed: false }
    }).request('/erasure-requests', {
      method: 'POST',
      headers: commanded,
      body: JSON.stringify({ scope: 'account' }),
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const answer = await response.json()
    expect(answer).toEqual(erased)
    expect(validator.validate('allfit-v1#/components/schemas/AccountErasure', answer)).toBe(true)
    expect(asked).toEqual([PERSON])
  })

  test('T-IDN-API-ERASE-02 an owner and an administrator get codes the app can explain', async () => {
    const owner = await harness(refusedWith('organization_owner')).request('/erasure-requests', {
      method: 'POST',
      headers: commanded,
      body: JSON.stringify({ scope: 'account' }),
    })
    expect(owner.status).toBe(409)
    expect(((await owner.json()) as { type: string }).type).toBe(
      'https://errors.allfit.invalid/account-owns-organization',
    )

    const admin = await harness(refusedWith('platform_staff')).request('/erasure-requests', {
      method: 'POST',
      headers: commanded,
      body: JSON.stringify({ scope: 'account' }),
    })
    expect(admin.status).toBe(409)
    expect(((await admin.json()) as { type: string }).type).toBe(
      'https://errors.allfit.invalid/account-has-platform-role',
    )
  })

  test('T-IDN-API-ERASE-03 only the whole account is asked for, under a command', async () => {
    let called = false
    const app = harness(async () => {
      called = true
      return { erasure: erased, replayed: false }
    })
    const categories = await app.request('/erasure-requests', {
      method: 'POST',
      headers: commanded,
      body: JSON.stringify({ scope: 'health' }),
    })
    const uncommanded = await app.request('/erasure-requests', {
      method: 'POST',
      headers: { authorization: 'Bearer token', 'content-type': 'application/json' },
      body: JSON.stringify({ scope: 'account' }),
    })

    expect(categories.status).toBe(400)
    expect(uncommanded.status).toBe(400)
    expect(called).toBe(false)
  })

  test('T-IDN-API-ERASE-04 a replay says so', async () => {
    const response = await harness(async () => ({ erasure: erased, replayed: true })).request(
      '/erasure-requests',
      { method: 'POST', headers: commanded, body: JSON.stringify({ scope: 'account' }) },
    )
    expect(response.headers.get('idempotent-replay')).toBe('true')
  })
})
