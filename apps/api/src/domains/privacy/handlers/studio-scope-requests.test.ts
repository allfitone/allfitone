/**
 * `T-PRV-API-ASK` — a gym asks a client it already has for more, over HTTP
 * (`OP-PRV-026`, `OP-PRV-027`).
 *
 * Who attends her, what she already shares, the request that already waits and the
 * thirty days after a no are PostgreSQL's, covered by `T-PRV-ASK-01`; a stub here would
 * only prove the stub. These hold the route's own part: the shapes it accepts, the
 * member it carries, what it puts on the wire and how it maps each refusal.
 */

import { beforeEach, describe, expect, test } from 'bun:test'
import { allfitV1ContractManifest, allfitV1ContractSchemas } from '@allfitone/contracts'
import Ajv2020 from 'ajv/dist/2020'
import addFormats from 'ajv-formats'
import { Hono } from 'hono'

import { createApp } from '../../../application.js'
import type { StudioSessionService } from '../../identity/index.js'
import type { ScopeRequestService } from '../application/scope-requests.js'
import type {
  RelationshipScopeRequestState,
  ScopeRequest,
  ScopeRequestCommand,
} from '../domain/scope-requests.js'
import { studioScopeRequestRoutes } from './studio-scope-requests.js'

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

const ORGANIZATION = '019e5400-0000-7000-8000-000000000101'
const RELATIONSHIP = '019e5400-0000-7000-8000-000000000701'
const PERSON = '019e5400-0000-7000-8000-000000000011'
const REQUEST = '019e5400-0000-7000-8000-000000000a01'
const PATH = `/studio/v1/organizations/${ORGANIZATION}/relationships/${RELATIONSHIP}/scope-requests`
const BASE_HEADERS = {
  origin: 'https://studio.example.test',
  cookie: 'allfit_studio_session=opaque',
}
const COMMAND_HEADERS = {
  ...BASE_HEADERS,
  'content-type': 'application/json',
  'idempotency-key': '3f1c1e1a-6d1b-4c3e-9a51-2b7f9d0e4a11',
  'command-id': '019e5400-0000-7000-8000-00000000c0de',
}
const ASK = { scopes: [{ scope_code: 'relationship_training', access_level: 'contribute' }] }

const WAITING: ScopeRequest = {
  id: REQUEST,
  relationship_id: RELATIONSHIP,
  status: 'pending',
  requested_at: '2026-12-26T14:00:00.000Z',
  expires_at: '2027-01-02T14:00:00.000Z',
  decided_at: null,
  options: [
    {
      scope_code: 'relationship_training',
      display_name: 'Entrenamiento con el gimnasio',
      access_level: 'contribute',
      decision: null,
    },
  ],
}

const STATE: RelationshipScopeRequestState = {
  relationship_id: RELATIONSHIP,
  scopes: [
    {
      scope_code: 'relationship_training',
      display_name: 'Entrenamiento con el gimnasio',
      description: 'Los programas que el gimnasio le asigna y lo que entrena con ellos.',
      purpose: 'Planear y acompañar su entrenamiento.',
      shared_access_level: 'read',
      requestable_access_levels: ['contribute'],
      blocked_until: null,
    },
    {
      scope_code: 'health_context',
      display_name: 'Contexto de salud',
      description: 'Lo que ella declara sobre su salud.',
      purpose: 'Cuidarla al entrenar.',
      shared_access_level: null,
      requestable_access_levels: ['read'],
      blocked_until: '2027-01-24T14:00:00.000Z',
    },
  ],
  pending: WAITING,
  last_answered: null,
}

function service(overrides: Partial<ScopeRequestService> = {}): ScopeRequestService {
  return {
    request: async () => ({ resource: WAITING, replayed: false }),
    read: async () => STATE,
    listMine: async () => [],
    decide: async () => {
      throw new Error('Studio never answers for her')
    },
    ...overrides,
  }
}

function sessions(overrides: Partial<StudioSessionService> = {}): StudioSessionService {
  return {
    completeCode: async () => ({ opaqueToken: 'opaque' }),
    signInWithPassword: async () => ({ opaqueToken: 'opaque' }),
    register: async () => undefined,
    verifyRegistration: async () => ({ opaqueToken: 'opaque' }),
    requestPasswordReset: async () => undefined,
    readSession: async () => ({
      authenticated: true,
      registration_status: 'complete',
      identity: { given_name: null, family_name: null },
    }),
    resolveActor: async () => ({ accountId: 'account', personId: PERSON }),
    resolveAccountIdentity: async () => ({
      actor: { accountId: 'account', personId: PERSON },
      identity: { givenName: null, familyName: null, verifiedEmail: 'laura@example.test' },
    }),
    logout: async () => ({ redirectUrl: 'https://studio.example.test', outcome: 'revoked' }),
    ...overrides,
  }
}

