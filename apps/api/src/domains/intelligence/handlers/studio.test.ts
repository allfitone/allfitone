/**
 * `T-ITL-API` over HTTP — what the assistant left for a coach about a client, read,
 * dismissed and confirmed by the coach it was written for (`OP-ITL-007`, `OP-ITL-008`,
 * `OP-ITL-009`; HU-STUDIO-093, HU-STUDIO-094), how much each professional and each gym
 * asked of it (`OP-ITL-013`, `OP-ITL-014`, `OP-ITL-015`; HU-STUDIO-091), and what a coach
 * was told about a client and marked seen (`OP-ITL-023`, `OP-ITL-013`; HU-STUDIO-089).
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
import type { StudioIntelligenceService } from '../application/index.js'
import type {
  ClientSessionTip,
  IntelligenceMute,
  IntelligenceNotice,
  IntelligenceProposal,
  IntelligenceProposalState,
  ProfessionalLevel,
} from '../domain/index.js'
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

const OPERATIONS = [
  'OP-ITL-007',
  'OP-ITL-008',
  'OP-ITL-009',
  'OP-ITL-013',
  'OP-ITL-014',
  'OP-ITL-015',
  'OP-ITL-023',
  'OP-ITL-025',
  'OP-ITL-032',
  'OP-ITL-026',
]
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
  outcome: null,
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

const THEIRS: ProfessionalLevel = {
  level: 'proposes',
  maximum_level: 'flags',
  effective_level: 'flags',
}
const QUIET: IntelligenceMute = {
  signal_kind: 'missed-sessions',
  muted_at: '2026-12-24T15:00:00.654321+00:00',
}
const NOTICE = '019f1400-0000-7000-8000-000000000a11'
const TOLD: IntelligenceNotice = {
  id: NOTICE,
  signal_kind: 'missed-sessions',
  movement: null,
  language: 'es',
  message: '{person} faltó a {q1} de sus sesiones esta semana.',
  figures: { q1: { kind: 'count', value: 2, of: 'sessions' } },
  created_at: '2026-12-23T18:00:00.123456+00:00',
  seen_at: null,
}
const SEEN_AT = '2026-12-24T15:00:00.654321+00:00'
const NOTICES = `/studio/v1/organizations/${ORGANIZATION}/clients/${CLIENT}/intelligence/notices`
const STATE = `/studio/v1/organizations/${ORGANIZATION}/clients/${CLIENT}/intelligence/state`
const GYM = `/studio/v1/organizations/${ORGANIZATION}/intelligence`
const MUTES = `/studio/v1/organizations/${ORGANIZATION}/clients/${CLIENT}/intelligence/mutes`

const EXECUTION = '019f1400-0000-7000-8000-000000000701'
const SESSION_TIPS = `/studio/v1/organizations/${ORGANIZATION}/clients/${CLIENT}/intelligence/session-tips/${EXECUTION}`
const ADVISED: ClientSessionTip = {
  movement_id: '019f1400-0000-7000-8000-000000000301',
  movement_name: 'Press de banca',
  kind: 'lower',
  after_set: 2,
  load_value: 60,
  suggested_load_value: 55,
  load_unit_code: 'kg',
  target_reps: 8,
  achieved_reps: 6,
  answer: 'kept',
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
    professionalLevel: async (input) => {
      calls.push({ operation: 'professionalLevel', input: { ...input } })
      return THEIRS
    },
    setProfessionalLevel: async (input) => {
      calls.push({ operation: 'setProfessionalLevel', input: { ...input } })
      return { value: { ...THEIRS, level: input.level }, replayed: false }
    },
    professionalDailyEmail: async (input) => {
      calls.push({ operation: 'professionalDailyEmail', input: { ...input } })
      return { enabled: true }
    },
    setProfessionalDailyEmail: async (input) => {
      calls.push({ operation: 'setProfessionalDailyEmail', input: { ...input } })
      return { value: { enabled: input.enabled }, replayed: false }
    },
    organizationLevel: async (input) => {
      calls.push({ operation: 'organizationLevel', input: { ...input } })
      return 'flags'
    },
    setOrganizationLevel: async (input) => {
      calls.push({ operation: 'setOrganizationLevel', input: { ...input } })
      return { value: input.level, replayed: false }
    },
    clientMutes: async (input) => {
      calls.push({ operation: 'clientMutes', input: { ...input } })
      return [QUIET]
    },
    setClientMute: async (input) => {
      calls.push({ operation: 'setClientMute', input: { ...input } })
      return { value: input.muted ? [QUIET] : [], replayed: false }
    },
    clientNotices: async (input) => {
      calls.push({ operation: 'clientNotices', input: { ...input } })
      return { outcome: 'found', notices: [TOLD, { ...TOLD, seen_at: SEEN_AT }] }
    },
    acknowledgeClientNotice: async (input) => {
      calls.push({ operation: 'acknowledgeClientNotice', input: { ...input } })
      return { value: { id: input.noticeId, seen_at: SEEN_AT }, replayed: false }
    },
    clientState: async (input) => {
      calls.push({ operation: 'clientState', input: { ...input } })
      return { outcome: 'found', state: 'no_consent' }
    },
    clientSessionTips: async (input) => {
      calls.push({ operation: 'clientSessionTips', input: { ...input } })
      return { outcome: 'found', tips: [ADVISED] }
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
  test('T-ITL-API-20 mounts its live operations as the contract declares them', () => {
    const operations = allfitV1ContractManifest.operations.filter((operation) =>
      OPERATIONS.includes(operation.allfitOperation),
    )
    const declared = operations.map(
      (operation) => `${operation.method} ${operation.path.replaceAll(/\{([^}]+)\}/g, ':$1')}`,
    )
    const mounted = studioIntelligenceRoutes(intelligence([]), sessionService())
      .routes.filter((route) => route.method !== 'ALL')
      .map((route) => `${route.method} ${route.path}`)
    expect(declared).toHaveLength(16)
    expect(mounted.sort()).toEqual(declared.map((route) => route.replace('/studio/v1', '')).sort())
    expect(operations.filter((operation) => operation.security.join() !== 'cookieAuth')).toEqual([])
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

/** One request to the settings of a gym or the mutes about a client, as the coach. */
function ask(
  service: StudioIntelligenceService,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = COMMAND,
) {
  return app(service).request(path, {
    method,
    headers: { ...HEADERS, ...(method === 'GET' ? {} : headers) },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  })
}
const BODILESS = {
  'idempotency-key': COMMAND['idempotency-key'],
  'command-id': COMMAND['command-id'],
}
const RECEIPT = {
  idempotencyKey: COMMAND['idempotency-key'],
  commandId: COMMAND['command-id'],
}
const said = (calls: Call[]) =>
  calls.map(({ operation, input: { requestHash: _hash, ...input } }) => ({ operation, input }))

