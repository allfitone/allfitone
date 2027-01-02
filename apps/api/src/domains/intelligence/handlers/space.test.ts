import { describe, expect, test } from 'bun:test'
import { allfitV1ContractManifest, allfitV1ContractSchemas } from '@allfitone/contracts'
import Ajv2020 from 'ajv/dist/2020'
import addFormats from 'ajv-formats'
import { Hono } from 'hono'

import { SpaceActorError, type SpaceActorResolver } from '../../identity/index.js'
import type { SpaceIntelligenceService } from '../application/index.js'
import {
  ConsentRequired,
  ConsentTextNotInForce,
  MealCeilingReached,
  MealSuggestionDisposed,
  MealSuggestionUnavailable,
  RoutineHasUnpublishedChanges,
  SummaryCeilingReached,
  SummaryDisposed,
  SummaryUnavailable,
  type IntelligenceConsent,
  type IntelligenceMemory,
  type IntelligenceMute,
  type IntelligenceNote,
  type IntelligenceProfessionalChange,
  type IntelligenceProposal,
  type IntelligenceProposalState,
  type MealSuggestion,
  type SessionTip,
  type SessionTipContext,
  type SuggestedMeal,
  type WeeklySummary,
} from '../domain/index.js'
import { spaceIntelligenceRoutes } from './space.js'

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

const PERSON = '019f1400-0000-7000-8000-000000000001'
const KEY = 'f7111111-1111-4111-8111-111111111401'
const COMMAND = '019f1400-0000-7000-8000-000000000401'

const nothing: IntelligenceConsent = {
  current_version: '2026-12-01',
  accepted_version: null,
  accepted_at: null,
  withdrawn_at: null,
}
const held: IntelligenceConsent = {
  ...nothing,
  accepted_version: '2026-12-01',
  accepted_at: '2026-12-01T12:00:00Z',
}

const WEEK = '2026-11-09'
const summary: WeeklySummary = {
  week_starts_on: WEEK,
  overview: 'Entrenaste una vez esta semana.',
  training: 'El martes hiciste Sentadilla.',
  nutrition: null,
  changes: null,
  sources: ['training'],
  model: 'bedrock/us.anthropic.claude-test',
  generated_at: '2026-11-16T15:00:00+00:00',
}
const asking = { week_starts_on: WEEK, timezone: 'America/Bogota', language: 'es' }

const PROPOSAL = '019f1400-0000-7000-8000-000000000901'
const waiting: IntelligenceProposal = {
  id: PROPOSAL,
  status: 'pending',
  created_at: '2026-12-20T10:00:00.123456+00:00',
  expires_at: '2027-01-03T10:00:00.123456+00:00',
  settled_at: null,
  reason: null,
  signal_kind: 'stalled-progress',
  change: 'routine',
  movement: { id: '019f1400-0000-7000-8000-000000000301', name: null },
  language: 'es',
  message: 'Llevas {q1} sin subir la carga en {m1}.',
  for_person: null,
  figures: { q1: { kind: 'count', value: 3, of: 'weeks' } },
  changes: [{ kind: 'target_reps', from: 8, to: 10, unit: null, confirmed: null }],
  outcome: null,
  sessions: [
    {
      id: '019f1400-0000-7000-8000-000000000701',
      trained_on: '2026-12-18',
      sets: 3,
      best_load_kg: null,
      best_reps: 8,
    },
  ],
}
// What her professional confirmed as it was written, measured three weeks later.
const explained: IntelligenceProfessionalChange = {
  id: '019f1400-0000-7000-8000-000000000911',
  confirmed_at: '2026-12-01T15:00:00.654321+00:00',
  relationship_id: '019f1400-0000-7000-8000-000000000201',
  signal_kind: 'stalled-progress',
  change: 'prescription',
  movement: { id: '019f1400-0000-7000-8000-000000000301', name: 'Press de banca' },
  assignment_id: '019f1400-0000-7000-8000-000000000801',
  changes: [
    {
      kind: 'target_load',
      planned_step_id: '019f1400-0000-7000-8000-000000000811',
      from: 80,
      to: 75,
      unit: 'kg',
    },
  ],
  explanation: {
    language: 'es',
    message: 'Llevas {q1} en la misma carga. Bajamos para volver a subir.',
    figures: { q1: { kind: 'count', value: 3, of: 'weeks' } },
  },
  observation: null,
  outcome: {
    result: 'improved',
    measured_at: '2026-12-22T15:00:00.123456+00:00',
    before: { e1rm_kg: 98.67, load_kg: 80, reps: 7, trained_on: '2026-11-28' },
    after: { e1rm_kg: 104, load_kg: 80, reps: 9, trained_on: '2026-12-15' },
  },
}
// An observation he confirmed with his own words: no change, no text of the assistant.
const observed: IntelligenceProfessionalChange = {
  ...explained,
  id: '019f1400-0000-7000-8000-000000000912',
  signal_kind: 'missed-sessions',
  change: 'observation',
  movement: null,
  assignment_id: null,
  changes: [],
  explanation: null,
  observation: {
    id: '019f1400-0000-7000-8000-000000000921',
    execution_id: '019f1400-0000-7000-8000-000000000701',
    content: 'Te vi faltar dos veces: hablemos el lunes.',
    written_at: '2026-12-01T15:00:00.654321+00:00',
  },
  outcome: null,
}
const declined: IntelligenceProposalState = {
  id: PROPOSAL,
  status: 'dismissed',
  created_at: waiting.created_at,
  expires_at: waiting.expires_at,
  settled_at: '2026-12-24T15:00:00.654321+00:00',
  reason: 'not_now',
}

const applied: IntelligenceProposalState = {
  ...declined,
  status: 'confirmed',
  reason: null,
}

const quiet: IntelligenceMute = {
  signal_kind: 'missed-sessions',
  muted_at: '2026-12-24T15:00:00.654321+00:00',
}

const NOTE = '019f1400-0000-7000-8000-000000000a01'
const note: IntelligenceNote = {
  id: NOTE,
  signal_kind: 'progress',
  movement: { id: '019f1400-0000-7000-8000-000000000301', name: 'Sentadilla' },
  language: 'es',
  message: 'Subiste {q1} en {m1} este mes.',
  figures: { q1: { kind: 'load', value: 5, unit: 'kg' } },
  created_at: '2026-12-23T18:00:00.123456+00:00',
  reaction: null,
}
const memory: IntelligenceMemory = {
  declared: [
    {
      attribute_code: 'primary_training_goal',
      value: 'strength',
      declared_at: '2026-11-01T12:00:00+00:00',
    },
  ],
  limitations: [
    {
      id: '019f1400-0000-7000-8000-000000000b01',
      type: 'pain',
      area: 'knee',
      since: '2026-12-01T12:00:00+00:00',
    },
  ],
  mutes: [quiet],
  notes: [{ ...note, reaction: 'not_useful' }],
  proposals: [waiting],
}

const SUGGESTION = '019f1400-0000-7000-8000-000000000c01'
const EGGS = '019f1400-0000-7000-8000-000000000c11'
const TUNA = '019f1400-0000-7000-8000-000000000c12'
const suggestion: MealSuggestion = {
  id: SUGGESTION,
  meal_type: 'dinner',
  title: 'Huevos con atún',
  items: [
    {
      position: 1,
      name: 'Huevo entero',
      food_id: EGGS,
      product_id: null,
      grams: 150,
      energy_kcal: 214.5,
      protein_g: 18.9,
    },
    {
      position: 2,
      name: 'Atún en agua',
      food_id: null,
      product_id: TUNA,
      grams: 120,
      energy_kcal: 139.2,
      protein_g: 30.6,
    },
  ],
  totals: { energy_kcal: 353.7, protein_g: 49.5, carbohydrates_g: 1.1, fat_g: null },
  aim: 'protein' as const,
  protein_left_g: 78,
  added_at: null,
  model: 'bedrock/us.anthropic.claude-test',
  generated_at: '2026-12-26T23:10:00.123456+00:00',
}
const MEAL = '019f1400-0000-7000-8000-000000000401'
const added: SuggestedMeal = {
  id: MEAL,
  occurred_at: '2026-12-26T23:11:00.000Z',
  local_date: '2026-12-26',
  timezone: 'America/Bogota',
  meal_type: 'dinner',
  note: null,
  revision_number: 1,
  items: [
    {
      position: 1,
      name: 'Huevo entero',
      quantity: 150,
      quantity_unit: 'g',
      nutrients: [{ nutrient_code: 'energy', value: 214.5, unit: 'kcal' }],
    },
  ],
  photo: null,
  applied_scopes: [],
}

