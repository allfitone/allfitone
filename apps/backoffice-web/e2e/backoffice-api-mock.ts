import type { BrowserContext, Route } from '@playwright/test'
import type { AllfitV1Schemas } from '@allfitone/contracts'

type SignalCensus = AllfitV1Schemas['SignalCensus']
type AssistantRuns = AllfitV1Schemas['AssistantRuns']
type AssistantFigures = AllfitV1Schemas['AssistantFigures']
type AssistantFiguresLine = AllfitV1Schemas['AssistantFiguresLine']
type AssistantSpend = AllfitV1Schemas['AssistantSpend']

const BACKOFFICE_ORIGIN = 'http://127.0.0.1:3102'

export interface BackofficeFixture {
  session?: SessionFixture | undefined
  attempt?: AttemptFixture | undefined
  passwordOutcome?: 'challenge' | 'enrollment' | 'unauthenticated' | 'disabled' | 'rate-limited'
  totpOutcome?: 'success' | 'invalid' | 'network-lost-after-success' | 'rate-limited'
  invalidTotpCount?: number
  /** `true` loses one sign-out; `always` keeps losing them until a test clears it. */
  logoutFails?: boolean | 'always'
  sessionUnavailable?: boolean
  platformAccess?: PlatformAccessFixture
  resultContracts?: ResultContractFixture
  catalogue?: CatalogueFixture
  support?: SupportFixture
  supportPayments?: SupportPaymentsFixture
  diagnosis?: DiagnosisFixture
  scopes?: ScopeFixture
  accessLog?: AccessLogFixture
  erasureRequests?: ErasureRequestFixture
  /** The holds the legal hold screen lists; a command moves them as the server would. */
  legalHolds?: LegalHoldFixture[]
  legalHoldsRefusal?: { status: number; code: string }
  organizationDirectory?: OrganizationDirectoryFixture
  organizationHandover?: OrganizationHandoverFixture
  organizationFiles?: OrganizationFileFixture
  guestQuota?: { refusal?: { status: number; code: string } }
  waitlist?: WaitlistFixture
  teamInvitations?: TeamInvitationFixture
  clientInvitations?: ClientInvitationFixture
  accountRecovery?: AccountRecoveryFixture
  globalCatalogue?: GlobalCatalogueFixture
  platformPlans?: PlatformPlansFixture
  attention?: AttentionFixture
  billingFollowUp?: BillingFollowUpFixture
  business?: BusinessFixture
  signalCensus?: SignalCensusFixture
  assistantRuns?: AssistantRunsFixture
  assistantFigures?: AssistantFiguresFixture
  assistantSpend?: AssistantSpendFixture
  verification?: VerificationFixture
  breakGlass?: BreakGlassFixture
  requests: MockRequest[]
}

/**
 * The published permission definitions. Publishing appends a version rather than
 * replacing one, because that is what the real command does and the screen's whole
 * point is that an older version survives.
 */
export interface ScopeFixture {
  refusal?: { status: number; code: string }
  definitions: ScopeDefinitionFixture[]
}

export interface ScopeDefinitionFixture {
  id: string
  scope_code: string
  version_number: number
  status: string
  published_at: string | null
  rules: Array<{
    resource: string
    field: string
    data_classification_code: string
    max_action: 'read' | 'contribute'
    is_excluded: boolean
    historical_readable: boolean
  }>
}

export function scopeDefinition(
  overrides: Partial<ScopeDefinitionFixture> = {},
): ScopeDefinitionFixture {
  return {
    id: nextAssignmentId(),
    scope_code: 'body_progress',
    version_number: 1,
    status: 'published',
    published_at: new Date(Date.now() - 86_400_000).toISOString(),
    rules: [
      {
        resource: 'execution.body_measurements',
        field: 'weight_kg',
        data_classification_code: 'body',
        max_action: 'read',
        is_excluded: false,
        historical_readable: true,
      },
      {
        resource: 'nutrition.intake_entries',
        field: '*',
        data_classification_code: 'nutrition',
        max_action: 'read',
        is_excluded: true,
        historical_readable: false,
      },
    ],
    ...overrides,
  }
}

/**
 * Break-glass files.
 *
 * This mock reproduces the *command's* rules, not the screen's expectations. Asking
 * opens the window for sixty minutes with no approval (ADR-046); only the requester
 * exercises it; and a denied attempt still answers 200 with its reason. A mock more
 * permissive than the real command would let the screen pass while production
 * refused — which is the whole failure this file exists to prevent.
 */
export interface BreakGlassReviewFixture {
  request_id: string
  case_reference: string
  purpose: string
  categories: string[]
  sensitivity_tier: string
  requester_person_id: string
  subject_person_id: string
  exercise_count: number
  first_exercised_at: string | null
  review_due_at: string | null
  overdue: boolean
  reviewed_at: string | null
  reviewed_by_person_id: string | null
  review_outcome: string | null
  reviewed_late: boolean | null
}

/** Hours back from now, so a fixture is overdue because of its age and not a date. */
export function reviewRecord(
  caseReference: string,
  hoursAgo: number,
  overrides: Partial<BreakGlassReviewFixture> = {},
): BreakGlassReviewFixture {
  const used = new Date(Date.now() - hoursAgo * 3_600_000)
  return {
    request_id: `019c2000-0000-7000-8000-0000000003${String(hoursAgo).padStart(2, '0')}`,
    case_reference: caseReference,
    purpose: 'customer_support_request',
    categories: ['prior_training_history'],
    sensitivity_tier: 'standard',
    requester_person_id: '019c2000-0000-7000-8000-000000000003',
    subject_person_id: '019c2000-0000-7000-8000-000000000006',
    exercise_count: 2,
    first_exercised_at: used.toISOString(),
    review_due_at: new Date(used.getTime() + 24 * 3_600_000).toISOString(),
    overdue: hoursAgo > 24,
    reviewed_at: null,
    reviewed_by_person_id: null,
    review_outcome: null,
    reviewed_late: null,
    ...overrides,
  }
}

export interface BreakGlassFixture {
  refusal?: { status: number; code: string }
  /** The cases that were exercised and still owe a review. */
  reviews?: BreakGlassReviewFixture[]
  reviewRefusal?: { status: number; code: string }
  nextCommandFailure?: { status: number; code: string } | undefined
  /**
   * The reason the next exercise is denied, consumed once. It stands for the real
   * race the screen cannot prevent: the duty is withdrawn, or the window lapses,
   * between the answer that offered the read and the click that took it.
   */
  nextExerciseDenial?: string | undefined
  /** What the subject has recorded. Only a body_progress read returns it. */
  bodyProgress?: BodyProgressRecordFixture[]
  /** The days the subject has body photos, and how many; never a photo. */
  bodyPhotoDays?: { taken_on: string; photos: number }[]
  /** What the subject has declared. Only a health_context read returns it. */
  healthContext?: HealthContextClaimFixture[]
  /** What the subject has eaten. Only a nutrition_intake read returns it. */
  meals?: BreakGlassMealFixture[]
  /** What the subject has trained. Only a prior_training_history read returns it. */
  sessions?: BreakGlassSessionFixture[]
  /** What her own programmes plan; a prior_training_history read returns it. */
  ownAgenda?: BreakGlassAgendaFixture[]
  /** Sessions and plan under a gym; a relationship_training read returns them. */
  gymSessions?: BreakGlassSessionFixture[]
  gymAgenda?: BreakGlassAgendaFixture[]
  /** HU-BO-008: the sessions older than the first page, answered to a read sent `before`. */
  olderSessions?: BreakGlassSessionFixture[]
  /** HU-BO-008 c4: what she hid from a gym, beside the sessions of either training read. */
  hiddenSessions?: {
    executed_session_id: string
    relationship_id: string
    organization_id: string
    organization_name: string
    hidden_at: string
  }[]
  files: BreakGlassFileFixture[]
}

export interface ErasureRequestFixture {
  refusal?: { status: number; code: string }
  /** The answer the next hold command gets, consumed once. */
  nextHoldRefusal?: { status: number; code: string } | undefined
  requests: ErasureRequestEntryFixture[]
  /** Rows per page; the real read answers 50. */
  pageSize?: number
}

export interface LegalHoldFixture {
  id: string
  subject_person_id: string | null
  data_classification_codes: string[]
  scope_description: string
  reason_code: string
  case_reference: string
  valid_from: string
  valid_to: string
  status: 'active' | 'released' | 'lapsed'
  applied_by_person_id: string
  released_at: string | null
  released_by_person_id: string | null
  lapsed_at: string | null
  suspended_items: number
  items: number
}

export interface ErasureRequestEntryFixture {
  id: string
  subject_person_id: string
  origin: string
  status: string
  opened_at: string
  closed_at: string | null
  due_at: string
  pending_items: number
  suspended_items: number
  resolved_items: number
  categories: {
    data_classification_code: string
    action: string
    status: string
    items: number
    item_ids: string[]
    result: string | null
    executed_at: string | null
    retained_until: string | null
    hold: { id: string; reason_code: string; valid_to: string } | null
  }[]
}

export interface BreakGlassMealFixture {
  id: string
  occurred_at: string
  local_date: string
  timezone: string
  meal_type: string
  note: string | null
  revision_number: number
  has_media: boolean
  items: Array<{
    position: number
    name: string
    quantity: number | null
    quantity_unit: string | null
    nutrients: Array<{ nutrient_code: string; value: number; unit: string }>
  }>
}

export interface BreakGlassAgendaFixture {
  scheduled_at: string
  timezone: string
  status: 'scheduled' | 'paused' | 'cancelled' | 'completed'
  program_day: number
  program_title: string
  from_gym: boolean
}

export interface BreakGlassSessionFixture {
  id: string
  activity_type_code: string
  activity_type_name: string
  discipline_code: string
  started_at: string
  ended_at: string | null
  timezone: string
  status: string
  validation_status: string
  requested_level: string
  achieved_level: string | null
  revision_number: number
  capture_source: string
  contract: { id: string; version: number }
  segments: Array<{ position: number; activity_type_code: string }>
  strength_sets: Array<{
    segment_position: number
    order: number
    movement_id: string | null
    movement_name: string | null
    achieved_reps: number | null
    load: { value: number; unit: string } | null
    rpe: number | null
  }>
  endurance_laps: Array<{
    segment_position: number
    lap_number: number
    distance: { value: number; unit: string }
    duration_seconds: number
  }>
  // Optional: a server older than the screen answers without them.
  interval_results?: Array<{
    segment_position: number | null
    interval_number: number
    work_duration_seconds: number
    rest_duration_seconds: number | null
    achieved_repetitions: number | null
    distance: { value: number; unit: string } | null
    completed: boolean | null
  }>
  round_results?: Array<{
    segment_position: number | null
    round_number: number
    activity_family: 'strength' | 'endurance' | 'interval' | 'mobility'
    completed_repetitions: number | null
    duration_seconds: number | null
    distance: { value: number; unit: string } | null
    load: { value: number; unit: string } | null
  }>
  mobility_results?: Array<{
    segment_position: number | null
    sequence_position: number
    movement_id: string | null
    movement_name: string | null
    side: 'left' | 'right' | 'bilateral' | 'not_applicable' | null
    hold_duration_seconds: number | null
    completed_repetitions: number | null
  }>
}

export interface HealthContextClaimFixture {
  id: string
  context_type: string
  description: string
  body_area: string | null
  provenance: string
  valid_from: string
  valid_to: string | null
  recorded_at: string
}

export interface BodyProgressRecordFixture {
  id: string
  metric_code: string
  value: number
  unit_code: string
  original_value: number | null
  original_unit_code: string | null
  measured_on: string
  has_media: boolean
  recorded_at: string
}

export interface BreakGlassFileFixture {
  id: string
  requester_person_id: string
  subject_person_id: string
  categories: string[]
  purpose: string
  case_reference: string
  sensitivity_tier: 'standard' | 'restricted'
  required_approvals: number
  requested_duration_minutes: number
  requested_at: string
  request_expires_at: string
  status: string
  window_starts_at: string | null
  window_ends_at: string | null
  closed_at: string | null
  reviewed_at: string | null
  review_outcome: string | null
  approvals: Array<{
    approver_person_id: string
    decision: 'approved' | 'rejected'
    reason_code: string
    decided_at: string
  }>
  exercise_count: number
  /**
   * Whether the viewer opened this file. `viewer_can_exercise` is derived from it on
   * every answer, never set by a test, so a spec cannot grant itself a button the
   * server would withhold.
   */
  viewer_is_requester: boolean
}

export const BREAK_GLASS_PEER_ID = '019a4000-0000-7000-8000-000000000001'

const BREAK_GLASS_RESTRICTED = ['body_progress', 'health_context', 'nutrition_intake']

function breakGlassTier(categories: string[]): 'standard' | 'restricted' {
  return categories.some((category) => BREAK_GLASS_RESTRICTED.includes(category))
    ? 'restricted'
    : 'standard'
}

const BREAK_GLASS_WINDOW_MINUTES = 60

/** A window opened `minutesAgo` minutes ago, the way asking opens one since ADR-046. */
export function breakGlassFile(
  overrides: Partial<BreakGlassFileFixture> = {},
  minutesAgo = 1,
): BreakGlassFileFixture {
  const categories = overrides.categories ?? ['nutrition_guidance']
  const opened = Date.now() - minutesAgo * 60_000
  return {
    id: nextAssignmentId(),
    requester_person_id: ACTOR_PERSON_ID,
    subject_person_id: SUBJECT_PERSON_ID,
    categories,
    purpose: 'customer_support_request',
    case_reference: 'CASE-2026-001',
    sensitivity_tier: breakGlassTier(categories),
    required_approvals: 0,
    requested_duration_minutes: BREAK_GLASS_WINDOW_MINUTES,
    requested_at: new Date(opened).toISOString(),
    request_expires_at: new Date(opened + 30 * 60_000).toISOString(),
    status: 'approved',
    window_starts_at: new Date(opened).toISOString(),
    window_ends_at: new Date(opened + BREAK_GLASS_WINDOW_MINUTES * 60_000).toISOString(),
    closed_at: null,
    reviewed_at: null,
    review_outcome: null,
    approvals: [],
    exercise_count: 0,
    viewer_is_requester: true,
    ...overrides,
  }
}

/** An open window with `minutes` left, so the countdown has something to say. */
export function openBreakGlassWindow(
  minutes: number,
  overrides: Partial<BreakGlassFileFixture> = {},
): BreakGlassFileFixture {
  return breakGlassFile(overrides, BREAK_GLASS_WINDOW_MINUTES - minutes)
}

/** A request asked for before ADR-046 that nobody approved: it can only lapse. */
export function legacyPendingBreakGlass(
  overrides: Partial<BreakGlassFileFixture> = {},
): BreakGlassFileFixture {
  const now = Date.now()
  return breakGlassFile({
    required_approvals: 1,
    requested_duration_minutes: 30,
    requested_at: new Date(now - 120_000).toISOString(),
    request_expires_at: new Date(now + 1_680_000).toISOString(),
    status: 'requested',
    window_starts_at: null,
    window_ends_at: null,
    ...overrides,
  })
}

/**
 * The access log.
 *
 * The mock applies the filters and the per-case disqualification the way the two
 * closed queries do, and counts what it removed. A mock that returned a canned
 * page would let the screen pass while hiding the one failure that matters: an
 * incomplete answer that looks complete.
 */
export interface AccessLogFixture {
  refusal?: { status: number; code: string }
  events: AccessLogEventFixture[]
}

export interface AccessLogEventFixture {
  actor_person_id: string | null
  subject_person_id: string | null
  resource: string
  resource_id: string | null
  purpose: string
  result: string
  scope_code: string | null
  scope_version: number | null
  access_mode: string
  occurred_at: string
  /**
   * Whether this record belongs to a break-glass window the viewing auditor
   * requested or approved. The server derives it from the evidence rows; here it
   * is declared, because the E2E has no break-glass case to derive it from.
   */
  withheld_from_viewer?: boolean
}

export function accessEvent(overrides: Partial<AccessLogEventFixture> = {}): AccessLogEventFixture {
  return {
    actor_person_id: SUBJECT_PERSON_ID,
    subject_person_id: SUPPORT_SUBJECT_ID,
    resource: 'support.person_operational_state',
    resource_id: null,
    purpose: 'customer_support_request',
    result: 'allowed',
    scope_code: null,
    scope_version: null,
    access_mode: 'organization_operational',
    occurred_at: new Date(Date.now() - 3_600_000).toISOString(),
    withheld_from_viewer: false,
    ...overrides,
  }
}

/**
 * The organization directory.
 *
 * The mock keeps the closed read's rules rather than the screen's expectations: a
 * search shorter than two characters or an unknown state is refused, the search
 * matches the display name only and literally, and pages follow the name order
 * through an opaque cursor. Each organization carries a legal name so a test can
 * prove it is neither searched nor returned.
 */
export interface OrganizationDirectoryFixture {
  refusal?: { status: number; code: string }
  pageSize?: number
  organizations: DirectoryOrganizationFixture[]
}

export type DirectoryOrganizationStatus =
  'unclaimed' | 'active' | 'suspended' | 'closed' | 'cancelled'

export interface DirectoryOrganizationFixture {
  organization_id: string
  display_name: string
  legal_name: string
  type_code: string
  type_name: string
  status: DirectoryOrganizationStatus
  created_at: string
  claimed_at: string | null
  cancelled_at: string | null
  active_member_count: number
  site_count: number
  people_served: number
  awaiting_activation: boolean
}

// `awaiting_activation` is a filter, not a state: those gyms are `active` (TECH-403).
const DIRECTORY_STATUSES: readonly string[] = [
  'unclaimed',
  'active',
  'closed',
  'cancelled',
  'awaiting_activation',
]
let directorySequence = 0

/** The lifecycle dates follow the state, the way the table's check constraint requires. */
export function directoryOrganization(
  overrides: Partial<DirectoryOrganizationFixture> = {},
): DirectoryOrganizationFixture {
  directorySequence += 1
  const status = overrides.status ?? 'active'
  const createdAt = new Date(Date.now() - 30 * 86_400_000).toISOString()
  return {
    organization_id: `019a6000-0000-7000-8000-${String(directorySequence).padStart(12, '0')}`,
    display_name: `Gimnasio ${directorySequence}`,
    legal_name: `Razón social ${directorySequence} S.A.S.`,
    type_code: 'gym',
    type_name: 'Equipo',
    status,
    created_at: createdAt,
    claimed_at: status === 'active' || status === 'closed' ? createdAt : null,
    cancelled_at: status === 'cancelled' ? new Date(Date.now() - 86_400_000).toISOString() : null,
    active_member_count: status === 'active' ? 1 : 0,
    site_count: 1,
    people_served: 3,
    awaiting_activation: false,
    ...overrides,
  }
}

/**
 * The Allfit Space waitlist as the team reviews it.
 *
 * The mock answers as the database does: newest first, a search over name, email and
 * code, and a fraud mark that takes the number away, hands it to the earliest-confirmed
 * sign-up that waits, and stops counting for the inviter. Taking the mark back returns
 * the sign-up to what it was and puts it back in line for a number. It refuses a query it
 * cannot read rather than ignoring it.
 *
 * It keeps answering what the list's referrals left on a sign-up (its code, who invited
 * it, its counts, a discard on joining), because the API still does. The screen shows
 * none of it.
 */
export interface WaitlistFixture {
  refusal?: { status: number; code: string }
  /** Refuses the fraud mark alone, so the list still reads. */
  markRefusal?: { status: number; code: string }
  /** Drops the answer of the next mark after applying it, like a connection lost. */
  loseNextMarkAnswer?: boolean
  /** Refuses the withdrawal of a mark alone. */
  withdrawalRefusal?: { status: number; code: string }
  /** Drops the answer of the next withdrawal after applying it. */
  loseNextWithdrawalAnswer?: boolean
  pageSize?: number
  signups: WaitlistSignupFixture[]
}

export interface WaitlistSignupFixture {
  id: string
  name: string
  email: string
  language: 'es' | 'en'
  referral_code: string
  joined_at: string
  confirmed_at: string | null
  founding_number: number | null
  /** What the link named, as stored: lower case, or null. */
  source: string | null
  invited_by_id: string | null
  discard_reason: 'self_referral' | 'same_device' | 'fraud' | null
  fraud: {
    reason: string
    marked_at: string
    previous_discard_reason: 'self_referral' | 'same_device' | null
    withheld_founding_number: number | null
  } | null
  fraud_withdrawal: { reason: string; withdrawn_at: string } | null
  referrals_sharing_connection: number
  has_space_account: boolean
}

let waitlistSequence = 0

