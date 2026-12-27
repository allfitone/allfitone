/**
 * Platform access: the base role that lets a person into Backoffice and the
 * temporary duty that authorizes one operation.
 *
 * The two are independent controls and neither implies the other, so they are
 * modelled as two resources rather than one "permission". Every rule that makes
 * them safe — no self-assignment, never zero administrators, the closed
 * catalogue, the ninety-day bound, the append-only history — lives in
 * PostgreSQL. Nothing here re-implements it, and nothing here may be relaxed to
 * make a screen easier: this module only carries commands to the database and
 * projections back.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

export type PlatformRoleAssignment = AllfitV1Schemas['PlatformRoleAssignment']
export type PlatformDutyAssignment = AllfitV1Schemas['PlatformDutyAssignment']
export type PlatformDutyCode = AllfitV1Schemas['PlatformDutyCode']

/**
 * The closed catalogue, repeated here only so a request body can be checked
 * against it before reaching PostgreSQL. The database CHECK remains the
 * authority; this list exists to answer 422 instead of 409.
 */
export const PLATFORM_DUTY_CODES: readonly PlatformDutyCode[] = [
  'view_platform_metrics',
  'diagnose_support_metadata',
  'view_billing_metadata',
  'manage_organization_lifecycle',
  'request_break_glass',
  'verify_professional_credentials',
  'curate_global_catalog',
  'manage_platform_commercial',
  'manage_platform_access',
  'audit_platform_access',
  'approve_break_glass',
  'audit_break_glass',
  'manage_privacy_requests',
]

export interface PlatformCommandContext {
  idempotencyKey: string
  commandId: string
  requestHash: Uint8Array
  requestId: string
}

export interface PlatformCommandResult<T> {
  resource: T
  replayed: boolean
}

export interface PlatformAccessDatabase {
  grantRole(
    input: PlatformCommandContext & {
      actorPersonId: string
      actorSessionId: string
      personId: string
      platformRole: 'allfit_admin'
    },
  ): Promise<PlatformCommandResult<PlatformRoleAssignment>>
  revokeRole(
    input: PlatformCommandContext & {
      actorPersonId: string
      actorSessionId: string
      assignmentId: string
    },
  ): Promise<PlatformCommandResult<PlatformRoleAssignment>>
  grantDuty(
    input: PlatformCommandContext & {
      actorPersonId: string
      actorSessionId: string
      personId: string
      dutyCode: PlatformDutyCode
      validFrom: string | undefined
      validTo: string
      reasonCode: string
    },
  ): Promise<PlatformCommandResult<PlatformDutyAssignment>>
  // Suspension and revocation are separate closed functions, not one call with a
  // target state: the caller never chooses which transition it is asking for.
  suspendDuty(input: PlatformDutyClosure): Promise<PlatformCommandResult<PlatformDutyAssignment>>
  revokeDuty(input: PlatformDutyClosure): Promise<PlatformCommandResult<PlatformDutyAssignment>>
  // HU-BO-028 c4: attests a duty in force is still needed; never extends its window.
  recertifyDuty(input: PlatformDutyClosure): Promise<PlatformCommandResult<PlatformDutyAssignment>>
  listRoles(input: {
    actorPersonId: string
    actorSessionId: string
    requestId: string
    limit: number
    cursor?: PlatformRoleCursor
  }): Promise<PlatformPage<PlatformRoleAssignment>>
  listDuties(input: {
    actorPersonId: string
    actorSessionId: string
    requestId: string
    limit: number
    personId?: string
    dutyCode?: PlatformDutyCode
    status?: PlatformDutyStatus
    cursor?: PlatformDutyCursor
  }): Promise<PlatformPage<PlatformDutyAssignment>>
}

/**
 * The inventory is read-only evidence, never an authorization cache, so its page
 * has no revision and no ETag: a caller must not be able to reuse yesterday's
 * answer to decide anything.
 */
export interface PlatformPage<T> {
  items: T[]
  hasMore: boolean
  nextCursor?: string
}

export interface PlatformRoleCursor {
  rank: number
  grantedAt: string
  id: string
}

export interface PlatformDutyCursor {
  rank: number
  validTo: string
  createdAt: string
  id: string
}

export type PlatformDutyStatus = 'scheduled' | 'active' | 'suspended' | 'expired' | 'revoked'

export type PlatformDutyClosure = PlatformCommandContext & {
  actorPersonId: string
  actorSessionId: string
  assignmentId: string
}

/**
 * The operational projection: `OP-SUP-005`.
 *
 * An administrator sees her name and full contact (ADR-046 decision 4). What
 * keeps it safe is that every search and every read is recorded in her own log
 * before it is answered, and the shape never carries a provider subject.
 */
