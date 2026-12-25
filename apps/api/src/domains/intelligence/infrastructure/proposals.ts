/**
 * PostgreSQL access for the proposals the assistant leaves ready (`OP-ITL-007` to
 * `OP-ITL-012`), and for what a person reads of those her professional confirmed
 * (`OP-ITL-024`).
 *
 * Each call is one closed function. For a coach it checks that he attends her and that
 * she shares her training, records the read and answers only what was written for him;
 * for whoever trains alone it answers only what is over her own routine. A dismissal and
 * a confirmation answer how the proposal ended and whether the command had already been
 * answered, and none of its words.
 *
 * A confirmation is the only call here that changes something of hers, and the function
 * decides all of it: whether they may, whether the plan still asks what the proposal was
 * written over, and what is written. Its answer can be `superseded`, with nothing written.
 *
 * One refusal of her own confirmation is named apart, because she can do something about
 * it: a routine with changes she has not published. PostgreSQL says it in the detail of
 * the state every other «it cannot be confirmed now» carries.
 */

import { database } from '../../../platform/db/index.js'
import {
  RoutineHasUnpublishedChanges,
  type IntelligenceProfessionalChange,
  type IntelligenceProposal,
  type IntelligenceProposalState,
  type ProposalConfirmation,
  type ProposalDatabase,
  type ProposalDismissal,
} from '../domain/index.js'
import { transact } from './transaction.js'

type ClientRow =
  | { outcome: 'found'; proposals: IntelligenceProposal[] }
  | { outcome: 'scope_required'; required_scope: { code: string; level: 'read' } }
type AnswerRow = IntelligenceProposalState & { replayed: boolean }

export function createProposalDatabase(
  sql: ReturnType<typeof database> = database(),
): ProposalDatabase {
  return {
    listMyProposals: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<
          { document: { proposals: IntelligenceProposal[] } | null }[]
        >`
          select intelligence.list_my_proposals(${input.personId}::uuid) as document
        `
        if (!row?.document) throw new Error('PostgreSQL did not answer her proposals')
        return row.document.proposals
      }),

    listMyConfirmedChanges: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<
          { document: { changes: IntelligenceProfessionalChange[] } | null }[]
        >`
          select intelligence.list_my_confirmed_changes(${input.personId}::uuid) as document
        `
        if (!row?.document) throw new Error('PostgreSQL did not answer her confirmed changes')
        return row.document.changes
      }),

    dismissMyProposal: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<{ document: AnswerRow | null }[]>`
          select intelligence.dismiss_my_proposal(
            ${input.personId}::uuid, ${input.proposalId}::uuid, ${input.reason}::text,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        return answerOf(row?.document, 'dismissal')
      }),

    confirmMyProposal: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<{ document: AnswerRow | null }[]>`
          select intelligence.confirm_my_proposal(
            ${input.personId}::uuid, ${input.proposalId}::uuid,
            ${input.changes ? transaction.json([...input.changes]) : null}::jsonb,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        return answerOf(row?.document, 'confirmation')
      }).catch((error: unknown) => {
        throw hasUnpublishedChanges(error) ? new RoutineHasUnpublishedChanges() : error
      }),

    listClientProposals: (input) =>
      transact(sql, input.personId, input.requestId, async (transaction) => {
        const [row] = await transaction<{ document: ClientRow | null }[]>`
          select intelligence.list_client_proposals(
            ${input.personId}::uuid, ${input.organizationId}::uuid,
            ${input.subjectPersonId}::uuid
          ) as document
        `
        const document = row?.document
        if (!document) throw new Error('PostgreSQL did not answer the client proposals')
        return document.outcome === 'found'
          ? document
          : { outcome: 'scope_required', requiredScope: document.required_scope }
      }),

    dismissClientProposal: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<{ document: AnswerRow | null }[]>`
          select intelligence.dismiss_client_proposal(
            ${input.personId}::uuid, ${input.organizationId}::uuid,
            ${input.subjectPersonId}::uuid, ${input.proposalId}::uuid, ${input.reason}::text,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        return answerOf(row?.document, 'dismissal')
      }),

    confirmClientProposal: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<{ document: AnswerRow | null }[]>`
          select intelligence.confirm_client_proposal(
            ${input.personId}::uuid, ${input.organizationId}::uuid,
            ${input.subjectPersonId}::uuid, ${input.proposalId}::uuid,
            ${input.changes ? transaction.json([...input.changes]) : null}::jsonb,
            ${input.observation}::text,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        return answerOf(row?.document, 'confirmation')
      }),
  }
}

function hasUnpublishedChanges(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  if (!('code' in error) || !('detail' in error)) return false
  return error.code === '55000' && error.detail === 'unpublished_changes'
}

function answerOf(
  row: AnswerRow | null | undefined,
  command: 'dismissal' | 'confirmation',
): ProposalDismissal & ProposalConfirmation {
  if (!row) throw new Error(`PostgreSQL did not record the ${command}`)
  const { replayed, ...state } = row
  return { state, replayed }
}