/** Sign-ups are created oldest first: each one joins a minute after the one before. */
export function waitlistSignup(
  overrides: Partial<WaitlistSignupFixture> = {},
): WaitlistSignupFixture {
  waitlistSequence += 1
  const joinedAt = new Date(Date.UTC(2026, 10, 14, 15, waitlistSequence)).toISOString()
  const confirmed = overrides.confirmed_at !== null
  return {
    id: `019a7700-0000-7000-8000-${String(waitlistSequence).padStart(12, '0')}`,
    name: `Persona ${waitlistSequence}`,
    email: `persona${waitlistSequence}@example.com`,
    language: 'es',
    referral_code: `CODE${String(waitlistSequence).padStart(4, '0')}`,
    joined_at: joinedAt,
    confirmed_at: confirmed ? new Date(Date.parse(joinedAt) + 120_000).toISOString() : null,
    founding_number: null,
    source: null,
    invited_by_id: null,
    discard_reason: null,
    fraud: null,
    fraud_withdrawal: null,
    referrals_sharing_connection: 0,
    has_space_account: false,
    ...overrides,
  }
}

/**
 * Gym files.
 *
 * The mock returns the projection as the database closes it: identifiers and roles,
 * never names, a natural person's address withheld, and what has no table yet as
 * `not_modelled`. It refuses a query it cannot read rather than ignoring it.
 */
export interface OrganizationFileFixture {
  refusal?: { status: number; code: string }
  suspensionRefusal?: { status: number; code: string }
  files: OrganizationFileRecordFixture[]
}

export interface OrganizationFileRecordFixture {
  organization: {
    organization_id: string
    display_name: string
    type_code: 'professional_practice' | 'gym' | 'studio'
    type_name: string
    status: 'unclaimed' | 'active' | 'suspended' | 'closed' | 'cancelled'
    party_kind: 'natural_person' | 'legal_entity'
    legal_name: string | null
    created_at: string
    claimed_at: string | null
    cancelled_at: string | null
  }
  owner: { person_id: string; membership_id: string; since: string } | null
  team: Array<{
    membership_id: string
    person_id: string
    roles: Array<'owner' | 'admin' | 'coach' | 'staff'>
    joined_at: string
  }>
  team_counts: { active: number; terminated: number }
  team_truncated: boolean
  sites: Array<{
    site_id: string
    name: string
    address: string | null
    address_withheld: boolean
    status: 'active' | 'inactive'
  }>
  people_served: number
  relationship_counts: { active: number; terminated: number }
  plans: Array<{
    plan_id: string
    name: string
    version_id: string
    version_number: number
    amount_minor: number
    currency_code: string
    billing_period: 'month' | 'year'
    subscribers: number
  }>
  payment_method: { connected: boolean; provider: string | null; connected_at: string | null }
  premium: {
    gives_pro: boolean
    reason:
      | 'no_published_pro_version'
      | 'organization_not_active'
      | 'organization_awaiting_activation'
      | null
  }
  guest_quota: GuestQuotaFixture
  suspension: SuspensionFixture
  activation: ActivationFixture
}

/** TECH-403: whether a gym created in Studio still waits for Allfit before it takes clients. */
export interface ActivationFixture {
  organization_id: string
  awaiting_activation: boolean
  requested_at: string | null
  activated_at: string | null
}

/** A gym that never waited: one Allfit created, or one older than the rule. */
function activationRecord(organizationId: string): ActivationFixture {
  return {
    organization_id: organizationId,
    awaiting_activation: false,
    requested_at: null,
    activated_at: null,
  }
}

export interface GuestQuotaFixture {
  organization_id: string
  seats: number | null
  agreement_reference: string | null
  occupied: number
  relationships_active: number
  invitations_pending: number
  places_left: number | null
  over_quota: boolean
  last_change: {
    at: string
    by_person_id: string
    by_name: string | null
    by_duty_assignment_id: string
    previous_seats: number | null
    agreement_reference: string | null
  } | null
  history: Array<{
    at: string
    by_person_id: string
    by_name: string | null
    seats: number | null
    previous_seats: number | null
    agreement_reference: string | null
  }>
}

/** A gym nobody has sold a number to: no limit, and no decision behind it. */
export interface SuspensionPeriodFixture {
  suspension_id: string
  reason_code: string
  started_at: string
  started_by_person_id: string
  started_by_name: string | null
  ended_at: string | null
  ended_by_person_id: string | null
  ended_by_name: string | null
}

export interface SuspensionFixture {
  organization_id: string
  status: string
  suspended: boolean
  suspended_at: string | null
  current: {
    suspension_id: string
    reason_code: string
    started_at: string
    started_by_person_id: string
    started_by_name: string | null
    people_blocked: number
  } | null
  history: SuspensionPeriodFixture[]
}

export function suspensionRecord(
  organizationId: string,
  overrides: Partial<SuspensionFixture> = {},
): SuspensionFixture {
  return {
    organization_id: organizationId,
    status: 'active',
    suspended: false,
    suspended_at: null,
    current: null,
    history: [],
    ...overrides,
  }
}

export function guestQuotaRecord(
  organizationId: string,
  overrides: Partial<GuestQuotaFixture> = {},
): GuestQuotaFixture {
  return {
    organization_id: organizationId,
    seats: null,
    agreement_reference: null,
    occupied: 3,
    relationships_active: 2,
    invitations_pending: 1,
    places_left: null,
    over_quota: false,
    last_change: null,
    history: [],
    ...overrides,
  }
}

let fileSequence = 0

export function organizationFileRecord(
  overrides: Partial<OrganizationFileRecordFixture> = {},
): OrganizationFileRecordFixture {
  fileSequence += 1
  const suffix = String(fileSequence).padStart(12, '0')
  return {
    organization: {
      organization_id: `019a9200-0000-7000-8000-${suffix}`,
      display_name: `Ficha Norte ${fileSequence}`,
      type_code: 'gym',
      type_name: 'Equipo',
      status: 'active',
      party_kind: 'legal_entity',
      legal_name: 'Norte Fitness SAS',
      created_at: '2026-06-01T12:00:00.000Z',
      claimed_at: '2026-06-01T12:00:00.000Z',
      cancelled_at: null,
    },
    owner: null,
    team: [],
    team_counts: { active: 0, terminated: 0 },
    team_truncated: false,
    sites: [],
    people_served: 3,
    relationship_counts: { active: 3, terminated: 1 },
    plans: [
      {
        plan_id: `019a9300-0000-7000-8000-${suffix}`,
        name: 'Mensual',
        version_id: `019a9400-0000-7000-8000-${suffix}`,
        version_number: 1,
        amount_minor: 12000000,
        currency_code: 'COP',
        billing_period: 'month',
        subscribers: 2,
      },
    ],
    payment_method: {
      connected: true,
      provider: 'mercado_pago',
      connected_at: '2026-06-02T12:00:00.000Z',
    },
    premium: { gives_pro: true, reason: null },
    guest_quota: guestQuotaRecord(`019a9200-0000-7000-8000-${suffix}`),
    suspension: suspensionRecord(`019a9200-0000-7000-8000-${suffix}`),
    activation: activationRecord(`019a9200-0000-7000-8000-${suffix}`),
    ...overrides,
  }
}

/**
 * Organization handovers.
 *
 * The mock keeps the commands' rules rather than the screen's expectations: a
 * natural person is never named, only an organization nobody claimed is resent or
 * cancelled, cancelling converges, a live invitation is resent as it is and a lapsed
 * one is replaced, and a repeated command id returns the same gym instead of a
 * second one.
 */
export interface OrganizationHandoverFixture {
  refusal?: { status: number; code: string }
  /** Consumed once: the owner accepts between the screen loading and the command. */
  nextCommandClaimedElsewhere?: boolean | undefined
  /** Consumed once: the creation reaches the server but its answer is lost. */
  nextCreateNetworkFailure?: boolean | undefined
  handovers: HandoverRecordFixture[]
  createdByCommand?: Record<string, string>
}

export interface HandoverRecordFixture {
  organization_id: string
  display_name: string
  type_code: 'professional_practice' | 'gym' | 'studio'
  type_name: string
  party_kind: 'natural_person' | 'legal_entity'
  legal_name: string | null
  status: 'unclaimed' | 'active' | 'suspended' | 'closed' | 'cancelled'
  created_at: string
  claimed_at: string | null
  cancelled_at: string | null
  created_by: { person_id: string; name: string | null } | null
  cancelled_by: { person_id: string; name: string | null } | null
  site: { site_id: string; name: string; address: string | null; address_withheld: boolean } | null
  invitation: {
    invitation_id: string
    status: 'pending' | 'completed' | 'revoked' | 'expired'
    intent_status: 'pending' | 'accepted' | 'rejected' | 'revoked' | 'expired'
    contact_hint: string
    expires_at: string
  } | null
}

let handoverSequence = 0

export function handoverRecord(
  overrides: Partial<HandoverRecordFixture> = {},
): HandoverRecordFixture {
  handoverSequence += 1
  const suffix = String(handoverSequence).padStart(12, '0')
  return {
    organization_id: `019a7000-0000-7000-8000-${suffix}`,
    display_name: `Gimnasio entregado ${handoverSequence}`,
    type_code: 'gym',
    type_name: 'Equipo',
    party_kind: 'legal_entity',
    legal_name: 'Entregado SAS',
    status: 'unclaimed',
    created_at: new Date(Date.now() - 86_400_000).toISOString(),
    claimed_at: null,
    cancelled_at: null,
    created_by: { person_id: '019a7000-0000-7000-8000-000000000004', name: 'Mateo Ciclo' },
    cancelled_by: null,
    site: null,
    invitation: {
      invitation_id: `019a7100-0000-7000-8000-${suffix}`,
      status: 'pending',
      intent_status: 'pending',
      contact_hint: 'o***@example.test',
      expires_at: new Date(Date.now() + 6 * 86_400_000).toISOString(),
    },
    ...overrides,
  }
}

/**
 * Credential verification.
 *
 * The mock keeps the command's rules rather than the screen's expectations: a
 * decision needs a result, a conflicted viewer is refused, a decided request
 * answers 409, and a lapsed source cannot produce verified. The validity is
 * derived here the way the server derives it, so a screen that tried to send one
 * would not change what comes back.
 */
export interface VerificationFixture {
  refusal?: { status: number; code: string }
  /** Consumed once: somebody else decides the request between load and submit. */
  nextDecisionDecidedElsewhere?: boolean | undefined
  requests: VerificationRequestFixture[]
  renewals: RenewalDueFixture[]
}

export interface VerificationRequestFixture {
  request_id: string
  kind: 'initial' | 'renewal' | 'name_change'
  requested_at: string
  credential_id: string
  credential_type_code: string
  credential_type_name: string
  issuer: string
  credential_name: string
  credential_identifier: string | null
  issued_on: string | null
  expires_on: string | null
  verification_url: string | null
  holder_person_id: string
  holder_given_name: string
  holder_family_name: string
  suggested_method: 'official_registry_lookup' | 'issuer_confirmation'
  previous_result: string | null
  previous_valid_to: string | null
  viewer_can_decide: boolean
  status: 'pending' | 'resolved' | 'cancelled'
}

export interface RenewalDueFixture {
  credential_id: string
  credential_type_code: string
  credential_type_name: string
  credential_name: string
  issuer: string
  holder_person_id: string
  holder_given_name: string
  holder_family_name: string
  last_valid_to: string
}

export function verificationRequest(
  overrides: Partial<VerificationRequestFixture> = {},
): VerificationRequestFixture {
  return {
    request_id: nextAssignmentId(),
    kind: 'initial',
    requested_at: new Date(Date.now() - 86_400_000).toISOString(),
    credential_id: nextAssignmentId(),
    credential_type_code: 'professional_license',
    credential_type_name: 'Licencia o matrícula profesional',
    issuer: 'Colegio Colombiano de Fisioterapeutas',
    credential_name: 'Tarjeta profesional',
    credential_identifier: 'TP-12345',
    issued_on: '2019-06-01',
    expires_on: null,
    verification_url: 'https://registro.example.test/TP-12345',
    holder_person_id: SUBJECT_PERSON_ID,
    holder_given_name: 'Valentina',
    holder_family_name: 'Ríos',
    suggested_method: 'official_registry_lookup',
    previous_result: null,
    previous_valid_to: null,
    viewer_can_decide: true,
    status: 'pending',
    ...overrides,
  }
}

export function renewalDue(overrides: Partial<RenewalDueFixture> = {}): RenewalDueFixture {
  return {
    credential_id: nextAssignmentId(),
    credential_type_code: 'academic_degree',
    credential_type_name: 'Título académico',
    credential_name: 'Fisioterapia',
    issuer: 'Universidad Nacional',
    holder_person_id: SUBJECT_PERSON_ID,
    holder_given_name: 'Valentina',
    holder_family_name: 'Ríos',
    last_valid_to: new Date(Date.now() - 10 * 86_400_000).toISOString(),
    ...overrides,
  }
}

/**
 * A gym's team invitations. The mock reproduces the command's rules: a live
 * invitation is redelivered as itself, an expired resendable one is replaced by a new
 * one Allfit signs while the old one stops being resendable, and anything else is a
 * conflict.
 */
export interface TeamInvitationFixture {
  refusal?: { status: number; code: string }
  resendRefusal?: { status: number; code: string }
  /** Resends dropped by the network before any answer, consumed one per attempt. */
  lostResends?: number
  lists: Record<string, TeamInvitationRecordFixture[]>
}

export interface TeamInvitationRecordFixture {
  invitation_id: string
  state: 'pending' | 'expired' | 'accepted' | 'rejected' | 'revoked'
  proposed_role_code: 'admin' | 'coach' | 'staff'
  contact_hint: string
  created_at: string
  expires_at: string
  issued_by: 'member' | 'allfit'
  reissues_invitation_id: string | null
  resendable: boolean
  last_resent_at: string | null
}

export function teamInvitationRecord(
  overrides: Partial<TeamInvitationRecordFixture> = {},
): TeamInvitationRecordFixture {
  return {
    invitation_id: nextAssignmentId(),
    state: 'pending',
    proposed_role_code: 'coach',
    contact_hint: 'l***@example.test',
    created_at: new Date(Date.now() - 86_400_000).toISOString(),
    expires_at: new Date(Date.now() + 6 * 86_400_000).toISOString(),
    issued_by: 'member',
    reissues_invitation_id: null,
    resendable: true,
    last_resent_at: null,
    ...overrides,
  }
}

/**
 * The same shape for a gym's client invitations, which carry an offer instead of a
 * role. A reissue copies `scope_codes` exactly, because that is what the real command
 * does and what the database refuses to let it do otherwise.
 */
export interface ClientInvitationFixture {
  refusal?: { status: number; code: string }
  resendRefusal?: { status: number; code: string }
  /** Resends dropped by the network before any answer, consumed one per attempt. */
  lostResends?: number
  lists: Record<string, ClientInvitationRecordFixture[]>
}

export interface ClientInvitationRecordFixture {
  invitation_id: string
  state: 'pending' | 'expired' | 'accepted' | 'rejected' | 'revoked'
  scope_codes: string[]
  contact_hint: string
  created_at: string
  expires_at: string
  issued_by: 'member' | 'allfit'
  reissues_invitation_id: string | null
  resendable: boolean
  last_resent_at: string | null
}

export function clientInvitationRecord(
  overrides: Partial<ClientInvitationRecordFixture> = {},
): ClientInvitationRecordFixture {
  return {
    invitation_id: nextAssignmentId(),
    state: 'pending',
    scope_codes: ['body_progress', 'relationship_training'],
    contact_hint: 'c***@example.test',
    created_at: new Date(Date.now() - 86_400_000).toISOString(),
    expires_at: new Date(Date.now() + 6 * 86_400_000).toISOString(),
    issued_by: 'member',
    reissues_invitation_id: null,
    resendable: true,
    last_resent_at: null,
    ...overrides,
  }
}

/**
 * How the business is going. Whether a figure can be given at all is the
 * database's decision, so the fixture states the answer rather than deriving it.
 */
export interface BusinessFixture {
  refusal?: { status: number; code: string }
  panel?: BusinessPanelFixture
}

export interface SignalCensusFixture {
  refusal?: { status: number; code: string }
  census?: SignalCensus
}

/** Fourteen days measured, with one rule over its limit. */
export function signalCensusRecord(overrides: Partial<SignalCensus> = {}): SignalCensus {
  const rules: Array<[SignalCensus['rules'][number]['kind'], Record<string, number>, number[]]> = [
    ['missed-sessions', { sessions_in_a_row: 2, idle_days: 7 }, [11, 0.62, 0.314]],
    ['stalled-progress', { weeks: 3 }, [6, 0.31, 0.18]],
    ['performance-drop', { drop: 0.1, abandoned_in_a_row: 2 }, [2, 0.09, 0.06]],
    ['progress', { kept_weeks: 4 }, [8, 0.54, 0.22]],
    ['nutrition-gap', { days_not_logged: 3, days_away: 4 }, [7, 0.28, 0.16]],
    ['plan-ending', { days_left: 7 }, [3, 0.12, 0.08]],
  ]
  return {
    generated_at: new Date().toISOString(),
    minimum_aggregate: 5,
    days_needed: 14,
    signals_per_person_week_limit: 3,
    people_share_limit: 0.25,
    summary: { days_counted: 14, signals_per_person_week: 1.96, verdict: 'exceeded' },
    rules: rules.map(([kind, thresholds, [open = 0, perPerson = 0, most = 0]]) => ({
      kind,
      rule_version: 1,
      thresholds,
      people_open: open,
      signals_per_person_week: perPerson,
      people_share_most: most,
      verdict: most > 0.25 ? 'exceeded' : 'met',
    })),
    days: Array.from({ length: 14 }, (_, back) => ({
      census_on: new Date(Date.UTC(2026, 11, 22 - back)).toISOString().slice(0, 10),
      availability: 'available',
      counts: true,
      people_evaluated: 50 - back,
      people_active: 41 - back,
      people_open: 22 - (back % 4),
      signals_opened: 12 + (back % 5),
      people_unread: 0,
    })),
    ...overrides,
  }
}

export interface AssistantRunsFixture {
  refusal?: { status: number; code: string }
  runs?: AssistantRuns
}

export interface AssistantFiguresFixture {
  refusal?: { status: number; code: string }
  figures?: AssistantFigures
}

export interface AssistantSpendFixture {
  refusal?: { status: number; code: string }
  spend?: AssistantSpend
}

/** A month of beta: proposals cost the most, and photos and the summary have no ceiling. */
export function assistantSpendRecord(overrides: Partial<AssistantSpend> = {}): AssistantSpend {
  const model = 'bedrock/us.anthropic.claude-sonnet-4-6'
  return {
    generated_at: '2026-12-27T15:00:00.000Z',
    day: '2026-12-27',
    month_starts_on: '2026-12-01',
    previous_month_starts_on: '2026-11-01',
    total: {
      month_requests: 1418,
      today_usd: 0.5527,
      month_usd: 19.3374,
      previous_month_usd: 4.31,
    },
    lines: [
      {
        role: 'signal-response',
        model,
        month_requests: 942,
        today_usd: 0.41,
        month_usd: 11.8023,
        previous_month_usd: 3.1,
      },
      {
        role: 'food-recognition',
        model,
        month_requests: 210,
        today_usd: 0.09,
        month_usd: 5.12,
        previous_month_usd: 0.4,
      },
      {
        role: 'meal-suggestion',
        model,
        month_requests: 171,
        today_usd: 0.05,
        month_usd: 1.62,
        previous_month_usd: 0,
      },
      {
        role: 'weekly-summary',
        model,
        month_requests: 95,
        today_usd: 0.0027,
        month_usd: 0.7951,
        previous_month_usd: 0.81,
      },
    ],
    ceilings: [
      { role: 'food-recognition', today_usd: 0.09, usd_a_day: null },
      { role: 'meal-suggestion', today_usd: 0.05, usd_a_day: 5 },
      { role: 'signal-response', today_usd: 0.41, usd_a_day: 5 },
      { role: 'weekly-summary', today_usd: 0.0027, usd_a_day: null },
    ],
    ...overrides,
  }
}

/** A line nobody decided anything on: counts at zero, and nothing to divide by. */
export const NO_FIGURES: AssistantFiguresLine = {
  availability: 'available',
  decided: 0,
  confirmed: 0,
  dismissed: 0,
  expired: 0,
  confirmed_share: null,
  confirmed_with_values: 0,
  confirmed_unadjusted: 0,
  unadjusted_share: null,
  hours_to_decision: null,
  measured: 0,
  improved: 0,
  improved_share: null,
  notes_reacted: 0,
  notes_useful: 0,
  useful_share: null,
}

/** A line with too few people behind it: every figure withheld. */
export const WITHHELD_FIGURES = Object.fromEntries(
  Object.keys(NO_FIGURES).map((key) => [key, key === 'availability' ? 'below_threshold' : null]),
) as AssistantFiguresLine