describe('a professional turns the assistant’s email about a gym on or off (OP-ITL-026)', () => {
  test('T-ITL-API-81 whether it is on is read as the coach of the session, in the gym the path names', async () => {
    const calls: Call[] = []
    const service = intelligence(calls)
    const response = await ask(service, 'GET', `${GYM}/daily-email`)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const body = await response.json()
    assertMatchesContract('ProfessionalIntelligenceDailyEmail', body)
    expect(body).toEqual({ enabled: true })
    expect(calls).toEqual([
      {
        operation: 'professionalDailyEmail',
        input: { personId: COACH, organizationId: ORGANIZATION },
      },
    ])

    // Only the Studio origin with its session cookie, and a gym the path names whole.
    const elsewhere = await app(service).request(`${GYM}/daily-email`, {
      headers: { ...HEADERS, origin: 'https://evil.example.test' },
    })
    expect(elsewhere.status).toBe(403)
    const anonymous = await app(service).request(`${GYM}/daily-email`, {
      headers: { origin: HEADERS.origin },
    })
    expect(anonymous.status).toBe(401)
    const malformed = await ask(
      service,
      'GET',
      '/studio/v1/organizations/nope/intelligence/daily-email',
    )
    expect(malformed.status).toBe(400)
    expect(calls).toHaveLength(1)
  })

  test('T-ITL-API-82 turning it is a JSON command that says on or off and nothing else', async () => {
    const calls: Call[] = []
    const service = intelligence(calls)
    const turn = (body: unknown, headers?: Record<string, string>) =>
      ask(service, 'PUT', `${GYM}/daily-email`, body, headers)
    expect((await turn({ enabled: false }, BODILESS)).status).toBe(415)
    expect((await turn({ enabled: false }, { 'content-type': 'application/json' })).status).toBe(
      400,
    )
    for (const body of [
      'off',
      {},
      { enabled: 'no' },
      { enabled: null },
      { enabled: 0 },
      { enabled: false, level: 'off' },
    ]) {
      const refused = await turn(body)
      expect([refused.status, await code(refused)]).toEqual([422, 'validation-failed'])
    }
    expect(calls).toEqual([])

    assertMatchesContract('ProfessionalIntelligenceDailyEmail', { enabled: false })
    const response = await turn({ enabled: false })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('idempotent-replay')).toBeNull()
    const body = await response.json()
    assertMatchesContract('ProfessionalIntelligenceDailyEmail', body)
    expect(body).toEqual({ enabled: false })
    expect(said(calls)).toEqual([
      {
        operation: 'setProfessionalDailyEmail',
        input: { personId: COACH, organizationId: ORGANIZATION, enabled: false, ...RECEIPT },
      },
    ])
  })

  test('T-ITL-API-83 a repeated command says so, on and off are different requests, and a refusal keeps its reason', async () => {
    const hashes: string[] = []
    const replaying = intelligence([], {
      setProfessionalDailyEmail: async (input) => {
        hashes.push(Buffer.from(input.requestHash).toString('hex'))
        return { value: { enabled: input.enabled }, replayed: true }
      },
    })
    const again = await ask(replaying, 'PUT', `${GYM}/daily-email`, { enabled: false })
    expect(again.headers.get('idempotent-replay')).toBe('true')
    await ask(replaying, 'PUT', `${GYM}/daily-email`, { enabled: true })
    expect(new Set(hashes).size).toBe(2)

    const refusal = async (error: unknown) => {
      const response = await ask(
        intelligence([], { setProfessionalDailyEmail: failing(error) }),
        'PUT',
        `${GYM}/daily-email`,
        { enabled: true },
      )
      return [response.status, await code(response), response.headers.get('retry-after')]
    }
    // Not of this gym, or of one that is not open.
    expect(await refusal(databaseError('42501'))).toEqual([403, 'forbidden', null])
    expect(await refusal(databaseError('23505'))).toEqual([409, 'conflict', null])
    expect(await refusal(databaseError('40001'))).toEqual([409, 'idempotency-in-progress', '1'])
    expect(await refusal(new Error('connection lost'))).toEqual([503, 'upstream-unavailable', null])
  })
})

