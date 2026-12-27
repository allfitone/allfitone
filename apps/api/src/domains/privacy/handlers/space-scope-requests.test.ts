/**
 * `T-PRV-API-ANSWER` — what her gyms ask her to share and her answer, over HTTP
 * (`OP-PRV-028`, `OP-PRV-029`).
 *
 * Whose request it is, whether it is still open and what a yes does to the grant she
 * already has are PostgreSQL's answers (`T-PRV-ANSWER-01`). What these hold is the
 * route's own part: it acts only as the caller, refuses a command it cannot replay,
 * and says «not found» for somebody else's request rather than «not yours».
 */

import { describe, expect, test } from 'bun:test'
import { Hono } from 'hono'

import type { VerifiedToken } from '@allfitone/auth-provider'
import { allfitV1ContractManifest, allfitV1ContractSchemas } from '@allfitone/contracts'
import Ajv2020 from 'ajv/dist/2020'
import addFormats from 'ajv-formats'

import { createApp } from '../../../application.js'
import type { SpaceActorResolver } from '../../identity/index.js'
import type { ScopeRequestService } from '../application/scope-requests.js'
import type {
  ScopeRequestDecisionCommand,
  SpaceScopeRequest,
  SpaceScopeRequestDecision,
} from '../domain/scope-requests.js'
import { spaceScopeRequestRoutes } from './space-scope-requests.js'

// The published schema proves what the wire carries, not the DTO the handler compiles against.
const validator = new Ajv2020({ strict: false, allErrors: true })
addFormats(validator)
validator.addSchema({ $id: 'allfit-v1', components: { schemas: allfitV1ContractSchemas } })

function assertMatchesContract(schemaName: string, projection: unknown): void {
  const validate = validator.getSchema(`allfit-v1#/components/schemas/${schemaName}`)
  if (!validate) throw new Error(`The contract declares no schema named ${schemaName}`)
  if (validate(projection)) return
  const failures = (validate.errors ?? [])
    .map((error) => `${error.instancePath || '/'} ${error.message ?? 'is invalid'}`)
    .join('; ')
  throw new Error(`${schemaName} violates the contract: ${failures}`)
}

const PERSON = '019e5500-0000-7000-8000-000000000001'
const REQUEST = '019e5500-0000-7000-8000-000000000a01'
const RELATIONSHIP = '019e5500-0000-7000-8000-000000000701'
const ORGANIZATION = '019e5500-0000-7000-8000-000000000101'
const AUTH = { authorization: 'Bearer token' }
const COMMAND_HEADERS = {
  ...AUTH,
  'content-type': 'application/json',
  'idempotency-key': '6f1c2a4e-8b3d-4c5e-9f60-7a8b9c0d1e2f',
  'command-id': '019e5500-0000-7000-8000-000000000f01',
}
const ANSWER = {
  scope_decisions: { relationship_training: 'accepted', health_context: 'rejected' },
}

const verifier = async (): Promise<VerifiedToken> => ({
  subject: 'auth0|ana',
  sessionId: 'session',
  surface: 'space',
  authenticatedAt: null,
})

const actors: SpaceActorResolver = {
  actorFor: async () => ({ accountId: 'account', personId: PERSON }),
  personFor: async () => PERSON,
}

const WAITING: SpaceScopeRequest = {
  id: REQUEST,
  relationship_id: RELATIONSHIP,
  organization_id: ORGANIZATION,
  organization_name: 'Allfit Gym',
  status: 'pending',
  requested_at: '2026-12-26T14:00:00.000Z',
  expires_at: '2027-01-02T14:00:00.000Z',
  options: [
    {
      scope_code: 'relationship_training',
      offered_access_level: 'contribute',
      purpose: 'Planear y acompañar tu entrenamiento.',
      presented_snapshot_schema_version: 1,
      presented_snapshot: {
        display_name: 'Entrenamiento con el gimnasio',
        description: 'Los programas que el gimnasio te asigna y lo que entrenas con ellos.',
        version_number: 3,
      },
      shared_access_level: 'read',
      decision: null,
    },
  ],
}

const DECIDED: SpaceScopeRequestDecision = {
  id: REQUEST,
  status: 'decided',
  relationship_id: RELATIONSHIP,
  organization_id: ORGANIZATION,
  granted_scope_codes: ['relationship_training'],
}

function service(overrides: Partial<ScopeRequestService> = {}): ScopeRequestService {
  return {
    request: async () => {
      throw new Error('Space never asks')
    },
    read: async () => {
      throw new Error("Space never reads a gym's side")
    },
    listMine: async () => [WAITING],
    decide: async () => ({ resource: DECIDED, replayed: false }),
    ...overrides,
  }
}

function app(requests: ScopeRequestService = service()): Hono {
  const routes = new Hono()
  routes.route('/space/v1', spaceScopeRequestRoutes(requests, verifier, actors))
  return routes
}

