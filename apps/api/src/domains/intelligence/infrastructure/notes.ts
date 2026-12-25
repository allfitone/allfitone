/**
 * PostgreSQL access for what the assistant said and what it knows (`OP-ITL-013`,
 * `OP-ITL-016`, `OP-ITL-017`, `OP-ITL-019`, `OP-ITL-023` and `OP-ITL-025`).
 *
 * Each call is one closed function that answers only inside whoever asks: a person's own
 * notes, her answer to one, what the assistant keeps about her, what a coach was told
 * about one client he attends, and whether it watches her for him. Whose a note is, what three answers in a row mute, whether
 * a proposal may be forgotten and the access record are decided there.
 *
 * A read by a coach carries the request id, because it is recorded before it answers. A
 * command that leaves something to read back answers it together with whether it had been
 * answered before; the two are told apart here.
 */

import { database } from '../../../platform/db/index.js'
import type {
  ClientState,
  IntelligenceMemory,
  IntelligenceNote,
  IntelligenceNotice,
  NoteAnswer,
  NotesDatabase,
  NoticeAcknowledgement,
} from '../domain/index.js'
import { transact } from './transaction.js'

type Document<T> = { document: T | null }[]
type Replayed<T> = T & { replayed: boolean }
interface NotesRow {
  notes: IntelligenceNote[]
  next_before: string | null
}
type Closed = { outcome: 'scope_required'; required_scope: { code: string; level: 'read' } }
type NoticesRow = { outcome: 'found'; notices: IntelligenceNotice[] } | Closed
type StateRow = Extract<ClientState, { outcome: 'found' }> | Closed

export function createNotesDatabase(sql: ReturnType<typeof database> = database()): NotesDatabase {
  return {
    listMyNotes: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<NotesRow>>`
          select intelligence.list_my_notes(
            ${input.personId}::uuid, ${input.before}::uuid, ${input.limit}::integer
          ) as document
        `
        const page = answered(row?.document)
        return { data: page.notes, nextBefore: page.next_before }
      }),

    deleteMyNote: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<Replayed<object>>>`
          select intelligence.delete_my_note(
            ${input.personId}::uuid, ${input.noteId}::uuid,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        return { replayed: answered(row?.document).replayed }
      }),

    reactToMyNote: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<Replayed<NoteAnswer>>>`
          select intelligence.react_to_my_note(
            ${input.personId}::uuid, ${input.noteId}::uuid, ${input.reaction}::text,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        const { replayed, ...value } = answered(row?.document)
        return { value, replayed }
      }),

    readMyMemory: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<IntelligenceMemory>>`
          select intelligence.read_my_memory(${input.personId}::uuid) as document
        `
        return answered(row?.document)
      }),

    forgetMyProposal: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<Replayed<object>>>`
          select intelligence.forget_my_proposal(
            ${input.personId}::uuid, ${input.proposalId}::uuid,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        return { replayed: answered(row?.document).replayed }
      }),

    listClientNotices: (input) =>
      transact(sql, input.personId, input.requestId, async (transaction) => {
        const [row] = await transaction<Document<NoticesRow>>`
          select intelligence.list_client_notices(
            ${input.personId}::uuid, ${input.organizationId}::uuid,
            ${input.subjectPersonId}::uuid
          ) as document
        `
        const document = answered(row?.document)
        return document.outcome === 'found'
          ? document
          : { outcome: 'scope_required', requiredScope: document.required_scope }
      }),

    acknowledgeClientNotice: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<Replayed<NoticeAcknowledgement>>>`
          select intelligence.acknowledge_client_notice(
            ${input.personId}::uuid, ${input.organizationId}::uuid,
            ${input.subjectPersonId}::uuid, ${input.noticeId}::uuid,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        const { replayed, ...value } = answered(row?.document)
        return { value, replayed }
      }),

    readClientState: (input) =>
      transact(sql, input.personId, input.requestId, async (transaction) => {
        const [row] = await transaction<Document<StateRow>>`
          select intelligence.read_client_state(
            ${input.personId}::uuid, ${input.organizationId}::uuid,
            ${input.subjectPersonId}::uuid
          ) as document
        `
        const document = answered(row?.document)
        return document.outcome === 'found'
          ? document
          : { outcome: 'scope_required', requiredScope: document.required_scope }
      }),
  }
}

/** Every one of these functions answers a document: none is a failure, not an empty list. */
function answered<T>(document: T | null | undefined): T {
  if (!document) throw new Error('PostgreSQL did not answer what the assistant said')
  return document
}
