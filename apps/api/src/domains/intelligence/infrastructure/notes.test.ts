/**
 * How what the assistant said reaches PostgreSQL (`OP-ITL-013`, `016`, `017`, `019`, `023`,
 * `025`).
 *
 * The handler tests mock the service and the pgTAP tests call the functions directly, so
 * neither would notice a binding in the wrong position: the coach and the client swapped,
 * a note sent where a proposal goes, a read by a coach without the request id its access
 * record needs, or an answer read without what it says about having been answered before.
 */
import { describe, expect, test } from 'bun:test'
import type postgres from 'postgres'

import type {
  IntelligenceMemory,
  IntelligenceNote,
  IntelligenceNotice,
  NoteAnswer,
} from '../domain/index.js'
import { createNotesDatabase } from './notes.js'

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
    { begin: (operation: (transaction: unknown) => Promise<unknown>) => operation(client) },
  )
  return client as unknown as ReturnType<typeof postgres>
}

const COACH = '019f1400-0000-7000-8000-000000000012'
const ORGANIZATION = '019f1400-0000-7000-8000-000000000101'
const CLIENT = '019f1400-0000-7000-8000-000000000001'
const NOTE_ID = '019f1400-0000-7000-8000-000000000a01'
const PROPOSAL = '019f1400-0000-7000-8000-000000000901'
const REQUEST = '4b1f8f6e-7f0e-4c53-9d0a-2f6f3f5f7a10'
const HASH = new Uint8Array(32).fill(7)
const COMMAND = {
  idempotencyKey: '5d1a1c4e-2b3d-4c5e-9f60-7a8b9c0d1e2f',
  commandId: '019f1400-0000-7000-8000-000000000401',
  requestHash: HASH,
}
const RECEIPT = [COMMAND.idempotencyKey, COMMAND.commandId, HASH]
const ABOUT = { personId: COACH, organizationId: ORGANIZATION, subjectPersonId: CLIENT }
const SAID = {
  id: NOTE_ID,
  signal_kind: 'progress',
  movement: null,
  language: 'es',
  message: 'Cumpliste {q1} seguidas.',
  figures: { q1: { kind: 'count', value: 4, of: 'weeks' } },
  created_at: '2026-12-23T18:00:00.123456+00:00',
} as const
const NOTE: IntelligenceNote = { ...SAID, reaction: 'useful' }
const NOTICE: IntelligenceNotice = { ...SAID, seen_at: null }
const MEMORY: IntelligenceMemory = {
  declared: [],
  limitations: [],
  mutes: [],
  notes: [NOTE],
  proposals: [],
}
const SEEN_AT = '2026-12-24T15:00:00.654321+00:00'

/** The statement a call runs, after naming who asks as the actor and the request it carries. */
function ran(captured: CapturedQuery[], actor: string, requestId: string) {
  expect(captured).toHaveLength(2)
  const [context, call] = captured
  expect(context?.text).toContain("set_config('app.actor_person_id'")
  expect(context?.values).toContain(actor)
  if (requestId) expect(context?.values).toContain(requestId)
  else expect(context?.values).not.toContain(REQUEST)
  return call
}

async function asked<T>(
  answer: unknown,
  actor: string,
  call: (database: ReturnType<typeof createNotesDatabase>) => Promise<T>,
  requestId = '',
) {
  const captured: CapturedQuery[] = []
  const result = await call(createNotesDatabase(recordingDatabase(captured, answer)))
  const statement = ran(captured, actor, requestId)
  return { result, text: statement?.text ?? '', values: statement?.values }
}