describe('a professional chooses how much the assistant does for them in a gym (OP-ITL-014)', () => {
  test('T-ITL-API-54 their level is read as the coach of the session, in the gym the path names', async () => {
    const calls: Call[] = []
    const response = await ask(intelligence(calls), 'GET', `${GYM}/level`)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('vary')).toContain('Origin')
    const body = await response.json()
    assertMatchesContract('ProfessionalIntelligenceLevel', body)
    expect(body).toEqual(THEIRS)
    expect(calls).toEqual([
      { operation: 'professionalLevel', input: { personId: COACH, organizationId: ORGANIZATION } },
    ])

    // Only the Studio origin with its session cookie, and a gym the path names whole.
    const service = intelligence(calls)
    for (const path of [`${GYM}/level`, `${GYM}/maximum-level`, MUTES]) {
      const elsewhere = await app(service).request(path, {
        headers: { ...HEADERS, origin: 'https://evil.example.test' },
      })
      expect(elsewhere.status).toBe(403)
      const anonymous = await app(service).request(path, { headers: { origin: HEADERS.origin } })
      expect(anonymous.status).toBe(401)
      expect(anonymous.headers.get('cache-control')).toBe('no-store')
    }
    for (const path of ['level', 'maximum-level']) {
      const malformed = await ask(
        service,
        'GET',
        `/studio/v1/organizations/nope/intelligence/${path}`,
      )
      expect(malformed.status).toBe(400)
    }
    expect(calls).toHaveLength(1)
  })

  test('T-ITL-API-55 choosing is a JSON command that names one of the three levels and nothing else', async () => {
    const calls: Call[] = []
    const service = intelligence(calls)
    const choose = (body: unknown, headers?: Record<string, string>) =>
      ask(service, 'PUT', `${GYM}/level`, body, headers)
    expect((await choose({ level: 'off' }, BODILESS)).status).toBe(415)
    expect((await choose({ level: 'off' }, { 'content-type': 'application/json' })).status).toBe(
      400,
    )
    for (const body of [
      'off',
      {},
      { level: 'loud' },
      { level: null },
      { level: 'off', until: 'x' },
    ]) {
      const refused = await choose(body)
      expect([refused.status, await code(refused)]).toEqual([422, 'validation-failed'])
    }
    expect(calls).toEqual([])

    assertMatchesContract('IntelligenceLevel', { level: 'flags' })
    const response = await choose({ level: 'flags' })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('idempotent-replay')).toBeNull()
    const body = await response.json()
    assertMatchesContract('ProfessionalIntelligenceLevel', body)
    expect(body).toEqual({ ...THEIRS, level: 'flags' })
    expect(said(calls)).toEqual([
      {
        operation: 'setProfessionalLevel',
        input: { personId: COACH, organizationId: ORGANIZATION, level: 'flags', ...RECEIPT },
      },
    ])
  })

  test('T-ITL-API-56 a level above the maximum of the gym is a conflict, and a repeated command says so', async () => {
    const hashes: string[] = []
    const replaying = intelligence([], {
      setProfessionalLevel: async (input) => {
        hashes.push(Buffer.from(input.requestHash).toString('hex'))
        return { value: THEIRS, replayed: true }
      },
    })
    const again = await ask(replaying, 'PUT', `${GYM}/level`, { level: 'flags' })
    expect(again.headers.get('idempotent-replay')).toBe('true')
    await ask(replaying, 'PUT', `${GYM}/level`, { level: 'off' })
    await ask(replaying, 'PUT', `${GYM}/maximum-level`, { level: 'flags' })
    // Another level, and the maximum instead of theirs, are other requests.
    expect(new Set(hashes).size).toBe(2)

    const refusal = async (error: unknown) => {
      const response = await ask(
        intelligence([], { setProfessionalLevel: failing(error) }),
        'PUT',
        `${GYM}/level`,
        { level: 'proposes' },
      )
      return [response.status, await code(response), response.headers.get('retry-after')]
    }
    expect(await refusal(databaseError('55000', 'above_maximum'))).toEqual([409, 'conflict', null])
    // Not of this gym, or of one that is not open.
    expect(await refusal(databaseError('42501'))).toEqual([403, 'forbidden', null])
    expect(await refusal(databaseError('23505'))).toEqual([409, 'conflict', null])
    expect(await refusal(databaseError('40001'))).toEqual([409, 'idempotency-in-progress', '1'])
    expect(await refusal(new Error('connection lost'))).toEqual([503, 'upstream-unavailable', null])
    const named = await ask(
      intelligence([], { setProfessionalLevel: failing(databaseError('22023', '["level"]')) }),
      'PUT',
      `${GYM}/level`,
      { level: 'off' },
    )
    expect(named.status).toBe(422)
    expect(((await named.json()) as { errors: { path: string }[] }).errors[0]?.path).toBe('/level')
  })
})

