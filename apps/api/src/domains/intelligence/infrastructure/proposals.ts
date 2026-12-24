/**
 * PostgreSQL access for the proposals the assistant leaves ready (`OP-ITL-007`, `008`,
 * `011`, `012`).
 *
 * Each call is one closed function. For a coach it checks that he attends her and that
 * she shares her training, records the read and answers only what was written for him;
 * for whoever trains alone it answers only what is over her own routine. A dismissal
 * answers how the proposal ended and whether the command had already been answered, and
 * none of its words.
 */

import { database } from '../../../platform/db/index.js'
import type {
  IntelligenceProposal,
  IntelligenceProposalState,
  ProposalDatabase,
  ProposalDismissal,
} from '../domain/index.js'
import { transact } from './transaction.js'

type ClientRow =
  | { outcome: 'found'; proposals: IntelligenceProposal[] }
  | { outcome: 'scope_required'; required_scope: { code: string; level: 'read' } }
type DismissalRow = IntelligenceProposalState & { replayed: boolean }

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

    dismissMyProposal: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<{ document: DismissalRow | null }[]>`
          select intelligence.dismiss_my_proposal(
            ${input.personId}::uuid, ${input.proposalId}::uuid, ${input.reason}::text,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        return dismissalOf(row?.document)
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
        const [row] = await transaction<{ document: DismissalRow | null }[]>`
          select intelligence.dismiss_client_proposal(
            ${input.personId}::uuid, ${input.organizationId}::uuid,
            ${input.subjectPersonId}::uuid, ${input.proposalId}::uuid, ${input.reason}::text,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        return dismissalOf(row?.document)
      }),
  }
}

function dismissalOf(row: DismissalRow | null | undefined): ProposalDismissal {
  if (!row) throw new Error('PostgreSQL did not record the dismissal')
  const { replayed, ...state } = row
  return { state, replayed }
}
