/**
 * `T-ITL-API` over HTTP — what the assistant left for a coach about a client, read,
 * dismissed and confirmed by the coach it was written for (`OP-ITL-007`, `OP-ITL-008`,
 * `OP-ITL-009`; HU-STUDIO-093, HU-STUDIO-094).
 *
 * Whom the coach attends, whether she shares her training, which proposals are his and
 * the access record are PostgreSQL's answers (`T-ITL-PROPOSAL-01`, `T-ITL-CONFIRM-01`). What these hold is
 * the route's own part: it serves the Studio web origin with its session cookie, carries
 * the coach and a fresh request id through, checks the shape of what it is sent and
 * answers in the contract's shape.
 */

import { beforeEach, describe, expect, test } from 'bun:test'
import { allfitV1ContractManifest, allfitV1ContractSchemas } from '@allfitone/contracts'
import Ajv2020 from 'ajv/dist/2020'
import addFormats from 'ajv-formats'
import { Hono } from 'hono'

import { createApp } from '../../../application.js'
import type { StudioSessionService } from '../../identity/index.js'
import type { StudioIntelligenceService } from '../application/proposals.js'
import type { IntelligenceProposal, IntelligenceProposalState } from '../domain/index.js'
import { studioIntelligenceRoutes } from './studio.js'

// The DTOs only prove the handler compiles; the published schema proves what the wire carries.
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

const OPERATIONS = ['OP-ITL-007', 'OP-ITL-008', 'OP-ITL-009']
const COACH = '019f1400-0000-7000-8000-000000000012'
const ORGANIZATION = '019f1400-0000-7000-8000-000000000101'
const CLIENT = '019f1400-0000-7000-8000-000000000001'
const PROPOSAL = '019f1400-0000-7000-8000-000000000901'
const BASE = `/studio/v1/organizations/${ORGANIZATION}/clients/${CLIENT}/intelligence/proposals`
const HEADERS = { origin: 'https://studio.example.test', cookie: 'allfit_studio_session=opaque' }
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const COMMAND = {
  'content-type': 'application/json',
  'idempotency-key': '5d1a1c4e-2b3d-4c5e-9f60-7a8b9c0d1e2f',
  'command-id': '019f1400-0000-7000-8000-000000000401',
}

const WAITING: IntelligenceProposal = {
  id: PROPOSAL,
  status: 'pending',
  created_at: '2026-12-20T10:00:00.123456+00:00',
  expires_at: '2027-01-03T10:00:00.123456+00:00',
  settled_at: null,
  reason: null,
  signal_kind: 'stalled-progress',
  change: 'prescription',
  movement: { id: '019f1400-0000-7000-8000-000000000301', name: 'Press de banca' },
  language: 'es',
  message: '{person} lleva {q1} sin subir la carga en {m1}.',
  for_person: 'Bajamos la carga para volver a subir desde ahí.',
  figures: {
    q1: { kind: 'count', value: 3, of: 'weeks' },
    q2: { kind: 'load', value: 60, unit: 'kg' },
  },
  changes: [{ kind: 'target_load', from: 60, to: 55, unit: 'kg', confirmed: null }],
  sessions: [
    {
      id: '019f1400-0000-7000-8000-000000000701',
      trained_on: '2026-12-18',
      sets: 3,
      best_load_kg: 60,
      best_reps: 8,
    },
  ],
}
// An observation changes no plan, and one whose words were emptied keeps how it ended.
const EMPTIED: IntelligenceProposal = {
  ...WAITING,
  id: '019f1400-0000-7000-8000-000000000902',
  status: 'cancelled',
  settled_at: '2026-12-22T09:00:00+00:00',
  reason: 'consent_withdrawn',
  signal_kind: 'missed-sessions',
  change: 'observation',
  movement: null,
  message: null,
  for_person: null,
  figures: null,
  changes: [],
  sessions: [],
}
const DISMISSED: IntelligenceProposalState = {
  id: PROPOSAL,
  status: 'dismissed',
  created_at: WAITING.created_at,
  expires_at: WAITING.expires_at,
  settled_at: '2026-12-24T15:00:00.654321+00:00',
  reason: 'already_handled',
}
const CONFIRMED: IntelligenceProposalState = { ...DISMISSED, status: 'confirmed', reason: null }
const SUPERSEDED: IntelligenceProposalState = {
  ...DISMISSED,
  status: 'superseded',
  reason: 'plan_changed',
}

