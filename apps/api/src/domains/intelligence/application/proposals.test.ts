import { describe, expect, test } from 'bun:test'

import type { ProposalConfirmation, ProposalDatabase, ProposalDismissal } from '../domain/index.js'
import { createClientProposalsService, createMyProposalsService } from './proposals.js'

const COACH = '019f1400-0000-7000-8000-000000000012'
const CLIENT = '019f1400-0000-7000-8000-000000000001'
const PROPOSAL = '019f1400-0000-7000-8000-000000000901'
const command = {
  idempotencyKey: 'f7111111-1111-4111-8111-111111111401',
  commandId: '019f1400-0000-7000-8000-000000000401',
  requestHash: new Uint8Array(32),
}
const dismissed: ProposalDismissal = {
  state: {
    id: PROPOSAL,
    status: 'dismissed',
    created_at: '2026-12-20T10:00:00+00:00',
    expires_at: '2027-01-03T10:00:00+00:00',
    settled_at: '2026-12-24T15:00:00+00:00',
    reason: 'not_now',
  },
  replayed: false,
}
const confirmed: ProposalConfirmation = {
  state: { ...dismissed.state, status: 'confirmed', reason: null },
  replayed: false,
}

function harness() {
  const asked: [string, unknown][] = []
  const database: ProposalDatabase = {
    listMyProposals: async (input) => {
      asked.push(['listMyProposals', input])
      return []
    },
    listMyConfirmedChanges: async (input) => {
      asked.push(['listMyConfirmedChanges', input])
      return []
    },
    dismissMyProposal: async (input) => {
      asked.push(['dismissMyProposal', input])
      return dismissed
    },
    confirmMyProposal: async (input) => {
      asked.push(['confirmMyProposal', input])
      return confirmed
    },
    listClientProposals: async (input) => {
      asked.push(['listClientProposals', input])
      return { outcome: 'found', proposals: [] }
    },
    dismissClientProposal: async (input) => {
      asked.push(['dismissClientProposal', input])
      return dismissed
    },
    confirmClientProposal: async (input) => {
      asked.push(['confirmClientProposal', input])
      return confirmed
    },
  }
  return { database, asked }
}

describe('the proposals, for whoever decides them (ADR-057, decision 10)', () => {
  test('T-ITL-API-UNIT-19 whoever trains alone reaches only her own side', async () => {
    const { database, asked } = harness()
    // No consent text and no model stand between her and what was already written.
    const service = createMyProposalsService(database)
    expect(await service.listMyProposals({ personId: CLIENT })).toEqual([])
    expect(await service.listMyConfirmedChanges({ personId: CLIENT })).toEqual([])
    const saying = {
      personId: CLIENT,
      proposalId: PROPOSAL,
      reason: 'not_now',
      ...command,
    } as const
    expect(await service.dismissMyProposal(saying)).toEqual(dismissed)
    const applying = {
      personId: CLIENT,
      proposalId: PROPOSAL,
      changes: [{ kind: 'target_reps', value: 10 }],
      ...command,
    } as const
    expect(await service.confirmMyProposal(applying)).toEqual(confirmed)
    expect(asked).toEqual([
      ['listMyProposals', { personId: CLIENT }],
      ['listMyConfirmedChanges', { personId: CLIENT }],
      ['dismissMyProposal', saying],
      ['confirmMyProposal', applying],
    ])
    expect(Object.keys(service).sort()).toEqual([
      'confirmMyProposal',
      'dismissMyProposal',
      'listMyConfirmedChanges',
      'listMyProposals',
    ])
  })

  test('T-ITL-API-UNIT-20 the coach reads, dismisses and confirms only what is asked about one client', async () => {
    const { database, asked } = harness()
    const service = createClientProposalsService(database)
    const about = { personId: COACH, organizationId: PROPOSAL, subjectPersonId: CLIENT }
    expect(await service.clientProposals({ ...about, requestId: 'r-1' })).toEqual({
      outcome: 'found',
      proposals: [],
    })
    const saying = { ...about, proposalId: PROPOSAL, reason: 'disagree', ...command } as const
    expect(await service.dismissClientProposal(saying)).toEqual(dismissed)
    const agreeing = {
      ...about,
      proposalId: PROPOSAL,
      changes: [{ kind: 'target_load', value: 70 }],
      observation: null,
      ...command,
    } as const
    expect(await service.confirmClientProposal(agreeing)).toEqual(confirmed)
    expect(asked).toEqual([
      ['listClientProposals', { ...about, requestId: 'r-1' }],
      ['dismissClientProposal', saying],
      ['confirmClientProposal', agreeing],
    ])
    expect(Object.keys(service).sort()).toEqual([
      'clientProposals',
      'confirmClientProposal',
      'dismissClientProposal',
    ])
    // Each confirms only what was written for them: his plan for her, or her own routine.
    expect(Object.keys(createMyProposalsService(database))).not.toContain('confirmClientProposal')
    expect(Object.keys(service)).not.toContain('confirmMyProposal')
  })
})
