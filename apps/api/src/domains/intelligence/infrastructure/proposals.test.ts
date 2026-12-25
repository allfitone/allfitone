/**
 * How the proposals reach PostgreSQL (`OP-ITL-007` to `OP-ITL-012`).
 *
 * The handler tests mock the service and the pgTAP tests call the functions directly, so
 * neither would notice a binding in the wrong position: the coach and the client swapped,
 * the request id left out of the context the access record needs, or a command's answer
 * read as if it were a proposal. These assert the bindings and what the rows become.
 */
import { describe, expect, test } from 'bun:test'
import type postgres from 'postgres'

import {
  RoutineHasUnpublishedChanges,
  type IntelligenceProfessionalChange,
  type IntelligenceProposal,
  type IntelligenceProposalState,
} from '../domain/index.js'
import { createProposalDatabase } from './proposals.js'

interface CapturedQuery {
  text: string
  values: unknown[]
}

function recordingDatabase(
  captured: CapturedQuery[],
  answer: unknown,
): ReturnType<typeof postgres> {
  const client = Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('$')
      captured.push({ text, values })
      return Promise.resolve(text.includes('set_config') ? [{}] : [{ document: answer }])
    },
    {
      begin: (operation: (transaction: unknown) => Promise<unknown>) => operation(client),
      // What the driver would send as JSON, kept visible to the assertions.
      json: (value: unknown) => ({ json: value }),
    },
  )
  return client as unknown as ReturnType<typeof postgres>
}

/** A database that refuses the command the way PostgreSQL does: a state and what it names. */
function refusingDatabase(code: string, detail: string): ReturnType<typeof postgres> {
  const client = Object.assign(
    (strings: TemplateStringsArray) =>
      strings.join('$').includes('set_config')
        ? Promise.resolve([{}])
        : Promise.reject(Object.assign(new Error('refused'), { code, detail })),
    {
      begin: (operation: (transaction: unknown) => Promise<unknown>) => operation(client),
      json: (value: unknown) => ({ json: value }),
    },
  )
  return client as unknown as ReturnType<typeof postgres>
}

const COACH = '019f1400-0000-7000-8000-000000000012'
const ORGANIZATION = '019f1400-0000-7000-8000-000000000101'
const CLIENT = '019f1400-0000-7000-8000-000000000001'
const PROPOSAL = '019f1400-0000-7000-8000-000000000901'
const REQUEST = '3f1c2a4e-8b3d-4c5e-9f60-7a8b9c0d1e2f'
const HASH = new Uint8Array(32).fill(7)
const COMMAND = {
  idempotencyKey: '5d1a1c4e-2b3d-4c5e-9f60-7a8b9c0d1e2f',
  commandId: '019f1400-0000-7000-8000-000000000401',
  requestHash: HASH,
}
const ABOUT = { personId: COACH, organizationId: ORGANIZATION, subjectPersonId: CLIENT }

const STATE: IntelligenceProposalState = {
  id: PROPOSAL,
  status: 'dismissed',
  created_at: '2026-12-20T10:00:00.123456+00:00',
  expires_at: '2027-01-03T10:00:00.123456+00:00',
  settled_at: '2026-12-24T15:00:00.654321+00:00',
  reason: 'not_now',
}
const CARD: IntelligenceProposal = {
  ...STATE,
  status: 'pending',
  settled_at: null,
  reason: null,
  signal_kind: 'missed-sessions',
  change: 'observation',
  movement: null,
  language: 'es',
  message: '{person} faltó a {q1}.',
  for_person: 'Te eché de menos esta semana.',
  figures: { q1: { kind: 'count', value: 2, of: 'sessions' } },
  changes: [],
  outcome: null,
  sessions: [],
}
const CHANGE: IntelligenceProfessionalChange = {
  id: PROPOSAL,
  confirmed_at: '2026-12-24T15:00:00.654321+00:00',
  relationship_id: '019f1400-0000-7000-8000-000000000201',
  signal_kind: 'missed-sessions',
  change: 'observation',
  movement: null,
  assignment_id: null,
  changes: [],
  explanation: null,
  observation: {
    id: '019f1400-0000-7000-8000-000000000921',
    execution_id: '019f1400-0000-7000-8000-000000000701',
    content: 'Te eché de menos esta semana.',
    written_at: '2026-12-24T15:00:00.654321+00:00',
  },
  outcome: null,
}

/** The context every call opens, and the one statement it runs inside it. */
function ran(captured: CapturedQuery[]) {
  expect(captured).toHaveLength(2)
  const [context, call] = captured
  expect(context?.text).toContain("set_config('app.actor_person_id'")
  return { actor: context?.values[0], requestId: context?.values[1], call }
}