function app(requests: ScopeRequestService = service(), session = sessions()): Hono {
  const routes = new Hono()
  routes.route('/studio/v1', studioScopeRequestRoutes(requests, session))
  return routes
}

function request(
  init: { method?: string; headers?: Record<string, string>; body?: unknown; path?: string } = {},
): Request {
  return new Request(`https://api.example.test${init.path ?? PATH}`, {
    method: init.method ?? 'GET',
    headers: init.headers ?? BASE_HEADERS,
    ...(init.body === undefined
      ? {}
      : { body: typeof init.body === 'string' ? init.body : JSON.stringify(init.body) }),
  })
}

const ask = (requests?: ScopeRequestService, body: unknown = ASK, headers = COMMAND_HEADERS) =>
  app(requests).request(request({ method: 'POST', headers, body }))

function postgresError(code: string): Error {
  return Object.assign(new Error(`postgres ${code}`), { code })
}

async function problemType(response: Response): Promise<string> {
  const payload = (await response.json()) as { type: string }
  return payload.type.replace('https://errors.allfit.invalid/', '')
}

beforeEach(() => {
  process.env.STUDIO_WEB_URL = 'https://studio.example.test'
})

describe('what could be asked of her (OP-PRV-027)', () => {
  test('T-PRV-API-ASK-01 reads it as the member, for that client, never stored', async () => {
    const seen: unknown[] = []
    const response = await app(
      service({
        read: async (actorPersonId, target) => {
          seen.push({ actorPersonId, target })
          return STATE
        },
      }),
    ).request(request())

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    const body: unknown = await response.json()
    assertMatchesContract('RelationshipScopeRequestState', body)
    expect(body).toEqual(STATE)
    expect(seen).toEqual([
      {
        actorPersonId: PERSON,
        target: { organizationId: ORGANIZATION, relationshipId: RELATIONSHIP },
      },
    ])
  })

  test('T-PRV-API-ASK-02 reads nothing without a session, from elsewhere, or for no client', async () => {
    const reached: string[] = []
    const guarded = service({
      read: async () => {
        reached.push('read')
        return STATE
      },
    })

    const anonymous = await app(guarded).request(
      request({ headers: { origin: BASE_HEADERS.origin } }),
    )
    const elsewhere = await app(guarded).request(
      request({ headers: { ...BASE_HEADERS, origin: 'https://elsewhere.example.test' } }),
    )
    const malformed = await app(guarded).request(
      request({ path: PATH.replace(RELATIONSHIP, 'not-a-uuid') }),
    )

    expect([anonymous.status, elsewhere.status, malformed.status]).toEqual([401, 403, 400])
    expect(reached).toEqual([])
  })

  test('T-PRV-API-ASK-03 a client she does not attend reads as one who does not exist', async () => {
    const refusals = await Promise.all(
      ['P0002', '42501', '55000'].map(async (code) => {
        const response = await app(
          service({
            read: async () => {
              throw postgresError(code)
            },
          }),
        ).request(request())
        return [response.status, response.headers.get('Cache-Control'), await problemType(response)]
      }),
    )

    expect(refusals).toEqual([
      [404, 'no-store', 'not-found'],
      [403, 'no-store', 'forbidden'],
      [409, 'no-store', 'conflict'],
    ])
  })
})

