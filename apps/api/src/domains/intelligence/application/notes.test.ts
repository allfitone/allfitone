import { describe, expect, test } from 'bun:test'

import type { ClientNotices, ClientState, NotesDatabase } from '../domain/index.js'
import { createClientNoticesService, createMyNotesService } from './notes.js'

const COACH = '019f1400-0000-7000-8000-000000000012'
const ORGANIZATION = '019f1400-0000-7000-8000-000000000101'
const CLIENT = '019f1400-0000-7000-8000-000000000001'
const NOTE = '019f1400-0000-7000-8000-000000000a01'
const PROPOSAL = '019f1400-0000-7000-8000-000000000901'
const command = {
  idempotencyKey: 'f7111111-1111-4111-8111-111111111401',
  commandId: '019f1400-0000-7000-8000-000000000401',
  requestHash: new Uint8Array(32),
}
const page = { data: [], nextBefore: null }
const memory = { declared: [], limitations: [], mutes: [], notes: [], proposals: [] }
const answer = {
  value: { id: NOTE, reaction: 'useful', reacted_at: '2026-12-24T15:00:00+00:00', muted: false },
  replayed: false,
} as const
const seen = { value: { id: NOTE, seen_at: '2026-12-24T15:00:00+00:00' }, replayed: true }
const told: ClientNotices = { outcome: 'found', notices: [] }
const silent: ClientState = { outcome: 'found', state: 'no_consent' }

function harness() {
  const asked: [string, unknown][] = []
  const noting =
    <I, O>(name: string, answered: O) =>
    async (input: I): Promise<O> => {
      asked.push([name, input])
      return answered
    }
  const database: NotesDatabase = {
    listMyNotes: noting('listMyNotes', page),
    deleteMyNote: noting('deleteMyNote', { replayed: false }),
    reactToMyNote: noting('reactToMyNote', answer),
    readMyMemory: noting('readMyMemory', memory),
    forgetMyProposal: noting('forgetMyProposal', { replayed: true }),
    listClientNotices: noting('listClientNotices', told),
    acknowledgeClientNotice: noting('acknowledgeClientNotice', seen),
    readClientState: noting('readClientState', silent),
  }
  return { database, asked }
}

describe('what the assistant said and what it knows (ADR-057, decisions 8 and 12)', () => {
  test('T-ITL-API-UNIT-25 a person reads, answers, deletes and forgets only what was written to her', async () => {
    const { database, asked } = harness()
    const service = createMyNotesService(database)
    const first = { personId: CLIENT, before: null, limit: 20 }
    const gone = { personId: CLIENT, noteId: NOTE, ...command }
    const served = { ...gone, reaction: 'useful' } as const
    const forgotten = { personId: CLIENT, proposalId: PROPOSAL, ...command }
    expect(await service.listMyNotes(first)).toEqual(page)
    expect(await service.reactToMyNote(served)).toEqual(answer)
    expect(await service.deleteMyNote(gone)).toEqual({ replayed: false })
    expect(await service.readMyMemory({ personId: CLIENT })).toEqual(memory)
    expect(await service.forgetMyProposal(forgotten)).toEqual({ replayed: true })
    expect(asked).toEqual([
      ['listMyNotes', first],
      ['reactToMyNote', served],
      ['deleteMyNote', gone],
      ['readMyMemory', { personId: CLIENT }],
      ['forgetMyProposal', forgotten],
    ])
    // Nothing of what her coach was told is reachable from Space.
    expect(Object.keys(service).sort()).toEqual([
      'deleteMyNote',
      'forgetMyProposal',
      'listMyNotes',
      'reactToMyNote',
      'readMyMemory',
    ])
  })

  test('T-ITL-API-UNIT-26 a coach reads what he was told about one client and marks it seen, and nothing of hers', async () => {
    const { database, asked } = harness()
    const service = createClientNoticesService(database)
    const about = { personId: COACH, organizationId: ORGANIZATION, subjectPersonId: CLIENT }
    const read = { ...about, requestId: '4b1f8f6e-7f0e-4c53-9d0a-2f6f3f5f7a10' }
    const mark = { ...about, noticeId: NOTE, ...command }
    expect(await service.clientNotices(read)).toEqual(told)
    expect(await service.acknowledgeClientNotice(mark)).toEqual(seen)
    expect(asked).toEqual([
      ['listClientNotices', read],
      ['acknowledgeClientNotice', mark],
    ])
    // Her notes, her answers and what the assistant knows about her are hers: Studio has no way to them.
    expect(Object.keys(service).sort()).toEqual([
      'acknowledgeClientNotice',
      'clientNotices',
      'clientState',
    ])
  })

  test('T-ITL-API-UNIT-28 a coach asks whether the assistant watches a client, and is answered what PostgreSQL said', async () => {
    const { database, asked } = harness()
    const service = createClientNoticesService(database)
    const read = {
      personId: COACH,
      organizationId: ORGANIZATION,
      subjectPersonId: CLIENT,
      requestId: '4b1f8f6e-7f0e-4c53-9d0a-2f6f3f5f7a10',
    }
    expect(await service.clientState(read)).toEqual(silent)
    expect(asked).toEqual([['readClientState', read]])
  })
})