/** Three months of beta: over the goal, professionals decide in a day, one kind too small. */
export function assistantFiguresRecord(
  overrides: Partial<AssistantFigures> = {},
): AssistantFigures {
  const decided = (
    confirmed: number,
    dismissed: number,
    expired: number,
    rest: Partial<AssistantFiguresLine>,
  ): AssistantFiguresLine => ({
    ...NO_FIGURES,
    decided: confirmed + dismissed,
    confirmed,
    dismissed,
    expired,
    confirmed_share: Math.round((confirmed / (confirmed + dismissed)) * 1000) / 1000,
    ...rest,
  })
  return {
    generated_at: '2026-12-24T12:00:00.000Z',
    window_days: 90,
    minimum_aggregate: 5,
    confirmed_share_goal: 0.5,
    total: decided(74, 44, 9, {
      confirmed_with_values: 61,
      confirmed_unadjusted: 45,
      unadjusted_share: 0.738,
      hours_to_decision: 19.5,
      measured: 38,
      improved: 24,
      improved_share: 0.632,
      notes_reacted: 132,
      notes_useful: 97,
      useful_share: 0.735,
    }),
    recipients: [
      {
        ...decided(21, 17, 5, {
          confirmed_with_values: 21,
          confirmed_unadjusted: 18,
          unadjusted_share: 0.857,
          hours_to_decision: 52,
          measured: 11,
          improved: 6,
          improved_share: 0.545,
          notes_reacted: 132,
          notes_useful: 97,
          useful_share: 0.735,
        }),
        recipient: 'self',
        signals: [
          {
            ...decided(12, 11, 3, {
              confirmed_with_values: 12,
              confirmed_unadjusted: 11,
              unadjusted_share: 0.917,
              hours_to_decision: 61,
              measured: 7,
              improved: 4,
              improved_share: 0.571,
            }),
            signal_kind: 'stalled-progress',
          },
          {
            ...decided(9, 6, 2, {
              confirmed_with_values: 9,
              confirmed_unadjusted: 7,
              unadjusted_share: 0.778,
              hours_to_decision: 40,
              measured: 4,
              improved: 2,
              improved_share: 0.5,
            }),
            signal_kind: 'performance-drop',
          },
          {
            ...NO_FIGURES,
            notes_reacted: 88,
            notes_useful: 71,
            useful_share: 0.807,
            signal_kind: 'progress',
          },
          {
            ...NO_FIGURES,
            notes_reacted: 31,
            notes_useful: 17,
            useful_share: 0.548,
            signal_kind: 'nutrition-gap',
          },
          {
            ...NO_FIGURES,
            notes_reacted: 13,
            notes_useful: 9,
            useful_share: 0.692,
            signal_kind: 'plan-ending',
          },
        ],
      },
      {
        ...decided(53, 27, 4, {
          confirmed_with_values: 40,
          confirmed_unadjusted: 27,
          unadjusted_share: 0.675,
          hours_to_decision: 14,
          measured: 27,
          improved: 18,
          improved_share: 0.667,
        }),
        recipient: 'professional',
        signals: [
          { ...WITHHELD_FIGURES, signal_kind: 'missed-sessions' },
          {
            ...decided(31, 14, 2, {
              confirmed_with_values: 31,
              confirmed_unadjusted: 20,
              unadjusted_share: 0.645,
              hours_to_decision: 16.5,
              measured: 21,
              improved: 15,
              improved_share: 0.714,
            }),
            signal_kind: 'stalled-progress',
          },
          { ...WITHHELD_FIGURES, signal_kind: 'performance-drop' },
        ],
      },
    ],
    ...overrides,
  }
}

/** Nine days in shadow, inside every limit: what is left is time and proposals. */
export function assistantRunsRecord(overrides: Partial<AssistantRuns> = {}): AssistantRuns {
  const perDay = [
    [9, 7, 1, 1],
    [11, 9, 2, 0],
    [8, 7, 1, 0],
    [12, 10, 1, 1],
    [7, 6, 1, 0],
    [10, 8, 1, 1],
    [9, 8, 1, 0],
    [6, 5, 1, 0],
    [4, 4, 0, 0],
  ]
  const text = (
    order: number,
    written: Omit<AssistantRuns['texts'][number], 'id' | 'language'>,
  ): AssistantRuns['texts'][number] => ({
    id: `019a5000-0000-7000-8000-${String(200 + order).padStart(12, '0')}`,
    language: 'es',
    ...written,
  })
  return {
    generated_at: new Date().toISOString(),
    days_needed: 14,
    without_model_limit: 0.2,
    refused_limit: 0.15,
    proposals_needed: 30,
    summary: {
      days_counted: 9,
      runs: 76,
      by_model: 64,
      by_rule: 9,
      cancelled: 3,
      broken: 0,
      without_model_share: 0.1233,
      drafts: 71,
      refused_share: 0.0986,
      proposals_in_shadow: 21,
      cost_usd: 0.8742,
      verdict: 'waiting',
    },
    days: Array.from({ length: 14 }, (_, back) => {
      const [runs = 0, byModel = 0, byRule = 0, cancelled = 0] = perDay[back] ?? []
      return {
        day: new Date(Date.UTC(2026, 11, 24 - back)).toISOString().slice(0, 10),
        runs,
        by_model: byModel,
        by_rule: byRule,
        cancelled,
        broken: 0,
        cost_usd: Number((byModel * 0.01366).toFixed(4)),
      }
    }),
    reasons: [
      { reason: 'not-for-a-model', runs: 5 },
      { reason: 'answer-refused', runs: 3 },
      { reason: 'signal-over', runs: 2 },
      { reason: 'model-unavailable', runs: 1 },
      { reason: 'no-longer-allowed', runs: 1 },
    ],
    texts: [
      text(1, {
        kind: 'proposal',
        written_by: 'model',
        written_on: '2026-12-24',
        signal_kind: 'stalled-progress',
        recipient: 'professional',
        message:
          'Tu cliente lleva 3 semanas sin subir en Press de banca: hizo 80 kg las tres veces y las últimas repeticiones le costaron más. Propongo bajar a 75 kg esta semana para que complete todas las series y volver a subir desde ahí.',
        for_person:
          'Esta semana bajamos el Press de banca a 75 kg. La idea es que completes todas las series con buena técnica y volvamos a subir la próxima.',
        changes: [{ kind: 'target_load', from: 80, to: 75, unit: 'kg' }],
      }),
      text(2, {
        kind: 'notice',
        written_by: 'model',
        written_on: '2026-12-24',
        signal_kind: 'progress',
        recipient: 'self',
        message:
          'Hiciste 62,5 kg en Sentadilla, tu mejor marca. Llevas 4 semanas cumpliendo el plan completo.',
        for_person: null,
        changes: [],
      }),
      text(3, {
        kind: 'notice',
        written_by: 'rule',
        written_on: '2026-12-23',
        signal_kind: 'missed-sessions',
        recipient: 'professional',
        message:
          'Tu cliente lleva 9 días sin entrenar. Un mensaje tuyo puede ayudar a retomar el ritmo.',
        for_person: null,
        changes: [],
      }),
      text(4, {
        kind: 'proposal',
        written_by: 'model',
        written_on: '2026-12-23',
        signal_kind: 'performance-drop',
        recipient: 'professional',
        message:
          'Tu cliente bajó en un ejercicio propio: de 10 repeticiones a 7 con la misma carga en las dos últimas sesiones. Propongo quitar una serie esta semana y ver si recupera.',
        for_person:
          'Esta semana hacemos una serie menos en ese ejercicio. Quiero ver cómo te sientes con menos volumen.',
        changes: [{ kind: 'target_sets', from: 4, to: 3, unit: null }],
      }),
      text(5, {
        kind: 'notice',
        written_by: 'model',
        written_on: '2026-12-22',
        signal_kind: 'nutrition-gap',
        recipient: 'self',
        message:
          'Llevas 4 de los últimos 7 días por debajo de tu meta de proteína: 96 g en promedio, y la meta es 140 g.',
        for_person: null,
        changes: [],
      }),
      text(6, {
        kind: 'notice',
        written_by: 'rule',
        written_on: '2026-12-22',
        signal_kind: 'plan-ending',
        recipient: 'professional',
        message:
          'El plan de tu cliente termina el 27 de diciembre y no tiene otro después. Es momento de preparar el siguiente.',
        for_person: null,
        changes: [],
      }),
    ],
    ...overrides,
  }
}

export interface BusinessMetricFixture {
  key: string
  availability: 'available' | 'below_threshold' | 'not_modelled'
  value: number | null
  reason: string | null
  period: { kind: 'total' | 'week' | 'month'; from: string | null; to: string }
}

export interface BusinessMoneyFixture {
  key: 'billed_this_month'
  availability: 'available' | 'below_threshold' | 'not_modelled'
  amounts: Array<{ currency_code: string; amount_minor: number }> | null
  reason: string | null
  period: { kind: 'month'; from: string | null; to: string }
}

export interface BusinessPanelFixture {
  generated_at: string
  minimum_aggregate: number
  metrics: BusinessMetricFixture[]
  money: BusinessMoneyFixture[]
}

/**
 * One of each answer: a figure, a true zero, a group too small, one gap that is still a
 * gap, and the money apart from the counts in two currencies.
 */
export function businessPanelRecord(
  overrides: Partial<BusinessPanelFixture> = {},
): BusinessPanelFixture {
  const now = new Date()
  const to = now.toISOString()
  const week = new Date(now.getTime() - 7 * 86_400_000).toISOString()
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
  const total = { kind: 'total', from: null, to } as const
  const lastWeek = { kind: 'week', from: week, to } as const

  return {
    generated_at: to,
    minimum_aggregate: 5,
    metrics: [
      {
        key: 'registered_people',
        availability: 'available',
        value: 1284,
        reason: null,
        period: total,
      },
      {
        key: 'new_people_this_week',
        availability: 'available',
        value: 37,
        reason: null,
        period: lastWeek,
      },
      {
        key: 'active_people_this_week',
        availability: 'available',
        value: 118,
        reason: null,
        period: lastWeek,
      },
      {
        key: 'studio_active_professionals_this_week',
        availability: 'below_threshold',
        value: null,
        reason: null,
        period: lastWeek,
      },
      { key: 'organizations', availability: 'available', value: 12, reason: null, period: total },
      {
        key: 'operating_organizations',
        availability: 'available',
        value: 9,
        reason: null,
        period: total,
      },
      {
        key: 'unclaimed_organizations',
        availability: 'available',
        value: 0,
        reason: null,
        period: total,
      },
      {
        key: 'active_subscriptions',
        availability: 'available',
        value: 6,
        reason: null,
        period: total,
      },
      {
        key: 'suspended_subscriptions',
        availability: 'available',
        value: 2,
        reason: null,
        period: total,
      },
      {
        key: 'lapsed_subscriptions',
        availability: 'available',
        value: 1,
        reason: null,
        period: total,
      },
      {
        key: 'open_subscriptions',
        availability: 'available',
        value: 9,
        reason: null,
        period: total,
      },
      {
        key: 'active_organization_subscriptions',
        availability: 'available',
        value: 5,
        reason: null,
        period: total,
      },
      {
        key: 'pro_people_paying_allfit',
        availability: 'available',
        value: 6,
        reason: null,
        period: total,
      },
      {
        key: 'pro_people_through_organization',
        availability: 'below_threshold',
        value: null,
        reason: null,
        period: total,
      },
      {
        key: 'premium_people',
        availability: 'available',
        value: 9,
        reason: null,
        period: total,
      },
    ],
    money: [
      {
        key: 'billed_this_month',
        availability: 'available',
        amounts: [
          { currency_code: 'COP', amount_minor: 7960000 },
          { currency_code: 'USD', amount_minor: 1198 },
        ],
        reason: null,
        period: { kind: 'month', from: month, to },
      },
    ],
    ...overrides,
  }
}

/**
 * The attention panel. Which notices are withheld is the database's decision, so
 * the fixture states the answer rather than simulating duties.
 */
export interface AttentionFixture {
  refusal?: { status: number; code: string }
  panel?: AttentionPanelFixture
}

type NoticeAvailability = 'available' | 'withheld'

export interface AttentionPanelFixture {
  generated_at: string
  billing: {
    availability: NoticeAvailability
    window_hours: 24
    failed_platform_charges: number | null
    platform_subscriptions_in_grace: number | null
    platform_subscriptions_suspended: number | null
    organization_subscriptions_suspended: number | null
    failed_organization_charges_availability: 'not_modelled' | null
  }
  credential_verifications: {
    availability: NoticeAvailability
    pending_count: number | null
    oldest_requested_at: string | null
    renewals_due_count: number | null
  }
  unclaimed_organizations: {
    availability: NoticeAvailability
    count: number | null
    oldest_created_at: string | null
    needs_follow_up_count: number | null
  }
  awaiting_activation: {
    availability: NoticeAvailability
    count: number | null
    oldest_requested_at: string | null
  }
  repeated_failures: {
    availability: NoticeAvailability
    window_hours: 24
    groups: Array<{
      source: 'notification' | 'command'
      label: string
      affected: number
      failures: number
      latest_occurred_at: string
      last_error_code: string | null
    }> | null
    groups_truncated: boolean | null
    open_circuits: Array<{
      event_type: string
      state: 'open' | 'half_open'
      failure_count: number
      opened_until: string | null
    }> | null
  }
}

/**
 * The charges to follow up (`HU-BO-005`, `HU-BO-020`). The mock refuses a read without a
 * traceable case, as the database does, and answers the rows in the order given.
 */
export interface BillingFollowUpFixture {
  refusal?: { status: number; code: string }
  items: BillingFollowUpItemFixture[]
  hasMore?: boolean
}

export interface BillingFollowUpItemFixture {
  person_id: string
  subscription_status: 'active' | 'grace' | 'suspended' | 'ended' | null
  plan_name: string | null
  store: 'app_store' | 'google_play' | null
  grace_until: string | null
  suspended_at: string | null
  failed_charges: number
  last_failed_charge: {
    occurred_at: string
    failure_code: string | null
    amount_minor: number | null
    currency_code: string | null
  } | null
}

export function billingFollowUpItem(
  overrides: Partial<BillingFollowUpItemFixture> = {},
): BillingFollowUpItemFixture {
  return {
    person_id: '019b4000-0000-7000-8000-000000000011',
    subscription_status: 'suspended',
    plan_name: 'Pro',
    store: 'google_play',
    grace_until: null,
    suspended_at: new Date(Date.now() - 4 * 86_400_000).toISOString(),
    failed_charges: 0,
    last_failed_charge: null,
    ...overrides,
  }
}

async function routeBillingFollowUp(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const state = fixture.billingFollowUp ?? { items: [] }
  if (state.refusal) {
    await fulfillProblem(route, state.refusal.status, state.refusal.code)
    return
  }
  const parameters = new URLSearchParams(request.query)
  if (untraceableCase(parameters.get('case_reference'))) {
    await fulfillProblem(route, 400, 'invalid-request')
    return
  }
  await fulfill(route, 200, {
    generated_at: new Date().toISOString(),
    window_days: 30,
    items: state.items,
    has_more: state.hasMore ?? false,
  })
}

/** Support's view: gyms and failures available, verifications withheld. */
export function attentionPanelRecord(
  overrides: Partial<AttentionPanelFixture> = {},
): AttentionPanelFixture {
  return {
    generated_at: new Date().toISOString(),
    billing: {
      availability: 'available',
      window_hours: 24,
      failed_platform_charges: 2,
      platform_subscriptions_in_grace: 1,
      platform_subscriptions_suspended: 0,
      organization_subscriptions_suspended: 3,
      failed_organization_charges_availability: 'not_modelled',
    },
    credential_verifications: {
      availability: 'withheld',
      pending_count: null,
      oldest_requested_at: null,
      renewals_due_count: null,
    },
    unclaimed_organizations: {
      availability: 'available',
      count: 2,
      oldest_created_at: new Date(Date.now() - 10 * 86_400_000).toISOString(),
      needs_follow_up_count: 1,
    },
    awaiting_activation: {
      availability: 'available',
      count: 0,
      oldest_requested_at: null,
    },
    repeated_failures: {
      availability: 'available',
      window_hours: 24,
      groups: [
        {
          source: 'notification',
          label: 'identity.invitation_issued.v1',
          affected: 2,
          failures: 5,
          latest_occurred_at: new Date(Date.now() - 600_000).toISOString(),
          last_error_code: 'smtp_timeout',
        },
      ],
      groups_truncated: false,
      open_circuits: [
        {
          event_type: 'identity.invitation_issued.v1',
          state: 'open',
          failure_count: 12,
          opened_until: new Date(Date.now() + 3_600_000).toISOString(),
        },
      ],
    },
    ...overrides,
  }
}

export interface DiagnosisFixture {
  refusal?: { status: number; code: string }
  circuits: DiagnosisCircuitFixture[]
  operations: DiagnosisOperationFixture[]
  /** Rows per page, so the feed's cursor can be exercised. */
  pageSize?: number
  /** When each scheduled job last ran (HU-BO-031 c2). */
  jobs?: Array<{
    job_name: string
    last_run_at: string
    last_outcome: 'succeeded' | 'failed'
    last_failure_at: string | null
    last_error_code: string | null
    failures_24h: number
  }>
}

export interface DiagnosisCircuitFixture {
  event_type: string
  state: string
  window_started_at: string
  success_count: number
  failure_count: number
  opened_until: string | null
}

export interface DiagnosisOperationFixture {
  source: 'notification' | 'command' | 'job' | 'store_notification'
  reference_id: string
  subject_kind: string | null
  subject_id: string | null
  label: string
  state: string
  occurred_at: string
  attempt_count: number
  last_error_code: string | null
  resolved_at: string | null
}

export function diagnosisOperation(
  overrides: Partial<DiagnosisOperationFixture> = {},
): DiagnosisOperationFixture {
  return {
    source: 'notification',
    reference_id: nextAssignmentId(),
    subject_kind: 'invitation',
    subject_id: nextAssignmentId(),
    label: 'identity.invitation_issued.v1',
    state: 'retrying',
    occurred_at: new Date(Date.now() - 600_000).toISOString(),
    attempt_count: 3,
    last_error_code: 'smtp_timeout',
    resolved_at: null,
    ...overrides,
  }
}

export function diagnosisCircuit(
  overrides: Partial<DiagnosisCircuitFixture> = {},
): DiagnosisCircuitFixture {
  return {
    event_type: 'identity.invitation_issued.v1',
    state: 'closed',
    window_started_at: new Date(Date.now() - 3_600_000).toISOString(),
    success_count: 40,
    failure_count: 0,
    opened_until: null,
    ...overrides,
  }
}

/**
 * The projection the support surface answers with. `refusal` covers the common
 * real case: the duty is temporary, so an operator who could read yesterday is
 * refused today, and the screen has to say that rather than showing an error.
 */
export interface SupportFixture {
  refusal?: { status: number; code: string }
  people: SupportPersonFixture[]
}

/**
 * What a person pays. Its own fixture because it is its own duty: an operator who
 * opens the card may still be refused here, and that refusal is the common case
 * rather than an error.
 */
export interface SupportPaymentsFixture {
  refusal?: { status: number; code: string }
  payments?: PersonPaymentsFixture
}

export interface PersonPaymentsFixture {
  person_id: string
  generated_at: string
  pro: {
    source: 'subscription' | 'organization' | 'free'
    subscription: {
      plan_name: string
      version_number: number
      amount_minor: number
      currency_code: string | null
      billing_period: 'month' | 'year' | null
      store: 'app_store' | 'google_play'
      status: 'active' | 'grace' | 'suspended' | 'ended'
      auto_renews: boolean
      started_at: string
      current_period_end: string
      grace_until: string | null
      suspended_at: string | null
      ended_at: string | null
      ended_reason: 'expired' | 'refunded' | 'revoked' | 'replaced' | null
    } | null
    organizations: Array<{ organization_id: string; organization_name: string }>
  }
  payments: Array<{
    occurred_at: string
    store: 'app_store' | 'google_play'
    result: 'succeeded' | 'failed'
    failure_code: string | null
    amount_minor: number | null
    currency_code: string | null
  }>
  payments_truncated: boolean
  organization_subscriptions: Array<{
    subscription_id: string
    organization_id: string
    organization_name: string
    status: 'active' | 'suspended' | 'ended'
    started_at: string
    suspended_at: string | null
    ended_at: string | null
  }>
  organization_charges_availability: 'not_modelled'
}