describe('the owner sets the most the assistant may do for the team (OP-ITL-015)', () => {
  test('T-ITL-API-57 the maximum is read and set as whoever the session names, in the contract’s shape', async () => {
    const calls: Call[] = []
    const service = intelligence(calls)
    const read = await ask(service, 'GET', `${GYM}/maximum-level`)
    expect(read.status).toBe(200)
    expect(read.headers.get('cache-control')).toBe('private, no-store')
    const most = await read.json()
    assertMatchesContract('IntelligenceLevel', most)
    expect(most).toEqual({ level: 'flags' })

    const set = (body: unknown, headers?: Record<string, string>) =>
      ask(service, 'PUT', `${GYM}/maximum-level`, body, headers)
    expect((await set({ level: 'off' }, BODILESS)).status).toBe(415)
    expect((await set({ level: 'off' }, { 'content-type': 'application/json' })).status).toBe(400)
    expect((await set({ level: 'everything' })).status).toBe(422)
    const lowered = await set({ level: 'off' })
    expect(lowered.status).toBe(200)
    expect(lowered.headers.get('cache-control')).toBe('no-store')
    const body = await lowered.json()
    assertMatchesContract('IntelligenceLevel', body)
    expect(body).toEqual({ level: 'off' })
    const within = { personId: COACH, organizationId: ORGANIZATION }
    expect(said(calls)).toEqual([
      { operation: 'organizationLevel', input: within },
      { operation: 'setOrganizationLevel', input: { ...within, level: 'off', ...RECEIPT } },
    ])
  })

  test('T-ITL-API-58 whoever is not its owner is refused, reading it and setting it', async () => {
    const refused = intelligence([], {
      organizationLevel: failing(databaseError('42501')),
      setOrganizationLevel: failing(databaseError('42501')),
    })
    const read = await ask(refused, 'GET', `${GYM}/maximum-level`)
    expect([read.status, await code(read)]).toEqual([403, 'forbidden'])
    expect(read.headers.get('cache-control')).toBe('no-store')
    const set = await ask(refused, 'PUT', `${GYM}/maximum-level`, { level: 'off' })
    expect([set.status, await code(set)]).toEqual([403, 'forbidden'])
    const replayed = await ask(
      intelligence([], { setOrganizationLevel: async () => ({ value: 'off', replayed: true }) }),
      'PUT',
      `${GYM}/maximum-level`,
      { level: 'off' },
    )
    expect(replayed.headers.get('idempotent-replay')).toBe('true')
  })
})

