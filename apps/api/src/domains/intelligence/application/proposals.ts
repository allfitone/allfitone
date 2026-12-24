/**
 * The proposals the assistant leaves ready, for whoever decides them (ADR-057, decision
 * 10): the person who trains alone, in Space, and the coach it was written for, in Studio
 * (HU-SP-130, HU-STUDIO-093, HU-STUDIO-094).
 *
 * Everything that matters here is PostgreSQL's: who a proposal was written for, whether
 * she shares her training, whether it still waits, and the record of the read. This
 * layer names the use cases for each surface and adds nothing to them. A proposal changes
 * no plan by being read or dismissed; confirming one is another operation.
 */

import type { ProposalDatabase } from '../domain/index.js'

export interface MyProposalsService {
  listMyProposals: ProposalDatabase['listMyProposals']
  dismissMyProposal: ProposalDatabase['dismissMyProposal']
}

export interface StudioIntelligenceService {
  clientProposals: ProposalDatabase['listClientProposals']
  dismissClientProposal: ProposalDatabase['dismissClientProposal']
}

export function createMyProposalsService(database: ProposalDatabase): MyProposalsService {
  return {
    listMyProposals: (input) => database.listMyProposals(input),
    dismissMyProposal: (input) => database.dismissMyProposal(input),
  }
}

export function createStudioIntelligenceService(
  database: ProposalDatabase,
): StudioIntelligenceService {
  return {
    clientProposals: (input) => database.listClientProposals(input),
    dismissClientProposal: (input) => database.dismissClientProposal(input),
  }
}