const EXECUTION = '019f1400-0000-7000-8000-000000000701'
const MOVEMENT = '019f1400-0000-7000-8000-000000000301'
const advising: SessionTipContext = {
  enabled: true,
  managed: true,
  hold_everything: false,
  held_muscles: ['shoulders', 'whole_body'],
  movements: [
    {
      movement_id: MOVEMENT,
      last_trained_at: '2026-12-20T15:00:00.654321+00:00',
      last_sets: [{ load_value: 60, load_unit_code: 'kg', reps: 8 }],
      best_sets: [{ load_kg: 60, reps: 9 }],
    },
  ],
}
const lowered: SessionTip = {
  movement_id: MOVEMENT,
  kind: 'lower',
  after_set: 2,
  load_value: 60,
  suggested_load_value: 55,
  load_unit_code: 'kg',
  target_reps: 8,
  achieved_reps: 6,
  answer: 'used',
}

function harness(overrides: Partial<SpaceIntelligenceService> = {}, actorFails = false): Hono {
  const service: SpaceIntelligenceService = {
    readConsent: async () => nothing,
    giveConsent: async () => held,
    withdrawConsent: async () => ({ ...nothing, withdrawn_at: '2026-12-02T12:00:00Z' }),
    requestWeeklySummary: async () => ({ outcome: 'summarized', summary }),
    listWeeklySummaries: async () => ({ data: [summary], nextBefore: null }),
    deleteWeeklySummary: async () => undefined,
    requestMealSuggestion: async () => ({ outcome: 'suggested', suggestion }),
    addSuggestedMeal: async () => added,
    listMyProposals: async () => [waiting],
    listMyConfirmedChanges: async () => [explained, observed],
    dismissMyProposal: async () => ({ state: declined, replayed: false }),
    confirmMyProposal: async () => ({ state: applied, replayed: false }),
    readMyLevel: async () => 'proposes',
    setMyLevel: async ({ level }) => ({ value: level, replayed: false }),
    listMyMutes: async () => [quiet],
    setMyMute: async () => ({ value: [quiet], replayed: false }),
    listMyNotes: async () => ({ data: [note], nextBefore: null }),
    deleteMyNote: async () => ({ replayed: false }),
    reactToMyNote: async ({ noteId, reaction }) => ({
      value: { id: noteId, reaction, reacted_at: '2026-12-24T15:00:00.654321+00:00', muted: false },
      replayed: false,
    }),
    readMyMemory: async () => memory,
    forgetMyProposal: async () => ({ replayed: false }),
    readSessionTips: async () => advising,
    keepSessionTips: async () => ({ replayed: false }),
    ...overrides,
  }
  const actors: SpaceActorResolver = {
    actorFor: async () => ({ accountId: 'account', personId: PERSON }),
    personFor: async () => {
      if (actorFails) throw new SpaceActorError('registration-incomplete')
      return PERSON
    },
  }
  const app = new Hono()
  app.route(
    '/space/v1',
    spaceIntelligenceRoutes(
      service,
      async () => ({
        subject: 'sub',
        sessionId: 'sid',
        surface: 'space' as const,
        authenticatedAt: null,
      }),
      actors,
    ),
  )
  return app
}

const authorized = { authorization: 'Bearer token' }
const commanded = { ...authorized, 'idempotency-key': KEY, 'command-id': COMMAND }
const json = { ...commanded, 'content-type': 'application/json' }