/** One of each: a live subscription, a charge that worked and one that did not. */
export function personPaymentsRecord(
  overrides: Partial<PersonPaymentsFixture> = {},
): PersonPaymentsFixture {
  return {
    person_id: '019a9000-0000-7000-8000-000000000005',
    generated_at: new Date().toISOString(),
    pro: {
      source: 'subscription',
      subscription: {
        plan_name: 'Pro',
        version_number: 1,
        amount_minor: 1990000,
        currency_code: 'COP',
        billing_period: 'month',
        store: 'app_store',
        status: 'active',
        auto_renews: true,
        started_at: '2026-08-14T12:00:00.000Z',
        current_period_end: '2026-11-14T12:00:00.000Z',
        grace_until: null,
        suspended_at: null,
        ended_at: null,
        ended_reason: null,
      },
      organizations: [],
    },
    payments: [
      {
        occurred_at: '2026-10-14T12:00:00.000Z',
        store: 'app_store',
        result: 'succeeded',
        failure_code: null,
        amount_minor: 1990000,
        currency_code: 'COP',
      },
      {
        occurred_at: '2026-10-13T12:00:00.000Z',
        store: 'app_store',
        result: 'failed',
        failure_code: 'billing_retry',
        amount_minor: 1990000,
        currency_code: 'COP',
      },
    ],
    payments_truncated: false,
    organization_subscriptions: [
      {
        subscription_id: '019a9000-0000-7000-8000-000000000071',
        organization_id: '019a9000-0000-7000-8000-000000000072',
        organization_name: 'Gimnasio Pagos',
        status: 'active',
        started_at: '2026-09-01T12:00:00.000Z',
        suspended_at: null,
        ended_at: null,
      },
    ],
    organization_charges_availability: 'not_modelled',
    ...overrides,
  }
}

export interface SupportPersonFixture {
  person_id: string
  display_name: string
  contact_email: string | null
  contact_phone: string | null
  account_status: string
  created_at: string
  activated_at: string | null
  contact_email_masked: string | null
  contact_phone_masked: string | null
  email_verified_at: string | null
  phone_verified_at: string | null
  has_access_account: boolean
  access_account_linked_at: string | null
  active_session_count: number
  last_seen_at: string | null
  membership_count: number
  active_membership_count: number
  // Optional because a database older than the screen answers without them.
  professional_profile?: { exists: boolean; created_at: string | null } | undefined
  relationships?:
    | {
        active: number
        ended: number
        last_started_at: string | null
        last_ended_at: string | null
      }
    | undefined
  permissions?:
    | {
        active: number
        frozen: number
        revoked: number
        last_granted_at: string | null
        last_revoked_at: string | null
      }
    | undefined
  plan?:
    | {
        status: 'active' | 'grace' | 'suspended' | 'ended' | null
        started_at: string | null
        current_period_end: string | null
      }
    | undefined
  pro?: { source: 'subscription' | 'organization' | 'none'; until: string | null } | undefined
}

export const SUPPORT_SUBJECT_ID = '019a5000-0000-7000-8000-000000000005'
export const SUPPORT_SUBJECT_EMAIL = 'subject.epsilon@example.test'
export const SUPPORT_SUBJECT_NAME = 'Epsilon Ramírez'

export function supportPerson(overrides: Partial<SupportPersonFixture> = {}): SupportPersonFixture {
  return {
    person_id: SUPPORT_SUBJECT_ID,
    display_name: SUPPORT_SUBJECT_NAME,
    contact_email: SUPPORT_SUBJECT_EMAIL,
    contact_phone: '+573001234567',
    account_status: 'active',
    created_at: '2026-01-04T10:00:00.000Z',
    activated_at: '2026-01-05T10:00:00.000Z',
    contact_email_masked: '••••••••on@example.test',
    contact_phone_masked: '••••••4567',
    email_verified_at: '2026-01-05T10:05:00.000Z',
    phone_verified_at: null,
    has_access_account: true,
    access_account_linked_at: '2026-01-05T10:01:00.000Z',
    active_session_count: 1,
    last_seen_at: '2026-09-09T18:00:00.000Z',
    membership_count: 2,
    active_membership_count: 1,
    professional_profile: { exists: false, created_at: null },
    relationships: {
      active: 1,
      ended: 1,
      last_started_at: '2026-08-01T10:00:00.000Z',
      last_ended_at: '2026-10-01T10:00:00.000Z',
    },
    permissions: {
      active: 2,
      frozen: 0,
      revoked: 1,
      last_granted_at: '2026-08-01T10:00:00.000Z',
      last_revoked_at: '2026-09-01T10:00:00.000Z',
    },
    plan: { status: null, started_at: null, current_period_end: null },
    pro: { source: 'organization', until: null },
    ...overrides,
  }
}

/**
 * The published catalogue Backoffice reads under `/backoffice/v1/catalog`. The
 * effective associations are derived from what the curation commands published:
 * two sources would let the screen show a state the server never had.
 */
export interface CatalogueFixture {
  /** Every catalogue read is refused, as it is once the session ends. */
  refusal?: { status: number; code: string }
  disciplines: Array<{ code: string; name: string }>
  activityTypes: Array<{
    id: string
    discipline_code: string
    code: string
    name: string
    activity_family: 'strength' | 'endurance' | 'interval' | 'mobility' | null
  }>
}

export const CATALOGUE_ACTIVITY_TYPE_ID = '019a5000-0000-7000-8000-000000000301'

export function publishedCatalogue(): CatalogueFixture {
  return {
    disciplines: [
      { code: 'test_strength', name: 'Fuerza de prueba' },
      { code: 'test_endurance', name: 'Resistencia de prueba' },
    ],
    activityTypes: [
      {
        id: CATALOGUE_ACTIVITY_TYPE_ID,
        discipline_code: 'test_strength',
        code: 'test_strength_session',
        name: 'Sesión de fuerza de prueba',
        activity_family: 'strength',
      },
      {
        id: '019a5000-0000-7000-8000-000000000302',
        discipline_code: 'test_endurance',
        code: 'test_endurance_session',
        name: 'Sesión de resistencia de prueba',
        activity_family: 'endurance',
      },
    ],
  }
}

export interface ResultContractFixture {
  /** The next command is refused with this code, once. */
  nextCommandFailure?: { status: number; code: string } | undefined
  /** Versions already published for a contract code, so the next one increments. */
  versions: Record<string, number>
  published: ResultContractRow[]
}

interface ResultContractRow {
  id: string
  contract_code: string
  version_number: number
  activity_family: string
  contract_schema_version: 1
  envelope: Record<string, unknown>
  minimums: Record<string, unknown>
  status: 'published' | 'deprecated'
  published_at: string
  fixtures: Array<{
    id: string
    kind: 'valid' | 'invalid'
    payload_schema_version: 1
    payload: Record<string, unknown>
    expected: string
  }>
  activity_type_bindings: Array<{
    id: string
    activity_type_id: string
    is_default: boolean
    valid_from: string
    valid_to: string | null
  }>
}

export interface PlatformAccessFixture {
  /** The inventory answers 403 when no reading duty is effective. */
  forbidden?: boolean
  roles: PlatformRoleFixture[]
  duties: PlatformDutyFixture[]
  /** The next command is refused with this code, once. */
  nextCommandFailure?: { status: number; code: string } | undefined
  /**
   * Rows per page. Absent means one page, as most tests want. The real
   * inventory pages on a cursor, and a screen that ignores it shows a truncated
   * list as if it were the whole team.
   */
  pageSize?: number
}

export interface PlatformRoleFixture {
  id: string
  person_id: string
  person_name: string | null
  platform_role: 'allfit_admin'
  status: 'active' | 'revoked'
  granted_by_person_id: string
  granted_by_name: string | null
  granted_at: string
  revoked_by_person_id: string | null
  revoked_at: string | null
}

export interface PlatformDutyFixture {
  id: string
  person_id: string
  person_name: string | null
  duty_code: string
  actor_mode: 'A10' | 'A11' | 'A12'
  status: 'scheduled' | 'active' | 'suspended' | 'expired' | 'revoked'
  basis: 'granted' | 'admin_role'
  valid_from: string
  valid_to: string
  required_aal: 2
  granted_by_person_id: string
  granted_by_name: string | null
  recertified_by_person_id: string | null
  recertified_at: string | null
  suspended_by_person_id: string | null
  suspended_at: string | null
  revoked_by_person_id: string | null
  revoked_at: string | null
  reason_code: string
}

interface SessionFixture {
  authenticated: true
  assurance_level: 2
  authentication_method: 'password_totp'
  operator: { given_name: string; family_name: string }
  assurance_verified_at: string
  inactivity_expires_at: string
  absolute_expires_at: string
}

interface AttemptFixture {
  next: 'totp-challenge' | 'totp-enrollment'
  expires_at: string
  enrollment?: { qr_code: string; manual_key: string }
}

export interface MockRequest {
  method: string
  path: string
  query: string
  headers: Record<string, string>
  body: unknown
}

export function createBackofficeFixture(
  overrides: Partial<BackofficeFixture> = {},
): BackofficeFixture {
  return {
    passwordOutcome: 'challenge',
    totpOutcome: 'success',
    catalogue: publishedCatalogue(),
    requests: [],
    ...overrides,
  }
}

export async function mockBackofficeApi(
  context: BrowserContext,
  fixture: BackofficeFixture,
): Promise<void> {
  await context.route('http://127.0.0.1:8080/backoffice/v1/**', async (route) => {
    const request = toMockRequest(route)
    fixture.requests.push(request)

    if (request.method === 'OPTIONS') {
      await fulfill(route, 204)
      return
    }
    if (request.method === 'GET' && request.path === '/backoffice/v1/session') {
      if (fixture.sessionUnavailable) {
        await fulfill(route, 503, error('upstream-unavailable'))
        return
      }
      if (!fixture.session) {
        await fulfill(route, 401, error('unauthenticated'))
        return
      }
      await fulfill(route, 200, fixture.session)
      return
    }
    if (request.method === 'GET' && request.path === '/backoffice/v1/auth/attempt') {
      if (!fixture.attempt) {
        await fulfill(route, 401, error('unauthenticated'))
        return
      }
      await fulfill(route, 200, fixture.attempt)
      return
    }
    if (request.method === 'POST' && request.path === '/backoffice/v1/auth/password') {
      if (fixture.passwordOutcome === 'unauthenticated') {
        await fulfill(route, 401, error('unauthenticated'))
        return
      }
      if (fixture.passwordOutcome === 'disabled') {
        await fulfill(route, 503, error('service-degraded'))
        return
      }
      if (fixture.passwordOutcome === 'rate-limited') {
        await fulfill(route, 429, error('rate-limited'), { 'Retry-After': '2' })
        return
      }
      fixture.attempt =
        fixture.passwordOutcome === 'enrollment' ? enrollmentAttempt() : challengeAttempt()
      await fulfill(route, 200, fixture.attempt)
      return
    }
    if (request.method === 'POST' && request.path === '/backoffice/v1/auth/totp/verification') {
      if (fixture.totpOutcome === 'invalid') {
        fixture.invalidTotpCount = (fixture.invalidTotpCount ?? 0) + 1
        if (fixture.invalidTotpCount >= 5) fixture.attempt = undefined
        await fulfill(route, 401, error('unauthenticated'))
        return
      }
      if (fixture.totpOutcome === 'rate-limited') {
        await fulfill(route, 429, error('rate-limited'), { 'Retry-After': '2' })
        return
      }
      fixture.session = activeSession()
      fixture.attempt = undefined
      if (fixture.totpOutcome === 'network-lost-after-success') {
        fixture.totpOutcome = 'success'
        await route.abort('failed')
        return
      }
      await fulfill(route, 204)
      return
    }
    if (request.method === 'POST' && request.path === '/backoffice/v1/auth/logout') {
      if (fixture.logoutFails) {
        if (fixture.logoutFails !== 'always') fixture.logoutFails = false
        await route.abort('failed')
        return
      }
      fixture.session = undefined
      await fulfill(route, 204)
      return
    }
    if (request.method === 'POST' && request.path === '/backoffice/v1/auth/password-resets') {
      await fulfill(route, 202)
      return
    }
    if (request.path.startsWith('/backoffice/v1/platform/')) {
      await routePlatformAccess(route, request, fixture)
      return
    }
    if (request.path.startsWith('/backoffice/v1/result-contracts')) {
      await routeResultContracts(route, request, fixture)
      return
    }
    if (
      request.path === '/backoffice/v1/verification-requests' ||
      request.path === '/backoffice/v1/verifications' ||
      request.path === '/backoffice/v1/verification-renewals'
    ) {
      await routeVerification(route, request, fixture)
      return
    }
    if (
      request.path === '/backoffice/v1/legal-holds' ||
      /^\/backoffice\/v1\/legal-holds\/[^/]+\/release$/.test(request.path)
    ) {
      await routeLegalHolds(route, request, fixture)
      return
    }
    if (request.path === '/backoffice/v1/erasure-requests') {
      await routeErasureRequests(route, request, fixture)
      return
    }
    if (request.path === '/backoffice/v1/access-events') {
      await routeAccessLog(route, request, fixture)
      return
    }
    if (
      /^\/backoffice\/v1\/organizations\/[^/]+\/team-invitations(\/[^/]+\/resends)?$/.test(
        request.path,
      )
    ) {
      await routeTeamInvitations(route, request, fixture)
      return
    }
    if (
      /^\/backoffice\/v1\/organizations\/[^/]+\/client-invitations(\/[^/]+\/resends)?$/.test(
        request.path,
      )
    ) {
      await routeClientInvitations(route, request, fixture)
      return
    }
    if (
      request.method === 'POST' &&
      /^\/backoffice\/v1\/organizations\/[^/]+\/guest-quota$/.test(request.path)
    ) {
      await routeGuestQuota(route, request, fixture)
      return
    }
    if (request.method === 'POST' && SUSPENSION_PATH.test(request.path)) {
      await routeSuspension(route, request, fixture)
      return
    }
    if (request.method === 'POST' && ACTIVATION_PATH.test(request.path)) {
      await routeActivation(route, request, fixture)
      return
    }
    if (request.method === 'GET' && /^\/backoffice\/v1\/organizations\/[^/]+$/.test(request.path)) {
      await routeOrganizationFile(route, request, fixture)
      return
    }
    if (request.path === '/backoffice/v1/organizations' && request.method === 'GET') {
      await routeOrganizationDirectory(route, request, fixture)
      return
    }
    if (request.path.startsWith('/backoffice/v1/organizations')) {
      await routeOrganizationHandover(route, request, fixture)
      return
    }
    if (request.path.startsWith('/backoffice/v1/waitlist/')) {
      await routeWaitlist(route, request, fixture)
      return
    }
    if (request.path.startsWith('/backoffice/v1/break-glass/')) {
      await routeBreakGlass(route, request, fixture)
      return
    }
    if (request.path === '/backoffice/v1/scope-definitions') {
      await routeScopes(route, request, fixture)
      return
    }
    if (request.path === '/backoffice/v1/support/attention') {
      await routeAttention(route, fixture)
      return
    }
    if (request.path === '/backoffice/v1/support/billing-follow-up') {
      await routeBillingFollowUp(route, request, fixture)
      return
    }
    if (request.path === '/backoffice/v1/support/business') {
      await routeBusiness(route, fixture)
      return
    }
    if (request.path === '/backoffice/v1/support/signal-census') {
      const { refusal, census } = fixture.signalCensus ?? {}
      if (refusal) await fulfillProblem(route, refusal.status, refusal.code)
      else await fulfill(route, 200, census ?? signalCensusRecord())
      return
    }
    if (request.path === '/backoffice/v1/support/assistant-runs') {
      const { refusal, runs } = fixture.assistantRuns ?? {}
      if (refusal) await fulfillProblem(route, refusal.status, refusal.code)
      else await fulfill(route, 200, runs ?? assistantRunsRecord())
      return
    }
    if (request.path === '/backoffice/v1/support/assistant-figures') {
      const { refusal, figures } = fixture.assistantFigures ?? {}
      if (refusal) await fulfillProblem(route, refusal.status, refusal.code)
      else await fulfill(route, 200, figures ?? assistantFiguresRecord())
      return
    }
    if (request.path === '/backoffice/v1/support/assistant-spend') {
      const { refusal, spend } = fixture.assistantSpend ?? {}
      if (refusal) await fulfillProblem(route, refusal.status, refusal.code)
      else await fulfill(route, 200, spend ?? assistantSpendRecord())
      return
    }
    if (
      request.path === '/backoffice/v1/support/operations' ||
      request.path === '/backoffice/v1/support/delivery-circuits' ||
      request.path === '/backoffice/v1/support/job-health'
    ) {
      await routeDiagnosis(route, request, fixture)
      return
    }
    if (
      /^\/backoffice\/v1\/people\/[^/]+\/account-recover(y|ies(\/[^/]+\/(resends|cancellation))?)$/.test(
        request.path,
      )
    ) {
      await routeAccountRecovery(route, request, fixture)
      return
    }
    if (request.path.startsWith('/backoffice/v1/catalog/')) {
      await routeCatalogue(route, request, fixture)
      return
    }
    if (
      /^\/backoffice\/v1\/catalogue(\/[^/]+(\/[^/]+\/(archival|equipment))?)?$/.test(request.path)
    ) {
      await routeGlobalCatalogue(route, request, fixture)
      return
    }
    if (request.path.startsWith('/backoffice/v1/platform-plans')) {
      await routePlatformPlans(route, request, fixture)
      return
    }
    if (request.path.startsWith('/backoffice/v1/support/')) {
      await routeSupport(route, request, fixture)
      return
    }
    await fulfill(route, 404, error('not-found'))
  })
}

/** Counters with no subject: like the API, the mock takes no case reference. */
async function routeAttention(route: Route, fixture: BackofficeFixture): Promise<void> {
  const attention = fixture.attention ?? {}
  if (attention.refusal) {
    await fulfillProblem(route, attention.refusal.status, attention.refusal.code)
    return
  }
  await fulfill(route, 200, attention.panel ?? attentionPanelRecord())
}

async function routeBusiness(route: Route, fixture: BackofficeFixture): Promise<void> {
  const business = fixture.business ?? {}
  if (business.refusal) {
    await fulfillProblem(route, business.refusal.status, business.refusal.code)
    return
  }
  await fulfill(route, 200, business.panel ?? businessPanelRecord())
}

/**
 * The platform routes answer RFC 9457, unlike the authentication ones. The mock
 * reproduces that difference on purpose: a client that only understood the legacy
 * envelope would show a generic failure for every real refusal.
 */
async function routePlatformAccess(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const access = fixture.platformAccess ?? { roles: [], duties: [] }
  if (access.forbidden) {
    await fulfillProblem(route, 403, 'forbidden')
    return
  }
  if (request.method === 'GET') {
    // The duty filters are the API's, so the mock applies them rather than the screen.
    const filters = new URLSearchParams(request.query)
    const rows: Array<PlatformRoleFixture | PlatformDutyFixture> =
      request.path === '/backoffice/v1/platform/role-assignments'
        ? access.roles
        : access.duties.filter(
            (duty) =>
              (filters.get('status') === null || duty.status === filters.get('status')) &&
              (filters.get('duty_code') === null || duty.duty_code === filters.get('duty_code')) &&
              (filters.get('person_id') === null || duty.person_id === filters.get('person_id')),
          )
    await fulfill(route, 200, paginate(rows, access.pageSize, cursorOf(request)))
    return
  }
  const failure = access.nextCommandFailure
  if (failure) {
    access.nextCommandFailure = undefined
    await fulfillProblem(route, failure.status, failure.code)
    return
  }
  const segments = request.path.split('/').filter(Boolean)
  const resource = segments[3]
  const action = segments[5]
  const now = new Date().toISOString()

  if (resource === 'role-assignments' && action === 'revocation') {
    const target = access.roles.find((role) => role.id === segments[4])
    if (target) {
      target.status = 'revoked'
      target.revoked_at = now
      target.revoked_by_person_id = ACTOR_PERSON_ID
      // Withdrawing the base role closes every effective duty, as the command does.
      for (const duty of access.duties) {
        if (duty.person_id === target.person_id && !isClosedDuty(duty.status)) {
          duty.status = 'revoked'
          duty.revoked_at = now
          duty.revoked_by_person_id = ACTOR_PERSON_ID
        }
      }
    }
    await fulfill(route, 200, target ?? {})
    return
  }
  if (resource === 'duty-assignments' && action === 'recertification') {
    const target = access.duties.find((duty) => duty.id === segments[4])
    if (target) {
      target.recertified_at = now
      target.recertified_by_person_id = ACTOR_PERSON_ID
    }
    await fulfill(route, 200, target ?? {})
    return
  }
  if (resource === 'duty-assignments' && (action === 'suspension' || action === 'revocation')) {
    const target = access.duties.find((duty) => duty.id === segments[4])
    if (target) {
      if (action === 'suspension') {
        target.status = 'suspended'
        target.suspended_at = now
        target.suspended_by_person_id = ACTOR_PERSON_ID
      } else {
        target.status = 'revoked'
        target.revoked_at = now
        target.revoked_by_person_id = ACTOR_PERSON_ID
      }
    }
    await fulfill(route, 200, target ?? {})
    return
  }
  if (resource === 'role-assignments') {
    const body = request.body as { person_id?: string } | undefined
    const personId = body?.person_id ?? SUBJECT_PERSON_ID
    // The projection names the holder from `identity.people`, as the database does.
    const holder = fixture.support?.people.find((person) => person.person_id === personId)
    const created = platformRole({
      person_id: personId,
      person_name: holder?.display_name ?? platformPersonName(personId),
    })
    access.roles.push(created)
    // The role brings every duty with it, as the database's trigger does.
    for (const dutyCode of STANDING_DUTY_CODES) {
      access.duties.push(
        standingDuty({
          person_id: created.person_id,
          person_name: created.person_name,
          duty_code: dutyCode,
        }),
      )
    }
    await fulfill(route, 201, created)
    return
  }
  await fulfillProblem(route, 404, 'not-found')
}