describe('a coach mutes a kind of signal about one client (OP-ITL-013)', () => {
  test('T-ITL-API-59 what he muted about her is listed, and a kind is muted and lifted with no body', async () => {
    const calls: Call[] = []
    const hashes: string[] = []
    const service = intelligence(calls, {
      setClientMute: async (input) => {
        calls.push({ operation: 'setClientMute', input: { ...input } })
        hashes.push(Buffer.from(input.requestHash).toString('hex'))
        return { value: input.muted ? [QUIET] : [], replayed: hashes.length === 2 }
      },
    })
    const listed = await ask(service, 'GET', MUTES)
    expect(listed.status).toBe(200)
    expect(listed.headers.get('cache-control')).toBe('private, no-store')
    const list = await listed.json()
    assertMatchesContract('IntelligenceMuteList', list)
    expect(list).toEqual({ data: [QUIET] })

    const muted = await ask(service, 'PUT', `${MUTES}/missed-sessions`, undefined, BODILESS)
    expect(muted.status).toBe(200)
    expect(muted.headers.get('cache-control')).toBe('no-store')
    expect(muted.headers.get('idempotent-replay')).toBeNull()
    const body = await muted.json()
    assertMatchesContract('IntelligenceMuteList', body)
    expect(body).toEqual({ data: [QUIET] })
    const again = await ask(service, 'PUT', `${MUTES}/missed-sessions`, undefined, BODILESS)
    expect(again.headers.get('idempotent-replay')).toBe('true')
    const lifted = await ask(service, 'DELETE', `${MUTES}/missed-sessions`, undefined, BODILESS)
    expect(await lifted.json()).toEqual({ data: [] })
    await ask(service, 'PUT', `${MUTES}/plan-ending`, undefined, BODILESS)
    const about = { personId: COACH, organizationId: ORGANIZATION, subjectPersonId: CLIENT }
    const mute = (signalKind: string, isMuted: boolean) => ({
      operation: 'setClientMute',
      input: { ...about, signalKind, muted: isMuted, ...RECEIPT },
    })
    expect(said(calls)).toEqual([
      { operation: 'clientMutes', input: about },
      mute('missed-sessions', true),
      mute('missed-sessions', true),
      mute('missed-sessions', false),
      mute('plan-ending', true),
    ])
    // Muting, lifting and another kind are three requests: one key never serves two.
    expect(hashes[0]).toBe(hashes[1])
    expect(new Set(hashes).size).toBe(3)

    // A kind there is not, a client the path does not name whole, or no command: nobody is asked.
    for (const method of ['PUT', 'DELETE']) {
      expect((await ask(service, method, `${MUTES}/gossip`, undefined, BODILESS)).status).toBe(400)
      expect((await ask(service, method, `${MUTES}/progress`, undefined, {})).status).toBe(400)
      const elsewhere = `/studio/v1/organizations/${ORGANIZATION}/clients/nope/intelligence/mutes/progress`
      expect((await ask(service, method, elsewhere, undefined, BODILESS)).status).toBe(400)
    }
    expect(calls).toHaveLength(5)
  })

  test('T-ITL-API-60 a client he does not attend is simply not there, to read or to mute', async () => {
    const absent = intelligence([], {
      clientMutes: failing(databaseError('P0002')),
      setClientMute: failing(databaseError('P0002')),
    })
    const answers = [
      await ask(absent, 'GET', MUTES),
      await ask(absent, 'PUT', `${MUTES}/progress`, undefined, BODILESS),
      await ask(absent, 'DELETE', `${MUTES}/progress`, undefined, BODILESS),
    ]
    for (const answer of answers) {
      expect([answer.status, await code(answer)]).toEqual([404, 'not-found'])
      expect(answer.headers.get('cache-control')).toBe('no-store')
    }
    const busy = await ask(
      intelligence([], { setClientMute: failing(databaseError('40001')) }),
      'PUT',
      `${MUTES}/progress`,
      undefined,
      BODILESS,
    )
    expect([busy.status, await code(busy), busy.headers.get('retry-after')]).toEqual([
      409,
      'idempotency-in-progress',
      '1',
    ])
  })
})