const send = (
  app: Hono,
  method: string,
  path: string,
  headers: Record<string, string>,
  body?: unknown,
) =>
  app.request(`/space/v1/intelligence${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

const code = async (response: Response) =>
  ((await response.json()) as { type: string }).type.split('/').at(-1)

describe('the Space intelligence surface honours the contract', () => {
  test('T-ITL-API-01 declares the consent, the summary, the proposal, the setting and the note operations, each once', () => {
    const declared = allfitV1ContractManifest.operations
      .filter((operation) => operation.path.startsWith('/space/v1/intelligence'))
      .map((operation) => `${operation.allfitOperation} ${operation.method} ${operation.path}`)
    expect(declared.sort()).toEqual([
      'OP-ITL-001 PUT /space/v1/intelligence/consent',
      'OP-ITL-002 POST /space/v1/intelligence/consent/withdrawal',
      'OP-ITL-003 GET /space/v1/intelligence/consent',
      'OP-ITL-004 POST /space/v1/intelligence/weekly-summaries',
      'OP-ITL-005 GET /space/v1/intelligence/weekly-summaries',
      'OP-ITL-006 DELETE /space/v1/intelligence/weekly-summaries/{weekStartsOn}',
      'OP-ITL-010 POST /space/v1/intelligence/proposals/{proposalId}/confirmation',
      'OP-ITL-011 GET /space/v1/intelligence/proposals',
      'OP-ITL-012 POST /space/v1/intelligence/proposals/{proposalId}/dismissal',
      'OP-ITL-016 DELETE /space/v1/intelligence/notes/{noteId}',
      'OP-ITL-016 GET /space/v1/intelligence/notes',
      'OP-ITL-017 PUT /space/v1/intelligence/notes/{noteId}/reaction',
      'OP-ITL-018 DELETE /space/v1/intelligence/mutes/{signalKind}',
      'OP-ITL-018 GET /space/v1/intelligence/mutes',
      'OP-ITL-018 PUT /space/v1/intelligence/mutes/{signalKind}',
      'OP-ITL-019 DELETE /space/v1/intelligence/proposals/{proposalId}',
      'OP-ITL-019 GET /space/v1/intelligence/memory',
      'OP-ITL-020 GET /space/v1/intelligence/level',
      'OP-ITL-020 PUT /space/v1/intelligence/level',
      'OP-ITL-024 GET /space/v1/intelligence/changes',
      'OP-ITL-028 POST /space/v1/intelligence/meal-suggestions',
      'OP-ITL-029 POST /space/v1/intelligence/meal-suggestions/{suggestionId}/meal',
      'OP-ITL-030 GET /space/v1/intelligence/session-tips/{executionId}',
      'OP-ITL-031 PUT /space/v1/intelligence/session-tips/{executionId}',
    ])
  })

  test('T-ITL-API-02 nothing answers without a token, and nothing is cached', async () => {
    for (const [method, path] of [
      ['GET', '/consent'],
      ['PUT', '/consent'],
      ['POST', '/consent/withdrawal'],
      ['GET', '/weekly-summaries'],
      ['POST', '/weekly-summaries'],
      ['DELETE', `/weekly-summaries/${WEEK}`],
      ['POST', '/meal-suggestions'],
      ['POST', `/meal-suggestions/${SUGGESTION}/meal`],
      ['GET', '/proposals'],
      ['GET', '/changes'],
      ['POST', `/proposals/${PROPOSAL}/dismissal`],
      ['POST', `/proposals/${PROPOSAL}/confirmation`],
      ['GET', '/level'],
      ['PUT', '/level'],
      ['GET', '/mutes'],
      ['PUT', '/mutes/progress'],
      ['DELETE', '/mutes/progress'],
      ['GET', '/notes'],
      ['DELETE', `/notes/${NOTE}`],
      ['PUT', `/notes/${NOTE}/reaction`],
      ['GET', '/memory'],
      ['DELETE', `/proposals/${PROPOSAL}`],
      ['GET', `/session-tips/${EXECUTION}`],
      ['PUT', `/session-tips/${EXECUTION}`],
    ] as const) {
      const response = await send(harness(), method, path, {})
      expect(response.status).toBe(401)
      expect(response.headers.get('cache-control')).toContain('no-store')
    }
  })

  test('T-ITL-API-03 the consent is read as the person the token resolves to', async () => {
    let asked: unknown
    const app = harness({
      readConsent: async (input) => {
        asked = input
        return held
      },
    })
    const response = await send(app, 'GET', '/consent', { ...authorized, 'x-request-id': 'r-1' })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(await response.json()).toEqual(held)
    expect(asked).toEqual({ personId: PERSON, requestId: 'r-1' })
  })

  test('T-ITL-API-04 giving is a JSON command that names one version and nothing else', async () => {
    const body = { version: '2026-12-01' }
    expect((await send(harness(), 'PUT', '/consent', authorized, body)).status).toBe(415)
    expect(
      (
        await send(
          harness(),
          'PUT',
          '/consent',
          { ...authorized, 'content-type': 'application/json' },
          body,
        )
      ).status,
    ).toBe(400)
    expect((await send(harness(), 'PUT', '/consent', json, { version: 'la-de-hoy' })).status).toBe(
      400,
    )
    expect(
      (await send(harness(), 'PUT', '/consent', json, { ...body, person_id: PERSON })).status,
    ).toBe(400)

    let given: unknown
    const app = harness({
      giveConsent: async (input) => {
        given = input
        return held
      },
    })
    const response = await send(app, 'PUT', '/consent', json, body)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual(held)
    expect(given).toMatchObject({
      personId: PERSON,
      version: '2026-12-01',
      idempotencyKey: KEY,
      commandId: COMMAND,
    })
  })

  test('T-ITL-API-05 a text that is not the one in force is 422, and says so', async () => {
    const response = await send(
      harness({ giveConsent: async () => Promise.reject(new ConsentTextNotInForce()) }),
      'PUT',
      '/consent',
      json,
      { version: '2026-10-04' },
    )
    expect(response.status).toBe(422)
    expect(await code(response)).toBe('validation-failed')
  })

  test('T-ITL-API-06 withdrawing is a command without a body, hashed from where it was sent', async () => {
    expect((await send(harness(), 'POST', '/consent/withdrawal', authorized)).status).toBe(400)

    const hashes: string[] = []
    const app = harness({
      withdrawConsent: async (input) => {
        hashes.push(Buffer.from(input.requestHash).toString('hex'))
        return { ...nothing, withdrawn_at: '2026-12-02T12:00:00Z' }
      },
      giveConsent: async (input) => {
        hashes.push(Buffer.from(input.requestHash).toString('hex'))
        return held
      },
    })
    const response = await send(app, 'POST', '/consent/withdrawal', commanded)
    expect(response.status).toBe(200)
    expect(((await response.json()) as IntelligenceConsent).withdrawn_at).toBe(
      '2026-12-02T12:00:00Z',
    )

    // The same headers on the other command hash differently: the path is in the hash.
    await send(app, 'PUT', '/consent', json, { version: '2026-12-01' })
    expect(hashes).toHaveLength(2)
    expect(hashes[0]).not.toBe(hashes[1])
  })

  test('T-ITL-API-07 the database’s refusals keep their meaning, and an unknown failure says nothing', async () => {
    const refusing = (sqlState: string) =>
      harness({
        giveConsent: async () => Promise.reject(Object.assign(new Error('x'), { code: sqlState })),
      })
    const give = (app: Hono) => send(app, 'PUT', '/consent', json, { version: '2026-12-01' })

    expect((await give(refusing('42501'))).status).toBe(403)
    expect((await give(refusing('22023'))).status).toBe(422)
    expect((await give(refusing('23505'))).status).toBe(409)
    const busy = await give(refusing('40001'))
    expect(busy.status).toBe(409)
    expect(busy.headers.get('retry-after')).toBe('1')

    const unknown = await give(
      harness({
        giveConsent: async () => Promise.reject(new Error('relation "x" does not exist')),
      }),
    )
    expect(unknown.status).toBe(503)
    expect(JSON.stringify(await unknown.json())).not.toContain('relation')
  })

  test('T-ITL-API-08 an account without a person decides nothing', async () => {
    const response = await send(harness({}, true), 'GET', '/consent', authorized)
    expect(response.status).toBe(403)
    expect(await code(response)).toBe('registration-incomplete')
  })
})

describe('the weekly summary on the Space surface (HU-SP-126, HU-SP-127)', () => {
  const ask = (app: Hono, body: unknown = asking, headers: Record<string, string> = json) =>
    send(app, 'POST', '/weekly-summaries', headers, body)
  const refusing = (cause: unknown) =>
    harness({ requestWeeklySummary: async () => Promise.reject(cause) })

  test('T-ITL-API-09 asking is a JSON command that names a week, a zone and a language, and nothing else', async () => {
    expect((await ask(harness(), asking, authorized)).status).toBe(415)
    expect(
      (await ask(harness(), asking, { ...authorized, 'content-type': 'application/json' })).status,
    ).toBe(400)
    for (const body of [
      { ...asking, week_starts_on: '2026-02-30' },
      { ...asking, week_starts_on: 20261109 },
      { ...asking, timezone: 'Bogota' },
      { ...asking, timezone: `America/${'a'.repeat(100)}` },
      { ...asking, language: 'fr' },
      { ...asking, person_id: PERSON },
      { week_starts_on: WEEK, timezone: 'America/Bogota' },
      [asking],
    ]) {
      expect((await ask(harness(), body)).status).toBe(400)
    }

    let asked: unknown
    const app = harness({
      requestWeeklySummary: async (input) => {
        asked = input
        return { outcome: 'summarized', summary }
      },
    })
    const response = await ask(app)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ outcome: 'summarized', summary })
    expect(asked).toMatchObject({
      personId: PERSON,
      weekStartsOn: WEEK,
      timezone: 'America/Bogota',
      language: 'es',
      idempotencyKey: KEY,
      commandId: COMMAND,
    })
  })

  test('T-ITL-API-10 a week with nothing logged is an answer, not a failure', async () => {
    const response = await ask(
      harness({
        requestWeeklySummary: async () => ({ outcome: 'nothing-logged', summary: null }),
      }),
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ outcome: 'nothing-logged', summary: null })
  })

  test('T-ITL-API-11 without Pro it names the function, and without the consent it asks for it', async () => {
    const free = await ask(
      refusing(Object.assign(new Error('x'), { code: 'AF402', detail: 'weekly_summary' })),
    )
    expect(free.status).toBe(403)
    expect(await free.json()).toMatchObject({
      type: 'https://errors.allfit.invalid/plan-limit-reached',
      feature: 'weekly_summary',
    })

    const unconsented = await ask(refusing(new ConsentRequired()))
    expect(unconsented.status).toBe(403)
    expect(await code(unconsented)).toBe('consent-required')
  })

  test('T-ITL-API-12 over the ceiling is 429 and says when it renews', async () => {
    const response = await ask(refusing(new SummaryCeilingReached('2026-11-23T05:00:00+00:00')))
    expect(response.status).toBe(429)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toMatchObject({
      type: 'https://errors.allfit.invalid/rate-limited',
      renews_at: '2026-11-23T05:00:00+00:00',
    })
  })

  test('T-ITL-API-13 a summary that cannot be given is 503, and never says what the model wrote or why', async () => {
    for (const reason of ['closed', 'run-closed', 'unknown-number', 'medical']) {
      const response = await ask(refusing(new SummaryUnavailable(reason)))
      expect(response.status).toBe(503)
      const body = (await response.json()) as Record<string, unknown>
      expect(body.type).toBe('https://errors.allfit.invalid/upstream-unavailable')
      expect(body.detail).toBeUndefined()
      expect(JSON.stringify(body)).not.toContain(reason)
    }
  })

  test('T-ITL-API-14 sent again it waits while the model is asked, and says so when its summary was deleted', async () => {
    const busy = await ask(refusing(Object.assign(new Error('x'), { code: '40001' })))
    expect(busy.status).toBe(409)
    expect(await code(busy)).toBe('idempotency-in-progress')
    expect(busy.headers.get('retry-after')).toBe('1')

    const gone = await ask(refusing(new SummaryDisposed()))
    expect(gone.status).toBe(410)
    expect(await code(gone)).toBe('command-effect-disposed')

    // A week she may not ask about, a zone PostgreSQL does not know, a key used for another request.
    expect((await ask(refusing(Object.assign(new Error('x'), { code: '22023' })))).status).toBe(422)
    expect((await ask(refusing(Object.assign(new Error('x'), { code: '23505' })))).status).toBe(409)
    expect((await ask(harness({}, true))).status).toBe(403)
  })

  test('T-ITL-API-15 her summaries are listed in pages, with a cursor the device cannot read', async () => {
    const pages: unknown[] = []
    const app = harness({
      listWeeklySummaries: async (input) => {
        pages.push(input)
        return input.before === null
          ? { data: [summary], nextBefore: WEEK }
          : { data: [], nextBefore: null }
      },
    })
    const list = (query = '') =>
      send(app, 'GET', `/weekly-summaries${query}`, { ...authorized, 'x-request-id': 'r-2' })

    const first = await list()
    expect(first.status).toBe(200)
    expect(first.headers.get('cache-control')).toBe('private, no-store')
    const page = (await first.json()) as {
      data: WeeklySummary[]
      page: { next_cursor: string; has_more: boolean }
    }
    expect(page.data).toEqual([summary])
    expect(page.page.has_more).toBe(true)
    expect(page.page.next_cursor.length).toBeGreaterThanOrEqual(16)
    expect(page.page.next_cursor).not.toContain(WEEK)

    const last = await list(`?limit=5&cursor=${page.page.next_cursor}`)
    expect(await last.json()).toEqual({ data: [], page: { next_cursor: null, has_more: false } })
    expect(pages).toEqual([
      { personId: PERSON, before: null, limit: 20, requestId: 'r-2' },
      { personId: PERSON, before: WEEK, limit: 5, requestId: 'r-2' },
    ])

    for (const query of [
      '?limit=0',
      '?limit=51',
      '?limit=ten',
      '?cursor=2026-11-09',
      `?cursor=${Buffer.from('{"before":"ayer"}').toString('base64url')}`,
      `?cursor=${Buffer.from(`{"before":"${WEEK}","person_id":"x"}`).toString('base64url')}`,
      '?person_id=someone',
    ]) {
      expect((await list(query)).status).toBe(400)
    }
    expect(pages).toHaveLength(2)
  })

  test('T-ITL-API-16 deleting is a command without a body, for the week the path names', async () => {
    const remove = (app: Hono, week: string, headers: Record<string, string> = commanded) =>
      send(app, 'DELETE', `/weekly-summaries/${week}`, headers)

    expect((await remove(harness(), WEEK, authorized)).status).toBe(400)
    expect((await remove(harness(), 'last-week')).status).toBe(400)
    expect((await remove(harness(), '2026-13-01')).status).toBe(400)

    const removed: unknown[] = []
    const hashes: string[] = []
    const app = harness({
      deleteWeeklySummary: async (input) => {
        removed.push({ personId: input.personId, weekStartsOn: input.weekStartsOn })
        hashes.push(Buffer.from(input.requestHash).toString('hex'))
      },
    })
    const response = await remove(app, WEEK)
    expect(response.status).toBe(204)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.text()).toBe('')
    expect(removed).toEqual([{ personId: PERSON, weekStartsOn: WEEK }])

    // The same headers for another week are another command: the path is in the hash.
    await remove(app, '2026-11-02')
    expect(hashes[0]).not.toBe(hashes[1])

    const missing = await remove(
      harness({
        deleteWeeklySummary: async () =>
          Promise.reject(Object.assign(new Error('x'), { code: 'P0002' })),
      }),
      WEEK,
    )
    expect(missing.status).toBe(404)
  })
})

describe('the proposals over her own routine on the Space surface (HU-SP-130)', () => {
  test('T-ITL-API-17 her proposals are read as the person the token resolves to, in the contract’s shape', async () => {
    const asked: unknown[] = []
    const app = harness({
      listMyProposals: async (input) => {
        asked.push(input)
        return [waiting]
      },
    })
    const response = await send(app, 'GET', '/proposals', authorized)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const body = await response.json()
    assertMatchesContract('IntelligenceProposalList', body)
    expect(body).toEqual({ data: [waiting] })
    expect(asked).toEqual([{ personId: PERSON }])

    // Nothing in the request can name whose proposals these are.
    expect((await send(app, 'GET', `/proposals?person_id=${PERSON}`, authorized)).status).toBe(400)
    expect(asked).toHaveLength(1)
    const empty = await send(
      harness({ listMyProposals: async () => [] }),
      'GET',
      '/proposals',
      authorized,
    )
    expect(await empty.json()).toEqual({ data: [] })
  })

  test('T-ITL-API-74 what her professional confirmed is read as the person the token resolves to, in the contract’s shape', async () => {
    const asked: unknown[] = []
    const app = harness({
      listMyConfirmedChanges: async (input) => {
        asked.push(input)
        return [explained, observed]
      },
    })
    const response = await send(app, 'GET', '/changes', authorized)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const body = await response.json()
    assertMatchesContract('IntelligenceProfessionalChangeList', body)
    expect(body).toEqual({ data: [explained, observed] })
    expect(asked).toEqual([{ personId: PERSON }])

    // Nothing in the request can name whose changes these are.
    expect((await send(app, 'GET', `/changes?person_id=${PERSON}`, authorized)).status).toBe(400)
    expect(asked).toHaveLength(1)
    const none = harness({ listMyConfirmedChanges: async () => [] })
    expect(await (await send(none, 'GET', '/changes', authorized)).json()).toEqual({ data: [] })

    // One he adjusted comes without a text, and an unknown outcome without figures.
    const adjusted: IntelligenceProfessionalChange = {
      ...explained,
      explanation: null,
      outcome: {
        result: 'unknown',
        measured_at: explained.confirmed_at,
        before: null,
        after: null,
      },
    }
    const bare = harness({ listMyConfirmedChanges: async () => [adjusted] })
    assertMatchesContract(
      'IntelligenceProfessionalChangeList',
      await (await send(bare, 'GET', '/changes', authorized)).json(),
    )
  })

  test('T-ITL-API-75 the card of her own proposal says how it went, in the contract’s shape', async () => {
    const applied: IntelligenceProposal = {
      ...waiting,
      status: 'confirmed',
      settled_at: '2026-12-21T10:00:00.123456+00:00',
      changes: [{ kind: 'target_reps', from: 8, to: 10, unit: null, confirmed: 10 }],
      outcome: {
        result: 'flat',
        measured_at: '2027-01-11T10:00:00.123456+00:00',
        before: { e1rm_kg: 76, load_kg: 60, reps: 8, trained_on: '2026-12-18' },
        after: { e1rm_kg: 76, load_kg: 60, reps: 8, trained_on: '2027-01-05' },
      },
    }
    const app = harness({ listMyProposals: async () => [applied] })
    const body = await (await send(app, 'GET', '/proposals', authorized)).json()
    assertMatchesContract('IntelligenceProposalList', body)
    expect(body).toEqual({ data: [applied] })
  })

  test('T-ITL-API-18 saying no is a JSON command that names one reason of the list', async () => {
    const decline = (
      app: Hono,
      body: unknown,
      headers: Record<string, string> = json,
      proposal = PROPOSAL,
    ) => send(app, 'POST', `/proposals/${proposal}/dismissal`, headers, body)

    expect((await decline(harness(), { reason: 'not_now' }, commanded)).status).toBe(415)
    expect(
      (
        await decline(
          harness(),
          { reason: 'not_now' },
          { ...authorized, 'content-type': 'application/json' },
        )
      ).status,
    ).toBe(400)
    for (const body of [
      {},
      { reason: 'expired' },
      { reason: 'not_now', note: 'x' },
      { reason: 7 },
    ]) {
      expect((await decline(harness(), body)).status).toBe(400)
    }
    expect((await decline(harness(), { reason: 'not_now' }, json, 'that-one')).status).toBe(400)

    const said: unknown[] = []
    const hashes: string[] = []
    const app = harness({
      dismissMyProposal: async ({ requestHash, ...input }) => {
        said.push(input)
        hashes.push(Buffer.from(requestHash).toString('hex'))
        return { state: declined, replayed: hashes.length > 1 }
      },
    })
    const response = await decline(app, { reason: 'not_now' })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('idempotent-replay')).toBeNull()
    const body = await response.json()
    assertMatchesContract('IntelligenceProposalState', body)
    expect(body).toEqual(declined)
    expect(said).toEqual([
      {
        personId: PERSON,
        proposalId: PROPOSAL,
        reason: 'not_now',
        idempotencyKey: KEY,
        commandId: COMMAND,
      },
    ])

    // A repeated command says so; another proposal or reason is another command.
    const again = await decline(app, { reason: 'not_now' })
    expect(again.headers.get('idempotent-replay')).toBe('true')
    await decline(app, { reason: 'not_now' }, json, '019f1400-0000-7000-8000-000000000902')
    await decline(app, { reason: 'disagree' })
    expect(new Set(hashes).size).toBe(3)
  })

  test('T-ITL-API-19 a proposal that is not hers is not there, and one that ended is a conflict', async () => {
    const refusal = async (sqlState: string) => {
      const response = await send(
        harness({
          dismissMyProposal: async () =>
            Promise.reject(Object.assign(new Error('x'), { code: sqlState })),
        }),
        'POST',
        `/proposals/${PROPOSAL}/dismissal`,
        json,
        { reason: 'not_now' },
      )
      return [response.status, await code(response)]
    }
    // Written for a professional, or somebody else's.
    expect(await refusal('P0002')).toEqual([404, 'not-found'])
    // It already ended, or waited more than its fourteen days.
    expect(await refusal('55000')).toEqual([409, 'conflict'])
    expect(await refusal('23505')).toEqual([409, 'conflict'])
    expect(await refusal('42501')).toEqual([403, 'forbidden'])
  })

  const apply = (
    app: Hono,
    body: unknown,
    headers: Record<string, string> = json,
    proposal = PROPOSAL,
  ) => send(app, 'POST', `/proposals/${proposal}/confirmation`, headers, body)

  test('T-ITL-API-42 applying is a JSON command that brings nothing, or her values for what it changes', async () => {
    expect((await apply(harness(), {}, commanded)).status).toBe(415)
    expect(
      (await apply(harness(), {}, { ...authorized, 'content-type': 'application/json' })).status,
    ).toBe(400)
    for (const body of [
      [],
      'yes',
      { changes: [] },
      { changes: 'target_load' },
      { changes: [{ kind: 'target_load' }] },
      { changes: [{ kind: 'target_load', value: 0 }] },
      { changes: [{ kind: 'target_load', value: '75' }] },
      { changes: [{ kind: 'target_sets', value: 2.5 }] },
      { changes: [{ kind: 'rounds', value: 3 }] },
      { changes: [{ kind: 'target_load', value: 75, unit: 'lb' }] },
      {
        changes: [
          { kind: 'target_reps', value: 8 },
          { kind: 'target_reps', value: 10 },
        ],
      },
      // Her words are for nobody: only a coach sends an observation.
      { observation: 'Hoy no.' },
      { changes: [{ kind: 'target_reps', value: 10 }], note: 'x' },
    ]) {
      expect((await apply(harness(), body)).status).toBe(400)
    }
    expect((await apply(harness(), {}, json, 'that-one')).status).toBe(400)

    const said: unknown[] = []
    const hashes: string[] = []
    const app = harness({
      confirmMyProposal: async ({ requestHash, ...input }) => {
        said.push(input)
        hashes.push(Buffer.from(requestHash).toString('hex'))
        return { state: applied, replayed: hashes.length === 2 }
      },
    })
    assertMatchesContract('IntelligenceRoutineConfirmation', {})
    const response = await apply(app, {})
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('idempotent-replay')).toBeNull()
    const body = await response.json()
    assertMatchesContract('IntelligenceProposalState', body)
    expect(body).toEqual(applied)
    expect((await apply(app, {})).headers.get('idempotent-replay')).toBe('true')

    const hers = {
      changes: [
        { kind: 'target_sets', value: 3 },
        { kind: 'target_load', value: 72.5 },
      ],
    }
    assertMatchesContract('IntelligenceRoutineConfirmation', hers)
    expect((await apply(app, hers)).status).toBe(200)
    const command = {
      personId: PERSON,
      proposalId: PROPOSAL,
      idempotencyKey: KEY,
      commandId: COMMAND,
    }
    expect(said).toEqual([
      { ...command, changes: null },
      { ...command, changes: null },
      { ...command, changes: hers.changes },
    ])

    // The same values in another order are the same request; another proposal is not.
    await apply(app, { changes: [...hers.changes].reverse() })
    await apply(app, hers, json, '019f1400-0000-7000-8000-000000000902')
    expect(hashes[3]).toBe(hashes[2])
    expect(new Set(hashes).size).toBe(3)
  })

  test('T-ITL-API-43 a plan that moved is a conflict, and changes she has not published say so', async () => {
    const superseded: IntelligenceProposalState = {
      ...applied,
      status: 'superseded',
      reason: 'plan_changed',
    }
    for (const replayed of [false, true]) {
      const moved = await apply(
        harness({ confirmMyProposal: async () => ({ state: superseded, replayed }) }),
        {},
      )
      expect([moved.status, await code(moved)]).toEqual([409, 'conflict'])
      expect(moved.headers.get('cache-control')).toBe('no-store')
    }

    const unpublished = await apply(
      harness({
        confirmMyProposal: async () => Promise.reject(new RoutineHasUnpublishedChanges()),
      }),
      {},
    )
    expect(unpublished.status).toBe(409)
    const problem = await unpublished.json()
    assertMatchesContract('Problem', problem)
    expect(problem).toMatchObject({
      type: 'https://errors.allfit.invalid/unpublished-changes',
      title: 'The routine has changes that were not published',
    })

    const refusal = async (sqlState: string) => {
      const response = await apply(
        harness({
          confirmMyProposal: async () =>
            Promise.reject(Object.assign(new Error('x'), { code: sqlState })),
        }),
        {},
      )
      return [response.status, await code(response), response.headers.get('retry-after')]
    }
    // Written for a professional, somebody else's, or in shadow.
    expect(await refusal('P0002')).toEqual([404, 'not-found', null])
    // It already ended, waited more than fourteen days, or is over a plan that is not hers.
    expect(await refusal('55000')).toEqual([409, 'conflict', null])
    expect(await refusal('23505')).toEqual([409, 'conflict', null])
    // Values that exercise does not take, or that leave her routine as it is.
    expect(await refusal('22023')).toEqual([422, 'validation-failed', null])
    expect(await refusal('42501')).toEqual([403, 'forbidden', null])
    expect(await refusal('40001')).toEqual([409, 'idempotency-in-progress', '1'])
    expect(await refusal('XX000')).toEqual([503, 'upstream-unavailable', null])
  })
})

describe('she chooses how much the assistant tells her (OP-ITL-020, OP-ITL-018; HU-SP-132)', () => {
  test('T-ITL-API-50 her level is read as the person the token resolves to, in the contract’s shape', async () => {
    const asked: unknown[] = []
    const app = harness({
      readMyLevel: async (input) => {
        asked.push(input)
        return 'flags'
      },
    })
    const response = await send(app, 'GET', '/level', authorized)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const body = await response.json()
    assertMatchesContract('IntelligenceLevel', body)
    expect(body).toEqual({ level: 'flags' })
    expect(asked).toEqual([{ personId: PERSON }])
    // Nothing in the request can name whose level this is.
    expect((await send(app, 'GET', `/level?person_id=${PERSON}`, authorized)).status).toBe(400)
    expect((await send(harness({}, true), 'GET', '/level', authorized)).status).toBe(403)
    expect(asked).toHaveLength(1)
  })

  test('T-ITL-API-51 choosing is a JSON command that names one of the three levels and nothing else', async () => {
    const choose = (app: Hono, body: unknown, headers: Record<string, string> = json) =>
      send(app, 'PUT', '/level', headers, body)
    expect((await choose(harness(), { level: 'off' }, commanded)).status).toBe(415)
    expect(
      (
        await choose(
          harness(),
          { level: 'off' },
          { ...authorized, 'content-type': 'application/json' },
        )
      ).status,
    ).toBe(400)
    for (const body of [
      'off',
      {},
      { level: 'loud' },
      { level: null },
      { level: 'off', until: 'x' },
    ]) {
      expect((await choose(harness(), body)).status).toBe(400)
    }

    const said: unknown[] = []
    const hashes: string[] = []
    const app = harness({
      setMyLevel: async ({ requestHash, ...input }) => {
        said.push(input)
        hashes.push(Buffer.from(requestHash).toString('hex'))
        return { value: input.level, replayed: hashes.length === 2 }
      },
    })
    assertMatchesContract('IntelligenceLevel', { level: 'flags' })
    const response = await choose(app, { level: 'flags' })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('idempotent-replay')).toBeNull()
    const body = await response.json()
    assertMatchesContract('IntelligenceLevel', body)
    expect(body).toEqual({ level: 'flags' })
    expect((await choose(app, { level: 'flags' })).headers.get('idempotent-replay')).toBe('true')
    expect(await (await choose(app, { level: 'off' })).json()).toEqual({ level: 'off' })
    const command = { personId: PERSON, idempotencyKey: KEY, commandId: COMMAND }
    expect(said).toEqual([
      { ...command, level: 'flags' },
      { ...command, level: 'flags' },
      { ...command, level: 'off' },
    ])
    // The same key for another level is another request, and PostgreSQL refuses it.
    expect(hashes[0]).toBe(hashes[1])
    expect(hashes[2]).not.toBe(hashes[0])
  })

  test('T-ITL-API-52 what she muted is listed, and a kind is muted and lifted by a command with no body', async () => {
    const listed = await send(harness(), 'GET', '/mutes', authorized)
    expect(listed.status).toBe(200)
    expect(listed.headers.get('cache-control')).toBe('private, no-store')
    const list = await listed.json()
    assertMatchesContract('IntelligenceMuteList', list)
    expect(list).toEqual({ data: [quiet] })
    expect((await send(harness(), 'GET', '/mutes?kind=progress', authorized)).status).toBe(400)

    const said: unknown[] = []
    const hashes: string[] = []
    const app = harness({
      setMyMute: async ({ requestHash, ...input }) => {
        said.push(input)
        hashes.push(Buffer.from(requestHash).toString('hex'))
        return { value: input.muted ? [quiet] : [], replayed: hashes.length === 2 }
      },
    })
    const muted = await send(app, 'PUT', '/mutes/missed-sessions', commanded)
    expect(muted.status).toBe(200)
    expect(muted.headers.get('cache-control')).toBe('no-store')
    expect(muted.headers.get('idempotent-replay')).toBeNull()
    const body = await muted.json()
    assertMatchesContract('IntelligenceMuteList', body)
    expect(body).toEqual({ data: [quiet] })
    const again = await send(app, 'PUT', '/mutes/missed-sessions', commanded)
    expect(again.headers.get('idempotent-replay')).toBe('true')
    const lifted = await send(app, 'DELETE', '/mutes/missed-sessions', commanded)
    expect(lifted.status).toBe(200)
    expect(await lifted.json()).toEqual({ data: [] })
    await send(app, 'PUT', '/mutes/plan-ending', commanded)
    const command = { personId: PERSON, idempotencyKey: KEY, commandId: COMMAND }
    expect(said).toEqual([
      { ...command, signalKind: 'missed-sessions', muted: true },
      { ...command, signalKind: 'missed-sessions', muted: true },
      { ...command, signalKind: 'missed-sessions', muted: false },
      { ...command, signalKind: 'plan-ending', muted: true },
    ])
    // Muting, lifting and another kind are three requests: one key never serves two.
    expect(hashes[0]).toBe(hashes[1])
    expect(new Set(hashes).size).toBe(3)

    // A kind there is not, or a command without its headers, reaches nobody.
    for (const method of ['PUT', 'DELETE']) {
      expect((await send(app, method, '/mutes/gossip', commanded)).status).toBe(400)
      expect((await send(app, method, '/mutes/progress', authorized)).status).toBe(400)
    }
    expect(said).toHaveLength(4)
  })

  test('T-ITL-API-53 what PostgreSQL refuses of a level or a mute keeps its meaning on the wire', async () => {
    const refusing = (sqlState: string) => async (): Promise<never> =>
      Promise.reject(Object.assign(new Error('x'), { code: sqlState }))
    const refusal = async (sqlState: string) => {
      const app = harness({ setMyLevel: refusing(sqlState), setMyMute: refusing(sqlState) })
      const answers = [
        await send(app, 'PUT', '/level', json, { level: 'off' }),
        await send(app, 'PUT', '/mutes/progress', commanded),
        await send(app, 'DELETE', '/mutes/progress', commanded),
      ]
      const said = await Promise.all(
        answers.map(async (answer) =>
          [answer.status, await code(answer), answer.headers.get('retry-after')].join(' '),
        ),
      )
      expect(new Set(said).size).toBe(1)
      return said[0]
    }
    expect(await refusal('23505')).toBe('409 conflict ')
    expect(await refusal('40001')).toBe('409 idempotency-in-progress 1')
    expect(await refusal('42501')).toBe('403 forbidden ')
    expect(await refusal('22023')).toBe('422 validation-failed ')
    expect(await refusal('XX000')).toBe('503 upstream-unavailable ')
  })
})

describe('what the assistant said to her and what it knows (OP-ITL-016, 017 and 019)', () => {
  test('T-ITL-API-61 her notes come in pages as the person the token resolves to, in the contract’s shape', async () => {
    const asked: unknown[] = []
    const NEXT = '019f1400-0000-7000-8000-000000000a00'
    const app = harness({
      listMyNotes: async (input) => {
        asked.push(input)
        return { data: [note], nextBefore: input.before === null ? NEXT : null }
      },
    })
    const first = await send(app, 'GET', '/notes?limit=1', authorized)
    expect(first.status).toBe(200)
    expect(first.headers.get('cache-control')).toBe('private, no-store')
    const page = (await first.json()) as { data: unknown; page: { next_cursor: string } }
    assertMatchesContract('IntelligenceNotePage', page)
    expect(page.data).toEqual([note])
    expect(page.page).toMatchObject({ has_more: true })
    // The cursor is opaque, and it is the note the next page starts before.
    expect(page.page.next_cursor).not.toContain(NEXT)
    const last = await send(app, 'GET', `/notes?cursor=${page.page.next_cursor}`, authorized)
    const end = await last.json()
    assertMatchesContract('IntelligenceNotePage', end)
    expect(end).toEqual({ data: [note], page: { next_cursor: null, has_more: false } })
    expect(asked).toEqual([
      { personId: PERSON, before: null, limit: 1 },
      { personId: PERSON, before: NEXT, limit: 20 },
    ])

    // A page out of range, a cursor that is not ours for this list, or a name in the query.
    const week = Buffer.from(JSON.stringify({ before: WEEK }), 'utf8').toString('base64url')
    for (const query of [
      'limit=0',
      'limit=51',
      'limit=x',
      'cursor=bm90LW91cnM',
      `cursor=${week}`,
      `person_id=${PERSON}`,
    ]) {
      expect((await send(app, 'GET', `/notes?${query}`, authorized)).status).toBe(400)
    }
    expect((await send(harness({}, true), 'GET', '/notes', authorized)).status).toBe(403)
    expect(asked).toHaveLength(2)
  })

  test('T-ITL-API-62 answering a note is a JSON command that names one of two and nothing else', async () => {
    const react = (app: Hono, body: unknown, headers: Record<string, string> = json, id = NOTE) =>
      send(app, 'PUT', `/notes/${id}/reaction`, headers, body)
    expect((await react(harness(), { reaction: 'useful' }, commanded)).status).toBe(415)
    expect(
      (
        await react(
          harness(),
          { reaction: 'useful' },
          { ...authorized, 'content-type': 'application/json' },
        )
      ).status,
    ).toBe(400)
    for (const body of [
      'useful',
      {},
      { reaction: 'meh' },
      { reaction: null },
      { reaction: 'useful', why: 'x' },
    ]) {
      expect((await react(harness(), body)).status).toBe(400)
    }
    expect((await react(harness(), { reaction: 'useful' }, json, 'not-a-note')).status).toBe(400)

    const said: unknown[] = []
    const hashes: string[] = []
    const OTHER = '019f1400-0000-7000-8000-000000000a02'
    const app = harness({
      reactToMyNote: async ({ requestHash, ...input }) => {
        said.push(input)
        hashes.push(Buffer.from(requestHash).toString('hex'))
        return {
          value: {
            id: input.noteId,
            reaction: input.reaction,
            reacted_at: '2026-12-24T15:00:00.654321+00:00',
            muted: input.reaction === 'not_useful',
          },
          replayed: hashes.length === 2,
        }
      },
    })
    const response = await react(app, { reaction: 'not_useful' })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('idempotent-replay')).toBeNull()
    const body = await response.json()
    assertMatchesContract('IntelligenceNoteAnswer', body)
    expect(body).toEqual({
      id: NOTE,
      reaction: 'not_useful',
      reacted_at: '2026-12-24T15:00:00.654321+00:00',
      muted: true,
    })
    const again = await react(app, { reaction: 'not_useful' })
    expect(again.headers.get('idempotent-replay')).toBe('true')
    expect(await (await react(app, { reaction: 'useful' })).json()).toMatchObject({ muted: false })
    await react(app, { reaction: 'useful' }, json, OTHER)
    const command = { personId: PERSON, idempotencyKey: KEY, commandId: COMMAND }
    expect(said).toEqual([
      { ...command, noteId: NOTE, reaction: 'not_useful' },
      { ...command, noteId: NOTE, reaction: 'not_useful' },
      { ...command, noteId: NOTE, reaction: 'useful' },
      { ...command, noteId: OTHER, reaction: 'useful' },
    ])
    // Another answer, and the same answer to another note, are other requests.
    expect(hashes[0]).toBe(hashes[1])
    expect(new Set(hashes).size).toBe(3)
  })

  test('T-ITL-API-63 deleting a note and forgetting a proposal have no body and leave nothing to read back', async () => {
    const said: unknown[] = []
    const hashes: string[] = []
    const noting =
      (name: string) =>
      async ({ requestHash, ...input }: { requestHash: Uint8Array }) => {
        said.push([name, input])
        hashes.push(Buffer.from(requestHash).toString('hex'))
        return { replayed: hashes.length === 2 }
      }
    const app = harness({
      deleteMyNote: noting('deleteMyNote'),
      forgetMyProposal: noting('forgetMyProposal'),
    })
    const deleted = await send(app, 'DELETE', `/notes/${NOTE}`, commanded)
    expect(deleted.status).toBe(204)
    expect(deleted.headers.get('cache-control')).toBe('no-store')
    expect(deleted.headers.get('idempotent-replay')).toBeNull()
    expect(await deleted.text()).toBe('')
    const again = await send(app, 'DELETE', `/notes/${NOTE}`, commanded)
    expect([again.status, again.headers.get('idempotent-replay')]).toEqual([204, 'true'])
    const forgotten = await send(app, 'DELETE', `/proposals/${PROPOSAL}`, commanded)
    expect(forgotten.status).toBe(204)
    expect(forgotten.headers.get('cache-control')).toBe('no-store')
    expect(await forgotten.text()).toBe('')
    const command = { personId: PERSON, idempotencyKey: KEY, commandId: COMMAND }
    expect(said).toEqual([
      ['deleteMyNote', { ...command, noteId: NOTE }],
      ['deleteMyNote', { ...command, noteId: NOTE }],
      ['forgetMyProposal', { ...command, proposalId: PROPOSAL }],
    ])
    // The path feeds the hash: the key that deleted a note forgets no proposal.
    expect(hashes[0]).toBe(hashes[1])
    expect(hashes[2]).not.toBe(hashes[0])

    // What is not an id, or a command without its headers, reaches nobody.
    for (const path of ['/notes/the-last-one', '/proposals/the-last-one']) {
      expect((await send(app, 'DELETE', path, commanded)).status).toBe(400)
    }
    for (const path of [`/notes/${NOTE}`, `/proposals/${PROPOSAL}`]) {
      expect((await send(app, 'DELETE', path, authorized)).status).toBe(400)
    }
    expect(said).toHaveLength(3)
  })

  test('T-ITL-API-64 what the assistant knows about her is read as herself, in the contract’s shape', async () => {
    const asked: unknown[] = []
    const app = harness({
      readMyMemory: async (input) => {
        asked.push(input)
        return memory
      },
    })
    const response = await send(app, 'GET', '/memory', authorized)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const body = await response.json()
    assertMatchesContract('IntelligenceMemory', body)
    expect(body).toEqual(memory)
    // A discomfort never carries her words: the contract has no place for them.
    expect(() =>
      assertMatchesContract('IntelligenceMemory', {
        ...memory,
        limitations: [{ ...memory.limitations[0], description: 'Me duele al bajar' }],
      }),
    ).toThrow('violates the contract')
    expect(asked).toEqual([{ personId: PERSON }])
    // Nothing in the request can name whose memory this is.
    expect((await send(app, 'GET', `/memory?person_id=${PERSON}`, authorized)).status).toBe(400)
    expect((await send(harness({}, true), 'GET', '/memory', authorized)).status).toBe(403)
    expect(asked).toHaveLength(1)
  })

  test('T-ITL-API-65 what PostgreSQL refuses of a note or of forgetting keeps its meaning on the wire', async () => {
    const refusing = (sqlState: string) => async (): Promise<never> =>
      Promise.reject(Object.assign(new Error('x'), { code: sqlState }))
    const refusal = async (sqlState: string) => {
      const app = harness({
        listMyNotes: refusing(sqlState),
        deleteMyNote: refusing(sqlState),
        reactToMyNote: refusing(sqlState),
        readMyMemory: refusing(sqlState),
        forgetMyProposal: refusing(sqlState),
      })
      const answers = [
        await send(app, 'GET', '/notes', authorized),
        await send(app, 'DELETE', `/notes/${NOTE}`, commanded),
        await send(app, 'PUT', `/notes/${NOTE}/reaction`, json, { reaction: 'useful' }),
        await send(app, 'GET', '/memory', authorized),
        await send(app, 'DELETE', `/proposals/${PROPOSAL}`, commanded),
      ]
      const said = await Promise.all(
        answers.map(async (answer) =>
          [answer.status, await code(answer), answer.headers.get('retry-after')].join(' '),
        ),
      )
      expect(new Set(said).size).toBe(1)
      return said[0]
    }
    // Not hers, written to her coach, or gone: simply not there.
    expect(await refusal('P0002')).toBe('404 not-found ')
    // A proposal that still waits is decided before it is forgotten.
    expect(await refusal('55000')).toBe('409 conflict ')
    expect(await refusal('23505')).toBe('409 conflict ')
    expect(await refusal('40001')).toBe('409 idempotency-in-progress 1')
    expect(await refusal('42501')).toBe('403 forbidden ')
    expect(await refusal('22023')).toBe('422 validation-failed ')
    expect(await refusal('XX000')).toBe('503 upstream-unavailable ')
  })
})

describe('the meal the assistant puts together, on the Space surface (HU-SP-135)', () => {
  const wanting = { timezone: 'America/Bogota', language: 'es', meal_type: 'dinner' }
  const ask = (app: Hono, body: unknown = wanting, headers: Record<string, string> = json) =>
    send(app, 'POST', '/meal-suggestions', headers, body)
  const add = (
    app: Hono,
    body: unknown = { timezone: 'America/Bogota' },
    headers: Record<string, string> = json,
    id: string = SUGGESTION,
  ) => send(app, 'POST', `/meal-suggestions/${id}/meal`, headers, body)
  const refusing = (cause: unknown) =>
    harness({
      requestMealSuggestion: async () => Promise.reject(cause),
      addSuggestedMeal: async () => Promise.reject(cause),
    })
  const sqlState = (state: string, detail?: string) =>
    Object.assign(new Error('x'), { code: state, ...(detail ? { detail } : {}) })

  test('T-ITL-API-84 asking is a JSON command that names a zone, a language and a meal of the day, and nothing else', async () => {
    expect((await ask(harness(), wanting, authorized)).status).toBe(415)
    expect(
      (await ask(harness(), wanting, { ...authorized, 'content-type': 'application/json' })).status,
    ).toBe(400)
    for (const body of [
      { ...wanting, timezone: 'Bogota' },
      { ...wanting, timezone: `America/${'a'.repeat(100)}` },
      { ...wanting, language: 'fr' },
      { ...wanting, meal_type: 'other' },
      { ...wanting, meal_type: 3 },
      { ...wanting, person_id: PERSON },
      { ...wanting, foods: [EGGS] },
      { timezone: 'America/Bogota', language: 'es' },
      [wanting],
    ]) {
      expect((await ask(harness(), body)).status).toBe(400)
    }

    let asked: unknown
    const app = harness({
      requestMealSuggestion: async (input) => {
        asked = input
        return { outcome: 'suggested', suggestion }
      },
    })
    const response = await ask(app)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const body: unknown = await response.json()
    expect(body).toEqual({ outcome: 'suggested', suggestion })
    assertMatchesContract('MealSuggestionAnswer', body)
    expect(asked).toMatchObject({
      personId: PERSON,
      timezone: 'America/Bogota',
      language: 'es',
      mealType: 'dinner',
      idempotencyKey: KEY,
      commandId: COMMAND,
    })
  })

  test('T-ITL-API-85 a day with nothing for a meal to add is an answer, not a failure', async () => {
    for (const outcome of ['nothing-left', 'nothing-logged'] as const) {
      const response = await ask(
        harness({ requestMealSuggestion: async () => ({ outcome, suggestion: null }) }),
      )
      expect(response.status).toBe(200)
      const body: unknown = await response.json()
      expect(body).toEqual({ outcome, suggestion: null })
      assertMatchesContract('MealSuggestionAnswer', body)
    }
  })

  test('T-ITL-API-86 her plan, her consent and her ceiling refuse as what they are', async () => {
    const outside = await ask(refusing(sqlState('AF402', 'meal_suggestions')))
    expect(outside.status).toBe(403)
    expect(await outside.json()).toMatchObject({
      type: 'https://errors.allfit.invalid/plan-limit-reached',
      feature: 'meal_suggestions',
    })

    const unconsented = await ask(refusing(new ConsentRequired()))
    expect(unconsented.status).toBe(403)
    expect(await code(unconsented)).toBe('consent-required')

    const over = await ask(refusing(new MealCeilingReached('2026-12-27T05:00:00+00:00')))
    expect(over.status).toBe(429)
    expect(over.headers.get('cache-control')).toBe('no-store')
    expect(await over.json()).toMatchObject({
      type: 'https://errors.allfit.invalid/rate-limited',
      renews_at: '2026-12-27T05:00:00+00:00',
    })
  })

  test('T-ITL-API-87 a meal that cannot be put together is 503, and never says what the model chose or why', async () => {
    for (const reason of ['closed', 'run-closed', 'unknown-food', 'claim', 'refused-by-database']) {
      const response = await ask(refusing(new MealSuggestionUnavailable(reason)))
      expect(response.status).toBe(503)
      const body = (await response.json()) as Record<string, unknown>
      expect(body.type).toBe('https://errors.allfit.invalid/upstream-unavailable')
      expect(body.detail).toBeUndefined()
      expect(JSON.stringify(body)).not.toContain(reason)
    }

    const busy = await ask(refusing(sqlState('40001')))
    expect(busy.status).toBe(409)
    expect(await code(busy)).toBe('idempotency-in-progress')
    expect(busy.headers.get('retry-after')).toBe('1')

    const gone = await ask(refusing(new MealSuggestionDisposed()))
    expect(gone.status).toBe(410)
    expect(await code(gone)).toBe('command-effect-disposed')

    // A zone PostgreSQL does not know; an account that has not finished registering.
    expect((await ask(refusing(sqlState('22023')))).status).toBe(422)
    expect((await ask(harness({}, true))).status).toBe(403)
  })

  test('T-ITL-API-88 adding names the suggestion and the zone, and answers the meal as nutrition would', async () => {
    expect((await add(harness(), { timezone: 'America/Bogota' }, authorized)).status).toBe(415)
    for (const body of [
      {},
      { timezone: 'Bogota' },
      { timezone: 'America/Bogota', items: [] },
      { timezone: 'America/Bogota', occurred_at: '2026-12-26T23:11:00Z' },
    ]) {
      expect((await add(harness(), body)).status).toBe(400)
    }
    expect((await add(harness(), undefined, json, 'not-an-id')).status).toBe(400)

    let asked: unknown
    const app = harness({
      addSuggestedMeal: async (input) => {
        asked = input
        return added
      },
    })
    const response = await add(app)
    expect(response.status).toBe(201)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('etag')).toBe(`"nutrition-meal:${MEAL}:r1"`)
    expect(response.headers.get('location')).toBe(`/space/v1/nutrition/meals/${MEAL}`)
    const body: unknown = await response.json()
    expect(body).toEqual(added)
    assertMatchesContract('NutritionMeal', body)
    expect(asked).toMatchObject({
      personId: PERSON,
      suggestionId: SUGGESTION,
      timezone: 'America/Bogota',
      idempotencyKey: KEY,
      commandId: COMMAND,
    })
  })

  test('T-ITL-API-89 what PostgreSQL refuses of adding keeps its meaning on the wire', async () => {
    const refusal = async (state: string) => {
      const response = await add(refusing(sqlState(state)))
      return [response.status, await code(response)].join(' ')
    }
    // Not hers, or not there: the same answer, so nobody learns which exist.
    expect(await refusal('P0002')).toBe('404 not-found')
    // Already a meal of hers; another day; a food the catalogue withdrew since.
    expect(await refusal('23505')).toBe('409 conflict')
    expect(await refusal('55000')).toBe('409 conflict')
    expect(await refusal('23514')).toBe('409 conflict')
    // The meal this command recorded was deleted since.
    expect(await refusal('AF410')).toBe('410 command-effect-disposed')
    expect(await refusal('22023')).toBe('422 validation-failed')
    expect(await refusal('42501')).toBe('403 forbidden')
    expect(await refusal('XX000')).toBe('503 upstream-unavailable')
  })
})

describe('what is said between two sets (OP-ITL-030, OP-ITL-031)', () => {
  const PATH = `/session-tips/${EXECUTION}`

  test('T-ITL-API-90 the device reads what to advise with, for the person of the token', async () => {
    let asked: unknown
    const app = harness({
      readSessionTips: async (input) => {
        asked = input
        return advising
      },
    })
    const response = await send(app, 'GET', PATH, authorized)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const body = await response.json()
    assertMatchesContract('SessionTipContext', body)
    expect(body).toEqual(advising)
    expect(asked).toEqual({ personId: PERSON, executionId: EXECUTION })
    expect((await send(app, 'GET', '/session-tips/nope', authorized)).status).toBe(400)
    expect((await send(app, 'GET', `${PATH}?all=1`, authorized)).status).toBe(400)
  })

  test('T-ITL-API-91 the whole list is kept, and a repeated command says so', async () => {
    const kept: unknown[] = []
    const record: SessionTip = {
      ...lowered,
      kind: 'record',
      suggested_load_value: null,
      target_reps: null,
      achieved_reps: null,
      answer: null,
    }
    const app = harness({
      keepSessionTips: async ({ personId, executionId, tips }) => {
        kept.push({ personId, executionId, tips })
        return { replayed: kept.length > 1 }
      },
    })
    const aim: SessionTip = { ...record, kind: 'aim', after_set: 0 }
    const improved: SessionTip = { ...record, kind: 'improved', achieved_reps: 11 }
    const body = { tips: [lowered, record, aim, improved] }
    assertMatchesContract('SessionTipList', body)
    const first = await send(app, 'PUT', PATH, json, body)
    expect([first.status, first.headers.get('idempotent-replay')]).toEqual([204, null])
    const second = await send(app, 'PUT', PATH, json, body)
    expect([second.status, second.headers.get('idempotent-replay')]).toEqual([204, 'true'])
    expect(kept[0]).toEqual({ personId: PERSON, executionId: EXECUTION, tips: body.tips })
    expect((await send(app, 'PUT', PATH, json, { tips: [] })).status).toBe(204)
  })

  test('T-ITL-API-92 a list with one that is not a tip is refused whole', async () => {
    const app = harness({
      keepSessionTips: async () => {
        throw new Error('nothing malformed reaches the service')
      },
    })
    for (const wrong of [
      { ...lowered, movement_id: 'x' },
      { ...lowered, kind: 'faster' },
      { ...lowered, after_set: 1.5 },
      { ...lowered, load_value: 0 },
      { ...lowered, load_unit_code: 'st' },
      { ...lowered, suggested_load_value: 65 },
      { ...lowered, suggested_load_value: 59.999 },
      { ...lowered, kind: 'raise' },
      { ...lowered, kind: 'hold' },
      { ...lowered, kind: 'hold', suggested_load_value: null },
      { ...lowered, kind: 'aim' },
      { ...lowered, kind: 'improved', answer: null },
      { ...lowered, target_reps: 0 },
      { ...lowered, achieved_reps: -1 },
      { ...lowered, answer: 'maybe' },
      { ...lowered, note: 'x' },
      null,
    ]) {
      const response = await send(app, 'PUT', PATH, json, { tips: [lowered, wrong] })
      expect(response.status).toBe(400)
    }
    const many = Array.from({ length: 101 }, () => lowered)
    expect((await send(app, 'PUT', PATH, json, { tips: many })).status).toBe(400)
    expect((await send(app, 'PUT', PATH, commanded, { tips: [] })).status).toBe(415)
  })

  test('T-ITL-API-93 her consent and a session that is not hers refuse as what they are', async () => {
    const refusing = (error: Error) =>
      harness({
        keepSessionTips: async () => {
          throw error
        },
      })
    const consent = await send(refusing(new ConsentRequired()), 'PUT', PATH, json, { tips: [] })
    expect([consent.status, await code(consent)]).toEqual([403, 'consent-required'])
    const missing = Object.assign(new Error('no session'), { code: 'P0002' })
    const gone = await send(refusing(missing), 'PUT', PATH, json, { tips: [] })
    expect([gone.status, await code(gone)]).toEqual([404, 'not-found'])
  })
})