type Call = { operation: string; input: Record<string, unknown> }

function intelligence(calls: Call[], overrides: Partial<StudioIntelligenceService> = {}) {
  const service: StudioIntelligenceService = {
    clientProposals: async (input) => {
      calls.push({ operation: 'clientProposals', input: { ...input } })
      return { outcome: 'found', proposals: [WAITING, EMPTIED] }
    },
    dismissClientProposal: async (input) => {
      calls.push({ operation: 'dismissClientProposal', input: { ...input } })
      return { state: DISMISSED, replayed: false }
    },
    confirmClientProposal: async (input) => {
      calls.push({ operation: 'confirmClientProposal', input: { ...input } })
      return { state: CONFIRMED, replayed: false }
    },
    ...overrides,
  }
  return service
}

function sessionService(): StudioSessionService {
  const unused = async (): Promise<never> => {
    throw new Error('This session operation is outside the client proposals test')
  }
  return {
    completeCode: unused,
    signInWithPassword: unused,
    register: unused,
    verifyRegistration: unused,
    requestPasswordReset: unused,
    readSession: unused,
    resolveActor: async () => ({
      accountId: '019d0000-0000-7000-8000-000000000002',
      personId: COACH,
    }),
    resolveAccountIdentity: unused,
    logout: unused,
  }
}

function app(service: StudioIntelligenceService): Hono {
  const routes = new Hono()
  routes.route('/studio/v1', studioIntelligenceRoutes(service, sessionService()))
  return routes
}

const databaseError = (code: string, detail?: string) =>
  Object.assign(new Error('database failure'), { code, ...(detail ? { detail } : {}) })
const failing = (error: unknown) => async (): Promise<never> => {
  throw error
}
const code = async (response: Response) =>
  ((await response.json()) as { type: string }).type.split('/').at(-1)

