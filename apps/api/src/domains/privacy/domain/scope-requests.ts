/**
 * A gym asks a client it already has for more, and she decides (TECH-452).
 *
 * What may be asked, by whom, how long a request waits and what her answer does to a
 * grant are PostgreSQL's decisions. These are the shapes that cross the boundary, taken
 * from the contract so the two cannot drift.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

export type ScopeRequest = AllfitV1Schemas['ScopeRequest']
export type ScopeRequestCreate = AllfitV1Schemas['ScopeRequestCreate']
export type RelationshipScopeRequestState = AllfitV1Schemas['RelationshipScopeRequestState']
export type SpaceScopeRequest = AllfitV1Schemas['SpaceScopeRequest']
export type SpaceScopeRequestDecision = AllfitV1Schemas['SpaceScopeRequestDecision']
export type ScopeDecision = 'accepted' | 'rejected'

export const ACCESS_LEVELS = ['read', 'contribute'] as const

export interface CommandContext {
  idempotencyKey: string
  commandId: string
  requestHash: Uint8Array
}

export interface ScopeRequestTarget {
  organizationId: string
  relationshipId: string
}

export interface ScopeRequestCommand extends ScopeRequestTarget, CommandContext {
  scopes: ScopeRequestCreate['scopes']
}

export interface ScopeRequestDecisionCommand extends CommandContext {
  personId: string
  scopeRequestId: string
  scopeDecisions: Readonly<Record<string, ScopeDecision>>
}

export interface ScopeRequestDatabase {
  request(
    actorPersonId: string,
    command: ScopeRequestCommand,
  ): Promise<{ resource: ScopeRequest; replayed: boolean }>
  read(actorPersonId: string, target: ScopeRequestTarget): Promise<RelationshipScopeRequestState>
  listMine(personId: string): Promise<SpaceScopeRequest[]>
  decide(
    command: ScopeRequestDecisionCommand,
  ): Promise<{ resource: SpaceScopeRequestDecision; replayed: boolean }>
}