const answer = (
  requests?: ScopeRequestService,
  body: unknown = ANSWER,
  headers: Record<string, string> = COMMAND_HEADERS,
  scopeRequestId: string = REQUEST,
) =>
  app(requests).request(`/space/v1/scope-requests/${scopeRequestId}/decision`, {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

function postgresError(code: string): Error {
  return Object.assign(new Error(`postgres ${code}`), { code })
}

describe('what waits for her answer (OP-PRV-028)', () => {
  test('T-PRV-API-ANSWER-01 lists her own, as herself, never stored', async () => {
    const seen: string[] = []
    const response = await app(
      service({
        listMine: async (personId) => {
          seen.push(personId)
          return [WAITING]
        },
      }),
    ).request('/space/v1/scope-requests', { headers: AUTH })

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    const body: unknown = await response.json()
    assertMatchesContract('SpaceScopeRequestList', body)
    expect(body).toEqual({ data: [WAITING] })
    expect(seen).toEqual([PERSON])
  })

  test('T-PRV-API-ANSWER-02 without a session nothing is read', async () => {
    const response = await app().request('/space/v1/scope-requests')
    expect(response.status).toBe(401)
  })
})

describe('her answer (OP-PRV-029)', () => {
  test('T-PRV-API-ANSWER-03 answers the request named in the path, category by category', async () => {
    const seen: ScopeRequestDecisionCommand[] = []
    const response = await answer(
      service({
        decide: async (command) => {
          seen.push(command)
          return { resource: DECIDED, replayed: false }
        },
      }),
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(response.headers.get('Idempotent-Replay')).toBeNull()
    const body: unknown = await response.json()
    assertMatchesContract('SpaceScopeRequestDecision', body)
    expect(body).toEqual(DECIDED)
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({
      personId: PERSON,
      scopeRequestId: REQUEST,
      scopeDecisions: ANSWER.scope_decisions,
      idempotencyKey: COMMAND_HEADERS['idempotency-key'],
      commandId: COMMAND_HEADERS['command-id'],
    })
    expect(seen[0]?.requestHash).toHaveLength(32)
  })

  test('T-PRV-API-ANSWER-04 the same command again says it is a replay', async () => {
    const response = await answer(
      service({ decide: async () => ({ resource: DECIDED, replayed: true }) }),
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('Idempotent-Replay')).toBe('true')
  })

  test('T-PRV-API-ANSWER-05 the hash binds the key to this request and this answer', async () => {
    const hashes: string[] = []
    const recording = service({
      decide: async (command) => {
        hashes.push(Buffer.from(command.requestHash).toString('hex'))
        return { resource: DECIDED, replayed: false }
      },
    })

    await answer(recording)
    await answer(recording, {
      scope_decisions: { health_context: 'rejected', relationship_training: 'accepted' },
    })
    await answer(recording, { scope_decisions: { relationship_training: 'rejected' } })
    await answer(recording, ANSWER, COMMAND_HEADERS, '019e5500-0000-7000-8000-000000000a02')

    expect(hashes[1]).toBe(hashes[0])
    expect(new Set(hashes).size).toBe(3)
  })

  test('T-PRV-API-ANSWER-06 an answer that is not a yes or a no per category is refused', async () => {
    const reached: string[] = []
    const guarded = service({
      decide: async () => {
        reached.push('decide')
        return { resource: DECIDED, replayed: false }
      },
    })
    const bodies: unknown[] = [
      {},
      { scope_decisions: ['relationship_training'] },
      { scope_decisions: { relationship_training: 'maybe' } },
      { scope_decisions: { everything: 'accepted' } },
      { scope_decisions: { relationship_training: 'accepted' }, access_level: 'contribute' },
    ]

    const statuses = await Promise.all(
      bodies.map(async (body) => (await answer(guarded, body)).status),
    )
    const unreadable = await answer(guarded, 'not json')

    expect(statuses).toEqual(bodies.map(() => 422))
    expect(unreadable.status).toBe(400)
    expect(reached).toEqual([])
  })

  test('T-PRV-API-ANSWER-07 a command it could not replay is refused before anything is decided', async () => {
    const reached: string[] = []
    const guarded = service({
      decide: async () => {
        reached.push('decide')
        return { resource: DECIDED, replayed: false }
      },
    })
    const { 'idempotency-key': _key, ...withoutKey } = COMMAND_HEADERS
    const { authorization: _authorization, ...withoutSession } = COMMAND_HEADERS

    const noKey = await answer(guarded, ANSWER, withoutKey)
    const noSession = await answer(guarded, ANSWER, withoutSession)
    const malformed = await answer(guarded, ANSWER, COMMAND_HEADERS, 'not-a-uuid')

    expect([noKey.status, noSession.status, malformed.status]).toEqual([400, 401, 400])
    expect(reached).toEqual([])
  })

  test('T-PRV-API-ANSWER-08 each refusal of PostgreSQL has its answer', async () => {
    const answers = await Promise.all(
      ['P0002', '23514', '55000', '40001', '22023', '42501', 'XX000'].map(async (code) => {
        const response = await answer(
          service({
            decide: async () => {
              throw postgresError(code)
            },
          }),
        )
        const payload = (await response.json()) as { error: { code: string } }
        return [code, response.status, payload.error.code]
      }),
    )

    expect(answers).toEqual([
      ['P0002', 404, 'not-found'],
      ['23514', 409, 'conflict'],
      ['55000', 409, 'conflict'],
      ['40001', 409, 'conflict'],
      ['22023', 422, 'validation-failed'],
      ['42501', 403, 'forbidden'],
      ['XX000', 503, 'upstream-unavailable'],
    ])
  })
})

describe('the contract and the application', () => {
  test('T-PRV-API-ANSWER-09 both operations are declared and mounted where the contract says', () => {
    process.env.API_PUBLIC_URL = 'https://api.example.test'
    process.env.STUDIO_WEB_URL = 'https://studio.example.test'
    process.env.BACKOFFICE_WEB_URL = 'https://backoffice.example.test'
    const declared = allfitV1ContractManifest.operations
      .filter((operation) => ['OP-PRV-028', 'OP-PRV-029'].includes(operation.allfitOperation))
      .map((operation) => `${operation.method} ${operation.path.replaceAll(/\{([^}]+)\}/g, ':$1')}`)
    expect(declared).toHaveLength(2)
    const application = createApp().routes.map((route) => `${route.method} ${route.path}`)
    expect(declared.filter((route) => !application.includes(route))).toEqual([])
  })
})