function dismiss(
  service: StudioIntelligenceService,
  body: unknown,
  headers: Record<string, string> = COMMAND,
  proposal = PROPOSAL,
) {
  return app(service).request(`${BASE}/${proposal}/dismissal`, {
    method: 'POST',
    headers: { ...HEADERS, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

function confirm(
  service: StudioIntelligenceService,
  body: unknown,
  headers: Record<string, string> = COMMAND,
  proposal = PROPOSAL,
) {
  return app(service).request(`${BASE}/${proposal}/confirmation`, {
    method: 'POST',
    headers: { ...HEADERS, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

beforeEach(() => {
  process.env.STUDIO_WEB_URL = 'https://studio.example.test'
  process.env.BACKOFFICE_WEB_URL = 'https://backoffice.example.test'
  process.env.API_PUBLIC_URL = 'https://api.example.test'
})

describe('the client proposals surface honours the contract', () => {
  test('T-ITL-API-20 mounts the three live operations as the contract declares them', () => {
    const operations = allfitV1ContractManifest.operations.filter((operation) =>
      OPERATIONS.includes(operation.allfitOperation),
    )
    const declared = operations.map(
      (operation) => `${operation.method} ${operation.path.replaceAll(/\{([^}]+)\}/g, ':$1')}`,
    )
    const mounted = studioIntelligenceRoutes(intelligence([]), sessionService())
      .routes.filter((route) => route.method !== 'ALL')
      .map((route) => `${route.method} ${route.path}`)
    expect(declared).toHaveLength(3)
    expect(mounted.sort()).toEqual(declared.map((route) => route.replace('/studio/v1', '')).sort())
    expect(operations.map((operation) => operation.security)).toEqual([
      ['cookieAuth'],
      ['cookieAuth'],
      ['cookieAuth'],
    ])
    // And the application serves them, not only the router.
    const application = createApp().routes.map((route) => `${route.method} ${route.path}`)
    expect(declared.filter((route) => !application.includes(route))).toEqual([])
  })

  test('T-ITL-API-21 serves only the Studio origin with its session cookie', async () => {
    const calls: Call[] = []
    const elsewhere = await app(intelligence(calls)).request(BASE, {
      headers: { ...HEADERS, origin: 'https://evil.example.test' },
    })
    expect(elsewhere.status).toBe(403)
    const anonymous = await app(intelligence(calls)).request(BASE, {
      headers: { origin: HEADERS.origin },
    })
    expect(anonymous.status).toBe(401)
    expect(anonymous.headers.get('cache-control')).toBe('no-store')
    const malformed = await app(intelligence(calls)).request(
      `/studio/v1/organizations/${ORGANIZATION}/clients/not-a-person/intelligence/proposals`,
      { headers: HEADERS },
    )
    expect(malformed.status).toBe(400)
    expect((await dismiss(intelligence(calls), { reason: 'other' }, COMMAND, 'nope')).status).toBe(
      400,
    )
    expect((await confirm(intelligence(calls), {}, COMMAND, 'nope')).status).toBe(400)
    expect(calls).toEqual([])
  })
})

describe('a coach reads what the assistant left him about a client (OP-ITL-007)', () => {
  test('T-ITL-API-22 the list carries the coach and a fresh request id, in the contract’s shape', async () => {
    const calls: Call[] = []
    const response = await app(intelligence(calls)).request(BASE, { headers: HEADERS })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const body = await response.json()
    assertMatchesContract('IntelligenceProposalList', body)
    expect(body).toEqual({ data: [WAITING, EMPTIED] })
    expect(calls).toHaveLength(1)
    const { requestId, ...input } = calls[0]?.input ?? {}
    expect(input).toEqual({
      personId: COACH,
      organizationId: ORGANIZATION,
      subjectPersonId: CLIENT,
    })
    expect(requestId).toMatch(UUID_V4)
  })

  test('T-ITL-API-23 nothing shared names the category it would take, and says nothing else', async () => {
    const response = await app(
      intelligence([], {
        clientProposals: async () => ({
          outcome: 'scope_required',
          requiredScope: { code: 'relationship_training', level: 'read' },
        }),
      }),
    ).request(BASE, { headers: HEADERS })
    expect(response.status).toBe(403)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const body = (await response.json()) as Record<string, unknown>
    expect(String(body.type).split('/').at(-1)).toBe('scope-required')
    expect(body.required_scope).toEqual({ code: 'relationship_training', level: 'read' })
    expect(JSON.stringify(body)).not.toContain('Press')
  })

  test('T-ITL-API-24 a client he does not attend is simply not there', async () => {
    const hidden = await app(
      intelligence([], { clientProposals: failing(databaseError('P0002')) }),
    ).request(BASE, { headers: HEADERS })
    expect(hidden.status).toBe(404)
    const broken = await app(
      intelligence([], { clientProposals: failing(new Error('connection lost')) }),
    ).request(BASE, { headers: HEADERS })
    expect(broken.status).toBe(503)
  })
})

describe('a coach dismisses a proposal with a reason (OP-ITL-008)', () => {
  test('T-ITL-API-25 the dismissal is a JSON command that names one reason of the list', async () => {
    const calls: Call[] = []
    const service = intelligence(calls)
    const { 'content-type': _type, ...untyped } = COMMAND
    expect((await dismiss(service, { reason: 'other' }, untyped)).status).toBe(415)
    expect(
      (await dismiss(service, { reason: 'other' }, { 'content-type': 'application/json' })).status,
    ).toBe(400)
    for (const body of [
      {},
      { reason: 'expired' },
      { reason: 'other', note: 'x' },
      { reason: 7 },
      'not json',
    ]) {
      expect((await dismiss(service, body)).status).toBe(422)
    }
    expect(calls).toEqual([])
  })

  test('T-ITL-API-26 it answers how the proposal ended and none of its words', async () => {
    const calls: Call[] = []
    const response = await dismiss(intelligence(calls), { reason: 'already_handled' })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('idempotent-replay')).toBeNull()
    const body = await response.json()
    assertMatchesContract('IntelligenceProposalState', body)
    expect(body).toEqual(DISMISSED)

    const { requestHash, ...input } = calls[0]?.input ?? {}
    expect(input).toEqual({
      personId: COACH,
      organizationId: ORGANIZATION,
      subjectPersonId: CLIENT,
      proposalId: PROPOSAL,
      reason: 'already_handled',
      idempotencyKey: COMMAND['idempotency-key'],
      commandId: COMMAND['command-id'],
    })
    expect(requestHash).toBeInstanceOf(Uint8Array)
  })

  test('T-ITL-API-27 a repeated command says it had been answered, and another proposal is another command', async () => {
    const hashes: string[] = []
    const service = intelligence([], {
      dismissClientProposal: async (input) => {
        hashes.push(Buffer.from(input.requestHash).toString('hex'))
        return { state: DISMISSED, replayed: true }
      },
    })
    const again = await dismiss(service, { reason: 'already_handled' })
    expect(again.status).toBe(200)
    expect(again.headers.get('idempotent-replay')).toBe('true')
    await dismiss(service, { reason: 'already_handled' }, COMMAND, EMPTIED.id)
    await dismiss(service, { reason: 'disagree' })
    expect(new Set(hashes).size).toBe(3)
  })

  test('T-ITL-API-28 what PostgreSQL refuses keeps its meaning on the wire', async () => {
    const refusal = async (error: unknown) => {
      const response = await dismiss(intelligence([], { dismissClientProposal: failing(error) }), {
        reason: 'other',
      })
      return [response.status, await code(response), response.headers.get('retry-after')]
    }
    // Written for another coach, of another client, or in shadow: not there.
    expect(await refusal(databaseError('P0002'))).toEqual([404, 'not-found', null])
    expect(await refusal(databaseError('42501'))).toEqual([403, 'forbidden', null])
    // It already ended, or waited more than its fourteen days.
    expect(await refusal(databaseError('55000', 'expired'))).toEqual([409, 'conflict', null])
    expect(await refusal(databaseError('23505'))).toEqual([409, 'conflict', null])
    expect(await refusal(databaseError('40001'))).toEqual([409, 'idempotency-in-progress', '1'])
    expect(await refusal(databaseError('AF424'))).toEqual([409, 'service-paused', null])
    expect(await refusal(new Error('connection lost'))).toEqual([503, 'upstream-unavailable', null])

    const unshared = await dismiss(
      intelligence([], {
        dismissClientProposal: failing(databaseError('AF430', 'relationship_training:read')),
      }),
      { reason: 'other' },
    )
    expect(unshared.status).toBe(403)
    expect(((await unshared.json()) as Record<string, unknown>).required_scope).toEqual({
      code: 'relationship_training',
      level: 'read',
    })
  })
})

describe('a coach confirms a proposal, as written or with his own values or words (OP-ITL-009)', () => {
  test('T-ITL-API-34 the confirmation is a JSON command that brings nothing, his values or his words', async () => {
    const calls: Call[] = []
    const service = intelligence(calls)
    const { 'content-type': _type, ...untyped } = COMMAND
    expect((await confirm(service, {}, untyped)).status).toBe(415)
    expect((await confirm(service, {}, { 'content-type': 'application/json' })).status).toBe(400)
    for (const body of [
      [],
      'not json',
      { note: 'x' },
      { changes: [] },
      { changes: [{ kind: 'target_load' }] },
      { changes: [{ kind: 'rest', value: 3 }] },
      { changes: [{ kind: 'target_load', value: 0 }] },
      { changes: [{ kind: 'target_load', value: '70' }] },
      { changes: [{ kind: 'target_load', value: 70, unit: 'lb' }] },
      { changes: [{ kind: 'target_sets', value: 2.5 }] },
      {
        changes: [
          { kind: 'target_load', value: 70 },
          { kind: 'target_load', value: 72 },
        ],
      },
      { observation: '   ' },
      { observation: 7 },
      { observation: 'a'.repeat(2001) },
      { changes: [{ kind: 'target_reps', value: 10 }], observation: 'Sube las repeticiones.' },
    ]) {
      expect((await confirm(service, body)).status).toBe(422)
    }
    expect(calls).toEqual([])
  })

  test('T-ITL-API-35 confirmed as written it sends nothing of his, and answers how it ended and none of its words', async () => {
    const calls: Call[] = []
    const response = await confirm(intelligence(calls), {})
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('idempotent-replay')).toBeNull()
    const body = await response.json()
    assertMatchesContract('IntelligenceProposalState', body)
    expect(body).toEqual(CONFIRMED)

    const { requestHash, ...input } = calls[0]?.input ?? {}
    expect(input).toEqual({
      personId: COACH,
      organizationId: ORGANIZATION,
      subjectPersonId: CLIENT,
      proposalId: PROPOSAL,
      changes: null,
      observation: null,
      idempotencyKey: COMMAND['idempotency-key'],
      commandId: COMMAND['command-id'],
    })
    expect(requestHash).toBeInstanceOf(Uint8Array)
  })

  test('T-ITL-API-36 his values and his words travel as he sent them', async () => {
    const calls: Call[] = []
    const service = intelligence(calls)
    const values = [
      { kind: 'target_sets', value: 3 },
      { kind: 'target_load', value: 72.5 },
    ]
    for (const body of [{ changes: values }, { observation: '  Ana, te guardo el lunes.  ' }]) {
      assertMatchesContract('IntelligenceProposalConfirmation', body)
      expect((await confirm(service, body)).status).toBe(200)
    }
    expect(calls.map(({ input }) => [input.changes, input.observation])).toEqual([
      [values, null],
      [null, 'Ana, te guardo el lunes.'],
    ])
  })

  test('T-ITL-API-37 a plan that moved since is a conflict, the first time and every time after', async () => {
    for (const replayed of [false, true]) {
      const response = await confirm(
        intelligence([], {
          confirmClientProposal: async () => ({ state: SUPERSEDED, replayed }),
        }),
        {},
      )
      expect([response.status, await code(response)]).toEqual([409, 'conflict'])
      expect(response.headers.get('cache-control')).toBe('no-store')
    }
  })

  test('T-ITL-API-38 a repeated command says it had been answered, and other values are another command', async () => {
    const hashes: string[] = []
    const service = intelligence([], {
      confirmClientProposal: async (input) => {
        hashes.push(Buffer.from(input.requestHash).toString('hex'))
        return { state: CONFIRMED, replayed: true }
      },
    })
    const again = await confirm(service, {})
    expect(again.status).toBe(200)
    expect(again.headers.get('idempotent-replay')).toBe('true')
    await confirm(service, {}, COMMAND, EMPTIED.id)
    await confirm(service, { observation: 'Te espero.' })
    const load = { kind: 'target_load', value: 70 }
    const sets = { kind: 'target_sets', value: 3 }
    await confirm(service, { changes: [load, sets] })
    expect(new Set(hashes).size).toBe(4)
    // The same values in another order are the same request.
    await confirm(service, { changes: [sets, load] })
    expect(new Set(hashes).size).toBe(4)
  })

  test('T-ITL-API-39 what PostgreSQL refuses keeps its meaning on the wire', async () => {
    const refusal = async (error: unknown) => {
      const response = await confirm(
        intelligence([], { confirmClientProposal: failing(error) }),
        {},
      )
      return [response.status, await code(response), response.headers.get('retry-after')]
    }
    expect(await refusal(databaseError('P0002'))).toEqual([404, 'not-found', null])
    // Without the capability the change takes by hand.
    expect(await refusal(databaseError('42501'))).toEqual([403, 'forbidden', null])
    // It already ended, or she finished no session to write the observation on.
    expect(await refusal(databaseError('55000', 'dismissed'))).toEqual([409, 'conflict', null])
    expect(await refusal(databaseError('55000', 'no_session'))).toEqual([409, 'conflict', null])
    expect(await refusal(databaseError('23505'))).toEqual([409, 'conflict', null])
    expect(await refusal(databaseError('40001'))).toEqual([409, 'idempotency-in-progress', '1'])
    expect(await refusal(databaseError('AF424'))).toEqual([409, 'service-paused', null])
    expect(await refusal(new Error('connection lost'))).toEqual([503, 'upstream-unavailable', null])

    const unshared = await confirm(
      intelligence([], {
        confirmClientProposal: failing(databaseError('AF430', 'relationship_training:contribute')),
      }),
      {},
    )
    expect(unshared.status).toBe(403)
    expect(((await unshared.json()) as Record<string, unknown>).required_scope).toEqual({
      code: 'relationship_training',
      level: 'contribute',
    })
  })

  test('T-ITL-API-40 a value the step does not take says which part of the request to correct', async () => {
    const refused = async (detail?: string) => {
      const response = await confirm(
        intelligence([], { confirmClientProposal: failing(databaseError('22023', detail)) }),
        { changes: [{ kind: 'target_load', value: 9000 }] },
      )
      const body = (await response.json()) as { errors?: { code: string; path: string }[] }
      return [response.status, body.errors?.map((issue) => `${issue.code} ${issue.path}`)]
    }
    expect(await refused('["value"]')).toEqual([422, ['value /changes']])
    expect(await refused('["changes"]')).toEqual([422, ['changes /changes']])
    expect(await refused('["observation"]')).toEqual([422, ['observation /observation']])
    // Anything else it says is not repeated to the client.
    expect(await refused('not a list')).toEqual([422, undefined])
    expect(await refused()).toEqual([422, undefined])
  })
})