/**
 * The version number is assigned by the server, and publishing a new default
 * closes the previous association with a window instead of removing it. The mock
 * reproduces both, because they are what the screen shows as evidence.
 */
async function routeResultContracts(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const contracts = fixture.resultContracts ?? { versions: {}, published: [] }
  fixture.resultContracts = contracts
  if (request.method === 'GET') {
    // Every version bound to the type, newest first, as the curator's read answers.
    const activityTypeId = new URLSearchParams(request.query).get('activity_type_id') ?? ''
    const items = contracts.published
      .filter((contract) =>
        contract.activity_type_bindings.some(
          (binding) => binding.activity_type_id === activityTypeId,
        ),
      )
      .sort((left, right) => right.version_number - left.version_number)
    await fulfill(route, 200, { activity_type_id: activityTypeId, items })
    return
  }
  // A command failure is for the next command; the versions read never spends it.
  const failure = contracts.nextCommandFailure
  if (failure) {
    contracts.nextCommandFailure = undefined
    await fulfillProblem(route, failure.status, failure.code)
    return
  }

  const segments = request.path.split('/').filter(Boolean)
  if (segments.length === 5) {
    const target = contracts.published.find((contract) => contract.id === segments[3])
    if (!target) {
      await fulfillProblem(route, 404, 'not-found')
      return
    }
    target.status = 'deprecated'
    for (const binding of target.activity_type_bindings) {
      binding.valid_to = binding.valid_to ?? new Date().toISOString()
    }
    await fulfill(route, 200, target)
    return
  }

  const body = request.body as
    | {
        contract_code?: string
        activity_family?: string
        envelope?: Record<string, unknown>
        minimums?: Record<string, unknown>
        fixtures?: Array<{
          kind: 'valid' | 'invalid'
          payload: Record<string, unknown>
          expected: string
        }>
        activity_type_id?: string
      }
    | undefined
  const code = body?.contract_code ?? 'test.contract'
  const version = (contracts.versions[code] ?? 0) + 1
  contracts.versions[code] = version
  const now = new Date().toISOString()
  const activityTypeId = body?.activity_type_id ?? SUBJECT_PERSON_ID

  // A previous default for the same activity type is closed, never deleted.
  const superseded = contracts.published
    .flatMap((contract) => contract.activity_type_bindings)
    .filter((binding) => binding.activity_type_id === activityTypeId && binding.valid_to === null)
  for (const binding of superseded) binding.valid_to = now

  const created: ResultContractRow = {
    id: nextAssignmentId(),
    contract_code: code,
    version_number: version,
    activity_family: body?.activity_family ?? 'strength',
    contract_schema_version: 1,
    envelope: body?.envelope ?? {},
    minimums: body?.minimums ?? {},
    status: 'published',
    published_at: now,
    fixtures: (body?.fixtures ?? []).map((entry) => ({
      id: nextAssignmentId(),
      kind: entry.kind,
      payload_schema_version: 1,
      payload: entry.payload,
      expected: entry.expected,
    })),
    activity_type_bindings: [
      ...superseded.map((binding) => ({ ...binding })),
      {
        id: nextAssignmentId(),
        activity_type_id: activityTypeId,
        is_default: true,
        valid_from: now,
        valid_to: null,
      },
    ],
  }
  contracts.published.push(created)
  await fulfill(route, 201, created)
}

async function routeCatalogue(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const catalogue = fixture.catalogue ?? { disciplines: [], activityTypes: [] }
  if (catalogue.refusal) {
    await fulfillProblem(route, catalogue.refusal.status, catalogue.refusal.code)
    return
  }
  // ['backoffice', 'v1', 'catalog', resource, activityTypeId?, 'result-contracts'?]
  const segments = request.path.split('/').filter(Boolean)
  if (segments[3] === 'disciplines') {
    await fulfill(route, 200, { items: catalogue.disciplines })
    return
  }
  if (segments[3] !== 'activity-types') {
    await fulfillProblem(route, 404, 'not-found')
    return
  }
  if (segments.length === 4) {
    await fulfill(route, 200, { items: catalogue.activityTypes })
    return
  }

  const activityTypeId = segments[4]
  if (activityTypeId === undefined) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }
  if (!catalogue.activityTypes.some((activityType) => activityType.id === activityTypeId)) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }
  await fulfill(route, 200, { items: effectiveAssociations(fixture, activityTypeId) })
}

/** Only associations still open, joined to the published version they carry. */
function effectiveAssociations(fixture: BackofficeFixture, activityTypeId: string) {
  return (fixture.resultContracts?.published ?? [])
    .filter((contract) => contract.status === 'published')
    .flatMap((contract) =>
      contract.activity_type_bindings
        .filter(
          (binding) => binding.activity_type_id === activityTypeId && binding.valid_to === null,
        )
        .map((binding) => ({
          result_contract_id: contract.id,
          contract_code: contract.contract_code,
          version_number: contract.version_number,
          activity_family: contract.activity_family,
          contract_schema_version: contract.contract_schema_version,
          envelope: contract.envelope,
          minimums: contract.minimums,
          is_default: binding.is_default,
          valid_from: binding.valid_from,
        })),
    )
}

/**
 * The cursor is opaque to the client, so the mock uses the simplest thing that
 * round-trips: the offset of the next row.
 */
function cursorOf(request: MockRequest): number {
  return Number(new URLSearchParams(request.query).get('cursor') ?? 0)
}

function paginate<T>(rows: T[], pageSize: number | undefined, offset: number) {
  if (!pageSize) return { data: rows, page: { has_more: false, next_cursor: null } }
  const page = rows.slice(offset, offset + pageSize)
  const next = offset + pageSize
  return {
    data: page,
    page: {
      has_more: next < rows.length,
      next_cursor: next < rows.length ? String(next) : null,
    },
  }
}

/**
 * Publishing appends the next version and never touches an earlier one, so the
 * E2E can assert what the story actually promises rather than what one screen
 * happens to render.
 */
/**
 * The derived viewer field. Deriving it here rather than letting a test set it is
 * what keeps the mock honest: only the requester exercises an open window.
 */
function breakGlassProjection(file: BreakGlassFileFixture) {
  // The status is effective, not stored: a window whose end has passed and a
  // request from before that never opened both read as expired, the way
  // `support.effective_break_glass_status` computes them.
  const status = breakGlassEffectiveStatus(file)
  return {
    ...file,
    status,
    viewer_can_exercise: status === 'approved' && file.viewer_is_requester,
  }
}

function breakGlassEffectiveStatus(file: BreakGlassFileFixture): string {
  const now = Date.now()
  if (file.status === 'approved' && file.window_ends_at !== null) {
    return Date.parse(file.window_ends_at) <= now ? 'expired' : 'approved'
  }
  if (file.status === 'requested') {
    return Date.parse(file.request_expires_at) <= now ? 'expired' : 'requested'
  }
  return file.status
}

async function routeBreakGlass(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const glass = fixture.breakGlass ?? { files: [] }
  fixture.breakGlass = glass
  if (glass.refusal) {
    await fulfillProblem(route, glass.refusal.status, glass.refusal.code)
    return
  }
  const segments = request.path.split('/').filter(Boolean)

  if (request.method === 'GET' && segments[3] === 'reviews') {
    const queue = [...(glass.reviews ?? [])].sort((left, right) =>
      (left.first_exercised_at ?? '').localeCompare(right.first_exercised_at ?? ''),
    )
    await fulfill(route, 200, { items: queue })
    return
  }

  if (request.method === 'GET') {
    const status = new URLSearchParams(request.query).get('status')
    const rows = status ? glass.files.filter((file) => file.status === status) : glass.files
    await fulfill(route, 200, { items: rows.map((file) => breakGlassProjection(file)) })
    return
  }

  if (segments[5] === 'review') {
    if (glass.reviewRefusal) {
      await fulfillProblem(route, glass.reviewRefusal.status, glass.reviewRefusal.code)
      return
    }
    const entry = (glass.reviews ?? []).find((row) => row.request_id === segments[4])
    if (!entry) {
      await fulfillProblem(route, 404, 'not-found')
      return
    }
    if (entry.reviewed_at !== null) {
      await fulfillProblem(route, 409, 'conflict')
      return
    }
    const outcome = (request.body as { outcome?: string } | undefined)?.outcome
    entry.reviewed_at = new Date().toISOString()
    entry.reviewed_by_person_id = '019c2000-0000-7000-8000-000000000005'
    entry.review_outcome = outcome ?? 'justified'
    // Late is decided by the deadline, not by the queue flag: a case stops being
    // overdue the moment it is answered and stays late for good.
    entry.reviewed_late =
      entry.review_due_at !== null &&
      Date.parse(entry.reviewed_at) > Date.parse(entry.review_due_at)
    entry.overdue = false
    await fulfill(route, 200, entry)
    return
  }

  const failure = glass.nextCommandFailure
  if (failure) {
    glass.nextCommandFailure = undefined
    await fulfillProblem(route, failure.status, failure.code)
    return
  }

  if (segments.length === 4) {
    const body = request.body as
      | {
          subject_person_id?: string
          categories?: string[]
          purpose?: string
          case_reference?: string
        }
      | undefined
    // Tier and duration are derived from the categories here exactly as the server
    // derives them, and asking opens the window, so a body cannot set any of it.
    const created = breakGlassFile(
      {
        ...(body?.subject_person_id ? { subject_person_id: body.subject_person_id } : {}),
        ...(body?.categories ? { categories: body.categories } : {}),
        ...(body?.purpose ? { purpose: body.purpose } : {}),
        ...(body?.case_reference ? { case_reference: body.case_reference } : {}),
        viewer_is_requester: true,
      },
      0,
    )
    glass.files.push(created)
    await fulfill(route, 201, breakGlassProjection(created))
    return
  }

  const file = glass.files.find((row) => row.id === segments[4])
  if (!file) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }
  const action = segments[5]
  const now = new Date().toISOString()

  if (action === 'reads') {
    const body = request.body as { category?: string; resource_type?: string } | undefined
    const category = body?.category ?? ''
    // A category that returns content reads only its own table.
    const readable: Record<string, string> = {
      body_progress: 'identity.body_progress_records',
      health_context: 'identity.health_context_claims',
      nutrition_intake: 'nutrition.meals',
      prior_training_history: 'execution.executed_sessions',
      relationship_training: 'execution.executed_sessions',
    }
    const ownTable = readable[category]
    const forced = glass.nextExerciseDenial
    glass.nextExerciseDenial = undefined
    const denial =
      forced ??
      (!file.viewer_is_requester
        ? 'not_the_requester'
        : breakGlassEffectiveStatus(file) !== 'approved'
          ? 'window_not_open'
          : !file.categories.includes(category)
            ? 'category_out_of_scope'
            : ownTable !== undefined && body?.resource_type !== ownTable
              ? 'resource_out_of_scope'
              : null)
    // Only an authorised attempt raises the counter, matching the projection, which
    // counts events with result 'allowed'. A denial is recorded too, as an event.
    if (denial === null) file.exercise_count += 1
    const event = {
      break_glass_event_id: nextAssignmentId(),
      occurred_at: now,
      ...(category ? { category } : {}),
    }
    if (denial !== null) {
      await fulfill(route, 200, { outcome: 'denied', reason_code: denial, ...event })
    } else if (category === 'body_progress') {
      await fulfill(route, 200, {
        outcome: 'allowed',
        reason_code: 'authorized_exercise',
        ...event,
        content: {
          body_progress: glass.bodyProgress ?? [],
          body_photo_days: glass.bodyPhotoDays ?? [],
        },
      })
    } else if (category === 'health_context') {
      await fulfill(route, 200, {
        outcome: 'allowed',
        reason_code: 'authorized_exercise',
        ...event,
        content: { health_context: glass.healthContext ?? [] },
      })
    } else if (category === 'nutrition_intake') {
      await fulfill(route, 200, {
        outcome: 'allowed',
        reason_code: 'authorized_exercise',
        ...event,
        content: { nutrition_intake: glass.meals ?? [] },
      })
    } else if (category === 'prior_training_history') {
      // HU-BO-008: a read sent `before` answers the older page, and nothing remains past it.
      const paging = (request.body as { before?: unknown } | undefined)?.before !== undefined
      await fulfill(route, 200, {
        outcome: 'allowed',
        reason_code: 'authorized_exercise',
        ...event,
        content: {
          prior_training_history: paging ? (glass.olderSessions ?? []) : (glass.sessions ?? []),
          has_older_sessions: !paging && (glass.olderSessions?.length ?? 0) > 0,
          agenda: glass.ownAgenda ?? [],
          hidden_sessions: paging ? [] : (glass.hiddenSessions ?? []),
        },
      })
    } else if (category === 'relationship_training') {
      await fulfill(route, 200, {
        outcome: 'allowed',
        reason_code: 'authorized_exercise',
        ...event,
        content: {
          relationship_training: glass.gymSessions ?? [],
          agenda: glass.gymAgenda ?? [],
          hidden_sessions: glass.hiddenSessions ?? [],
        },
      })
    } else {
      await fulfill(route, 200, {
        outcome: 'content_unavailable',
        reason_code: 'category_content_absent',
        ...event,
      })
    }
    return
  }

  if (action === 'closure') {
    if (!file.viewer_is_requester) {
      await fulfillProblem(route, 403, 'forbidden')
      return
    }
    file.status = 'closed'
    file.closed_at = now
    await fulfill(route, 200, breakGlassProjection(file))
    return
  }

  await fulfillProblem(route, 404, 'not-found')
}

async function routeLegalHolds(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const holds = fixture.legalHolds ?? []
  fixture.legalHolds = holds

  if (request.method === 'GET') {
    if (fixture.legalHoldsRefusal) {
      await fulfillProblem(route, fixture.legalHoldsRefusal.status, fixture.legalHoldsRefusal.code)
      return
    }
    // In force, the one ending soonest first; ended, the latest first. A hold past its
    // date already counts as ended, as the server answers it.
    const wanted = new URLSearchParams(request.query).get('status') ?? 'active'
    const inForce = (hold: LegalHoldFixture) =>
      hold.status === 'active' && Date.parse(hold.valid_to) > Date.now()
    const items = holds
      .filter((hold) => (wanted === 'active' ? inForce(hold) : !inForce(hold)))
      .map((hold) =>
        hold.status === 'active' && !inForce(hold) ? { ...hold, status: 'lapsed' } : hold,
      )
      .sort((left, right) =>
        wanted === 'active'
          ? Date.parse(left.valid_to) - Date.parse(right.valid_to)
          : Date.parse(right.released_at ?? right.lapsed_at ?? right.valid_to) -
            Date.parse(left.released_at ?? left.lapsed_at ?? left.valid_to),
      )
    await fulfill(route, 200, { items, has_more: false })
    return
  }

  const panel = fixture.erasureRequests ?? { requests: [] }
  fixture.erasureRequests = panel
  const refusal = panel.nextHoldRefusal
  panel.nextHoldRefusal = undefined
  if (refusal) {
    await fulfillProblem(route, refusal.status, refusal.code)
    return
  }

  const release = /^\/backoffice\/v1\/legal-holds\/([^/]+)\/release$/.exec(request.path)
  const holdId = release?.[1] ?? nextAssignmentId()
  const body = request.body as
    | {
        subject_person_id?: string
        data_classification_codes?: string[]
        scope_description?: string
        reason_code?: string
        case_reference?: string
        valid_to?: string
      }
    | undefined

  // The panel is what the officer sees next, so the fixture moves with the command.
  let stopped = 0
  for (const entry of panel.requests) {
    for (const category of entry.categories) {
      if (release && category.hold?.id === holdId) {
        category.status = 'pending'
        category.hold = null
        entry.pending_items += category.items
        entry.suspended_items = Math.max(0, entry.suspended_items - category.items)
      }
      if (
        !release &&
        entry.subject_person_id === body?.subject_person_id &&
        body.data_classification_codes?.includes(category.data_classification_code) &&
        category.status === 'pending'
      ) {
        category.status = 'suspended'
        category.hold = {
          id: holdId,
          reason_code: body.reason_code ?? 'judicial_order',
          valid_to: body.valid_to ?? new Date().toISOString(),
        }
        entry.pending_items = Math.max(0, entry.pending_items - category.items)
        entry.suspended_items += category.items
        stopped += category.items
      }
    }
  }

  if (release) {
    const held = holds.find((hold) => hold.id === holdId)
    if (held) {
      held.status = 'released'
      held.released_at = new Date().toISOString()
      held.released_by_person_id = SUPPORT_SUBJECT_ID
      held.suspended_items = 0
    }
    await fulfill(
      route,
      200,
      held ?? {
        ...appliedHold(holdId, body, 0),
        status: 'released',
        released_at: new Date().toISOString(),
      },
    )
    return
  }

  const applied = appliedHold(holdId, body, stopped)
  holds.push(applied)
  await fulfill(route, 201, applied)
}

function appliedHold(
  id: string,
  body:
    | {
        subject_person_id?: string
        data_classification_codes?: string[]
        scope_description?: string
        reason_code?: string
        case_reference?: string
        valid_to?: string
      }
    | undefined,
  stopped: number,
): LegalHoldFixture {
  return {
    id,
    subject_person_id: body?.subject_person_id ?? null,
    data_classification_codes: [...(body?.data_classification_codes ?? [])].sort(),
    scope_description: body?.scope_description ?? 'Alcance declarado',
    reason_code: body?.reason_code ?? 'judicial_order',
    case_reference: body?.case_reference ?? 'JUZGADO-2026-114',
    valid_from: new Date().toISOString(),
    valid_to: body?.valid_to ?? new Date().toISOString(),
    status: 'active',
    applied_by_person_id: SUPPORT_SUBJECT_ID,
    released_at: null,
    released_by_person_id: null,
    lapsed_at: null,
    suspended_items: stopped,
    items: stopped,
  }
}

async function routeErasureRequests(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const panel = fixture.erasureRequests ?? { requests: [] }
  fixture.erasureRequests = panel
  if (panel.refusal) {
    await fulfillProblem(route, panel.refusal.status, panel.refusal.code)
    return
  }

  const parameters = new URLSearchParams(request.query)
  const status = parameters.get('status') ?? 'open'
  const matching = panel.requests.filter((entry) => entry.status === status)
  // Open requests oldest first; a resolved one is read newest first.
  const ordered = [...matching].sort((left, right) =>
    status === 'open'
      ? Date.parse(left.opened_at) - Date.parse(right.opened_at)
      : Date.parse(right.closed_at ?? right.opened_at) -
        Date.parse(left.closed_at ?? left.opened_at),
  )

  // The page continues after the row the cursor names, as the real keyset read does.
  const after = parameters.get('cursor_id')
  const start = after === null ? 0 : ordered.findIndex((entry) => entry.id === after) + 1
  const size = panel.pageSize ?? 50
  const remaining = ordered.slice(start)
  await fulfill(route, 200, {
    items: remaining.slice(0, size),
    has_more: remaining.length > size,
  })
}

async function routeAccessLog(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const log = fixture.accessLog ?? { events: [] }
  fixture.accessLog = log
  if (log.refusal) {
    await fulfillProblem(route, log.refusal.status, log.refusal.code)
    return
  }

  const parameters = new URLSearchParams(request.query)
  const actor = parameters.get('actor_person_id')
  const subject = parameters.get('subject_person_id')
  const from = parameters.get('from')
  const to = parameters.get('to')

  const matching = log.events.filter(
    (event) =>
      (actor === null || event.actor_person_id === actor) &&
      (subject === null || event.subject_person_id === subject) &&
      (from === null || Date.parse(event.occurred_at) >= Date.parse(from)) &&
      (to === null || Date.parse(event.occurred_at) < Date.parse(to)),
  )

  // Newest first, a page at a time, like the real read. The mock's cursor is the next
  // offset; the screen treats every cursor as opaque, so it cannot tell.
  const visible = matching
    .filter((event) => event.withheld_from_viewer !== true)
    .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
  const limit = Number(parameters.get('limit') ?? 50)
  const cursor = parameters.get('cursor')
  const offset = cursor === null ? 0 : Number(Buffer.from(cursor, 'base64url').toString('utf8'))
  const items = visible.slice(offset, offset + limit)
  const hasMore = offset + limit < visible.length
  // The count describes the same filtered set as the list, which is the whole
  // reason the real queries share one predicate.
  await fulfill(route, 200, {
    items: items.map(({ withheld_from_viewer: _withheld, ...row }) => row),
    withheld_from_you: matching.filter((event) => event.withheld_from_viewer === true).length,
    page: {
      has_more: hasMore,
      next_cursor: hasMore
        ? Buffer.from(String(offset + limit).padStart(16, '0'), 'utf8').toString('base64url')
        : null,
    },
  })
}