describe('a coach reads what he was told about one client, and marks it seen (OP-ITL-023, OP-ITL-013)', () => {
  test('T-ITL-API-66 the list carries the coach and a fresh request id, in the contract’s shape', async () => {
    const calls: Call[] = []
    const response = await ask(intelligence(calls), 'GET', NOTICES)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const body = await response.json()
    assertMatchesContract('IntelligenceNoticeList', body)
    expect(body).toEqual({ data: [TOLD, { ...TOLD, seen_at: SEEN_AT }] })
    // What she answered to her own notes has no place in what he reads.
    expect(() =>
      assertMatchesContract('IntelligenceNoticeList', { data: [{ ...TOLD, reaction: 'useful' }] }),
    ).toThrow('violates the contract')
    expect(calls).toHaveLength(1)
    const { requestId, ...input } = calls[0]?.input ?? {}
    expect(input).toEqual({
      personId: COACH,
      organizationId: ORGANIZATION,
      subjectPersonId: CLIENT,
    })
    expect(requestId).toMatch(UUID_V4)
  })

  test('T-ITL-API-67 nothing shared names the category it would take, to read and to mark', async () => {
    const closed = intelligence([], {
      clientNotices: async () => ({
        outcome: 'scope_required',
        requiredScope: { code: 'relationship_training', level: 'read' },
      }),
      acknowledgeClientNotice: failing(databaseError('AF430', 'relationship_training:read')),
    })
    const answers = [
      await ask(closed, 'GET', NOTICES),
      await ask(closed, 'POST', `${NOTICES}/${NOTICE}/acknowledgement`, undefined, BODILESS),
    ]
    for (const answer of answers) {
      expect(answer.status).toBe(403)
      expect(answer.headers.get('cache-control')).toBe('no-store')
      const body = (await answer.json()) as Record<string, unknown>
      expect(String(body.type).split('/').at(-1)).toBe('scope-required')
      expect(body.required_scope).toEqual({ code: 'relationship_training', level: 'read' })
      expect(JSON.stringify(body)).not.toContain('faltó')
    }
  })

  test('T-ITL-API-68 seen is a command with no body that names the notice in the path', async () => {
    const calls: Call[] = []
    const hashes: string[] = []
    const OTHER = '019f1400-0000-7000-8000-000000000a12'
    const service = intelligence(calls, {
      acknowledgeClientNotice: async (input) => {
        calls.push({ operation: 'acknowledgeClientNotice', input: { ...input } })
        hashes.push(Buffer.from(input.requestHash).toString('hex'))
        return { value: { id: input.noticeId, seen_at: SEEN_AT }, replayed: hashes.length === 2 }
      },
    })
    const mark = (notice: string, headers: Record<string, string> = BODILESS) =>
      ask(service, 'POST', `${NOTICES}/${notice}/acknowledgement`, undefined, headers)
    const seen = await mark(NOTICE)
    expect(seen.status).toBe(200)
    expect(seen.headers.get('cache-control')).toBe('no-store')
    expect(seen.headers.get('idempotent-replay')).toBeNull()
    const body = await seen.json()
    assertMatchesContract('IntelligenceNoticeAcknowledgement', body)
    expect(body).toEqual({ id: NOTICE, seen_at: SEEN_AT })
    expect((await mark(NOTICE)).headers.get('idempotent-replay')).toBe('true')
    await mark(OTHER)
    const about = { personId: COACH, organizationId: ORGANIZATION, subjectPersonId: CLIENT }
    expect(said(calls)).toEqual([
      { operation: 'acknowledgeClientNotice', input: { ...about, noticeId: NOTICE, ...RECEIPT } },
      { operation: 'acknowledgeClientNotice', input: { ...about, noticeId: NOTICE, ...RECEIPT } },
      { operation: 'acknowledgeClientNotice', input: { ...about, noticeId: OTHER, ...RECEIPT } },
    ])
    // Another notice is another request: one key never marks two.
    expect(hashes[0]).toBe(hashes[1])
    expect(hashes[2]).not.toBe(hashes[0])

    // What is not an id, a client the path does not name whole, or no command: nobody is asked.
    expect((await mark('the-last-one')).status).toBe(400)
    expect((await mark(NOTICE, {})).status).toBe(400)
    const elsewhere = `/studio/v1/organizations/${ORGANIZATION}/clients/nope/intelligence/notices`
    expect((await ask(service, 'GET', elsewhere)).status).toBe(400)
    expect(
      (await ask(service, 'POST', `${elsewhere}/${NOTICE}/acknowledgement`, undefined, BODILESS))
        .status,
    ).toBe(400)
    expect(calls).toHaveLength(3)
  })

  test('T-ITL-API-69 a client he does not attend, or a notice written to somebody else, is simply not there', async () => {
    const absent = intelligence([], {
      clientNotices: failing(databaseError('P0002')),
      acknowledgeClientNotice: failing(databaseError('P0002')),
    })
    const answers = [
      await ask(absent, 'GET', NOTICES),
      await ask(absent, 'POST', `${NOTICES}/${NOTICE}/acknowledgement`, undefined, BODILESS),
    ]
    for (const answer of answers) {
      expect([answer.status, await code(answer)]).toEqual([404, 'not-found'])
      expect(answer.headers.get('cache-control')).toBe('no-store')
    }
    const refusal = async (sqlState: string) => {
      const answer = await ask(
        intelligence([], { acknowledgeClientNotice: failing(databaseError(sqlState)) }),
        'POST',
        `${NOTICES}/${NOTICE}/acknowledgement`,
        undefined,
        BODILESS,
      )
      return [answer.status, await code(answer), answer.headers.get('retry-after')].join(' ')
    }
    expect(await refusal('23505')).toBe('409 conflict ')
    expect(await refusal('40001')).toBe('409 idempotency-in-progress 1')
    expect(await refusal('42501')).toBe('403 forbidden ')
    expect(await refusal('XX000')).toBe('503 upstream-unavailable ')
  })
})