describe('asking her for more (OP-PRV-026)', () => {
  test('T-PRV-API-ASK-04 asks as the member, with the categories and levels and nothing else', async () => {
    const seen: { actorPersonId: string; command: ScopeRequestCommand }[] = []
    const response = await ask(
      service({
        request: async (actorPersonId, command) => {
          seen.push({ actorPersonId, command })
          return { resource: WAITING, replayed: false }
        },
      }),
    )

    expect(response.status).toBe(201)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(response.headers.get('Idempotent-Replay')).toBeNull()
    const body: unknown = await response.json()
    assertMatchesContract('ScopeRequest', body)
    expect(body).toEqual(WAITING)
    expect(seen).toHaveLength(1)
    expect(seen[0]?.actorPersonId).toBe(PERSON)
    expect(seen[0]?.command).toMatchObject({
      organizationId: ORGANIZATION,
      relationshipId: RELATIONSHIP,
      scopes: ASK.scopes,
      idempotencyKey: COMMAND_HEADERS['idempotency-key'],
      commandId: COMMAND_HEADERS['command-id'],
    })
    expect(seen[0]?.command.requestHash).toHaveLength(32)
  })

  test('T-PRV-API-ASK-05 the same command again says it is a replay', async () => {
    const response = await ask(
      service({ request: async () => ({ resource: WAITING, replayed: true }) }),
    )

    expect(response.status).toBe(201)
    expect(response.headers.get('Idempotent-Replay')).toBe('true')
  })

  test('T-PRV-API-ASK-06 the hash binds the key to what is asked and of whom', async () => {
    const hashes: string[] = []
    const recording = service({
      request: async (_actor, command) => {
        hashes.push(Buffer.from(command.requestHash).toString('hex'))
        return { resource: WAITING, replayed: false }
      },
    })
    const other = PATH.replace(RELATIONSHIP, '019e5400-0000-7000-8000-000000000702')

    await ask(recording)
    await ask(recording)
    await ask(recording, {
      scopes: [{ scope_code: 'relationship_training', access_level: 'read' }],
    })
    await app(recording).request(
      request({ method: 'POST', headers: COMMAND_HEADERS, body: ASK, path: other }),
    )

    expect(hashes[1]).toBe(hashes[0])
    expect(new Set(hashes).size).toBe(3)
  })

  test('T-PRV-API-ASK-07 a body that brings its own wording, or repeats a category, is refused', async () => {
    const reached: string[] = []
    const guarded = service({
      request: async () => {
        reached.push('request')
        return { resource: WAITING, replayed: false }
      },
    })
    const bodies: unknown[] = [
      {},
      { scopes: [] },
      { scopes: [{ scope_code: 'relationship_training' }] },
      { scopes: [{ scope_code: 'relationship_training', access_level: 'own' }] },
      { scopes: [{ scope_code: 'everything', access_level: 'read' }] },
      { scopes: [{ ...ASK.scopes[0], purpose: 'Porque sí' }] },
      { scopes: [{ ...ASK.scopes[0], presented_snapshot: { display_name: 'Todo' } }] },
      { scopes: [ASK.scopes[0], { scope_code: 'relationship_training', access_level: 'read' }] },
      { scopes: ASK.scopes, note: 'please' },
      'not json',
    ]

    const statuses = await Promise.all(
      bodies.map(async (body) => (await ask(guarded, body)).status),
    )

    expect(statuses).toEqual(bodies.map(() => 422))
    expect(reached).toEqual([])
  })

  test('T-PRV-API-ASK-08 a command it could not replay is refused before anything is asked', async () => {
    const reached: string[] = []
    const guarded = service({
      request: async () => {
        reached.push('request')
        return { resource: WAITING, replayed: false }
      },
    })
    const { 'idempotency-key': _key, ...withoutKey } = COMMAND_HEADERS
    const { 'command-id': _command, ...withoutCommand } = COMMAND_HEADERS

    const noKey = await app(guarded).request(
      request({ method: 'POST', headers: withoutKey, body: ASK }),
    )
    const noCommand = await app(guarded).request(
      request({ method: 'POST', headers: withoutCommand, body: ASK }),
    )
    const form = await ask(guarded, ASK, { ...COMMAND_HEADERS, 'content-type': 'text/plain' })
    const anonymous = await ask(guarded, ASK, { ...COMMAND_HEADERS, cookie: '' })

    expect([noKey.status, noCommand.status, form.status, anonymous.status]).toEqual([
      400, 400, 415, 401,
    ])
    expect(reached).toEqual([])
  })

  test('T-PRV-API-ASK-09 each refusal of PostgreSQL has its answer', async () => {
    const answers = await Promise.all(
      ['AF409', 'AF429', '55000', '22023', 'P0002', '42501', '40001', 'XX000'].map(async (code) => {
        const response = await ask(
          service({
            request: async () => {
              throw postgresError(code)
            },
          }),
        )
        return [code, response.status, await problemType(response)]
      }),
    )

    expect(answers).toEqual([
      ['AF409', 409, 'conflict'],
      ['AF429', 409, 'conflict'],
      ['55000', 409, 'conflict'],
      ['22023', 422, 'validation-failed'],
      ['P0002', 404, 'not-found'],
      ['42501', 403, 'forbidden'],
      ['40001', 409, 'idempotency-in-progress'],
      ['XX000', 503, 'upstream-unavailable'],
    ])
  })

  test('T-PRV-API-ASK-10 a member whose registration is not finished asks nothing', async () => {
    const response = await app(
      service(),
      sessions({ resolveActor: async () => ({ accountId: 'account' }) }),
    ).request(request({ method: 'POST', headers: COMMAND_HEADERS, body: ASK }))

    expect(await problemType(response)).toBe('registration-incomplete')
  })
})

describe('the contract and the application', () => {
  test('T-PRV-API-ASK-11 both operations are declared and mounted where the contract says', () => {
    process.env.API_PUBLIC_URL = 'https://api.example.test'
    process.env.BACKOFFICE_WEB_URL = 'https://backoffice.example.test'
    const declared = allfitV1ContractManifest.operations
      .filter((operation) => ['OP-PRV-026', 'OP-PRV-027'].includes(operation.allfitOperation))
      .map((operation) => `${operation.method} ${operation.path.replaceAll(/\{([^}]+)\}/g, ':$1')}`)
    expect(declared).toHaveLength(2)
    const application = createApp().routes.map((route) => `${route.method} ${route.path}`)
    expect(declared.filter((route) => !application.includes(route))).toEqual([])
  })
})