async function routeOrganizationDirectory(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const directory = fixture.organizationDirectory ?? { organizations: [] }
  fixture.organizationDirectory = directory
  if (directory.refusal) {
    await fulfillProblem(route, directory.refusal.status, directory.refusal.code)
    return
  }
  if (request.method !== 'GET') {
    await fulfillProblem(route, 404, 'not-found')
    return
  }

  const parameters = new URLSearchParams(request.query)
  const search = parameters.get('q')?.trim() ?? null
  const status = parameters.get('status')
  const cursor = parameters.get('cursor')
  if (search !== null && (search.length < 2 || search.length > 120)) {
    await fulfillProblem(route, 400, 'invalid-request')
    return
  }
  if (status !== null && !DIRECTORY_STATUSES.includes(status)) {
    await fulfillProblem(route, 400, 'invalid-request')
    return
  }
  let after: { name: string; id: string } | undefined
  if (cursor !== null) {
    try {
      after = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as {
        name: string
        id: string
      }
    } catch {
      await fulfillProblem(route, 400, 'invalid-request')
      return
    }
  }

  const sortKey = (row: DirectoryOrganizationFixture) => row.display_name.toLowerCase()
  const ordered = directory.organizations
    .filter(
      (row) =>
        (search === null || sortKey(row).includes(search.toLowerCase())) &&
        (status === null ||
          row.status === status ||
          (status === 'awaiting_activation' && row.awaiting_activation)),
    )
    .sort((left, right) =>
      sortKey(left) === sortKey(right)
        ? left.organization_id.localeCompare(right.organization_id)
        : sortKey(left) < sortKey(right)
          ? -1
          : 1,
    )
    .filter(
      (row) =>
        after === undefined ||
        sortKey(row) > after.name.toLowerCase() ||
        (sortKey(row) === after.name.toLowerCase() && row.organization_id > after.id),
    )

  const size = directory.pageSize ?? 25
  const visible = ordered.slice(0, size)
  const last = visible.at(-1)
  const hasMore = ordered.length > size
  await fulfill(route, 200, {
    data: visible.map(({ legal_name: _legalName, ...row }) => row),
    page: {
      has_more: hasMore,
      next_cursor:
        hasMore && last
          ? Buffer.from(
              JSON.stringify({ name: last.display_name, id: last.organization_id }),
              'utf8',
            ).toString('base64url')
          : null,
    },
  })
}

function waitlistChannel(row: WaitlistSignupFixture): {
  kind: 'source' | 'referral' | 'direct'
  source: string | null
} {
  if (row.source) return { kind: 'source', source: row.source }
  return { kind: row.invited_by_id ? 'referral' : 'direct', source: null }
}

function waitlistProjection(row: WaitlistSignupFixture, all: WaitlistSignupFixture[]) {
  const inviter = all.find((candidate) => candidate.id === row.invited_by_id)
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    language: row.language,
    referral_code: row.referral_code,
    joined_at: row.joined_at,
    confirmed_at: row.confirmed_at,
    founding_number: row.founding_number,
    channel: waitlistChannel(row),
    invited_by: inviter ? { name: inviter.name, referral_code: inviter.referral_code } : null,
    discard_reason: row.discard_reason,
    fraud: row.fraud,
    fraud_withdrawal: row.fraud_withdrawal,
    referrals: all.filter(
      (candidate) =>
        candidate.invited_by_id === row.id &&
        candidate.confirmed_at !== null &&
        candidate.discard_reason === null,
    ).length,
    referrals_sharing_connection: row.referrals_sharing_connection,
    has_space_account: row.has_space_account,
  }
}

const WAITLIST_FILTERS: readonly string[] = [
  'confirmed',
  'unconfirmed',
  'founding_members',
  'discarded',
]

async function routeWaitlist(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const waitlist = fixture.waitlist ?? { signups: [] }
  fixture.waitlist = waitlist
  if (waitlist.refusal) {
    await fulfillProblem(route, waitlist.refusal.status, waitlist.refusal.code)
    return
  }
  const all = waitlist.signups

  if (request.method === 'GET' && request.path === '/backoffice/v1/waitlist/totals') {
    const channels = new Map<string, { signups: number; confirmed: number }>()
    for (const row of all) {
      const channel = waitlistChannel(row)
      const key = JSON.stringify(channel)
      const counted = channels.get(key) ?? { signups: 0, confirmed: 0 }
      counted.signups += 1
      if (row.confirmed_at !== null) counted.confirmed += 1
      channels.set(key, counted)
    }
    await fulfill(route, 200, {
      signups: all.length,
      confirmed: all.filter((row) => row.confirmed_at !== null).length,
      founding_members: all.filter((row) => row.founding_number !== null).length,
      marked_as_fraud: all.filter((row) => row.discard_reason === 'fraud').length,
      with_account: all.filter((row) => row.has_space_account).length,
      channels: [...channels.entries()]
        .map(([key, counted]) => ({ channel: JSON.parse(key) as unknown, ...counted }))
        .sort((left, right) => right.signups - left.signups),
    })
    return
  }

  if (request.method === 'GET' && request.path === '/backoffice/v1/waitlist/signups') {
    const parameters = new URLSearchParams(request.query)
    const search = parameters.get('q')?.trim().toLowerCase() ?? null
    const filter = parameters.get('filter')
    const cursor = parameters.get('cursor')
    if (search !== null && (search.length < 2 || search.length > 254)) {
      await fulfillProblem(route, 400, 'invalid-request')
      return
    }
    if (filter !== null && !WAITLIST_FILTERS.includes(filter)) {
      await fulfillProblem(route, 400, 'invalid-request')
      return
    }
    let before: string | undefined
    if (cursor !== null) {
      try {
        before = (JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as { id: string })
          .id
      } catch {
        await fulfillProblem(route, 400, 'invalid-request')
        return
      }
    }
    const ordered = all
      .filter(
        (row) =>
          (search === null ||
            row.name.toLowerCase().includes(search) ||
            row.email.toLowerCase().includes(search) ||
            row.referral_code.toLowerCase().includes(search)) &&
          (filter === null ||
            (filter === 'confirmed' && row.confirmed_at !== null) ||
            (filter === 'unconfirmed' && row.confirmed_at === null) ||
            (filter === 'founding_members' && row.founding_number !== null) ||
            (filter === 'discarded' && row.discard_reason !== null)) &&
          (before === undefined || row.id < before),
      )
      .sort((left, right) => (left.id < right.id ? 1 : -1))
    const size = waitlist.pageSize ?? 25
    const visible = ordered.slice(0, size)
    const last = visible.at(-1)
    const hasMore = ordered.length > size
    await fulfill(route, 200, {
      data: visible.map((row) => waitlistProjection(row, all)),
      page: {
        has_more: hasMore,
        next_cursor:
          hasMore && last
            ? Buffer.from(JSON.stringify({ id: last.id }), 'utf8').toString('base64url')
            : null,
      },
    })
    return
  }

  const marked = /^\/backoffice\/v1\/waitlist\/signups\/([^/]+)\/fraud$/.exec(request.path)
  if (request.method === 'POST' && marked) {
    if (waitlist.markRefusal) {
      await fulfillProblem(route, waitlist.markRefusal.status, waitlist.markRefusal.code)
      return
    }
    const row = all.find((candidate) => candidate.id === marked[1])
    if (!row) {
      await fulfillProblem(route, 404, 'not-found')
      return
    }
    const body = (request.body ?? {}) as { reason?: unknown }
    const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
    if (reason.length < 4 || reason.length > 200) {
      await fulfillProblem(route, 422, 'validation-failed')
      return
    }
    // The same command sent again answers what the first one did.
    const key = request.headers['idempotency-key'] ?? ''
    const replay = row.fraud !== null && waitlistMarkKeys.get(row.id) === key
    if (row.discard_reason === 'fraud' && !replay) {
      await fulfillProblem(route, 409, 'conflict')
      return
    }
    if (!replay) {
      // With an account the number is withheld: nobody inherits it.
      const released = row.has_space_account ? null : row.founding_number
      row.fraud = {
        reason,
        marked_at: '2026-11-14T18:00:00.000Z',
        previous_discard_reason: row.discard_reason === 'fraud' ? null : row.discard_reason,
        withheld_founding_number: row.has_space_account ? row.founding_number : null,
      }
      row.fraud_withdrawal = null
      row.discard_reason = 'fraud'
      row.founding_number = null
      waitlistMarkKeys.set(row.id, key)
      if (released !== null) {
        const next = nextInLineForNumber(all)
        if (next) next.founding_number = released
      }
    }
    if (waitlist.loseNextMarkAnswer) {
      waitlist.loseNextMarkAnswer = false
      await route.abort('failed')
      return
    }
    await fulfill(
      route,
      200,
      waitlistProjection(row, all),
      replay ? { 'Idempotent-Replay': 'true' } : {},
    )
    return
  }

  const withdrawn = /^\/backoffice\/v1\/waitlist\/signups\/([^/]+)\/fraud\/withdrawal$/.exec(
    request.path,
  )
  if (request.method === 'POST' && withdrawn) {
    if (waitlist.withdrawalRefusal) {
      await fulfillProblem(
        route,
        waitlist.withdrawalRefusal.status,
        waitlist.withdrawalRefusal.code,
      )
      return
    }
    const row = all.find((candidate) => candidate.id === withdrawn[1])
    if (!row) {
      await fulfillProblem(route, 404, 'not-found')
      return
    }
    const body = (request.body ?? {}) as { reason?: unknown }
    const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
    if (reason.length < 4 || reason.length > 200) {
      await fulfillProblem(route, 422, 'validation-failed')
      return
    }
    const key = request.headers['idempotency-key'] ?? ''
    const replay = row.fraud_withdrawal !== null && waitlistWithdrawalKeys.get(row.id) === key
    if (row.discard_reason !== 'fraud' && !replay) {
      await fulfillProblem(route, 409, 'conflict')
      return
    }
    if (!replay) {
      row.discard_reason = row.fraud?.previous_discard_reason ?? null
      const returned = row.fraud?.withheld_founding_number ?? null
      row.fraud = null
      row.fraud_withdrawal = { reason, withdrawn_at: '2026-11-14T19:00:00.000Z' }
      waitlistWithdrawalKeys.set(row.id, key)
      // Back in line: the lowest number nobody holds goes to whoever confirmed first.
      const held = new Set(all.map((candidate) => candidate.founding_number))
      const free = Array.from({ length: 100 }, (_, index) => index + 1).find(
        (number) => !held.has(number),
      )
      const next = nextInLineForNumber(all)
      if (returned !== null) row.founding_number = returned
      else if (free !== undefined && next) next.founding_number = free
    }
    if (waitlist.loseNextWithdrawalAnswer) {
      waitlist.loseNextWithdrawalAnswer = false
      await route.abort('failed')
      return
    }
    await fulfill(
      route,
      200,
      waitlistProjection(row, all),
      replay ? { 'Idempotent-Replay': 'true' } : {},
    )
    return
  }

  await fulfillProblem(route, 404, 'not-found')
}

/** The earliest-confirmed sign-up that waits for a Founding Member number, if any. */
function nextInLineForNumber(all: WaitlistSignupFixture[]): WaitlistSignupFixture | undefined {
  return all
    .filter(
      (candidate) =>
        candidate.confirmed_at !== null &&
        candidate.founding_number === null &&
        candidate.discard_reason !== 'fraud',
    )
    .sort((left, right) => (left.confirmed_at ?? '').localeCompare(right.confirmed_at ?? ''))
    .at(0)
}

/** The idempotency key each sign-up was marked with, to tell a replay from a second mark. */
const waitlistMarkKeys = new Map<string, string>()
/** The same for the key each mark was taken back with. */
const waitlistWithdrawalKeys = new Map<string, string>()

function maskedContact(email: string): string {
  const [local = '', domain = ''] = email.split('@')
  return `${local.slice(0, 1)}***@${domain}`
}

/**
 * The global catalogue as its curator sees it (`HU-BO-022`). Publishing and archiving
 * move it the way the real commands do — a published code is refused, an archived one is
 * republished only under the same name, and a discipline with published content is not
 * archived — so a screen that guessed would fail here.
 */
export interface GlobalCatalogueFixture {
  refusal?: { status: number; code: string }
  commandRefusal?: { status: number; code: string }
  lostCommands?: number
  disciplines: CatalogueEntryFixture[]
  activityTypes: CatalogueEntryFixture[]
  movements: CatalogueEntryFixture[]
  equipment: CatalogueEquipmentFixture[]
}

export interface CatalogueEquipmentFixture {
  id: string
  code: string
  name: string
  status: 'draft' | 'published' | 'deprecated' | 'archived'
  created_at: string
  in_use_count: number
}

export function catalogueEquipment(
  overrides: Partial<CatalogueEquipmentFixture> = {},
): CatalogueEquipmentFixture {
  return {
    id: nextAssignmentId(),
    code: 'test_barbell',
    name: 'Barra olímpica',
    status: 'published',
    created_at: '2026-11-04T12:00:00.000Z',
    in_use_count: 0,
    ...overrides,
  }
}

export interface CatalogueEntryFixture {
  kind: 'discipline' | 'activity_type' | 'movement'
  id: string
  code: string | null
  discipline_code: string
  name: string
  status: 'draft' | 'published' | 'deprecated' | 'archived'
  created_at: string
  in_use_count: number
  equipment?: Array<{ code: string; name: string; requirement: 'required' | 'optional' }>
}

export function catalogueEntry(
  overrides: Partial<CatalogueEntryFixture> = {},
): CatalogueEntryFixture {
  const kind = overrides.kind ?? 'discipline'
  return {
    kind,
    id: nextAssignmentId(),
    code: kind === 'movement' ? null : 'test_global_yoga',
    discipline_code: 'test_global_yoga',
    name: 'Yoga',
    status: 'published',
    created_at: '2026-09-16T12:00:00.000Z',
    in_use_count: 0,
    ...overrides,
  }
}

export function globalCatalogueFixture(
  overrides: Partial<GlobalCatalogueFixture> = {},
): GlobalCatalogueFixture {
  return { disciplines: [], activityTypes: [], movements: [], equipment: [], ...overrides }
}

/**
 * Allfit's own plans. The mock keeps the rules the screen depends on seeing — one
 * proposal at a time, nobody publishes their own, a proposal that changes nothing is
 * refused, publishing retires the version in force — so a screen that ignored them would
 * be caught here rather than in production.
 */
export interface PlatformPlansFixture {
  refusal?: { status: number; code: string }
  commandRefusal?: { status: number; code: string }
  lostCommands?: number
  features: PlatformFeatureFixture[]
  plans: PlatformPlanFixture[]
}

export interface PlatformFeatureFixture {
  code: string
  name: string
  unit: string | null
}

export interface PlatformPlanLimitFixture {
  feature_code: string
  enabled: boolean
  limit_value: number | null
}

export interface PlatformPlanVersionFixture {
  id: string
  version_number: number
  status: 'draft' | 'published' | 'deprecated' | 'archived'
  amount_minor: number
  currency_code: string | null
  billing_period: 'month' | 'year' | null
  features: PlatformPlanLimitFixture[]
  supersedes_version_id: string | null
  changes: Array<{
    field: 'amount_minor' | 'currency_code' | 'billing_period' | 'feature'
    feature_code: string | null
    before: unknown
    after: unknown
  }> | null
  proposed_by_person_id: string
  proposed_by_self: boolean
  proposed_at: string
  published_by_person_id: string | null
  published_at: string | null
  deprecated_at: string | null
  withdrawn_by_person_id: string | null
  withdrawn_at: string | null
}

export interface PlatformPlanFixture {
  id: string
  code: string
  name: string
  plan_kind: 'free' | 'paid'
  status: 'draft' | 'published'
  created_by_person_id: string
  created_at: string
  versions: PlatformPlanVersionFixture[]
}

export const PLAN_OPERATOR_ID = '019a3000-0000-7000-8000-00000000c001'
export const PLAN_COLLEAGUE_ID = '019a3000-0000-7000-8000-00000000c002'

export function platformPlanVersion(
  overrides: Partial<PlatformPlanVersionFixture> = {},
): PlatformPlanVersionFixture {
  const proposedBySelf = overrides.proposed_by_self ?? false
  return {
    id: nextAssignmentId(),
    version_number: 1,
    status: 'published',
    amount_minor: 3990000,
    currency_code: 'COP',
    billing_period: 'month',
    features: [],
    supersedes_version_id: null,
    changes: null,
    proposed_by_person_id: proposedBySelf ? PLAN_OPERATOR_ID : PLAN_COLLEAGUE_ID,
    proposed_by_self: proposedBySelf,
    proposed_at: '2026-09-18T12:00:00.000Z',
    published_by_person_id: PLAN_OPERATOR_ID,
    published_at: '2026-09-18T12:05:00.000Z',
    deprecated_at: null,
    withdrawn_by_person_id: null,
    withdrawn_at: null,
    ...overrides,
  }
}

export function platformPlan(overrides: Partial<PlatformPlanFixture> = {}): PlatformPlanFixture {
  return {
    id: nextAssignmentId(),
    code: 'premium',
    name: 'Premium',
    plan_kind: 'paid',
    status: 'draft',
    created_by_person_id: PLAN_OPERATOR_ID,
    created_at: '2026-09-18T11:00:00.000Z',
    versions: [],
    ...overrides,
  }
}

export function platformPlansFixture(
  overrides: Partial<PlatformPlansFixture> = {},
): PlatformPlansFixture {
  return { features: [], plans: [], ...overrides }
}

function planProjection(plan: PlatformPlanFixture) {
  const { versions, ...rest } = plan
  return {
    ...rest,
    current_version: versions.find((version) => version.status === 'published') ?? null,
    proposal: versions.find((version) => version.status === 'draft') ?? null,
    history: [...versions].sort((left, right) => right.version_number - left.version_number),
  }
}

function planChanges(
  before: PlatformPlanVersionFixture,
  after: PlatformPlanVersionFixture,
): NonNullable<PlatformPlanVersionFixture['changes']> {
  const changes: NonNullable<PlatformPlanVersionFixture['changes']> = []
  for (const field of ['amount_minor', 'currency_code', 'billing_period'] as const) {
    if (before[field] !== after[field]) {
      changes.push({ field, feature_code: null, before: before[field], after: after[field] })
    }
  }
  const codes = new Set([...before.features, ...after.features].map((entry) => entry.feature_code))
  for (const code of [...codes].sort()) {
    const was = before.features.find((entry) => entry.feature_code === code)
    const is = after.features.find((entry) => entry.feature_code === code)
    const state = (entry: PlatformPlanLimitFixture | undefined) =>
      entry ? { enabled: entry.enabled, limit_value: entry.limit_value } : null
    if (JSON.stringify(state(was)) !== JSON.stringify(state(is))) {
      changes.push({ field: 'feature', feature_code: code, before: state(was), after: state(is) })
    }
  }
  return changes
}

async function routePlatformPlans(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const state = fixture.platformPlans ?? platformPlansFixture()
  fixture.platformPlans = state
  const segments = request.path.split('/').filter(Boolean)
  const now = new Date().toISOString()

  if (request.method === 'GET') {
    if (state.refusal) {
      await fulfillProblem(route, state.refusal.status, state.refusal.code)
      return
    }
    await fulfill(route, 200, {
      generated_at: now,
      feature_catalog: state.features,
      plans: [...state.plans]
        .sort((left, right) =>
          left.plan_kind === right.plan_kind
            ? left.code.localeCompare(right.code)
            : left.plan_kind === 'free'
              ? -1
              : 1,
        )
        .map(planProjection),
    })
    return
  }

  if (state.lostCommands && state.lostCommands > 0) {
    state.lostCommands -= 1
    await route.abort('failed')
    return
  }
  if (state.commandRefusal) {
    await fulfillProblem(route, state.commandRefusal.status, state.commandRefusal.code)
    return
  }

  const body = (request.body ?? {}) as Record<string, unknown>

  if (segments.length === 3) {
    const code = String(body.code ?? '')
    const kind = body.plan_kind === 'free' ? 'free' : 'paid'
    if (
      state.plans.some((plan) => plan.code === code) ||
      (kind === 'free' && state.plans.some((plan) => plan.plan_kind === 'free'))
    ) {
      await fulfillProblem(route, 409, 'conflict')
      return
    }
    const plan = platformPlan({ code, name: String(body.name ?? ''), plan_kind: kind })
    state.plans.push(plan)
    await fulfill(route, 201, planProjection(plan))
    return
  }

  const plan = state.plans.find((candidate) => candidate.id === segments[3])
  if (!plan) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }
  const inForce = plan.versions.find((version) => version.status === 'published')
  const open = plan.versions.find((version) => version.status === 'draft')

  if (segments.length === 5) {
    if (open) {
      await fulfillProblem(route, 409, 'conflict')
      return
    }
    const proposal = platformPlanVersion({
      version_number: plan.versions.length + 1,
      status: 'draft',
      amount_minor: Number(body.amount_minor),
      currency_code: (body.currency_code as string | null) ?? null,
      billing_period: (body.billing_period as 'month' | 'year' | null) ?? null,
      features: (body.features as PlatformPlanLimitFixture[]) ?? [],
      supersedes_version_id: inForce?.id ?? null,
      proposed_by_self: true,
      proposed_at: now,
      published_by_person_id: null,
      published_at: null,
    })
    if (inForce) {
      proposal.changes = planChanges(inForce, proposal)
      if (proposal.changes.length === 0) {
        await fulfillProblem(route, 409, 'conflict')
        return
      }
    }
    plan.versions.push(proposal)
    await fulfill(route, 201, planProjection(plan))
    return
  }

  if (!open || open.id !== segments[5]) {
    await fulfillProblem(route, 409, 'conflict')
    return
  }
  if (segments[6] === 'publication') {
    if (open.proposed_by_self) {
      await fulfillProblem(route, 403, 'forbidden')
      return
    }
    if (inForce) {
      inForce.status = 'deprecated'
      inForce.deprecated_at = now
    }
    open.status = 'published'
    open.published_at = now
    open.published_by_person_id = PLAN_OPERATOR_ID
    plan.status = 'published'
  } else {
    open.status = 'archived'
    open.withdrawn_at = now
    open.withdrawn_by_person_id = PLAN_OPERATOR_ID
  }
  await fulfill(route, 200, planProjection(plan))
}