describe('the proposals, as the database is asked for them', () => {
  test('T-ITL-API-29 a coach’s read names him, the gym and the client in that order, with its request id', async () => {
    const captured: CapturedQuery[] = []
    const database = createProposalDatabase(
      recordingDatabase(captured, { outcome: 'found', proposals: [CARD] }),
    )
    expect(await database.listClientProposals({ ...ABOUT, requestId: REQUEST })).toEqual({
      outcome: 'found',
      proposals: [CARD],
    })
    const { actor, requestId, call } = ran(captured)
    expect([actor, requestId]).toEqual([COACH, REQUEST])
    expect(call?.text).toContain('intelligence.list_client_proposals(')
    expect(call?.values).toEqual([COACH, ORGANIZATION, CLIENT])
  })

  test('T-ITL-API-30 nothing shared comes back as the category it would take', async () => {
    const database = createProposalDatabase(
      recordingDatabase([], {
        outcome: 'scope_required',
        required_scope: { code: 'relationship_training', level: 'read' },
      }),
    )
    expect(await database.listClientProposals({ ...ABOUT, requestId: REQUEST })).toEqual({
      outcome: 'scope_required',
      requiredScope: { code: 'relationship_training', level: 'read' },
    })
  })

  test('T-ITL-API-31 a coach’s dismissal binds the proposal and the reason before the command', async () => {
    const captured: CapturedQuery[] = []
    const database = createProposalDatabase(
      recordingDatabase(captured, { ...STATE, replayed: true }),
    )
    expect(
      await database.dismissClientProposal({
        ...ABOUT,
        proposalId: PROPOSAL,
        reason: 'not_now',
        ...COMMAND,
      }),
    ).toEqual({ state: STATE, replayed: true })
    const { actor, requestId, call } = ran(captured)
    expect([actor, requestId]).toEqual([COACH, ''])
    expect(call?.text).toContain('intelligence.dismiss_client_proposal(')
    expect(call?.values).toEqual([
      COACH,
      ORGANIZATION,
      CLIENT,
      PROPOSAL,
      'not_now',
      COMMAND.idempotencyKey,
      COMMAND.commandId,
      HASH,
    ])
  })

  test('T-ITL-API-32 whoever trains alone reads and dismisses as herself', async () => {
    const reads: CapturedQuery[] = []
    expect(
      await createProposalDatabase(recordingDatabase(reads, { proposals: [CARD] })).listMyProposals(
        { personId: CLIENT },
      ),
    ).toEqual([CARD])
    expect(ran(reads).actor).toBe(CLIENT)
    expect(reads[1]?.text).toContain('intelligence.list_my_proposals(')
    expect(reads[1]?.values).toEqual([CLIENT])

    const commands: CapturedQuery[] = []
    expect(
      await createProposalDatabase(
        recordingDatabase(commands, { ...STATE, replayed: false }),
      ).dismissMyProposal({
        personId: CLIENT,
        proposalId: PROPOSAL,
        reason: 'not_now',
        ...COMMAND,
      }),
    ).toEqual({ state: STATE, replayed: false })
    expect(commands[1]?.text).toContain('intelligence.dismiss_my_proposal(')
    expect(commands[1]?.values).toEqual([
      CLIENT,
      PROPOSAL,
      'not_now',
      COMMAND.idempotencyKey,
      COMMAND.commandId,
      HASH,
    ])
  })

  test('T-ITL-API-41 a confirmation binds his values as JSON and his words as text, before the command', async () => {
    const confirmed = { ...STATE, status: 'confirmed', reason: null } as const
    const values = [{ kind: 'target_load', value: 72.5 }] as const
    const captured: CapturedQuery[] = []
    const database = createProposalDatabase(
      recordingDatabase(captured, { ...confirmed, replayed: false }),
    )
    expect(
      await database.confirmClientProposal({
        ...ABOUT,
        proposalId: PROPOSAL,
        changes: values,
        observation: null,
        ...COMMAND,
      }),
    ).toEqual({ state: confirmed, replayed: false })
    const { actor, requestId, call } = ran(captured)
    expect([actor, requestId]).toEqual([COACH, ''])
    expect(call?.text).toContain('intelligence.confirm_client_proposal(')
    expect(call?.values).toEqual([
      COACH,
      ORGANIZATION,
      CLIENT,
      PROPOSAL,
      { json: values },
      null,
      COMMAND.idempotencyKey,
      COMMAND.commandId,
      HASH,
    ])

    // As written: no values and no words, never an empty list.
    const plain: CapturedQuery[] = []
    await createProposalDatabase(
      recordingDatabase(plain, { ...confirmed, replayed: true }),
    ).confirmClientProposal({
      ...ABOUT,
      proposalId: PROPOSAL,
      changes: null,
      observation: 'Te espero.',
      ...COMMAND,
    })
    expect(plain[1]?.values.slice(4, 6)).toEqual([null, 'Te espero.'])
  })

  test('T-ITL-API-44 her confirmation binds her values as JSON before the command, as herself', async () => {
    const confirmed = { ...STATE, status: 'confirmed', reason: null } as const
    const values = [{ kind: 'target_load', value: 72.5 }] as const
    const captured: CapturedQuery[] = []
    const database = createProposalDatabase(
      recordingDatabase(captured, { ...confirmed, replayed: false }),
    )
    expect(
      await database.confirmMyProposal({
        personId: CLIENT,
        proposalId: PROPOSAL,
        changes: values,
        ...COMMAND,
      }),
    ).toEqual({ state: confirmed, replayed: false })
    const { actor, requestId, call } = ran(captured)
    expect([actor, requestId]).toEqual([CLIENT, ''])
    expect(call?.text).toContain('intelligence.confirm_my_proposal(')
    expect(call?.values).toEqual([
      CLIENT,
      PROPOSAL,
      { json: values },
      COMMAND.idempotencyKey,
      COMMAND.commandId,
      HASH,
    ])

    // As written: no values, never an empty list.
    const plain: CapturedQuery[] = []
    await createProposalDatabase(
      recordingDatabase(plain, { ...confirmed, replayed: true }),
    ).confirmMyProposal({ personId: CLIENT, proposalId: PROPOSAL, changes: null, ...COMMAND })
    expect(plain[1]?.values[2]).toBeNull()
  })

  test('T-ITL-API-45 a routine with changes she has not published is told apart from a proposal that ended', async () => {
    const asking = { personId: CLIENT, proposalId: PROPOSAL, changes: null, ...COMMAND }
    expect(
      createProposalDatabase(refusingDatabase('55000', 'unpublished_changes')).confirmMyProposal(
        asking,
      ),
    ).rejects.toBeInstanceOf(RoutineHasUnpublishedChanges)
    // Every other refusal keeps its state, for the surface to answer as it answers the rest.
    for (const [state, detail] of [
      ['55000', 'confirmed'],
      ['55000', 'not_own_routine'],
      ['22023', 'unpublished_changes'],
    ] as const) {
      expect(
        createProposalDatabase(refusingDatabase(state, detail)).confirmMyProposal(asking),
      ).rejects.toMatchObject({ code: state, detail })
    }
  })

  test('T-ITL-API-76 she reads what her professional confirmed as herself', async () => {
    const reads: CapturedQuery[] = []
    const database = createProposalDatabase(recordingDatabase(reads, { changes: [CHANGE] }))
    expect(await database.listMyConfirmedChanges({ personId: CLIENT })).toEqual([CHANGE])
    expect(ran(reads).actor).toBe(CLIENT)
    expect(reads[1]?.text).toContain('intelligence.list_my_confirmed_changes(')
    expect(reads[1]?.values).toEqual([CLIENT])
  })

  test('T-ITL-API-33 a database that answers nothing is a failure, never an empty list', async () => {
    const silent = createProposalDatabase(recordingDatabase([], null))
    expect(silent.listMyProposals({ personId: CLIENT })).rejects.toThrow('PostgreSQL')
    expect(silent.listMyConfirmedChanges({ personId: CLIENT })).rejects.toThrow('PostgreSQL')
    expect(silent.listClientProposals({ ...ABOUT, requestId: REQUEST })).rejects.toThrow(
      'PostgreSQL',
    )
    expect(
      silent.dismissMyProposal({
        personId: CLIENT,
        proposalId: PROPOSAL,
        reason: 'other',
        ...COMMAND,
      }),
    ).rejects.toThrow('PostgreSQL')
    expect(
      silent.confirmClientProposal({
        ...ABOUT,
        proposalId: PROPOSAL,
        changes: null,
        observation: null,
        ...COMMAND,
      }),
    ).rejects.toThrow('PostgreSQL')
    expect(
      silent.confirmMyProposal({
        personId: CLIENT,
        proposalId: PROPOSAL,
        changes: null,
        ...COMMAND,
      }),
    ).rejects.toThrow('PostgreSQL')
  })
})