describe('a coach reads whether the assistant watches one client (OP-ITL-025)', () => {
  test('T-ITL-API-78 the answer is one word, asked as the coach with a fresh request id', async () => {
    const calls: Call[] = []
    const response = await ask(intelligence(calls), 'GET', STATE)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const body = await response.json()
    assertMatchesContract('IntelligenceClientState', body)
    expect(body).toEqual({ state: 'no_consent' })
    // Neither when she decided nor whether she ever agreed has a place in what he reads.
    for (const more of [{ withdrawn_at: SEEN_AT }, { accepted_version: '2026-12-23' }]) {
      expect(() =>
        assertMatchesContract('IntelligenceClientState', { state: 'no_consent', ...more }),
      ).toThrow('violates the contract')
    }
    expect(calls).toHaveLength(1)
    const { requestId, ...input } = calls[0]?.input ?? {}
    expect(input).toEqual({
      personId: COACH,
      organizationId: ORGANIZATION,
      subjectPersonId: CLIENT,
    })
    expect(requestId).toMatch(UUID_V4)
  })

  test('T-ITL-API-79 nothing shared names the category, a client he does not attend is not there, and neither says why', async () => {
    const closed = await ask(
      intelligence([], {
        clientState: async () => ({
          outcome: 'scope_required',
          requiredScope: { code: 'relationship_training', level: 'read' },
        }),
      }),
      'GET',
      STATE,
    )
    expect(closed.status).toBe(403)
    expect(closed.headers.get('cache-control')).toBe('no-store')
    const refused = (await closed.json()) as Record<string, unknown>
    expect(String(refused.type).split('/').at(-1)).toBe('scope-required')
    expect(refused.required_scope).toEqual({ code: 'relationship_training', level: 'read' })
    expect(refused).not.toHaveProperty('state')

    const absent = await ask(
      intelligence([], { clientState: failing(databaseError('P0002')) }),
      'GET',
      STATE,
    )
    expect([absent.status, await code(absent)]).toEqual([404, 'not-found'])
    expect(absent.headers.get('cache-control')).toBe('no-store')

    // A client the path does not name whole: nobody is asked.
    const calls: Call[] = []
    const elsewhere = `/studio/v1/organizations/${ORGANIZATION}/clients/nope/intelligence/state`
    expect((await ask(intelligence(calls), 'GET', elsewhere)).status).toBe(400)
    expect(calls).toHaveLength(0)
  })
})