describe('what the assistant said, as the database is asked for it', () => {
  test('T-ITL-API-70 her notes are asked as herself, a page at a time, and answering one says whether it had been answered', async () => {
    const page = await asked({ notes: [NOTE], next_before: NOTE_ID }, CLIENT, (database) =>
      database.listMyNotes({ personId: CLIENT, before: null, limit: 20 }),
    )
    expect(page.text).toContain('intelligence.list_my_notes(')
    expect(page.values).toEqual([CLIENT, null, 20])
    expect(page.result).toEqual({ data: [NOTE], nextBefore: NOTE_ID })

    const last = await asked({ notes: [], next_before: null }, CLIENT, (database) =>
      database.listMyNotes({ personId: CLIENT, before: NOTE_ID, limit: 5 }),
    )
    expect(last.values).toEqual([CLIENT, NOTE_ID, 5])
    expect(last.result).toEqual({ data: [], nextBefore: null })

    const answer: NoteAnswer = {
      id: NOTE_ID,
      reaction: 'not_useful',
      reacted_at: SEEN_AT,
      muted: true,
    }
    const reacted = await asked({ ...answer, replayed: true }, CLIENT, (database) =>
      database.reactToMyNote({
        personId: CLIENT,
        noteId: NOTE_ID,
        reaction: 'not_useful',
        ...COMMAND,
      }),
    )
    expect(reacted.text).toContain('intelligence.react_to_my_note(')
    expect(reacted.values).toEqual([CLIENT, NOTE_ID, 'not_useful', ...RECEIPT])
    // What it says about the command is not part of her answer.
    expect(reacted.result).toEqual({ value: answer, replayed: true })
  })

  test('T-ITL-API-71 deleting a note and forgetting a proposal name her and then the one thing, and answer only whether they had run', async () => {
    const deleted = await asked({ replayed: false }, CLIENT, (database) =>
      database.deleteMyNote({ personId: CLIENT, noteId: NOTE_ID, ...COMMAND }),
    )
    expect(deleted.text).toContain('intelligence.delete_my_note(')
    expect(deleted.values).toEqual([CLIENT, NOTE_ID, ...RECEIPT])
    expect(deleted.result).toEqual({ replayed: false })

    const forgotten = await asked({ replayed: true }, CLIENT, (database) =>
      database.forgetMyProposal({ personId: CLIENT, proposalId: PROPOSAL, ...COMMAND }),
    )
    expect(forgotten.text).toContain('intelligence.forget_my_proposal(')
    expect(forgotten.values).toEqual([CLIENT, PROPOSAL, ...RECEIPT])
    expect(forgotten.result).toEqual({ replayed: true })

    const memory = await asked(MEMORY, CLIENT, (database) =>
      database.readMyMemory({ personId: CLIENT }),
    )
    expect(memory.text).toContain('intelligence.read_my_memory(')
    expect(memory.values).toEqual([CLIENT])
    expect(memory.result).toEqual(MEMORY)
  })

  test('T-ITL-API-72 what a coach was told names him, the gym and her, and the read carries the request its record needs', async () => {
    const told = await asked(
      { outcome: 'found', notices: [NOTICE] },
      COACH,
      (database) => database.listClientNotices({ ...ABOUT, requestId: REQUEST }),
      REQUEST,
    )
    expect(told.text).toContain('intelligence.list_client_notices(')
    expect(told.values).toEqual([COACH, ORGANIZATION, CLIENT])
    expect(told.result).toEqual({ outcome: 'found', notices: [NOTICE] })

    const closed = await asked(
      {
        outcome: 'scope_required',
        required_scope: { code: 'relationship_training', level: 'read' },
      },
      COACH,
      (database) => database.listClientNotices({ ...ABOUT, requestId: REQUEST }),
      REQUEST,
    )
    expect(closed.result).toEqual({
      outcome: 'scope_required',
      requiredScope: { code: 'relationship_training', level: 'read' },
    })

    const seen = await asked(
      { id: NOTE_ID, seen_at: SEEN_AT, replayed: false },
      COACH,
      (database) => database.acknowledgeClientNotice({ ...ABOUT, noticeId: NOTE_ID, ...COMMAND }),
    )
    expect(seen.text).toContain('intelligence.acknowledge_client_notice(')
    expect(seen.values).toEqual([COACH, ORGANIZATION, CLIENT, NOTE_ID, ...RECEIPT])
    expect(seen.result).toEqual({ value: { id: NOTE_ID, seen_at: SEEN_AT }, replayed: false })
  })

  test('T-ITL-API-77 whether the assistant watches her names him, the gym and her, and carries the request its record needs', async () => {
    const watching = await asked(
      { outcome: 'found', state: 'used_up' },
      COACH,
      (database) => database.readClientState({ ...ABOUT, requestId: REQUEST }),
      REQUEST,
    )
    expect(watching.text).toContain('intelligence.read_client_state(')
    expect(watching.values).toEqual([COACH, ORGANIZATION, CLIENT])
    expect(watching.result).toEqual({ outcome: 'found', state: 'used_up' })

    const closed = await asked(
      {
        outcome: 'scope_required',
        required_scope: { code: 'relationship_training', level: 'read' },
      },
      COACH,
      (database) => database.readClientState({ ...ABOUT, requestId: REQUEST }),
      REQUEST,
    )
    expect(closed.result).toEqual({
      outcome: 'scope_required',
      requiredScope: { code: 'relationship_training', level: 'read' },
    })
  })

  test('T-ITL-API-73 a database that answers nothing is a failure, never an empty list or a note deleted', async () => {
    const silent = createNotesDatabase(recordingDatabase([], null))
    const asks = [
      () => silent.listMyNotes({ personId: CLIENT, before: null, limit: 20 }),
      () => silent.deleteMyNote({ personId: CLIENT, noteId: NOTE_ID, ...COMMAND }),
      () =>
        silent.reactToMyNote({ personId: CLIENT, noteId: NOTE_ID, reaction: 'useful', ...COMMAND }),
      () => silent.readMyMemory({ personId: CLIENT }),
      () => silent.forgetMyProposal({ personId: CLIENT, proposalId: PROPOSAL, ...COMMAND }),
      () => silent.listClientNotices({ ...ABOUT, requestId: REQUEST }),
      () => silent.acknowledgeClientNotice({ ...ABOUT, noticeId: NOTE_ID, ...COMMAND }),
      () => silent.readClientState({ ...ABOUT, requestId: REQUEST }),
    ]
    for (const ask of asks) await expect(ask()).rejects.toThrow('PostgreSQL')
  })
})