export type SupportPersonMetadata = AllfitV1Schemas['SupportPersonMetadata']
export type SupportPersonPayments = AllfitV1Schemas['SupportPersonPayments']
export type SupportBillingFollowUp = AllfitV1Schemas['SupportBillingFollowUp']
export type SupportPeopleSearch = AllfitV1Schemas['SupportPeopleSearch']
/** What a search may answer for each person, and nothing more. */
export type SupportPersonMatch = AllfitV1Schemas['SupportPersonMatch']

/** The database's answer to a search, before the outcome is said. */
export interface SupportPeopleFound {
  matches: SupportPersonMatch[]
  has_more: boolean
}

/**
 * A read names a case when there is one. It is checked here to answer 400 rather
 * than a database error; the CHECK in PostgreSQL stays the authority.
 */
export const SUPPORT_CASE_REFERENCE = /^[A-Z][A-Z0-9_-]{2,63}$/

export interface SupportReader {
  actorPersonId: string
  actorSessionId: string
}

export interface SupportMetadataDatabase {
  search(
    input: SupportReader & {
      requestId: string
      caseReference: string | null
      query: string
      limit: number
    },
  ): Promise<SupportPeopleFound>
  payments(
    input: SupportReader & {
      requestId: string
      caseReference: string | null
      personId: string
    },
  ): Promise<SupportPersonPayments>
  billingFollowUp(
    input: SupportReader & { requestId: string; caseReference: string | null; limit: number },
  ): Promise<SupportBillingFollowUp>
  read(
    input: SupportReader & {
      requestId: string
      caseReference: string | null
      personId: string
    },
  ): Promise<SupportPersonMetadata>
}

/**
 * Technical diagnosis: `HU-BO-031`.
 *
 * The states are repeated here only so a query string can be refused before it
 * reaches PostgreSQL. The derived-state logic stays in the database, where the
 * data it derives from lives.
 */
export type SupportOperation = AllfitV1Schemas['SupportOperation']
export type SupportOperationState = AllfitV1Schemas['SupportOperationState']
export type SupportOperationSourceKind = AllfitV1Schemas['SupportOperationSourceKind']
export type SupportDeliveryCircuit = AllfitV1Schemas['SupportDeliveryCircuit']
export type SupportJobHealth = AllfitV1Schemas['SupportJobHealth']

export const SUPPORT_OPERATION_SOURCES: readonly SupportOperationSourceKind[] = [
  'notification',
  'command',
  'job',
  'store_notification',
]

export const SUPPORT_OPERATION_STATES: readonly SupportOperationState[] = [
  'pending',
  'retrying',
  'delivered',
  'dead_lettered',
  'processing',
  'stalled',
  'succeeded',
  'rejected_final',
  'failed',
]

export interface SupportOperationCursor {
  occurredAt: string
  id: string
}

export interface SupportDiagnosisDatabase {
  listOperations(
    input: SupportReader & {
      requestId: string
      limit: number
      source?: SupportOperationSourceKind
      state?: SupportOperationState
      aggregateId?: string
      cursor?: SupportOperationCursor
    },
  ): Promise<PlatformPage<SupportOperation>>
  listDeliveryCircuits(
    input: SupportReader & { requestId: string },
  ): Promise<SupportDeliveryCircuit[]>
  jobHealth(input: SupportReader & { requestId: string }): Promise<SupportJobHealth>
}

/**
 * What needs attention: `HU-BO-005`.
 *
 * Counters only, each gated by the duty of the screen it leads to. Which notices an
 * operator sees, and what counts as repeated, is decided in PostgreSQL.
 */
export type SupportAttentionPanel = AllfitV1Schemas['SupportAttentionPanel']

export interface SupportAttentionDatabase {
  read(input: SupportReader & { requestId: string }): Promise<SupportAttentionPanel>
}

/**
 * How the business is going: `HU-BO-004`.
 *
 * Counts with the period they were measured over. A figure the platform cannot
 * compute is absent with a reason, and a count of people below the declared
 * minimum is withheld — neither is zero. Which is which is decided in PostgreSQL.
 */
export type SupportBusinessPanel = AllfitV1Schemas['SupportBusinessPanel']

/** What the assistant's rules would open: `HU-BO-038`. The same duty, and sums only too. */
export type SignalCensus = AllfitV1Schemas['SignalCensus']

/** What the assistant did and wrote in shadow: `HU-BO-039`. Each text logs who it is about. */
export type AssistantRuns = AllfitV1Schemas['AssistantRuns']
export type AssistantShadowText = AllfitV1Schemas['AssistantShadowText']

/** A text as the database keeps it: with references, before its figures are painted. */
export interface KeptShadowText extends Omit<AssistantShadowText, 'message' | 'for_person'> {
  message: string
  for_person: string | null
  figures: unknown
  /** Null when the text is about no movement; a null name is one that somebody named. */
  movement: { name: string | null } | null
}
export type KeptAssistantRuns = Omit<AssistantRuns, 'texts'> & { texts: KeptShadowText[] }