describe('a coach reads what was advised during one session (OP-ITL-032)', () => {
  test('T-ITL-API-94 it is read as the coach of the session, about the client and the session of the path', async () => {
    const calls: Call[] = []
    const response = await app(intelligence(calls)).request(SESSION_TIPS, { headers: HEADERS })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const body = await response.json()
    assertMatchesContract('ClientSessionTipList', body)
    expect(body).toEqual({ data: [ADVISED] })
    expect(calls).toEqual([
      {
        operation: 'clientSessionTips',
        input: {
          personId: COACH,
          organizationId: ORGANIZATION,
          subjectPersonId: CLIENT,
          executionId: EXECUTION,
          requestId: expect.any(String),
        },
      },
    ])
  })

  test('T-ITL-API-95 what she does not share names the category, and any other session is not there', async () => {
    const closed = intelligence([], {
      clientSessionTips: async () => ({
        outcome: 'scope_required',
        requiredScope: { code: 'relationship_training', level: 'read' },
      }),
    })
    const refused = await app(closed).request(SESSION_TIPS, { headers: HEADERS })
    expect([refused.status, await code(refused)]).toEqual([403, 'scope-required'])
    const missing = intelligence([], { clientSessionTips: failing(databaseError('P0002')) })
    const gone = await app(missing).request(SESSION_TIPS, { headers: HEADERS })
    expect([gone.status, await code(gone)]).toEqual([404, 'not-found'])
    const wrong = await app(intelligence([])).request(SESSION_TIPS.replace(EXECUTION, 'nope'), {
      headers: HEADERS,
    })
    expect(wrong.status).toBe(400)
  })
})