async function routeGlobalCatalogue(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const state = fixture.globalCatalogue ?? globalCatalogueFixture()
  fixture.globalCatalogue = state
  const segments = request.path.split('/').filter(Boolean)

  if (request.method === 'GET') {
    if (state.refusal) {
      await fulfillProblem(route, state.refusal.status, state.refusal.code)
      return
    }
    await fulfill(route, 200, {
      disciplines: state.disciplines,
      activity_types: state.activityTypes,
      movements: state.movements.map((entry) => ({ ...entry, equipment: entry.equipment ?? [] })),
      equipment: state.equipment,
      equipment_availability: 'available',
    })
    return
  }

  if (state.lostCommands && state.lostCommands > 0) {
    state.lostCommands -= 1
    await route.abort('failed')
    return
  }
  if (state.commandRefusal) {
    await fulfillProblem(route, state.commandRefusal.status, state.commandRefusal.code)
    return
  }

  const body = (request.body ?? {}) as Record<string, unknown>
  if (segments[3] === 'equipment') {
    await routeCatalogueEquipment(route, state, segments, body)
    return
  }
  if (segments[3] === 'movements' && segments[5] === 'equipment') {
    await routeMovementEquipment(route, state, segments[4] ?? '', body)
    return
  }
  const kind =
    segments[3] === 'disciplines'
      ? 'discipline'
      : segments[3] === 'activity-types'
        ? 'activity_type'
        : 'movement'
  const entries =
    kind === 'discipline'
      ? state.disciplines
      : kind === 'activity_type'
        ? state.activityTypes
        : state.movements

  if (segments.length === 4) {
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const code = typeof body.code === 'string' ? body.code : null
    const disciplineCode =
      typeof body.discipline_code === 'string' ? body.discipline_code : (code ?? '')
    if (name === '' || (kind !== 'movement' && code === null)) {
      await fulfillProblem(route, 422, 'validation-failed')
      return
    }
    const existing = entries.find((entry) =>
      kind === 'movement' ? entry.name.toLowerCase() === name.toLowerCase() : entry.code === code,
    )
    if (existing?.status === 'published') {
      await fulfillProblem(route, 409, 'conflict')
      return
    }
    if (existing) {
      if (existing.name !== name) {
        await fulfillProblem(route, 409, 'conflict')
        return
      }
      existing.status = 'published'
      await fulfill(route, 200, existing)
      return
    }
    const published = catalogueEntry({
      kind,
      code,
      discipline_code: disciplineCode,
      name,
      status: 'published',
    })
    entries.push(published)
    await fulfill(route, 200, published)
    return
  }

  const target = entries.find((entry) =>
    kind === 'movement' ? entry.id === segments[4] : entry.code === segments[4],
  )
  if (!target) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }
  if (target.status !== 'published') {
    await fulfillProblem(route, 409, 'conflict')
    return
  }
  if (
    kind === 'discipline' &&
    [...state.activityTypes, ...state.movements].some(
      (entry) => entry.discipline_code === target.code && entry.status === 'published',
    )
  ) {
    await fulfillProblem(route, 409, 'conflict')
    return
  }
  target.status = 'archived'
  await fulfill(route, 200, target)
}

/** Equipment: a published code is refused, an archived one returns only under its name. */
async function routeCatalogueEquipment(
  route: Route,
  state: GlobalCatalogueFixture,
  segments: string[],
  body: Record<string, unknown>,
): Promise<void> {
  if (segments.length === 4) {
    const code = typeof body.code === 'string' ? body.code : ''
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (code === '' || name === '') {
      await fulfillProblem(route, 422, 'validation-failed')
      return
    }
    const existing = state.equipment.find((item) => item.code === code)
    if (existing && (existing.status === 'published' || existing.name !== name)) {
      await fulfillProblem(route, 409, 'conflict')
      return
    }
    if (existing) {
      existing.status = 'published'
      await fulfill(route, 200, existing)
      return
    }
    const published = catalogueEquipment({ code, name })
    state.equipment.push(published)
    await fulfill(route, 200, published)
    return
  }
  const target = state.equipment.find((item) => item.code === segments[4])
  if (!target) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }
  if (target.status !== 'published') {
    await fulfillProblem(route, 409, 'conflict')
    return
  }
  target.status = 'archived'
  await fulfill(route, 200, target)
}

/** A published movement's whole list, naming only published equipment. */
async function routeMovementEquipment(
  route: Route,
  state: GlobalCatalogueFixture,
  movementId: string,
  body: Record<string, unknown>,
): Promise<void> {
  const movement = state.movements.find((entry) => entry.id === movementId)
  if (!movement) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }
  const items = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : []
  const named = items.map((item) => ({
    item: state.equipment.find(
      (equipment) => equipment.code === item.code && equipment.status === 'published',
    ),
    requirement: item.requirement === 'required' ? ('required' as const) : ('optional' as const),
  }))
  if (named.some(({ item }) => item === undefined)) {
    await fulfillProblem(route, 422, 'validation-failed')
    return
  }
  movement.equipment = named.flatMap(({ item, requirement }) =>
    item ? [{ code: item.code, name: item.name, requirement }] : [],
  )
  for (const equipment of state.equipment) {
    equipment.in_use_count = state.movements.filter((entry) =>
      (entry.equipment ?? []).some((link) => link.code === equipment.code),
    ).length
  }
  await fulfill(route, 200, movement)
}

async function routeOrganizationFile(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const state = fixture.organizationFiles ?? { files: [] }
  fixture.organizationFiles = state
  if (state.refusal) {
    await fulfillProblem(route, state.refusal.status, state.refusal.code)
    return
  }
  if (request.query !== '') {
    await fulfillProblem(route, 400, 'invalid-request')
    return
  }
  const organizationId = request.path.split('/').filter(Boolean)[3]
  const handover = fixture.organizationHandover?.handovers.find(
    (row) => row.organization_id === organizationId,
  )
  const record =
    state.files.find((file) => file.organization.organization_id === organizationId) ??
    (handover ? fileFromHandover(handover) : undefined)
  if (!record) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }
  await fulfill(route, 200, record)
}

/**
 * One organization, two reads: a gym created for a sale has a file as well as a
 * handover, read from the same rows, so its file follows a cancellation.
 */
function fileFromHandover(handover: HandoverRecordFixture): OrganizationFileRecordFixture {
  const id = handover.organization_id
  return organizationFileRecord({
    organization: {
      organization_id: id,
      display_name: handover.display_name,
      type_code: handover.type_code,
      type_name: handover.type_name,
      status: handover.status,
      party_kind: handover.party_kind,
      legal_name: handover.legal_name,
      created_at: handover.created_at,
      claimed_at: handover.claimed_at,
      cancelled_at: handover.cancelled_at,
    },
    sites: handover.site ? [{ ...handover.site, status: 'active' }] : [],
    people_served: 0,
    relationship_counts: { active: 0, terminated: 0 },
    plans: [],
    payment_method: { connected: false, provider: null, connected_at: null },
    premium: {
      gives_pro: false,
      reason: handover.status === 'active' ? null : 'organization_not_active',
    },
    guest_quota: guestQuotaRecord(id),
    suspension: suspensionRecord(id),
    activation: activationRecord(id),
  })
}

const SUSPENSION_PATH = new RegExp('^/backoffice/v1/organizations/[^/]+/(suspension|reactivation)$')

/**
 * Suspending writes one cause per person the gym is serving, so the figure is derived
 * from the file rather than invented: a fixture that disagreed with the relationship
 * count would let the screen pass while showing a number it never got.
 */
async function routeSuspension(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const segments = request.path.split('/').filter(Boolean)
  const files = fixture.organizationFiles ?? { files: [] }
  const record = files.files.find((file) => file.organization.organization_id === segments[3])
  if (!record) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }
  if (files.suspensionRefusal) {
    await fulfillProblem(route, files.suspensionRefusal.status, files.suspensionRefusal.code)
    return
  }

  if (segments[4] === 'suspension') {
    const reason = (request.body as { reason_code?: string } | undefined)?.reason_code
    const startedAt = new Date().toISOString()
    record.suspension = {
      ...record.suspension,
      status: 'suspended',
      suspended: true,
      suspended_at: startedAt,
      current: {
        suspension_id: '019a9200-0000-7000-8000-000000000801',
        reason_code: reason ?? 'nonpayment',
        started_at: startedAt,
        started_by_person_id: '019a9200-0000-7000-8000-000000000003',
        started_by_name: 'Mateo Ciclo',
        people_blocked: record.relationship_counts.active,
      },
    }
    record.organization.status = 'suspended'
  } else {
    const open = record.suspension.current
    record.suspension = {
      ...record.suspension,
      status: 'active',
      suspended: false,
      suspended_at: null,
      current: null,
      history: open
        ? [
            {
              suspension_id: open.suspension_id,
              reason_code: open.reason_code,
              started_at: open.started_at,
              started_by_person_id: open.started_by_person_id,
              started_by_name: open.started_by_name,
              ended_at: new Date().toISOString(),
              ended_by_person_id: '019a9200-0000-7000-8000-000000000006',
              ended_by_name: 'Sara Ciclo',
            },
            ...record.suspension.history,
          ]
        : record.suspension.history,
    }
    record.organization.status = 'active'
  }
  await fulfill(route, 200, record.suspension)
}

const ACTIVATION_PATH = new RegExp('^/backoffice/v1/organizations/[^/]+/activation$')

/** Activating lets the gym take clients from then on; a gym that never waited stays as it is. */
async function routeActivation(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const organizationId = request.path.split('/').filter(Boolean)[3]
  const files = fixture.organizationFiles ?? { files: [] }
  const record = files.files.find((file) => file.organization.organization_id === organizationId)
  if (!record) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }
  if (record.activation.awaiting_activation) {
    record.activation = {
      ...record.activation,
      awaiting_activation: false,
      activated_at: new Date().toISOString(),
    }
    record.premium = { gives_pro: true, reason: null }
  }
  await fulfill(route, 200, record.activation)
}

async function routeGuestQuota(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const state = fixture.guestQuota ?? {}
  fixture.guestQuota = state
  if (state.refusal) {
    await fulfillProblem(route, state.refusal.status, state.refusal.code)
    return
  }

  const organizationId = request.path.split('/').filter(Boolean)[3] ?? ''
  const files = fixture.organizationFiles ?? { files: [] }
  const record = files.files.find((file) => file.organization.organization_id === organizationId)
  if (!record) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }

  const body = (request.body ?? {}) as { seats?: number | null; agreement_reference?: unknown }
  // As the API: no number without the agreement that sold it.
  const reference =
    typeof body.agreement_reference === 'string' ? body.agreement_reference.trim() : ''
  if (reference === '') {
    await fulfillProblem(route, 422, 'validation-failed')
    return
  }
  const seats = body.seats === undefined ? null : body.seats
  const quota = record.guest_quota
  const next: GuestQuotaFixture = {
    ...quota,
    seats,
    agreement_reference: reference,
    places_left: seats === null ? null : Math.max(seats - quota.occupied, 0),
    over_quota: seats !== null && quota.occupied > seats,
    last_change: {
      at: '2026-10-15T15:00:00.000Z',
      by_person_id: '019a9000-0000-7000-8000-000000000003',
      by_name: 'Lucía Comercial',
      by_duty_assignment_id: '019a9000-0000-7000-8000-000000000703',
      previous_seats: quota.seats,
      agreement_reference: reference,
    },
    history: [
      {
        at: '2026-10-15T15:00:00.000Z',
        by_person_id: '019a9000-0000-7000-8000-000000000003',
        by_name: 'Lucía Comercial',
        seats,
        previous_seats: quota.seats,
        agreement_reference: reference,
      },
      ...quota.history,
    ],
  }
  record.guest_quota = next
  await fulfill(route, 200, next)
}

async function routeTeamInvitations(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const state = fixture.teamInvitations ?? { lists: {} }
  fixture.teamInvitations = state
  const segments = request.path.split('/').filter(Boolean)
  const organizationId = segments[3] ?? ''
  const items = state.lists[organizationId] ?? []

  if (request.method === 'GET') {
    if (state.refusal) {
      await fulfillProblem(route, state.refusal.status, state.refusal.code)
      return
    }
    await fulfill(route, 200, { organization_id: organizationId, items, truncated: false })
    return
  }

  if (state.lostResends && state.lostResends > 0) {
    state.lostResends -= 1
    await route.abort('failed')
    return
  }
  if (state.resendRefusal) {
    await fulfillProblem(route, state.resendRefusal.status, state.resendRefusal.code)
    return
  }
  const target = items.find((item) => item.invitation_id === segments[5])
  if (!target) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }
  if (!target.resendable) {
    await fulfillProblem(route, 409, 'conflict')
    return
  }

  const now = new Date()
  const renewedUntil = new Date(now.getTime() + 7 * 86_400_000).toISOString()
  if (target.state === 'pending') {
    target.expires_at = renewedUntil
    target.last_resent_at = now.toISOString()
    await fulfill(route, 200, { ...target, outcome: 'redelivered' })
    return
  }

  const reissued: TeamInvitationRecordFixture = {
    ...target,
    invitation_id: nextAssignmentId(),
    state: 'pending',
    created_at: now.toISOString(),
    expires_at: renewedUntil,
    issued_by: 'allfit',
    reissues_invitation_id: target.invitation_id,
    resendable: true,
    last_resent_at: null,
  }
  target.resendable = false
  target.last_resent_at = now.toISOString()
  state.lists[organizationId] = [reissued, ...items]
  await fulfill(route, 200, { ...reissued, outcome: 'reissued' })
}

async function routeClientInvitations(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const state = fixture.clientInvitations ?? { lists: {} }
  fixture.clientInvitations = state
  const segments = request.path.split('/').filter(Boolean)
  const organizationId = segments[3] ?? ''
  const items = state.lists[organizationId] ?? []

  if (request.method === 'GET') {
    if (state.refusal) {
      await fulfillProblem(route, state.refusal.status, state.refusal.code)
      return
    }
    await fulfill(route, 200, { organization_id: organizationId, items, truncated: false })
    return
  }

  if (state.lostResends && state.lostResends > 0) {
    state.lostResends -= 1
    await route.abort('failed')
    return
  }
  if (state.resendRefusal) {
    await fulfillProblem(route, state.resendRefusal.status, state.resendRefusal.code)
    return
  }
  const target = items.find((item) => item.invitation_id === segments[5])
  if (!target) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }
  if (!target.resendable) {
    await fulfillProblem(route, 409, 'conflict')
    return
  }

  const now = new Date()
  const renewedUntil = new Date(now.getTime() + 7 * 86_400_000).toISOString()
  if (target.state === 'pending') {
    target.expires_at = renewedUntil
    target.last_resent_at = now.toISOString()
    await fulfill(route, 200, { ...target, outcome: 'redelivered' })
    return
  }

  const reissued: ClientInvitationRecordFixture = {
    ...target,
    invitation_id: nextAssignmentId(),
    state: 'pending',
    // The offer travels unchanged, exactly as the command copies it.
    scope_codes: [...target.scope_codes],
    created_at: now.toISOString(),
    expires_at: renewedUntil,
    issued_by: 'allfit',
    reissues_invitation_id: target.invitation_id,
    resendable: true,
    last_resent_at: null,
  }
  target.resendable = false
  target.last_resent_at = now.toISOString()
  state.lists[organizationId] = [reissued, ...items]
  await fulfill(route, 200, { ...reissued, outcome: 'reissued' })
}

/**
 * The recovery state of a person's card (`HU-BO-010`). Commands move it the way the real
 * ones do — a start opens a recovery that has not gone out, a resend keeps the same
 * request and address, a cancellation closes it — and refuse what the server refuses.
 * `lostCommands` drops that many command answers on the wire before applying them.
 */
export interface AccountRecoveryFixture {
  refusal?: { status: number; code: string }
  commandRefusal?: { status: number; code: string }
  lostCommands?: number
  states: Record<string, AccountRecoveryStateFixture>
}

export interface AccountRecoveryStateFixture {
  person_id: string
  availability: 'available' | 'unavailable'
  unavailable_reason: 'person_not_active' | 'no_access_account' | 'no_verified_email' | null
  contact_hint: string | null
  can_start: boolean
  requests: AccountRecoveryRequestFixture[]
}

export interface AccountRecoveryRequestFixture {
  request_id: string
  person_id: string
  state: 'initiated' | 'awaiting_verification' | 'confirmed' | 'expired' | 'cancelled' | 'failed'
  contact_hint: string
  case_reference: string
  created_at: string
  delivered_at: string | null
  expires_at: string
  confirmed_at: string | null
  cancelled_at: string | null
  failed_at: string | null
  failure_code: 'contact_changed' | 'delivery_failed' | null
  send_count: number
  resendable: boolean
  cancellable: boolean
}

export function accountRecoveryState(
  overrides: Partial<AccountRecoveryStateFixture> = {},
): AccountRecoveryStateFixture {
  return {
    person_id: SUPPORT_SUBJECT_ID,
    availability: 'available',
    unavailable_reason: null,
    contact_hint: '••••••••on@example.test',
    can_start: true,
    requests: [],
    ...overrides,
  }
}

export function accountRecoveryRequest(
  overrides: Partial<AccountRecoveryRequestFixture> = {},
): AccountRecoveryRequestFixture {
  const now = Date.now()
  return {
    request_id: nextAssignmentId(),
    person_id: SUPPORT_SUBJECT_ID,
    state: 'awaiting_verification',
    contact_hint: '••••••••on@example.test',
    case_reference: 'CASE-2026-001',
    created_at: new Date(now - 600_000).toISOString(),
    delivered_at: new Date(now - 590_000).toISOString(),
    expires_at: new Date(now + 900_000).toISOString(),
    confirmed_at: null,
    cancelled_at: null,
    failed_at: null,
    failure_code: null,
    send_count: 1,
    resendable: true,
    cancellable: true,
    ...overrides,
  }
}

async function routeAccountRecovery(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const state = fixture.accountRecovery ?? { states: {} }
  fixture.accountRecovery = state
  const segments = request.path.split('/').filter(Boolean)
  const current = state.states[segments[3] ?? '']

  if (request.method === 'GET') {
    if (state.refusal) {
      await fulfillProblem(route, state.refusal.status, state.refusal.code)
      return
    }
    if (untraceableCase(new URLSearchParams(request.query).get('case_reference'))) {
      await fulfillProblem(route, 400, 'invalid-request')
      return
    }
    if (!current) {
      await fulfillProblem(route, 404, 'not-found')
      return
    }
    await fulfill(route, 200, current)
    return
  }

  if (state.lostCommands && state.lostCommands > 0) {
    state.lostCommands -= 1
    await route.abort('failed')
    return
  }
  if (state.commandRefusal) {
    await fulfillProblem(route, state.commandRefusal.status, state.commandRefusal.code)
    return
  }
  const body = (request.body ?? {}) as Record<string, unknown>
  const caseReference = body.case_reference
  if (
    Object.keys(body).join() !== 'case_reference' ||
    typeof caseReference !== 'string' ||
    !/^[A-Z][A-Z0-9_-]{2,63}$/.test(caseReference)
  ) {
    await fulfillProblem(route, 422, 'validation-failed')
    return
  }
  if (!current) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }

  const now = new Date()
  if (segments.length === 5) {
    if (!current.can_start) {
      await fulfillProblem(route, 409, 'conflict')
      return
    }
    const started: AccountRecoveryRequestFixture = {
      ...accountRecoveryRequest({ person_id: current.person_id }),
      request_id: request.headers['command-id'] ?? nextAssignmentId(),
      state: 'initiated',
      contact_hint: current.contact_hint ?? '',
      case_reference: caseReference,
      created_at: now.toISOString(),
      delivered_at: null,
      expires_at: new Date(now.getTime() + 86_400_000).toISOString(),
      resendable: false,
    }
    current.requests = [started, ...current.requests]
    current.can_start = false
    await fulfill(route, 200, started)
    return
  }

  const target = current.requests.find((item) => item.request_id === segments[5])
  if (!target) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }
  if (segments[6] === 'resends') {
    if (!target.resendable) {
      await fulfillProblem(route, 409, 'conflict')
      return
    }
    target.send_count += 1
    await fulfill(route, 200, target)
    return
  }
  if (!target.cancellable) {
    await fulfillProblem(route, 409, 'conflict')
    return
  }
  Object.assign(target, {
    state: 'cancelled',
    cancelled_at: now.toISOString(),
    resendable: false,
    cancellable: false,
  })
  current.can_start = current.availability === 'available'
  await fulfill(route, 200, target)
}

