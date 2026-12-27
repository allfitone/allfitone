/**
 * How a scope request reaches PostgreSQL (`OP-PRV-026` to `OP-PRV-029`).
 *
 * The handler tests mock the service and `T-PRV-ASK-01` / `T-PRV-ANSWER-01` call the
 * functions directly, so neither would notice an argument in the wrong position or an
 * instant leaving in PostgreSQL's spelling. These assert the bindings and what the
 * answer becomes.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import type postgres from 'postgres'

import { setDatabase } from '../../../platform/db/index.js'
import type { SpaceScopeRequest } from '../domain/scope-requests.js'
import { createScopeRequestDatabase } from './scope-requests.js'

interface CapturedQuery {
  text: string
  values: unknown[]
}

function recordingDatabase(
  captured: CapturedQuery[],
  rows: unknown[],
): ReturnType<typeof postgres> {
  const client = Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('$')
      captured.push({ text, values })
      return Promise.resolve(text.includes('set_config') ? [{}] : rows)
    },
    {
      begin: (operation: (transaction: unknown) => Promise<unknown>) => operation(client),
      end: () => Promise.resolve(),
      json: (value: unknown) => ({ json: value }),
    },
  )
  return client as unknown as ReturnType<typeof postgres>
}

const MEMBER = '019e5600-0000-7000-8000-000000000011'
const CLIENT = '019e5600-0000-7000-8000-000000000001'
const ORGANIZATION = '019e5600-0000-7000-8000-000000000101'
const RELATIONSHIP = '019e5600-0000-7000-8000-000000000701'
const REQUEST = '019e5600-0000-7000-8000-000000000a01'
const COMMAND = {
  idempotencyKey: '3f1c1e1a-6d1b-4c3e-9a51-2b7f9d0e4a11',
  commandId: '019e5600-0000-7000-8000-00000000c0de',
  requestHash: new Uint8Array(32).fill(7),
}
const ASKED = [{ scope_code: 'relationship_training', access_level: 'contribute' }] as const

// A request as `jsonb` hands it over: instants in PostgreSQL's own spelling.
const stored = (decidedAt: string | null) => ({
  id: REQUEST,
  relationship_id: RELATIONSHIP,
  status: decidedAt ? 'decided' : 'pending',
  requested_at: '2026-12-26T09:00:00.123456-05:00',
  expires_at: '2027-01-02T09:00:00.123456-05:00',
  decided_at: decidedAt,
  options: [
    {
      scope_code: 'relationship_training',
      display_name: 'Entrenamiento con el gimnasio',
      access_level: 'contribute',
      decision: decidedAt ? 'accepted' : null,
    },
  ],
})

afterEach(async () => {
  await setDatabase(undefined)
})

describe('asking, as the member', () => {
  test('T-PRV-ASK-INT-01 the member, the gym, the client and what is asked, in that order', async () => {
    const captured: CapturedQuery[] = []
    await setDatabase(recordingDatabase(captured, [{ result: stored(null), replayed: false }]))

    const asked = await createScopeRequestDatabase().request(MEMBER, {
      organizationId: ORGANIZATION,
      relationshipId: RELATIONSHIP,
      scopes: [...ASKED],
      ...COMMAND,
    })

    expect(captured[0]?.text).toContain("set_config('app.actor_kind', 'person', true)")
    expect(captured[0]?.values[0]).toBe(MEMBER)
    expect(captured[1]?.text).toContain('privacy.request_scopes(')
    expect(captured[1]?.values).toEqual([
      MEMBER,
      ORGANIZATION,
      RELATIONSHIP,
      { json: [...ASKED] },
      COMMAND.idempotencyKey,
      COMMAND.commandId,
      Buffer.from(COMMAND.requestHash),
    ])
    expect(asked.replayed).toBe(false)
    expect(asked.resource.requested_at).toBe('2026-12-26T14:00:00.123Z')
    expect(asked.resource.expires_at).toBe('2027-01-02T14:00:00.123Z')
    expect(asked.resource.decided_at).toBeNull()
  })

  test('T-PRV-ASK-INT-02 the state leaves with every instant as an ISO string', async () => {
    const captured: CapturedQuery[] = []
    await setDatabase(
      recordingDatabase(captured, [
        {
          state: {
            relationship_id: RELATIONSHIP,
            scopes: [
              {
                scope_code: 'health_context',
                display_name: 'Contexto de salud',
                description: 'Lo que ella declara sobre su salud.',
                purpose: 'Cuidarla al entrenar.',
                shared_access_level: null,
                requestable_access_levels: ['read'],
                blocked_until: '2027-01-24T09:00:00.5-05:00',
              },
            ],
            pending: null,
            last_answered: stored('2026-12-27T08:30:00-05:00'),
          },
        },
      ]),
    )

    const state = await createScopeRequestDatabase().read(MEMBER, {
      organizationId: ORGANIZATION,
      relationshipId: RELATIONSHIP,
    })

    expect(captured[1]?.values).toEqual([MEMBER, ORGANIZATION, RELATIONSHIP])
    expect(state.scopes[0]?.blocked_until).toBe('2027-01-24T14:00:00.500Z')
    expect(state.pending).toBeNull()
    expect(state.last_answered?.decided_at).toBe('2026-12-27T13:30:00.000Z')
  })

  test('T-PRV-ASK-INT-03 an empty answer is a failure, never an empty request', async () => {
    await setDatabase(recordingDatabase([], []))

    expect(
      createScopeRequestDatabase().request(MEMBER, {
        organizationId: ORGANIZATION,
        relationshipId: RELATIONSHIP,
        scopes: [...ASKED],
        ...COMMAND,
      }),
    ).rejects.toThrow('PostgreSQL did not return the scope request')
  })
})

describe('answering, as herself', () => {
  test('T-PRV-ANSWER-INT-01 what is hers to open comes back named as the contract names it', async () => {
    const captured: CapturedQuery[] = []
    const options: SpaceScopeRequest['options'] = [
      {
        scope_code: 'relationship_training',
        offered_access_level: 'contribute',
        purpose: 'Planear y acompañar tu entrenamiento.',
        presented_snapshot_schema_version: 1,
        presented_snapshot: { display_name: 'Entrenamiento con el gimnasio' },
        shared_access_level: 'read',
        decision: 'rejected',
      },
    ]
    await setDatabase(
      recordingDatabase(captured, [
        {
          scope_request_id: REQUEST,
          relationship_id: RELATIONSHIP,
          organization_id: ORGANIZATION,
          organization_name: 'Allfit Gym',
          status: 'decided',
          requested_at: new Date('2026-12-26T14:00:00.000Z'),
          expires_at: new Date('2027-01-02T14:00:00.000Z'),
          options,
        },
      ]),
    )

    const waiting = await createScopeRequestDatabase().listMine(CLIENT)

    expect(captured[0]?.values[0]).toBe(CLIENT)
    expect(captured[1]?.values).toEqual([CLIENT])
    expect(waiting).toEqual([
      {
        id: REQUEST,
        relationship_id: RELATIONSHIP,
        organization_id: ORGANIZATION,
        organization_name: 'Allfit Gym',
        status: 'decided',
        requested_at: '2026-12-26T14:00:00.000Z',
        expires_at: '2027-01-02T14:00:00.000Z',
        options,
      },
    ])
  })

  test('T-PRV-ANSWER-INT-02 her answer travels with the request it answers', async () => {
    const captured: CapturedQuery[] = []
    await setDatabase(
      recordingDatabase(captured, [
        {
          scope_request_id: REQUEST,
          status: 'decided',
          relationship_id: RELATIONSHIP,
          organization_id: ORGANIZATION,
          granted_scope_codes: ['relationship_training'],
          replayed: true,
        },
      ]),
    )

    const decided = await createScopeRequestDatabase().decide({
      personId: CLIENT,
      scopeRequestId: REQUEST,
      scopeDecisions: { relationship_training: 'accepted' },
      ...COMMAND,
    })

    expect(captured[1]?.text).toContain('privacy.decide_my_scope_request(')
    expect(captured[1]?.values).toEqual([
      CLIENT,
      REQUEST,
      { json: { relationship_training: 'accepted' } },
      COMMAND.idempotencyKey,
      COMMAND.commandId,
      Buffer.from(COMMAND.requestHash),
    ])
    expect(decided).toEqual({
      resource: {
        id: REQUEST,
        status: 'decided',
        relationship_id: RELATIONSHIP,
        organization_id: ORGANIZATION,
        granted_scope_codes: ['relationship_training'],
      },
      replayed: true,
    })
  })

  test('T-PRV-ANSWER-INT-03 an answer PostgreSQL did not confirm is a failure', async () => {
    await setDatabase(recordingDatabase([], [{ scope_request_id: REQUEST, status: 'pending' }]))

    expect(
      createScopeRequestDatabase().decide({
        personId: CLIENT,
        scopeRequestId: REQUEST,
        scopeDecisions: { relationship_training: 'accepted' },
        ...COMMAND,
      }),
    ).rejects.toThrow('PostgreSQL did not confirm the answer')
  })
})