/** How the assistant is doing, in five figures: `HU-BO-040`. The same duty, and sums only. */
export type AssistantFigures = AllfitV1Schemas['AssistantFigures']

/** What the assistant spent, by role and model: `HU-BO-041`. The same duty, and sums only. */
export type AssistantSpend = AllfitV1Schemas['AssistantSpend']

export interface SupportBusinessDatabase {
  read(input: SupportReader & { requestId: string }): Promise<SupportBusinessPanel>
  readSignalCensus(input: SupportReader & { requestId: string }): Promise<SignalCensus>
  readAssistantRuns(input: SupportReader & { requestId: string }): Promise<KeptAssistantRuns>
  readAssistantFigures(input: SupportReader & { requestId: string }): Promise<AssistantFigures>
  readAssistantSpend(input: SupportReader & { requestId: string }): Promise<AssistantSpend>
}

/**
 * Break-glass windows: `OP-SUP-001` through `OP-SUP-004`.
 *
 * The vocabularies are repeated here only so a malformed request is answered 422
 * rather than becoming a database error. Everything that makes break-glass safe —
 * the derived tier, the quorum, the independence of approvers, the immutability of
 * the file, the evidence of every attempt — lives in PostgreSQL.
 *
 * Note what is absent from `BreakGlassRequestInput`: the tier, the approval count
 * and the duration. A client cannot ask for the cheap ones because the shape has
 * nowhere to say it.
 */
export type BreakGlassRequest = AllfitV1Schemas['BreakGlassRequest']
export type BreakGlassRequestCreate = AllfitV1Schemas['BreakGlassRequestCreate']
export type BreakGlassCategory = AllfitV1Schemas['BreakGlassCategory']
export type BreakGlassPurpose = AllfitV1Schemas['BreakGlassPurpose']
export type BreakGlassStatus = AllfitV1Schemas['BreakGlassStatus']
export type BreakGlassExercise = AllfitV1Schemas['BreakGlassExercise']
export type BreakGlassExerciseOutcome = AllfitV1Schemas['BreakGlassExerciseOutcome']

export const BREAK_GLASS_CATEGORIES: readonly BreakGlassCategory[] = [
  'relationship_training',
  'prior_training_history',
  'nutrition_guidance',
  'body_progress',
  'health_context',
  'nutrition_intake',
]

export const BREAK_GLASS_PURPOSES: readonly BreakGlassPurpose[] = [
  'service_dispute',
  'legal_or_regulatory_obligation',
  'customer_support_request',
  'security_investigation',
  'authorized_quality_review',
]

export const BREAK_GLASS_STATUSES: readonly BreakGlassStatus[] = [
  'requested',
  'approved',
  'rejected',
  'closed',
  'expired',
]

export interface BreakGlassCommandResult {
  resource: BreakGlassRequest
  replayed: boolean
}

export type BreakGlassReviewOutcome = 'justified' | 'unjustified' | 'incident_opened'

export const BREAK_GLASS_REVIEW_OUTCOMES: readonly BreakGlassReviewOutcome[] = [
  'justified',
  'unjustified',
  'incident_opened',
]

export type BreakGlassReview = AllfitV1Schemas['BreakGlassReview']

export interface BreakGlassReviewResult {
  resource: BreakGlassReview
  replayed: boolean
}

export interface BreakGlassDatabase {
  request(
    input: PlatformCommandContext & {
      actorPersonId: string
      actorSessionId: string
      publication: BreakGlassRequestCreate
    },
  ): Promise<BreakGlassCommandResult>
  exercise(input: {
    actorPersonId: string
    actorSessionId: string
    breakGlassRequestId: string
    category: BreakGlassCategory
    resourceType: string
    resourceId?: string
    before?: { startedAt: string; id: string }
    requestTraceId: string
  }): Promise<BreakGlassExerciseOutcome>
  close(
    input: PlatformCommandContext & {
      actorPersonId: string
      actorSessionId: string
      breakGlassRequestId: string
    },
  ): Promise<BreakGlassCommandResult>
  review(
    input: PlatformCommandContext & {
      actorPersonId: string
      actorSessionId: string
      breakGlassRequestId: string
      outcome: BreakGlassReviewOutcome
    },
  ): Promise<BreakGlassReviewResult>
  reviewQueue(input: {
    actorPersonId: string
    actorSessionId: string
    requestId: string
    limit: number
  }): Promise<BreakGlassReview[]>
  list(input: {
    actorPersonId: string
    actorSessionId: string
    requestId: string
    mine: boolean
    status?: BreakGlassStatus
    limit: number
  }): Promise<BreakGlassRequest[]>
}