async function routeOrganizationHandover(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const state = fixture.organizationHandover ?? { handovers: [] }
  fixture.organizationHandover = state
  if (state.refusal) {
    await fulfillProblem(route, state.refusal.status, state.refusal.code)
    return
  }

  const segments = request.path.split('/').filter(Boolean)
  const commandId = request.headers['command-id'] ?? ''

  if (request.method === 'POST' && segments.length === 3) {
    const body = (request.body ?? {}) as Record<string, unknown>
    const partyKind = body.party_kind
    const legalName = typeof body.legal_name === 'string' ? body.legal_name.trim() : null
    const email = typeof body.owner_email === 'string' ? body.owner_email.trim().toLowerCase() : ''
    if (
      typeof body.display_name !== 'string' ||
      body.display_name.trim() === '' ||
      (partyKind !== 'natural_person' && partyKind !== 'legal_entity') ||
      (partyKind === 'legal_entity') !== Boolean(legalName) ||
      !/^[^\s@]+@[^\s@]+$/.test(email)
    ) {
      await fulfillProblem(route, 422, 'validation-failed')
      return
    }
    state.createdByCommand ??= {}
    const existingId = state.createdByCommand[commandId]
    const existing = state.handovers.find((row) => row.organization_id === existingId)
    if (existing) {
      await fulfill(route, 201, existing, { 'Idempotent-Replay': 'true' })
      return
    }
    const site = body.site as { name?: string; address?: string | null } | null | undefined
    const record = handoverRecord({
      display_name: body.display_name.trim(),
      type_code: body.type_code as HandoverRecordFixture['type_code'],
      type_name: body.type_code === 'gym' ? 'Equipo' : 'Profesional independiente',
      party_kind: partyKind,
      legal_name: partyKind === 'legal_entity' ? legalName : null,
      created_at: new Date().toISOString(),
      site: site?.name
        ? {
            site_id: '019a7200-0000-7000-8000-000000000001',
            name: site.name,
            address: site.address ?? null,
            address_withheld: false,
          }
        : null,
    })
    record.invitation = {
      invitation_id: commandId,
      status: 'pending',
      intent_status: 'pending',
      contact_hint: maskedContact(email),
      expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    }
    state.handovers.push(record)
    state.createdByCommand[commandId] = record.organization_id
    if (state.nextCreateNetworkFailure) {
      state.nextCreateNetworkFailure = undefined
      await route.abort('failed')
      return
    }
    await fulfill(route, 201, record)
    return
  }

  const record = state.handovers.find((row) => row.organization_id === segments[3])
  if (!record) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }

  if (request.method === 'GET' && segments[4] === 'handover' && segments.length === 5) {
    await fulfill(route, 200, record)
    return
  }

  const isResend =
    request.method === 'POST' && segments[4] === 'handover' && segments[5] === 'resends'
  const isCancel = request.method === 'POST' && segments[4] === 'cancellation'
  if (!isResend && !isCancel) {
    await fulfillProblem(route, 404, 'not-found')
    return
  }
  if (
    request.body !== undefined &&
    request.body !== null &&
    JSON.stringify(request.body) !== '{}'
  ) {
    await fulfillProblem(route, 422, 'validation-failed')
    return
  }
  if (state.nextCommandClaimedElsewhere) {
    state.nextCommandClaimedElsewhere = undefined
    record.status = 'active'
    record.claimed_at = new Date().toISOString()
    if (record.invitation) {
      record.invitation.status = 'completed'
      record.invitation.intent_status = 'accepted'
    }
    // As the API does: once a natural person claims it, the address is theirs and withheld.
    if (record.party_kind === 'natural_person' && record.site) {
      record.site = { ...record.site, address: null, address_withheld: true }
    }
  }

  if (isCancel && record.status === 'cancelled') {
    await fulfill(route, 200, record)
    return
  }
  if (record.status !== 'unclaimed') {
    await fulfillProblem(route, 409, 'conflict')
    return
  }

  if (isCancel) {
    record.status = 'cancelled'
    record.cancelled_at = new Date().toISOString()
    record.cancelled_by = { person_id: '019a7000-0000-7000-8000-000000000006', name: 'Sara Ciclo' }
    if (record.invitation?.status === 'pending') {
      record.invitation.status = 'revoked'
      record.invitation.intent_status = 'revoked'
    }
    await fulfill(route, 200, record)
    return
  }

  const invitation = record.invitation
  if (
    invitation &&
    invitation.status === 'pending' &&
    Date.parse(invitation.expires_at) > Date.now()
  ) {
    invitation.expires_at = new Date(Date.now() + 7 * 86_400_000).toISOString()
  } else {
    record.invitation = {
      invitation_id: commandId,
      status: 'pending',
      intent_status: 'pending',
      contact_hint: invitation?.contact_hint ?? 'o***@example.test',
      expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    }
  }
  await fulfill(route, 200, record)
}

async function routeVerification(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const verification = fixture.verification ?? { requests: [], renewals: [] }
  fixture.verification = verification
  if (verification.refusal) {
    await fulfillProblem(route, verification.refusal.status, verification.refusal.code)
    return
  }
  const now = Date.now()

  if (request.method === 'GET' && request.path === '/backoffice/v1/verification-requests') {
    await fulfill(route, 200, {
      items: verification.requests
        .filter((row) => row.status === 'pending')
        .map(({ status: _status, ...row }) => row),
    })
    return
  }

  if (request.method === 'GET' && request.path === '/backoffice/v1/verification-renewals') {
    await fulfill(route, 200, { items: verification.renewals })
    return
  }

  if (request.method === 'POST' && request.path === '/backoffice/v1/verifications') {
    const body = request.body as
      | { request_id?: string; result?: string; method?: string; source_valid_to?: string | null }
      | undefined
    const target = verification.requests.find((row) => row.request_id === body?.request_id)
    if (!target) {
      await fulfillProblem(route, 404, 'not-found')
      return
    }
    if (verification.nextDecisionDecidedElsewhere) {
      verification.nextDecisionDecidedElsewhere = undefined
      target.status = 'resolved'
      await fulfillProblem(route, 409, 'conflict')
      return
    }
    if (target.status !== 'pending') {
      await fulfillProblem(route, 409, 'conflict')
      return
    }
    if (!target.viewer_can_decide) {
      await fulfillProblem(route, 403, 'forbidden')
      return
    }
    const result = body?.result
    if (result !== 'verified' && result !== 'rejected' && result !== 'unverifiable') {
      await fulfillProblem(route, 422, 'validation-failed')
      return
    }
    const sourceValidTo = body?.source_valid_to ? Date.parse(body.source_valid_to) : null
    if (result === 'verified' && sourceValidTo !== null && sourceValidTo <= now) {
      await fulfillProblem(route, 422, 'validation-failed')
      return
    }

    target.status = 'resolved'
    const decidedAt = new Date(now).toISOString()
    const validTo =
      result === 'verified'
        ? new Date(
            Math.min(now + 365 * 86_400_000, sourceValidTo ?? Number.POSITIVE_INFINITY),
          ).toISOString()
        : null
    await fulfill(route, 201, {
      request_id: target.request_id,
      kind: target.kind,
      status: 'resolved',
      credential_id: target.credential_id,
      created_at: target.requested_at,
      resolved_at: decidedAt,
      verification: {
        id: nextAssignmentId(),
        result,
        method: body?.method ?? target.suggested_method,
        decided_at: decidedAt,
        valid_from: result === 'verified' ? decidedAt : null,
        valid_to: validTo,
      },
    })
    return
  }

  if (request.method === 'POST' && request.path === '/backoffice/v1/verification-renewals') {
    const body = request.body as { credential_id?: string } | undefined
    const index = verification.renewals.findIndex(
      (row) => row.credential_id === body?.credential_id,
    )
    const due = index === -1 ? undefined : verification.renewals.splice(index, 1)[0]
    if (!due) {
      await fulfillProblem(route, 409, 'conflict')
      return
    }
    const opened = verificationRequest({
      kind: 'renewal',
      credential_id: due.credential_id,
      credential_type_code: due.credential_type_code,
      credential_type_name: due.credential_type_name,
      credential_name: due.credential_name,
      issuer: due.issuer,
      holder_person_id: due.holder_person_id,
      holder_given_name: due.holder_given_name,
      holder_family_name: due.holder_family_name,
      previous_result: 'verified',
      previous_valid_to: due.last_valid_to,
    })
    verification.requests.push(opened)
    await fulfill(route, 201, {
      request_id: opened.request_id,
      kind: 'renewal',
      status: 'pending',
      credential_id: opened.credential_id,
      created_at: opened.requested_at,
      resolved_at: null,
      verification: null,
    })
    return
  }

  await fulfillProblem(route, 404, 'not-found')
}

async function routeScopes(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const scopes = fixture.scopes ?? { definitions: [] }
  fixture.scopes = scopes
  if (scopes.refusal) {
    await fulfillProblem(route, scopes.refusal.status, scopes.refusal.code)
    return
  }
  if (request.method === 'GET') {
    await fulfill(route, 200, { items: scopes.definitions })
    return
  }

  const body = request.body as
    { scope_code?: string; rules?: ScopeDefinitionFixture['rules'] } | undefined
  const code = body?.scope_code ?? 'body_progress'
  const next =
    Math.max(
      0,
      ...scopes.definitions
        .filter((definition) => definition.scope_code === code)
        .map((definition) => definition.version_number),
    ) + 1
  const created = scopeDefinition({
    scope_code: code,
    version_number: next,
    published_at: new Date().toISOString(),
    ...(body?.rules ? { rules: body.rules } : {}),
  })
  scopes.definitions.push(created)
  await fulfill(route, 201, created)
}

/**
 * The diagnosis feed has no subject, so unlike every other support read it takes
 * no case reference. The mock reflects that rather than demanding one, or the
 * E2E would enforce a rule the API does not have.
 */
async function routeDiagnosis(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const diagnosis = fixture.diagnosis ?? { circuits: [], operations: [] }
  if (diagnosis.refusal) {
    await fulfillProblem(route, diagnosis.refusal.status, diagnosis.refusal.code)
    return
  }
  if (request.path.endsWith('/delivery-circuits')) {
    await fulfill(route, 200, { items: diagnosis.circuits })
    return
  }
  if (request.path.endsWith('/job-health')) {
    await fulfill(route, 200, {
      generated_at: new Date().toISOString(),
      items: diagnosis.jobs ?? [],
    })
    return
  }

  const parameters = new URLSearchParams(request.query)
  const source = parameters.get('source')
  const state = parameters.get('state')
  const aggregate = parameters.get('aggregate_id')
  const matching = diagnosis.operations.filter(
    (operation) =>
      (source === null || operation.source === source) &&
      (state === null || operation.state === state) &&
      (aggregate === null || operation.subject_id === aggregate),
  )
  const offset = Number(parameters.get('cursor') ?? 0)
  const size = diagnosis.pageSize ?? matching.length
  const page = matching.slice(offset, offset + size)
  const next = offset + size
  await fulfill(route, 200, {
    data: page,
    page: {
      has_more: next < matching.length,
      next_cursor: next < matching.length ? String(next) : null,
    },
  })
}

/**
 * The real surface refuses without a traceable case reference, so the mock does
 * too: a screen that forgot to send one would otherwise pass its own E2E.
 */
function untraceableCase(value: string | null): boolean {
  // Optional since ADR-046; one given in free text is still refused.
  return value !== null && !/^[A-Z][A-Z0-9_-]{2,63}$/.test(value)
}

async function routeSupport(
  route: Route,
  request: MockRequest,
  fixture: BackofficeFixture,
): Promise<void> {
  const support = fixture.support ?? { people: [] }
  if (support.refusal) {
    await fulfillProblem(route, support.refusal.status, support.refusal.code)
    return
  }

  const parameters = new URLSearchParams(request.query)
  if (untraceableCase(parameters.get('case_reference'))) {
    await fulfillProblem(route, 400, 'invalid-request')
    return
  }

  const segments = request.path.split('/').filter(Boolean)
  if (segments.length === 6 && segments[5] === 'payments') {
    const billing = fixture.supportPayments ?? {}
    if (billing.refusal) {
      await fulfillProblem(route, billing.refusal.status, billing.refusal.code)
      return
    }
    await fulfill(route, 200, billing.payments ?? personPaymentsRecord())
    return
  }

  if (segments.length === 5) {
    const found = support.people.find((person) => person.person_id === segments[4])
    if (!found) {
      await fulfillProblem(route, 404, 'not-found')
      return
    }
    await fulfill(route, 200, found)
    return
  }

  // Part of a name, an email or a phone, or the identifier, matched as text the way
  // `support.search_people` does; the old exact lookups are refused, as the API does.
  const term = (parameters.get('q') ?? '').trim().toLowerCase()
  const limit = Number(parameters.get('limit') ?? 25)
  const known = new Set(['q', 'case_reference', 'limit'])
  if (term.length < 2 || [...parameters.keys()].some((key) => !known.has(key))) {
    await fulfillProblem(route, 400, 'invalid-request')
    return
  }
  const matches = support.people
    .filter(
      (person) =>
        person.person_id === term ||
        person.display_name.toLowerCase().includes(term) ||
        (person.contact_email ?? '').toLowerCase().includes(term) ||
        (person.contact_phone ?? '').includes(term),
    )
    .sort((left, right) => left.display_name.localeCompare(right.display_name))
  const page = matches.slice(0, limit)
  await fulfill(route, 200, {
    outcome: page.length > 0 ? 'found' : 'not_found',
    // A match is five fields, as the API answers it.
    items: page.map((person) => ({
      person_id: person.person_id,
      display_name: person.display_name,
      contact_email: person.contact_email,
      contact_phone: person.contact_phone,
      account_status: person.account_status,
    })),
    has_more: matches.length > limit,
  })
}

function isClosedDuty(status: PlatformDutyFixture['status']): boolean {
  return status === 'expired' || status === 'revoked'
}

export const ACTOR_PERSON_ID = '019a3000-0000-7000-8000-000000000001'
export const SUBJECT_PERSON_ID = '019a3000-0000-7000-8000-000000000002'

let identifierSequence = 0

function nextAssignmentId(): string {
  identifierSequence += 1
  return `019a3000-0000-7000-8000-${String(identifierSequence).padStart(12, '0')}`
}

export const ACTOR_PERSON_NAME = 'Ada Lovelace'
export const SUBJECT_PERSON_NAME = 'Grace Hopper'

/** The two administrators the platform fixtures know, named as `identity.people` would. */
export function platformPersonName(personId: string): string | null {
  if (personId === ACTOR_PERSON_ID) return ACTOR_PERSON_NAME
  if (personId === SUBJECT_PERSON_ID) return SUBJECT_PERSON_NAME
  return null
}

export function platformRole(overrides: Partial<PlatformRoleFixture> = {}): PlatformRoleFixture {
  const role = {
    id: nextAssignmentId(),
    person_id: SUBJECT_PERSON_ID,
    platform_role: 'allfit_admin' as const,
    status: 'active' as const,
    granted_by_person_id: ACTOR_PERSON_ID,
    granted_at: new Date().toISOString(),
    revoked_by_person_id: null,
    revoked_at: null,
    ...overrides,
  }
  return {
    ...role,
    person_name: overrides.person_name ?? platformPersonName(role.person_id),
    granted_by_name: overrides.granted_by_name ?? platformPersonName(role.granted_by_person_id),
  }
}

/** The mode is derived from the duty code by a CHECK, never chosen. */
export function actorModeFor(dutyCode: string): PlatformDutyFixture['actor_mode'] {
  if (
    [
      'curate_global_catalog',
      'verify_professional_credentials',
      'manage_platform_commercial',
    ].includes(dutyCode)
  ) {
    return 'A11'
  }
  if (
    [
      'manage_platform_access',
      'audit_platform_access',
      'approve_break_glass',
      'audit_break_glass',
      'manage_privacy_requests',
    ].includes(dutyCode)
  ) {
    return 'A12'
  }
  return 'A10'
}

// The closed catalogue the role brings, as the database's role trigger writes it.
const STANDING_DUTY_CODES = [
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
] as const

/** ADR-046: a duty brought by the admin role, with no end of its own. */
export function standingDuty(overrides: Partial<PlatformDutyFixture> = {}): PlatformDutyFixture {
  return platformDuty({
    basis: 'admin_role',
    valid_to: '9999-12-31T00:00:00.000Z',
    reason_code: 'admin_role',
    ...overrides,
  })
}

export function platformDuty(overrides: Partial<PlatformDutyFixture> = {}): PlatformDutyFixture {
  const now = Date.now()
  const dutyCode = overrides.duty_code ?? 'diagnose_support_metadata'
  const personId = overrides.person_id ?? SUBJECT_PERSON_ID
  const grantorId = overrides.granted_by_person_id ?? ACTOR_PERSON_ID
  return {
    id: nextAssignmentId(),
    person_id: personId,
    person_name: platformPersonName(personId),
    granted_by_name: platformPersonName(grantorId),
    duty_code: dutyCode,
    actor_mode: actorModeFor(dutyCode),
    status: 'active',
    basis: 'granted',
    valid_from: new Date(now).toISOString(),
    valid_to: new Date(now + 30 * 86400000).toISOString(),
    required_aal: 2,
    granted_by_person_id: ACTOR_PERSON_ID,
    recertified_by_person_id: null,
    recertified_at: null,
    suspended_by_person_id: null,
    suspended_at: null,
    revoked_by_person_id: null,
    revoked_at: null,
    reason_code: 'CASE-2026-001',
    ...overrides,
  }
}

export function activeSession(): SessionFixture {
  const now = Date.now()
  return {
    authenticated: true,
    assurance_level: 2,
    authentication_method: 'password_totp',
    operator: { given_name: 'Ada', family_name: 'Lovelace' },
    assurance_verified_at: new Date(now).toISOString(),
    inactivity_expires_at: new Date(now + 60 * 60_000).toISOString(),
    absolute_expires_at: new Date(now + 12 * 60 * 60_000).toISOString(),
  }
}

export function challengeAttempt(): AttemptFixture {
  return {
    next: 'totp-challenge',
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
  }
}

export function enrollmentAttempt(): AttemptFixture {
  return {
    next: 'totp-enrollment',
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    enrollment: {
      qr_code:
        'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="180" height="180"%3E%3Crect width="180" height="180" fill="white"/%3E%3Cpath d="M20 20h45v45H20zM115 20h45v45h-45zM20 115h45v45H20zM80 80h20v20H80zM115 115h20v20h-20z" fill="%23030713"/%3E%3C/svg%3E',
      manual_key: 'JBSWY3DPEHPK3PXP',
    },
  }
}

function toMockRequest(route: Route): MockRequest {
  const request = route.request()
  const url = new URL(request.url())
  return {
    method: request.method(),
    path: url.pathname,
    query: url.search,
    headers: request.headers(),
    body: parseBody(request.postData()),
  }
}

function parseBody(value: string | null): unknown {
  if (!value) return undefined
  try {
    return JSON.parse(value) as unknown
  } catch {
    return value
  }
}

async function fulfillProblem(route: Route, status: number, code: string): Promise<void> {
  await fulfill(route, status, {
    type: `https://errors.allfit.invalid/${code}`,
    title: code,
    status,
    request_id: '01JEXAMPLE0000000000000000',
  })
}

async function fulfill(
  route: Route,
  status: number,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<void> {
  await route.fulfill({
    status,
    body: body === undefined ? '' : JSON.stringify(body),
    headers: {
      'Access-Control-Allow-Origin': BACKOFFICE_ORIGIN,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'Content-Type, Idempotency-Key, Command-Id',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Expose-Headers': 'Retry-After',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
  })
}

function error(code: string): { error: { code: string } } {
  return { error: { code } }
}
