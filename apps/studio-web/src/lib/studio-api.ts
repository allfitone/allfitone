import type { AllfitV1Schemas } from '@allfitone/contracts'
import { newCommand as createCommand, type CommandHeaders } from '@allfitone/contracts/commands'
import type { ClientOperation } from '@allfitone/telemetry'

import { notifyStudioAuthenticated, notifyStudioUnauthenticated } from './session-activity'
import { captureStudioApiRequest, setStudioTelemetryIdentity } from './telemetry'

export type StudioSession = AllfitV1Schemas['StudioSession']
export type StudioEntryContext = AllfitV1Schemas['StudioEntryContext']
export type OnboardingAttempt = AllfitV1Schemas['StudioOnboardingAttempt']
export type AdultEligibilityEvidence = AllfitV1Schemas['AdultEligibilityEvidence']
export type Membership = AllfitV1Schemas['StudioMembership']
export type OrganizationCreate = AllfitV1Schemas['OrganizationCreate']
export type OrganizationCreated = AllfitV1Schemas['OrganizationCreated']
export type Completion = AllfitV1Schemas['StudioOnboardingCompletion']
export type StudioMe = AllfitV1Schemas['StudioMe']
export type StudioPreferences = AllfitV1Schemas['StudioPreferences']
export type StudioPreferencesPut = AllfitV1Schemas['StudioPreferencesPut']
export type ProfessionalCatalogItem = AllfitV1Schemas['ProfessionalCatalogItem']
export type ProfessionalProfile = AllfitV1Schemas['ProfessionalProfile']
export type ProfessionalProfilePut = AllfitV1Schemas['ProfessionalProfilePut']
export type ProfessionalCredential = AllfitV1Schemas['ProfessionalCredential']
export type ProfessionalCredentialWrite = AllfitV1Schemas['ProfessionalCredentialWrite']
export type TeamInvitationCreate = AllfitV1Schemas['TeamInvitationCreate']
export type TeamInvitation = AllfitV1Schemas['TeamInvitation']
export type TeamInvitationPresentation = AllfitV1Schemas['TeamInvitationPresentation']
export type TeamInvitationDecisionCreate = AllfitV1Schemas['TeamInvitationDecisionCreate']
export type TeamInvitationDecisionResult = AllfitV1Schemas['TeamInvitationDecisionResult']
export type OwnershipInvitationPresentation = AllfitV1Schemas['OwnershipInvitationPresentation']
export type OwnershipInvitationDecisionCreate = AllfitV1Schemas['OwnershipInvitationDecisionCreate']
export type OwnershipInvitationDecisionResult = AllfitV1Schemas['OwnershipInvitationDecisionResult']
export type TeamInvitationPage = AllfitV1Schemas['TeamInvitationPage']
export type TeamInvitationListItem = AllfitV1Schemas['TeamInvitationListItem']
export type TeamInvitationStatus = AllfitV1Schemas['TeamInvitationStatus']
export type OrganizationMembership = AllfitV1Schemas['OrganizationMembershipListItem']
export type OrganizationMembershipPage = AllfitV1Schemas['OrganizationMembershipPage']
export type OrganizationMembershipStatus = AllfitV1Schemas['OrganizationMembershipStatus']
export type OfferableScopeCatalog = AllfitV1Schemas['OfferableScopeCatalog']
export type InformationCategoryList = AllfitV1Schemas['CatalogInformationCategoryList']
export type InformationCategory = AllfitV1Schemas['CatalogInformationCategory']
export type OfferableScope = AllfitV1Schemas['OfferableScope']
export type ClientInvitationCreate = AllfitV1Schemas['ClientInvitationCreate']
export type HeldClientInvitationPut = AllfitV1Schemas['HeldClientInvitationPut']
export type HeldClientInvitation = AllfitV1Schemas['HeldClientInvitation']
export type OrganizationSetup = AllfitV1Schemas['OrganizationSetup']
export type ClientInvitation = AllfitV1Schemas['ClientInvitation']
export type Program = AllfitV1Schemas['Program']
export type ProgramPage = AllfitV1Schemas['ProgramPage']
export type ProgramVersion = AllfitV1Schemas['ProgramVersion']
export type ProgramAssignmentCreate = AllfitV1Schemas['ProgramAssignmentCreate']
export type ProgramAssignment = AllfitV1Schemas['ProgramAssignment']
export type ProgramCreate = AllfitV1Schemas['ProgramCreate']
export type ProgramDraft = AllfitV1Schemas['ProgramDraft']
export type ProgramDraftContent = AllfitV1Schemas['ProgramDraftContent']
export type ProgramSessionContent = AllfitV1Schemas['ProgramVersionSessionCreate']
export type SessionTemplate = AllfitV1Schemas['SessionTemplate']
export type SessionTemplatePage = AllfitV1Schemas['SessionTemplatePage']
export type SessionTemplateVersion = AllfitV1Schemas['SessionTemplateVersion']
export type SessionTemplateCreate = AllfitV1Schemas['SessionTemplateCreate']
export type CatalogDiscipline = AllfitV1Schemas['CatalogDiscipline']
export type CatalogDisciplineList = AllfitV1Schemas['CatalogDisciplineList']
export type CatalogActivityType = AllfitV1Schemas['CatalogActivityType']
export type CatalogActivityTypeList = AllfitV1Schemas['CatalogActivityTypeList']
export type ActivityFamily = AllfitV1Schemas['ActivityFamily']
export type SessionTemplateDraft = AllfitV1Schemas['SessionTemplateDraft']
export type SessionTemplateDraftContent = AllfitV1Schemas['SessionTemplateDraftContent']
export type PlannedStepContent = AllfitV1Schemas['PlannedStepContent']
export type PlannedSetContent = AllfitV1Schemas['PlannedSetContent']
export type OrganizationMovement = AllfitV1Schemas['OrganizationMovement']
export type OrganizationMovementCreate = AllfitV1Schemas['OrganizationMovementCreate']
export type OrganizationMovementUpdate = AllfitV1Schemas['OrganizationMovementUpdate']
export type MovementRelation = AllfitV1Schemas['MovementRelation']
export type StudioMovement = AllfitV1Schemas['StudioMovement']
export type StudioMovementPage = AllfitV1Schemas['StudioMovementPage']
export type ClientDirectoryPage = AllfitV1Schemas['ClientDirectoryPage']
export type StudioGuestQuota = AllfitV1Schemas['StudioGuestQuota']
export type AuthorizedScopeItem = AllfitV1Schemas['AuthorizedScopeItem']
export type AuthorizedScopePage = AllfitV1Schemas['AuthorizedScopePage']
export type ClientDirectoryItem = AllfitV1Schemas['ClientDirectoryItem']
export type ClientDirectoryRelationship = AllfitV1Schemas['ClientDirectoryRelationship']
export type ClientDirectoryInvitation = AllfitV1Schemas['ClientDirectoryInvitation']
export type ClientDirectoryGroup = AllfitV1Schemas['ClientDirectoryGroup']
export type AccessLevel = AllfitV1Schemas['AccessLevel']
export type ClientTrainingProfile = AllfitV1Schemas['ClientTrainingProfile']
export type AuthorizedExecutionPage = AllfitV1Schemas['AuthorizedExecutionPage']
export type ClientProgress = AllfitV1Schemas['ClientProgress']
export type ClientProgressPeriod = AllfitV1Schemas['ClientProgressPeriod']
export type ClientProgressMovement = AllfitV1Schemas['ClientProgressMovement']
export type SpacePeriodMuscle = AllfitV1Schemas['SpacePeriodMuscle']
export type ProgressPeriod = 'week' | 'month'
export type AuthorizedExecutionSummary = AllfitV1Schemas['AuthorizedExecutionSummary']
export type AuthorizedExecution = AllfitV1Schemas['AuthorizedExecution']
export type ExecutionDetailSegment = AllfitV1Schemas['ExecutionDetailSegment']
export type ExecutionDetailStrengthSet = AllfitV1Schemas['ExecutionDetailStrengthSet']
export type ExecutionDetailEnduranceLap = AllfitV1Schemas['ExecutionDetailEnduranceLap']
export type ExecutionDetailIntervalResult = AllfitV1Schemas['ExecutionDetailIntervalResult']
export type ExecutionDetailRoundResult = AllfitV1Schemas['ExecutionDetailRoundResult']
export type ExecutionDetailMobilityResult = AllfitV1Schemas['ExecutionDetailMobilityResult']
export type ProfessionalObservation = AllfitV1Schemas['ProfessionalObservation']
export type CompletenessLevel = AllfitV1Schemas['CompletenessLevel']
export type ClientProfileClaim = AllfitV1Schemas['ClientProfileClaim']
export type ClientBiologicalSex = AllfitV1Schemas['ClientBiologicalSex']
export type Provenance = AllfitV1Schemas['Provenance']
export type AppliedScope = AllfitV1Schemas['AppliedScope']
export type ClientCard = AllfitV1Schemas['StudioClientCard']
export type AttendedClientCard = AllfitV1Schemas['StudioAttendedClientCard']
export type FormerClientCard = AllfitV1Schemas['StudioFormerClientCard']
export type ClientCardSection = AllfitV1Schemas['StudioClientCardSection']
export type ClientCardWithdrawal = AllfitV1Schemas['StudioClientCardWithdrawal']
export type ClientLossReason = AllfitV1Schemas['StudioClientLossReason']
export type RelationshipScopeRequestState = AllfitV1Schemas['RelationshipScopeRequestState']
export type RequestableScope = AllfitV1Schemas['RequestableScope']
export type ScopeRequest = AllfitV1Schemas['ScopeRequest']
export type ScopeRequestCreate = AllfitV1Schemas['ScopeRequestCreate']
export type StudioToday = AllfitV1Schemas['StudioToday']
export type TodayLink = AllfitV1Schemas['StudioTodayLink']
export type TodayInvitations = AllfitV1Schemas['StudioTodayInvitations']
export type TodayRelationships = AllfitV1Schemas['StudioTodayRelationships']
export type TodayTerminationRequests = AllfitV1Schemas['StudioTodayTerminationRequests']
export type TodayTeam = AllfitV1Schemas['StudioTodayTeam']
export type TodayTraining = AllfitV1Schemas['StudioTodayTraining']
export type TodayAssistant = AllfitV1Schemas['StudioTodayAssistant']
export type TodayTrainingAdherence = AllfitV1Schemas['StudioTodayTrainingAdherence']
export type TodayRelationshipChanges = AllfitV1Schemas['StudioTodayRelationshipChanges']
export type TodayProfessionalLoad = AllfitV1Schemas['StudioTodayProfessionalLoad']
export type ScopeCode = AllfitV1Schemas['ScopeCode']
export type RelationshipState = AllfitV1Schemas['RelationshipState']
export type RelationshipHistoryPage = AllfitV1Schemas['RelationshipHistoryPage']
export type RelationshipHistoryEvent = AllfitV1Schemas['RelationshipHistoryEvent']
export type RelationshipProfessional = AllfitV1Schemas['RelationshipProfessional']
export type RelationshipSubstitution = AllfitV1Schemas['RelationshipSubstitution']
export type RelationshipGrant = AllfitV1Schemas['RelationshipGrant']
export type RelationshipHolder = AllfitV1Schemas['RelationshipHolder']
export type RelationshipHolderAssignment = AllfitV1Schemas['RelationshipHolderAssignment']
export type RelationshipReassignment = AllfitV1Schemas['RelationshipReassignment']
export type RelationshipSubstitutionProposalCreate =
  AllfitV1Schemas['RelationshipSubstitutionProposalCreate']
export type RelationshipSubstitutionProposal = AllfitV1Schemas['RelationshipSubstitutionProposal']
export type RelationshipTermination = AllfitV1Schemas['RelationshipTermination']
export type RelationshipTerminationCreate = AllfitV1Schemas['RelationshipTerminationCreate']
export type RelationshipSubstitutionTermination =
  AllfitV1Schemas['RelationshipSubstitutionTermination']
export type RelationshipAssignmentPage = AllfitV1Schemas['RelationshipAssignmentPage']
export type RelationshipAssignment = AllfitV1Schemas['RelationshipAssignment']
export type AssignmentPrescription = AllfitV1Schemas['AssignmentPrescription']
export type AssignmentPrescriptionRoutine = AllfitV1Schemas['AssignmentPrescriptionRoutine']
export type AssignmentPrescriptionStep = AllfitV1Schemas['AssignmentPrescriptionStep']
export type PrescriptionAdjustmentKind = AllfitV1Schemas['PrescriptionAdjustmentKind']
export type PrescriptionRevision = AllfitV1Schemas['PrescriptionRevision']
export type PrescriptionRevisionCreate = AllfitV1Schemas['PrescriptionRevisionCreate']
export type RelationshipAssignmentSession = AllfitV1Schemas['RelationshipAssignmentSession']
export type AssignmentCancellation = AllfitV1Schemas['AssignmentCancellation']
export type PlannedSessionReschedule = AllfitV1Schemas['PlannedSessionReschedule']
export type ObservationCategory = AllfitV1Schemas['ProfessionalObservationCategory']
export type ObservationProvenance = AllfitV1Schemas['ProfessionalObservationProvenance']
export type ProfessionalObservationCreate = AllfitV1Schemas['ProfessionalObservationCreate']
export type ProfessionalObservationRevisionCreate =
  AllfitV1Schemas['ProfessionalObservationRevisionCreate']
export type AssistantProposal = AllfitV1Schemas['IntelligenceProposal']
export type AssistantProposalList = AllfitV1Schemas['IntelligenceProposalList']
export type AssistantProposalState = AllfitV1Schemas['IntelligenceProposalState']
export type AssistantProposalConfirmation = AllfitV1Schemas['IntelligenceProposalConfirmation']
export type AssistantDismissalReason = AllfitV1Schemas['IntelligenceProposalDismissal']['reason']
export type AssistantFigure = AllfitV1Schemas['IntelligenceFigure']
export type AssistantChangeOutcome = AllfitV1Schemas['IntelligenceChangeOutcome']
export type AssistantNotice = AllfitV1Schemas['IntelligenceNotice']
export type ClientSessionTip = AllfitV1Schemas['ClientSessionTip']
export type AssistantNoticeList = AllfitV1Schemas['IntelligenceNoticeList']
export type AssistantNoticeSeen = AllfitV1Schemas['IntelligenceNoticeAcknowledgement']
export type AssistantSignalKind = AllfitV1Schemas['IntelligenceSignalKind']
export type AssistantMuteList = AllfitV1Schemas['IntelligenceMuteList']
export type AssistantClientState = AllfitV1Schemas['IntelligenceClientState']['state']
export type AssistantLevel = AllfitV1Schemas['IntelligenceLevelName']
export type ProfessionalAssistantLevel = AllfitV1Schemas['ProfessionalIntelligenceLevel']
export type CorrectionField = AllfitV1Schemas['CorrectionField']
export type CorrectionProposalStatus = AllfitV1Schemas['CorrectionProposalStatus']
export type CorrectionProposalCreate = AllfitV1Schemas['CorrectionProposalCreate']
export type ProposedCorrection = AllfitV1Schemas['ProposedCorrection']
export type ProposedCorrectionCancelReason = AllfitV1Schemas['ProposedCorrectionCancelReason']
export type ProposedCorrectionPage = AllfitV1Schemas['ProposedCorrectionPage']
export type Organization = AllfitV1Schemas['Organization']
export type OrganizationUpdate = AllfitV1Schemas['OrganizationUpdate']
export type OrganizationSite = AllfitV1Schemas['OrganizationSite']
export type OrganizationSiteStatus = AllfitV1Schemas['OrganizationSiteStatus']
export type OrganizationSiteCreate = AllfitV1Schemas['OrganizationSiteCreate']
export type OrganizationSiteUpdate = AllfitV1Schemas['OrganizationSiteUpdate']
export type OrganizationRole = AllfitV1Schemas['OrganizationRole']
export type OrganizationRoleCatalog = AllfitV1Schemas['OrganizationRoleCatalog']
export type OrganizationRoleCode = AllfitV1Schemas['OrganizationRoleCode']
export type OrganizationRoleGrant = AllfitV1Schemas['OrganizationRoleGrant']
export type OrganizationRoleGrantCreate = AllfitV1Schemas['OrganizationRoleGrantCreate']
export type OrganizationRoleRevocation = AllfitV1Schemas['OrganizationRoleRevocation']
export type OrganizationMembershipTermination = AllfitV1Schemas['OrganizationMembershipTermination']
export type OrganizationClosure = AllfitV1Schemas['OrganizationClosure']
export type OrganizationMembershipResignation = AllfitV1Schemas['OrganizationMembershipResignation']
export type AssignableOrganizationRoleCode = AllfitV1Schemas['AssignableOrganizationRoleCode']
export type OrganizationSubscriptionPage = AllfitV1Schemas['OrganizationSubscriptionPage']
export type OrganizationSubscription = AllfitV1Schemas['OrganizationSubscription']
export type SubscriptionStatus = AllfitV1Schemas['SubscriptionStatus']
export type OrganizationPlan = AllfitV1Schemas['StudioOrganizationPlan']
export type OrganizationPlanPage = AllfitV1Schemas['StudioOrganizationPlanPage']
export type PlanVersion = AllfitV1Schemas['StudioPlanVersion']
export type PlanVersionPublish = AllfitV1Schemas['StudioPlanVersionPublish']
export type GatewayConnectionStatus = AllfitV1Schemas['StudioGatewayConnectionStatus']
export type PlanDeliveryMode = AllfitV1Schemas['PlanDeliveryMode']
export type SubscriptionTransition = AllfitV1Schemas['SubscriptionTransition']
export type HistoricalAccessPurpose = AllfitV1Schemas['HistoricalAccessPurpose']
export type HistoricalAccessCase = AllfitV1Schemas['HistoricalAccessCase']
export type HistoricalAccessCasePage = AllfitV1Schemas['HistoricalAccessCasePage']
export type HistoricalAccessCaseCreate = AllfitV1Schemas['HistoricalAccessCaseCreate']
export type HistoricalCaseMember = AllfitV1Schemas['HistoricalCaseMember']
export type HistoricalRelationship = AllfitV1Schemas['HistoricalRelationship']
export type FrozenExecutionSummary = AllfitV1Schemas['FrozenExecutionSummary']
export type FrozenExecutionPage = AllfitV1Schemas['FrozenExecutionPage']
export type FrozenBodyProgressPage = AllfitV1Schemas['FrozenBodyProgressPage']
export type ClientBodyProgressRecord = AllfitV1Schemas['ClientBodyProgressRecord']
export type BodyProgressMetricCode = AllfitV1Schemas['BodyProgressMetricCode']
export type BodyProgressUnitCode = AllfitV1Schemas['BodyProgressUnitCode']
export type FrozenNutritionGoalVersion = AllfitV1Schemas['FrozenNutritionGoalVersion']
export type FrozenNutritionGoalVersionPage = AllfitV1Schemas['FrozenNutritionGoalVersionPage']
export type ClientNutritionGoalTarget = AllfitV1Schemas['ClientNutritionGoalTarget']
export type ClientNutritionGoalDecision = AllfitV1Schemas['ClientNutritionGoalDecision']
export type NutrientCode = AllfitV1Schemas['NutrientCode']
export type ClientHealthContextPage = AllfitV1Schemas['ClientHealthContextPage']
export type ClientHealthContextClaim = AllfitV1Schemas['ClientHealthContextClaim']
export type HealthContextType = AllfitV1Schemas['HealthContextType']
export type HealthContextBodyArea = AllfitV1Schemas['HealthContextBodyArea']
export type ClientBodyProgressPage = AllfitV1Schemas['ClientBodyProgressPage']
export type ClientBodyPhotoPage = AllfitV1Schemas['ClientBodyPhotoPage']
export type ClientBodyPhoto = AllfitV1Schemas['ClientBodyPhoto']
export type NutrientValue = AllfitV1Schemas['NutrientValue']
export type MealType = AllfitV1Schemas['MealType']
export type ClientNutritionMealPage = AllfitV1Schemas['ClientNutritionMealPage']
export type ClientNutritionMeal = AllfitV1Schemas['ClientNutritionMeal']
export type ClientNutritionMealItem = AllfitV1Schemas['ClientNutritionMealItem']
export type ClientNutritionDailySummaryPage = AllfitV1Schemas['ClientNutritionDailySummaryPage']
export type ClientNutritionDailySummary = AllfitV1Schemas['ClientNutritionDailySummary']
export type NutritionGoalStatus = AllfitV1Schemas['NutritionGoalStatus']
export type ClientNutritionGoalHistory = AllfitV1Schemas['ClientNutritionGoalHistory']
export type ClientNutritionGoalVersion = AllfitV1Schemas['ClientNutritionGoalVersion']
export type ClientActiveNutritionGoal = AllfitV1Schemas['ClientActiveNutritionGoal']
export type ProfessionalNutritionGoalVersionCreate =
  AllfitV1Schemas['ProfessionalNutritionGoalVersionCreate']

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080').replace(/\/$/, '')

/** One thing a problem answer says is wrong, named by a stable code. */
export interface StudioApiIssue {
  code: string
  path: string
}

export class StudioApiError extends Error {
  /**
   * What an RFC 9457 answer lists under `errors`, such as everything a draft
   * still lacks before it can be published. Empty for the legacy envelope.
   */
  readonly issues: readonly StudioApiIssue[]
  /**
   * The state somebody else saved, which a stale-draft conflict hands back so
   * the editor can show it instead of losing either version.
   */
  readonly currentState: unknown

  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail?: string,
    extensions: { issues?: readonly StudioApiIssue[]; currentState?: unknown } = {},
  ) {
    super(code)
    this.name = 'StudioApiError'
    this.issues = extensions.issues ?? []
    this.currentState = extensions.currentState
  }
}

export const studioApi = {
  apiUrl: API_URL,

  session: async () => {
    const session = await request<StudioSession>('/studio/v1/session')
    setStudioTelemetryIdentity(session.analytics?.distinct_id ?? null)
    return session
  },

  entryContext: async () => {
    const context = await request<StudioEntryContext>('/studio/v1/entry-context')
    setStudioTelemetryIdentity(context.analytics?.distinct_id ?? null)
    return context
  },

  startAttempt: (command: CommandHeaders, invitationToken?: string) =>
    request<OnboardingAttempt>('/studio/v1/onboarding-attempts', {
      method: 'POST',
      headers: commandHeaders(command),
      ...(invitationToken ? { body: JSON.stringify({ invitation_token: invitationToken }) } : {}),
    }),

  recordAdultEligibility: (attemptId: string, declaredAdult: boolean, command: CommandHeaders) =>
    request<AdultEligibilityEvidence>(
      `/studio/v1/onboarding-attempts/${attemptId}/eligibility-evidence`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify({ declared_adult: declaredAdult }),
      },
    ),

  completeOnboarding: (attemptId: string, body: Completion, command: CommandHeaders) =>
    request<AllfitV1Schemas['StudioOnboardingCompletionResult']>(
      `/studio/v1/onboarding-attempts/${attemptId}/completion`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
      },
    ),

  memberships: (signal?: AbortSignal) =>
    request<AllfitV1Schemas['StudioMembershipList']>(
      '/studio/v1/me/memberships',
      signal ? { signal } : {},
    ),

  me: (signal?: AbortSignal) => request<StudioMe>('/studio/v1/me', signal ? { signal } : {}),

  preferences: (signal?: AbortSignal) =>
    request<StudioPreferences>('/studio/v1/me/preferences', signal ? { signal } : {}),

  updatePreferences: (body: StudioPreferencesPut, command: CommandHeaders, signal?: AbortSignal) =>
    request<StudioPreferences>('/studio/v1/me/preferences', {
      method: 'PUT',
      headers: commandHeaders(command),
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    }),

  professionalSpecialties: (signal?: AbortSignal) =>
    request<AllfitV1Schemas['ProfessionalSpecialtyList']>(
      '/studio/v1/professional-specialties',
      signal ? { signal } : {},
    ),

  professionalCredentialTypes: (signal?: AbortSignal) =>
    request<AllfitV1Schemas['ProfessionalCredentialTypeList']>(
      '/studio/v1/professional-credential-types',
      signal ? { signal } : {},
    ),

  updateProfessionalProfile: (
    body: ProfessionalProfilePut,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<ProfessionalProfile>('/studio/v1/me/professional-profile', {
      method: 'PUT',
      headers: commandHeaders(command),
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    }),

  declareProfessionalCredential: (
    body: ProfessionalCredentialWrite,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<ProfessionalCredential>('/studio/v1/me/professional-credentials', {
      method: 'POST',
      headers: commandHeaders(command),
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    }),

  reviseProfessionalCredential: (
    credentialId: string,
    body: ProfessionalCredentialWrite,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<ProfessionalCredential>(
      `/studio/v1/me/professional-credentials/${credentialId}/revisions`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      },
    ),

  retireProfessionalCredential: (
    credentialId: string,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<ProfessionalCredential>(
      `/studio/v1/me/professional-credentials/${credentialId}/retirement`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        ...(signal ? { signal } : {}),
      },
    ),

  createOrganization: (body: OrganizationCreate, command: CommandHeaders) =>
    request<OrganizationCreated>('/studio/v1/organizations', {
      method: 'POST',
      headers: commandHeaders(command),
      body: JSON.stringify(body),
    }),

  createTeamInvitation: (
    organizationId: string,
    body: TeamInvitationCreate,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<TeamInvitation>(`/studio/v1/organizations/${organizationId}/invitations`, {
      method: 'POST',
      headers: commandHeaders(command),
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    }),

  resolveTeamInvitation: (token: string) =>
    request<TeamInvitationPresentation>('/studio/v1/invitations/resolve', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  decideTeamInvitation: (body: TeamInvitationDecisionCreate, command: CommandHeaders) =>
    request<TeamInvitationDecisionResult>(
      '/studio/v1/invitations/decisions',
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
      },
      telemetryContext(invitationDecisionFlowStep(body.decisions[0]?.decision)),
    ),

  // An organization Allfit hands over arrives at the same invitation page, so the page
  // asks for it when the token is not a team invitation.
  resolveOwnershipInvitation: (token: string) =>
    request<OwnershipInvitationPresentation>('/studio/v1/ownership-invitations/resolve', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  decideOwnershipInvitation: (body: OwnershipInvitationDecisionCreate, command: CommandHeaders) =>
    request<OwnershipInvitationDecisionResult>(
      '/studio/v1/ownership-invitations/decisions',
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
      },
      telemetryContext(invitationDecisionFlowStep(body.decision)),
    ),

  teamInvitations: (
    organizationId: string,
    options: { status?: TeamInvitationStatus; limit?: number; cursor?: string } = {},
    signal?: AbortSignal,
  ) => {
    const query = new URLSearchParams()
    if (options.status) query.set('status', options.status)
    if (options.limit) query.set('limit', String(options.limit))
    if (options.cursor) query.set('cursor', options.cursor)
    const suffix = query.size ? `?${query.toString()}` : ''
    return request<TeamInvitationPage>(
      `/studio/v1/organizations/${organizationId}/invitations${suffix}`,
      signal ? { signal } : {},
    )
  },

  organizationMemberships: (
    organizationId: string,
    options: { status?: OrganizationMembershipStatus; limit?: number; cursor?: string } = {},
    signal?: AbortSignal,
  ) => {
    const query = new URLSearchParams()
    if (options.status) query.set('status', options.status)
    if (options.limit) query.set('limit', String(options.limit))
    if (options.cursor) query.set('cursor', options.cursor)
    const suffix = query.size ? `?${query.toString()}` : ''
    return request<OrganizationMembershipPage>(
      `/studio/v1/organizations/${organizationId}/memberships${suffix}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    )
  },

  /*
   * The two reads the content screen is built on (OP-PLN-019 and OP-PLN-020).
   * Both are organization-scoped in PostgreSQL, so nothing here filters: a
   * second place for that rule is a second place for it to be wrong.
   */
  organizationSessionTemplates: (
    organizationId: string,
    limit: number,
    signal?: AbortSignal,
    cursor?: string,
  ) => {
    const query = new URLSearchParams({ limit: String(limit) })
    if (cursor) query.set('cursor', cursor)
    return request<SessionTemplatePage>(
      `/studio/v1/organizations/${organizationId}/session-templates?${query.toString()}`,
      signal ? { signal } : {},
    )
  },

  /**
   * OP-PLN-023: the draft in the shape it is edited in, with the ETag the
   * next save has to send. Another organization's draft and one that never
   * existed answer the same 404.
   */
  organizationSessionTemplateDraft: (
    organizationId: string,
    templateId: string,
    signal?: AbortSignal,
  ) =>
    request<SessionTemplateDraft>(
      `/studio/v1/organizations/${organizationId}/session-templates/${templateId}/draft`,
      { cache: 'no-store', ...(signal ? { signal } : {}) },
    ),

  /**
   * OP-PLN-002. Replaces the whole draft. The ETag goes in `If-Match`, which the
   * route requires (428 without it), unlike the site edit below that moved its
   * revision into the body: the API is served by the load balancer directly
   * (`behind_cdn = false`), so no edge answers the condition before the route.
   * A stale ETag is a `409` carrying the current draft.
   */
  replaceOrganizationSessionTemplateDraft: (
    organizationId: string,
    templateId: string,
    content: SessionTemplateDraftContent,
    etag: string,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<SessionTemplateDraft>(
      `/studio/v1/organizations/${organizationId}/session-templates/${templateId}/draft`,
      {
        method: 'PUT',
        headers: { ...commandHeaders(command), 'If-Match': etag },
        body: JSON.stringify(content),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * OP-PLN-003. Publishes the draft as the server has it saved, conditioned on
   * its ETag. No body: one is refused with 415. An incomplete draft answers 422
   * listing what is missing; the same content as the newest version answers
   * that version rather than a new one.
   */
  publishOrganizationSessionTemplateVersion: (
    organizationId: string,
    templateId: string,
    etag: string,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<SessionTemplateVersion>(
      `/studio/v1/organizations/${organizationId}/session-templates/${templateId}/versions`,
      {
        method: 'POST',
        headers: { ...commandHeaders(command), 'If-Match': etag },
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * OP-CAT-008. Every published global activity type with the family of target
   * its steps take, read under `/studio/v1` like the disciplines.
   */
  catalogActivityTypes: (signal?: AbortSignal) =>
    request<CatalogActivityTypeList>('/studio/v1/catalog/activity-types', {
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    }),

  /** OP-CAT-010: one movement the organization can use, to name a step. */
  organizationMovement: (organizationId: string, movementId: string, signal?: AbortSignal) =>
    request<OrganizationMovement>(
      `/studio/v1/organizations/${organizationId}/movements/${movementId}`,
      { cache: 'no-store', ...(signal ? { signal } : {}) },
    ),

  /**
   * OP-CAT-001. A movement of the organization's own, published at once and
   * seen by nobody else. The server takes the command id as the movement's id.
   * A repeated name is a `409` whose first issue is `name-taken`.
   */
  createOrganizationMovement: (
    organizationId: string,
    body: OrganizationMovementCreate,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<OrganizationMovement>(`/studio/v1/organizations/${organizationId}/movements`, {
      method: 'POST',
      headers: commandHeaders(command),
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    }),

  /**
   * OP-CAT-002. A partial edit: the fields present replace what was there, and
   * `expected_revision` names the revision read. A newer one answers `409
   * stale-draft`; a rename a published version forbids, `409` `movement-in-use`.
   */
  updateOrganizationMovement: (
    organizationId: string,
    movementId: string,
    body: OrganizationMovementUpdate,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<OrganizationMovement>(
      `/studio/v1/organizations/${organizationId}/movements/${movementId}`,
      {
        method: 'PATCH',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * OP-CAT-003. Owners and admins only (`archive_movements`); a coach is `403`.
   * No body. It converges: archiving it again answers the archived movement,
   * and there is no way back.
   */
  archiveOrganizationMovement: (
    organizationId: string,
    movementId: string,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<OrganizationMovement>(
      `/studio/v1/organizations/${organizationId}/movements/${movementId}/archival`,
      { method: 'POST', headers: commandHeaders(command), ...(signal ? { signal } : {}) },
    ),

  organizationPrograms: (
    organizationId: string,
    limit: number,
    signal?: AbortSignal,
    cursor?: string,
  ) => {
    const query = new URLSearchParams({ limit: String(limit) })
    if (cursor) query.set('cursor', cursor)
    return request<ProgramPage>(
      `/studio/v1/organizations/${organizationId}/programs?${query.toString()}`,
      signal ? { signal } : {},
    )
  },

  /*
   * OP-PLN-006. The program belongs to the organization, the caller is its
   * author, and its first draft opens empty in the same transaction.
   */
  createOrganizationProgram: (
    organizationId: string,
    body: ProgramCreate,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<Program>(`/studio/v1/organizations/${organizationId}/programs`, {
      method: 'POST',
      headers: commandHeaders(command),
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    }),

  /**
   * OP-PLN-007. Replaces the whole draft under its ETag, like a template's: 428
   * without `If-Match`, and a stale one is a `409` carrying the current draft.
   * There is no read of a program draft on its own; the listing carries it.
   */
  replaceOrganizationProgramDraft: (
    organizationId: string,
    programId: string,
    content: ProgramDraftContent,
    etag: string,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<ProgramDraft>(
      `/studio/v1/organizations/${organizationId}/programs/${programId}/draft`,
      {
        method: 'PUT',
        headers: { ...commandHeaders(command), 'If-Match': etag },
        body: JSON.stringify(content),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * OP-PLN-004. Replaces the template's draft with one of its published
   * versions and records which. Conditioned on the draft's ETag like a save,
   * with no body. A retired version, or another organization's, answers 404.
   */
  deriveOrganizationSessionTemplateVersion: (
    organizationId: string,
    templateId: string,
    versionNumber: number,
    etag: string,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<SessionTemplateDraft>(
      `/studio/v1/organizations/${organizationId}/session-templates/${templateId}/versions/${versionNumber}/derivation`,
      {
        method: 'POST',
        headers: { ...commandHeaders(command), 'If-Match': etag },
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * OP-PLN-005. Owners and admins only, by role; a coach is `403`. No body. It
   * converges, and there is no way back. Nothing that already uses the version
   * changes: only new content can no longer take it.
   */
  deprecateOrganizationSessionTemplateVersion: (
    organizationId: string,
    templateId: string,
    versionNumber: number,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<SessionTemplateVersion>(
      `/studio/v1/organizations/${organizationId}/session-templates/${templateId}/versions/${versionNumber}/deprecation`,
      { method: 'POST', headers: commandHeaders(command), ...(signal ? { signal } : {}) },
    ),

  /**
   * OP-PLN-021. One published template version, whole. Another organization's
   * version and one that never existed answer the same 404.
   */
  organizationSessionTemplateVersion: (
    organizationId: string,
    templateId: string,
    versionNumber: number,
    signal?: AbortSignal,
  ) =>
    request<SessionTemplateVersion>(
      `/studio/v1/organizations/${organizationId}/session-templates/${templateId}/versions/${versionNumber}`,
      signal ? { signal } : {},
    ),

  /**
   * OP-PLN-009. Owners and admins only, by role. No body. It converges, has no
   * way back, and cancels nothing: only new assignments stop.
   */
  deprecateOrganizationProgramVersion: (
    organizationId: string,
    programId: string,
    versionNumber: number,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<ProgramVersion>(
      `/studio/v1/organizations/${organizationId}/programs/${programId}/versions/${versionNumber}/deprecation`,
      { method: 'POST', headers: commandHeaders(command), ...(signal ? { signal } : {}) },
    ),

  /** OP-PLN-021. One published program version, whole; the read is audited. */
  organizationProgramVersion: (
    organizationId: string,
    programId: string,
    versionNumber: number,
    signal?: AbortSignal,
  ) =>
    request<ProgramVersion>(
      `/studio/v1/organizations/${organizationId}/programs/${programId}/versions/${versionNumber}`,
      signal ? { signal } : {},
    ),

  /**
   * OP-PLN-008. Publishes the program draft as the server has it saved, under
   * its ETag and with no body (415 with one). An empty draft answers 422; the
   * same content as the newest version answers that version again.
   */
  publishOrganizationProgramVersion: (
    organizationId: string,
    programId: string,
    etag: string,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<ProgramVersion>(
      `/studio/v1/organizations/${organizationId}/programs/${programId}/versions`,
      {
        method: 'POST',
        headers: { ...commandHeaders(command), 'If-Match': etag },
        ...(signal ? { signal } : {}),
      },
    ),

  /*
   * OP-PLN-001. The template belongs to the organization; the server records the
   * caller as its author and opens its first draft in the same transaction.
   */
  createOrganizationSessionTemplate: (
    organizationId: string,
    body: SessionTemplateCreate,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<SessionTemplate>(`/studio/v1/organizations/${organizationId}/session-templates`, {
      method: 'POST',
      headers: commandHeaders(command),
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    }),

  /**
   * `OP-CAT-007`. The disciplines Backoffice has published, read under
   * `/studio/v1` for the same reason as the information categories: the session
   * cookie travels nowhere else. Empty until one is published, and then no
   * template can be created.
   */
  /*
   * OP-CAT-009. The global library and the organization's own in one list, each
   * saying whose it is. Archived movements come only when asked for.
   */
  organizationMovements: (
    organizationId: string,
    options: {
      search?: string
      discipline?: string
      includeArchived?: boolean
      limit?: number
      cursor?: string
    } = {},
    signal?: AbortSignal,
  ) => {
    const query = new URLSearchParams()
    if (options.search) query.set('q', options.search)
    if (options.discipline) query.set('discipline', options.discipline)
    if (options.includeArchived) query.set('include_archived', 'true')
    if (options.limit) query.set('limit', String(options.limit))
    if (options.cursor) query.set('cursor', options.cursor)
    const suffix = query.size ? `?${query.toString()}` : ''
    return request<StudioMovementPage>(
      `/studio/v1/organizations/${organizationId}/movements${suffix}`,
      { cache: 'no-store', ...(signal ? { signal } : {}) },
    )
  },

  catalogDisciplines: (signal?: AbortSignal) =>
    request<CatalogDisciplineList>('/studio/v1/catalog/disciplines', {
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    }),

  organizationClients: (
    organizationId: string,
    options: {
      status?: ClientDirectoryGroup
      limit?: number
      cursor?: string
      search?: string
    } = {},
    signal?: AbortSignal,
  ) => {
    const query = new URLSearchParams()
    if (options.status) query.set('status', options.status)
    // `q` on the wire, because that is what the route reads.
    if (options.search) query.set('q', options.search)
    if (options.limit) query.set('limit', String(options.limit))
    if (options.cursor) query.set('cursor', options.cursor)
    const suffix = query.size ? `?${query.toString()}` : ''
    return request<ClientDirectoryPage>(
      `/studio/v1/organizations/${organizationId}/clients${suffix}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    )
  },

  authorizedScopes: (
    organizationId: string,
    options: { limit?: number; cursor?: string } = {},
    signal?: AbortSignal,
  ) => {
    const query = new URLSearchParams()
    if (options.limit) query.set('limit', String(options.limit))
    if (options.cursor) query.set('cursor', options.cursor)
    const suffix = query.size ? `?${query.toString()}` : ''
    return request<AuthorizedScopePage>(
      `/studio/v1/organizations/${organizationId}/authorized-scopes${suffix}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    )
  },

  organizationSubscriptions: (
    organizationId: string,
    options: { status?: SubscriptionStatus; limit?: number; cursor?: string } = {},
    signal?: AbortSignal,
  ) => {
    const query = new URLSearchParams()
    if (options.status) query.set('status', options.status)
    if (options.limit) query.set('limit', String(options.limit))
    if (options.cursor) query.set('cursor', options.cursor)
    const suffix = query.size ? `?${query.toString()}` : ''
    return request<OrganizationSubscriptionPage>(
      `/studio/v1/organizations/${organizationId}/subscriptions${suffix}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    )
  },

  /**
   * OP-PAY-006. Every plan the organization sells, drafts included, published
   * first and then by name. The whole team reads it: a price is nobody's
   * personal data.
   */
  organizationPlans: (
    organizationId: string,
    limit: number,
    signal?: AbortSignal,
    cursor?: string,
  ) => {
    const query = new URLSearchParams({ limit: String(limit) })
    if (cursor) query.set('cursor', cursor)
    return request<OrganizationPlanPage>(
      `/studio/v1/organizations/${organizationId}/plans?${query.toString()}`,
      { cache: 'no-store', ...(signal ? { signal } : {}) },
    )
  },

  /** OP-PAY-002. A plan with a name and no price; owner and admin only. */
  createOrganizationPlan: (
    organizationId: string,
    body: { name: string },
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<OrganizationPlan>(`/studio/v1/organizations/${organizationId}/plans`, {
      method: 'POST',
      headers: commandHeaders(command),
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    }),

  /** OP-PAY-003. A draft and a plan on sale are renamed alike; the last write wins. */
  renameOrganizationPlan: (
    organizationId: string,
    planId: string,
    body: { name: string },
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<OrganizationPlan>(`/studio/v1/organizations/${organizationId}/plans/${planId}`, {
      method: 'PATCH',
      headers: commandHeaders(command),
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    }),

  /**
   * OP-PAY-004. Puts a price on sale and retires the previous one in the same command.
   * The price already on sale answers `200` with the plan unchanged.
   */
  publishOrganizationPlanVersion: (
    organizationId: string,
    planId: string,
    body: PlanVersionPublish,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<OrganizationPlan>(
      `/studio/v1/organizations/${organizationId}/plans/${planId}/versions`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * OP-PAY-005. Takes one version off sale, without a body. Nobody subscribed to it is
   * cancelled, suspended or moved; retiring a version already replaced changes nothing.
   */
  deprecateOrganizationPlanVersion: (
    organizationId: string,
    planId: string,
    planVersionId: string,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<OrganizationPlan>(
      `/studio/v1/organizations/${organizationId}/plans/${planId}/versions/${planVersionId}/deprecation`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        ...(signal ? { signal } : {}),
      },
    ),

  /** OP-PAY-001. Whether the gym collects through its own account; never the account or a token. */
  gatewayConnection: (organizationId: string, signal?: AbortSignal) =>
    request<GatewayConnectionStatus>(`/studio/v1/organizations/${organizationId}/payment-gateway`, {
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    }),

  /** OP-PAY-001. Owner only, no body; disconnecting what is already off answers `204` alike. */
  disconnectGateway: (organizationId: string, signal?: AbortSignal) =>
    requestNoContent(`/studio/v1/organizations/${organizationId}/payment-gateway`, {
      method: 'DELETE',
      ...(signal ? { signal } : {}),
    }),

  /*
   * The three transitions carry no body: the subscription is in the path and there is
   * nothing to choose. They are separate methods rather than one with a verb argument so
   * that a typo cannot send `terminate` where `suspend` was meant and get a 404 instead
   * of a type error.
   */
  suspendSubscription: (organizationId: string, subscriptionId: string, command: CommandHeaders) =>
    request<SubscriptionTransition>(
      `/studio/v1/organizations/${organizationId}/subscriptions/${subscriptionId}/suspension`,
      { method: 'POST', headers: commandHeaders(command) },
    ),

  reactivateSubscription: (
    organizationId: string,
    subscriptionId: string,
    command: CommandHeaders,
  ) =>
    request<SubscriptionTransition>(
      `/studio/v1/organizations/${organizationId}/subscriptions/${subscriptionId}/reactivation`,
      { method: 'POST', headers: commandHeaders(command) },
    ),

  endSubscription: (organizationId: string, subscriptionId: string, command: CommandHeaders) =>
    request<SubscriptionTransition>(
      `/studio/v1/organizations/${organizationId}/subscriptions/${subscriptionId}/termination`,
      { method: 'POST', headers: commandHeaders(command) },
    ),

  relationshipState: (organizationId: string, relationshipId: string, signal?: AbortSignal) =>
    request<RelationshipState>(
      `/studio/v1/organizations/${organizationId}/relationships/${relationshipId}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-REL-019`. An index of what this caller may read about her, never the
   * data itself: opening it reads nothing of hers and records no access, and
   * each operation it names records its own.
   *
   * Keyed by the person and not by the relationship, which is why it does not
   * sit beside `relationshipState` above.
   */
  clientCard: (organizationId: string, personId: string, signal?: AbortSignal) =>
    request<ClientCard>(`/studio/v1/organizations/${organizationId}/clients/${personId}`, {
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    }),

  /**
   * `OP-PRV-027`. What could be asked of a client this caller attends: per
   * category what she shares, what may still be asked and since when, the
   * request that waits and her last answer. State only: it reads nothing a
   * permission covers and records no access.
   */
  relationshipScopeRequests: (
    organizationId: string,
    relationshipId: string,
    signal?: AbortSignal,
  ) =>
    request<RelationshipScopeRequestState>(
      `/studio/v1/organizations/${organizationId}/relationships/${relationshipId}/scope-requests`,
      { cache: 'no-store', ...(signal ? { signal } : {}) },
    ),

  /**
   * `OP-PRV-026`. Asks her for more than she shares. It grants nothing: she
   * answers in Space, and until she does everything stays as it was.
   *
   * The body is categories and levels only. What she reads is the catalogue's
   * wording, frozen by the server. One request waits per relationship, so a
   * second answers `409`, as does a category she declined under thirty days ago.
   */
  requestRelationshipScopes: (
    organizationId: string,
    relationshipId: string,
    body: ScopeRequestCreate,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<ScopeRequest>(
      `/studio/v1/organizations/${organizationId}/relationships/${relationshipId}/scope-requests`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-REL-020`. One notice per thing this caller's roles let her resolve, and
   * none for what they do not.
   *
   * **Asking is a read of somebody else's data.** Working out the training
   * notice evaluates every client she attends and records each one in that
   * person's access log, shown or not — so this answer costs one visible line
   * per client, every time it is requested. That is why nothing may ask for it
   * on a timer, on focus or on a hunch; see `todayQueryOptions`.
   *
   * **It carries the viewer's timezone**, because the answer counts some things
   * by month and an organization stores no timezone of its own. Only that count
   * depends on it. So when the server refuses the zone the browser named, the
   * read is made again without one: the panel loses one chart instead of all of
   * itself. A refused zone is refused before anything is read, so the second
   * request is the only one that reaches anybody's access log.
   */
  today: async (organizationId: string, signal?: AbortSignal) => {
    const path = `/studio/v1/organizations/${organizationId}/today`
    const init: RequestInit = { cache: 'no-store', ...(signal ? { signal } : {}) }
    const timezone = viewerTimezone()
    if (!timezone) return request<StudioToday>(path, init)

    try {
      return await request<StudioToday>(
        `${path}?${new URLSearchParams({ timezone }).toString()}`,
        init,
      )
    } catch (error) {
      if (!(error instanceof StudioApiError) || error.status !== 422) throw error
      return request<StudioToday>(path, init)
    }
  },

  /**
   * `OP-IDN-018`. The training claims she shares with this caller, each with
   * where it came from. 404 for anybody who does not attend her; 403 when she
   * shares nothing, and that refusal is recorded like a read.
   */
  clientTrainingProfile: (organizationId: string, personId: string, signal?: AbortSignal) =>
    request<ClientTrainingProfile>(
      `/studio/v1/organizations/${organizationId}/clients/${personId}/profile`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-EXE-017`. Her completed, valid sessions newest first, a page at a time,
   * mixing what she trained with this gym and what she trained alone. 404 for
   * anybody who does not attend her; an empty page when she shares neither
   * category, and that refusal is recorded like a read.
   */
  clientExecutions: (
    organizationId: string,
    personId: string,
    query: { limit: number; cursor?: string },
    signal?: AbortSignal,
  ) => {
    const search = new URLSearchParams({ limit: String(query.limit) })
    if (query.cursor) search.set('cursor', query.cursor)
    return request<AuthorizedExecutionPage>(
      `/studio/v1/organizations/${organizationId}/clients/${personId}/executions?${search}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    )
  },

  /**
   * `OP-EXE-018`. One of her sessions with what was recorded in it: sets, laps,
   * intervals, rounds and holds, plus what this relationship's coaches noted.
   *
   * **It never carries heart rate, pain, body weight or the capture device.**
   * Pain and weight are read through their own categories, so their absence
   * here is the contract and not a gap to fill.
   *
   * `403` only when she shares neither training category; every other reason a
   * coach may not see a session — hidden, unfinished, annulled, another
   * relationship's, another person's, or none at all — is the same `404`.
   */
  clientExecution: (
    organizationId: string,
    personId: string,
    executionId: string,
    signal?: AbortSignal,
  ) =>
    request<AuthorizedExecution>(
      `/studio/v1/organizations/${organizationId}/clients/${personId}/executions/${executionId}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-PLN-018`. The programs this relationship gave her, newest first, each
   * with the calendar planted for it. Never what she took on her own nor what
   * another organization gave her — the operation is keyed by the relationship,
   * which is what makes that true at the source instead of by filtering here.
   *
   * `403` is only ever `scope-required`: she stopped sharing her training, or
   * never shared it. The attempt is recorded either way.
   */
  relationshipAssignments: (
    organizationId: string,
    relationshipId: string,
    query: { limit: number; cursor?: string },
    signal?: AbortSignal,
  ) => {
    const search = new URLSearchParams({ limit: String(query.limit) })
    if (query.cursor) search.set('cursor', query.cursor)
    return request<RelationshipAssignmentPage>(
      `/studio/v1/organizations/${organizationId}/relationships/${relationshipId}/assignments?${search}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    )
  },

  /**
   * `OP-PLN-010`. Gives her a published version of one of this organization's
   * programs through the relationship, and plants its calendar in the same
   * transaction (ADR-032): a finite version whole, an open-ended one its first
   * week.
   *
   * Needs `relationship_training` at `contribute`, so `read` answers 403
   * `scope-required`; staff and administrators who do not coach her answer 403
   * `forbidden`, and a paused service 409. Three different `422` cases arrive
   * as issues: the version cannot be assigned, the day already passed in her
   * zone, or no zone is known for her.
   */
  assignProgramVersion: (
    organizationId: string,
    relationshipId: string,
    body: ProgramAssignmentCreate,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<ProgramAssignment>(
      `/studio/v1/organizations/${organizationId}/relationships/${relationshipId}/assignments`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-PLN-014`. Stops a program the organization still manages: the
   * assignment ends, its management period closes as cancelled, and the
   * sessions from today on that nobody started are cancelled with it. What she
   * trained and the sessions already past stay.
   *
   * No body — the assignment in the path is the whole request. Cancelling again
   * answers the same cancellation, so a retry cannot stop a second thing.
   *
   * Needs `relationship_training` at `contribute` from everybody, so `read`
   * answers 403 `scope-required`; staff answer 403 `forbidden`. A paused
   * service answers 409 `service-paused`, which is resolved by reactivating it
   * or ending the relationship and never program by program, and a program the
   * organization no longer manages answers 409 `conflict`.
   */
  cancelProgramAssignment: (
    organizationId: string,
    assignmentId: string,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<AssignmentCancellation>(
      `/studio/v1/organizations/${organizationId}/assignments/${assignmentId}/cancellation`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-EXE-010`. Writes this caller's reading of one finished session that
   * this relationship produced. **It adds and never edits**: what she declared
   * stays as it is, and the observation sits beside it.
   *
   * Two categories with two different grants: `training` needs
   * `relationship_training` at `contribute`, and `health` — pain, a limitation
   * — needs `health_context` at `contribute`. Either missing answers 403
   * `scope-required` naming the category; a session this relationship did not
   * produce answers 422, and a paused service 409 `service-paused`.
   *
   * **The `Command-Id` is the observation's own id**, which the contract says
   * outright. So a retry of the same intent cannot create a second one, and the
   * answer's `id` is the header that was sent.
   */
  recordClientObservation: (
    organizationId: string,
    personId: string,
    body: ProfessionalObservationCreate,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<ProfessionalObservation>(
      `/studio/v1/organizations/${organizationId}/clients/${personId}/observations`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-EXE-011`. Corrects an observation **of this caller's own**: anybody
   * else's, and one he no longer reaches because the relationship ended, answer
   * 404 — the same answer, because which of the two it was is not his to know.
   *
   * The original text is kept with the reason, and neither can be rewritten
   * later. Who wrote it, on which session and under which category never move:
   * correcting a transcription does not turn her words into his reading.
   *
   * The caller sends the `revision_number` he read as `expected_revision`. One
   * that moved meanwhile answers 409 `stale-draft` **carrying the observation
   * as it stands**, so the screen can show it rather than overwrite it. Needs
   * the category at `contribute` (403 `scope-required`), and a correction that
   * changes nothing is refused 422.
   */
  reviseClientObservation: (
    organizationId: string,
    observationId: string,
    body: ProfessionalObservationRevisionCreate,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<ProfessionalObservation>(
      `/studio/v1/organizations/${organizationId}/observations/${observationId}/revisions`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-PLN-037`. What the version she was given asks for, routine by routine,
   * **with the `planned_step_id` that `revisePrescription` takes** — and it is
   * there before any adjustment exists, which is what makes a first adjustment
   * possible at all.
   *
   * `step` is the routine **as published**, untouched by anything adjusted, and
   * `adjustments` are the revisions in force for this person, the latest of each
   * kind. The two are separate on purpose: Space trains the adjustment on top of
   * the step, and a screen that rewrote one with the other would hide which is
   * which.
   *
   * Same reach as the assignment list: the caller holds or covers the
   * relationship and she shares `relationship_training` at least at `read`,
   * else 403 `scope-required`. **Each read is logged with the grant it relied
   * on**, so nothing here is prefetched. A program the organization stopped
   * managing is still read; adjusting it is what stops.
   */
  readAssignmentPrescription: (
    organizationId: string,
    assignmentId: string,
    signal?: AbortSignal,
  ) =>
    request<AssignmentPrescription>(
      `/studio/v1/organizations/${organizationId}/assignments/${assignmentId}/prescription`,
      signal ? { signal } : {},
    ),

  /**
   * `OP-PLN-013`. Adjusts **one target of one step** of the version she was
   * given, for her alone: the published routine and programme do not move
   * (T-ASG-7), and the adjustment outlives the management period, so a detached
   * programme keeps it.
   *
   * Each revision is kept with the assignment that made it and never rewritten;
   * the latest of each kind is the one in force. A kind its step's family does
   * not take answers 422 `kind`, a step outside the assigned version 422
   * `planned-step`, and **only while the organization manages the programme**,
   * else 409 `conflict`.
   */
  revisePrescription: (
    organizationId: string,
    assignmentId: string,
    body: PrescriptionRevisionCreate,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<PrescriptionRevision>(
      `/studio/v1/organizations/${organizationId}/assignments/${assignmentId}/prescription-revisions`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-EXE-012`. Proposes a new value for **one field of one set she
   * declared** — the repetitions, the load or the RPE. Proposing changes
   * nothing: the value moves only if she accepts it, within thirty days, and
   * her silence is not acceptance.
   *
   * Needs her training at `contribute` (403 `scope-required`) and the
   * `propose_corrections` capability (403 `forbidden`, a different refusal:
   * one is hers to grant, the other the organization's). What a device
   * captured or anybody observed is not hers to change, and a value equal to
   * what she declared changes nothing: both answer 422. A session she annulled
   * or hid, and a relationship that ended, answer 404.
   *
   * **The 409 stands for three facts the contract does not tell apart**: that
   * field already waits on her for a proposal, she has no address to be told
   * about one, or the proposal was already settled.
   */
  proposeClientCorrection: (
    organizationId: string,
    personId: string,
    body: CorrectionProposalCreate,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<ProposedCorrection>(
      `/studio/v1/organizations/${organizationId}/clients/${personId}/correction-proposals`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-EXE-020`. The corrections this caller proposed in this organization,
   * soonest to expire first. Never her value, and `target` is null once the
   * caller stops attending her — each professional sees only their own.
   *
   * One page holds at most a hundred, so a screen that uses it to mark a field
   * as already waiting is doing so on a best-effort basis: past a hundred
   * pending proposals the 409 is what catches a duplicate, and it always was.
   */
  listProposedCorrections: (
    organizationId: string,
    query: { status?: CorrectionProposalStatus; limit?: number; cursor?: string },
    signal?: AbortSignal,
  ) => {
    const search = new URLSearchParams()
    if (query.status) search.set('status', query.status)
    if (query.limit !== undefined) search.set('limit', String(query.limit))
    if (query.cursor) search.set('cursor', query.cursor)
    const suffix = search.size > 0 ? `?${search.toString()}` : ''
    return request<ProposedCorrectionPage>(
      `/studio/v1/organizations/${organizationId}/correction-proposals${suffix}`,
      signal ? { signal } : {},
    )
  },

  /**
   * `OP-PLN-012`. Moves one session of a managed program to another day of its
   * own calendar week. **Only the day changes**: the routine, its targets and
   * the week it belongs to stay, and the move is kept with who made it.
   *
   * The caller sends the `revision_number` she read as `expected_revision`; a
   * session that moved meanwhile answers 409 `stale-draft` **with the current
   * session in `current_state`**, so the screen can show it rather than lose
   * either version. A session she started, one that is not scheduled, and one
   * of a program the organization no longer manages all answer 409 `conflict`,
   * and a paused service 409 `service-paused`.
   *
   * Needs `relationship_training` at `contribute`, so `read` answers 403
   * `scope-required`. Moving a session to the day it is already on changes
   * nothing.
   */
  reschedulePlannedSession: (
    organizationId: string,
    plannedSessionId: string,
    body: PlannedSessionReschedule,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<RelationshipAssignmentSession>(
      `/studio/v1/organizations/${organizationId}/planned-sessions/${plannedSessionId}`,
      {
        method: 'PATCH',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-EXE-019`. How her training is going, computed when it is read from the
   * sessions this caller may see. The three query parameters are required by the
   * contract: the zone decides which week or month a session falls in, so the
   * same sessions answer different periods under different zones.
   */
  clientProgress: (
    organizationId: string,
    personId: string,
    query: { timezone: string; period: ProgressPeriod; count: number },
    signal?: AbortSignal,
  ) => {
    const search = new URLSearchParams({
      timezone: query.timezone,
      period: query.period,
      count: String(query.count),
    })
    return request<ClientProgress>(
      `/studio/v1/organizations/${organizationId}/clients/${personId}/progress?${search}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    )
  },

  relationshipHistory: (
    organizationId: string,
    relationshipId: string,
    query: { limit: number; cursor?: string },
    signal?: AbortSignal,
  ) => {
    const search = new URLSearchParams({ limit: String(query.limit) })
    if (query.cursor) search.set('cursor', query.cursor)
    return request<RelationshipHistoryPage>(
      `/studio/v1/organizations/${organizationId}/relationships/${relationshipId}/events?${search}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    )
  },

  /**
   * `OP-PRV-025`. Every case of the organization for `manage_historical_access`,
   * only the ones that authorize the caller for anybody else. Newest first; a case
   * whose time ran out reads `expired` before anyone closes it.
   */
  historicalAccessCases: (
    organizationId: string,
    query: { limit: number; cursor?: string },
    signal?: AbortSignal,
  ) => {
    const search = new URLSearchParams({ limit: String(query.limit) })
    if (query.cursor) search.set('cursor', query.cursor)
    return request<HistoricalAccessCasePage>(
      `/studio/v1/organizations/${organizationId}/historical-access-cases?${search}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    )
  },

  /**
   * `OP-PRV-018`. Needs a sign-in at most ten minutes old: 403
   * `reauthentication-required` otherwise. 409 is either nothing left frozen or an
   * equal case already open; 422 a member who cannot hold the case.
   */
  openHistoricalAccessCase: (
    organizationId: string,
    body: HistoricalAccessCaseCreate,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<HistoricalAccessCase>(
      `/studio/v1/organizations/${organizationId}/historical-access-cases`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-PRV-019`. No body and no recent sign-in. It converges: a closed case answers
   * as it stands, and one whose time ran out closes as expired.
   */
  closeHistoricalAccessCase: (
    organizationId: string,
    caseId: string,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<HistoricalAccessCase>(
      `/studio/v1/organizations/${organizationId}/historical-access-cases/${caseId}/closure`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-PRV-020`. The relationship as the case froze it: whose it was, the cut,
   * the case, and the categories that stayed readable. Only the member the case
   * names, while it is open, with a sign-in at most ten minutes old; anything
   * else reads 404 and is recorded against her.
   */
  historicalRelationship: (
    organizationId: string,
    relationshipId: string,
    caseId: string,
    signal?: AbortSignal,
  ) =>
    request<HistoricalRelationship>(
      `/studio/v1/organizations/${organizationId}/historical-relationships/${relationshipId}`,
      {
        cache: 'no-store',
        headers: historicalCaseHeaders(caseId),
        ...(signal ? { signal } : {}),
      },
    ),

  /** `OP-PRV-020`. Her sessions by the cut, newest first; empty with no training frozen. */
  frozenExecutions: (
    organizationId: string,
    relationshipId: string,
    caseId: string,
    query: { limit: number; cursor?: string },
    signal?: AbortSignal,
  ) =>
    request<FrozenExecutionPage>(
      `/studio/v1/organizations/${organizationId}/historical-relationships/${relationshipId}/executions?${pageSearch(query)}`,
      {
        cache: 'no-store',
        headers: historicalCaseHeaders(caseId),
        ...(signal ? { signal } : {}),
      },
    ),

  /** `OP-PRV-020`. Her measurements by the cut; 403 `scope-required` when not frozen. */
  frozenBodyProgress: (
    organizationId: string,
    relationshipId: string,
    caseId: string,
    query: { limit: number; cursor?: string },
    signal?: AbortSignal,
  ) =>
    request<FrozenBodyProgressPage>(
      `/studio/v1/organizations/${organizationId}/historical-relationships/${relationshipId}/body-progress?${pageSearch(query)}`,
      {
        cache: 'no-store',
        headers: historicalCaseHeaders(caseId),
        ...(signal ? { signal } : {}),
      },
    ),

  /** `OP-NUT-011`. What this relationship proposed by the cut, as it stood then. */
  frozenGoalVersions: (
    organizationId: string,
    relationshipId: string,
    caseId: string,
    query: { limit: number; cursor?: string },
    signal?: AbortSignal,
  ) =>
    request<FrozenNutritionGoalVersionPage>(
      `/studio/v1/organizations/${organizationId}/historical-relationships/${relationshipId}/nutrition/goal-versions?${pageSearch(query)}`,
      {
        cache: 'no-store',
        headers: historicalCaseHeaders(caseId),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-IDN-020`. The pains, limitations and recoveries she declared, newest
   * first, including what no longer holds. 404 for anybody who does not attend
   * her; 403 `scope-required` with nothing shared, recorded like a read.
   */
  clientHealthContext: (
    organizationId: string,
    personId: string,
    query: { limit: number; cursor?: string },
    signal?: AbortSignal,
  ) =>
    request<ClientHealthContextPage>(
      `/studio/v1/organizations/${organizationId}/clients/${personId}/health-context?${pageSearch(query)}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-IDN-019`. Her measurements, newest day first, under `body_progress`.
   * 404 for anybody who does not attend her; 403 `scope-required` with nothing
   * shared.
   */
  clientBodyProgress: (
    organizationId: string,
    personId: string,
    query: { limit: number; cursor?: string },
    signal?: AbortSignal,
  ) =>
    request<ClientBodyProgressPage>(
      `/studio/v1/organizations/${organizationId}/clients/${personId}/body-progress?${pageSearch(query)}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-IDN-059`. The photos she chose to show this relationship, newest first,
   * and only while her `body_progress` version includes photos. Each is a day
   * and when she showed it; never where it is kept.
   */
  clientBodyPhotos: (
    organizationId: string,
    personId: string,
    query: { limit: number; cursor?: string },
    signal?: AbortSignal,
  ) =>
    request<ClientBodyPhotoPage>(
      `/studio/v1/organizations/${organizationId}/clients/${personId}/body-photos?${pageSearch(query)}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-IDN-060`. One body photo, streamed through the API after rechecking
   * everything, and recorded whether it is allowed or not. Anything short of a
   * photo she shows is 404.
   */
  clientBodyPhotoContent: (
    organizationId: string,
    personId: string,
    photoId: string,
    signal?: AbortSignal,
  ) =>
    requestImage(
      `/studio/v1/organizations/${organizationId}/clients/${personId}/body-photos/${photoId}/content`,
      signal,
    ),

  /**
   * `OP-NUT-009`. Her meals between two of her days, at most thirty-one, newest
   * first, under `nutrition_intake`. 404 for anybody who does not attend her,
   * the owner and admins included; 403 `scope-required` with nothing shared.
   */
  clientNutritionMeals: (
    organizationId: string,
    personId: string,
    query: { from: string; to: string; limit: number; cursor?: string },
    signal?: AbortSignal,
  ) =>
    request<ClientNutritionMealPage>(
      `/studio/v1/organizations/${organizationId}/clients/${personId}/nutrition/meals?${rangeSearch(query)}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-NUT-010`. Every day between two of hers, oldest first, with how many
   * meals she recorded and what they add up to, added only from what she shares.
   * A day with nothing has no totals, and a version without nutrients has none.
   */
  clientNutritionDailySummaries: (
    organizationId: string,
    personId: string,
    query: { from: string; to: string },
    signal?: AbortSignal,
  ) =>
    request<ClientNutritionDailySummaryPage>(
      `/studio/v1/organizations/${organizationId}/clients/${personId}/nutrition/daily-summaries?${rangeSearch(query)}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-NUT-013`. One meal photo, streamed through the API after rechecking her
   * meals and her meal photos, and recorded every time. Anything short of a photo
   * she shares is 404.
   */
  clientNutritionMealPhoto: (
    organizationId: string,
    personId: string,
    mealId: string,
    signal?: AbortSignal,
  ) =>
    requestImage(
      `/studio/v1/organizations/${organizationId}/clients/${personId}/nutrition/meals/${mealId}/photo`,
      signal,
    ),

  /**
   * `OP-NUT-011`. What this relationship proposed her, newest first, in any state
   * and with what she decided, and the goal she follows now. 404 for anybody who
   * does not attend her; 403 `scope-required` without her guidance shared.
   */
  clientNutritionGoalVersions: (
    organizationId: string,
    personId: string,
    query: { limit: number; cursor?: string },
    signal?: AbortSignal,
  ) =>
    request<ClientNutritionGoalHistory>(
      `/studio/v1/organizations/${organizationId}/clients/${personId}/nutrition/goals/versions?${pageSearch(query)}`,
      {
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-NUT-012`. A version of her goals for her to decide; nothing changes
   * until she accepts it in Space. It replaces the one this relationship still
   * has waiting. The command id is the proposal's id, so a retry creates none.
   */
  proposeClientNutritionGoalVersion: (
    organizationId: string,
    personId: string,
    body: ProfessionalNutritionGoalVersionCreate,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<ClientNutritionGoalVersion>(
      `/studio/v1/organizations/${organizationId}/clients/${personId}/nutrition/goals/versions`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      },
    ),

  offerableScopes: (signal?: AbortSignal) =>
    request<OfferableScopeCatalog>('/studio/v1/offerable-scopes', {
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    }),

  /**
   * `OP-PRV-022`. The global wording, read under `/studio/v1` because the session
   * cookie travels nowhere else: on `/catalog/v1` it answered 401 and ended the
   * session. Unlike `offerableScopes` it answers before anyone curates the
   * permission catalogue: it reads the wording alone.
   */
  informationCategories: (signal?: AbortSignal) =>
    request<InformationCategoryList>('/studio/v1/catalog/information-categories', {
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    }),

  createClientInvitation: (
    organizationId: string,
    body: ClientInvitationCreate,
    command: CommandHeaders,
  ) =>
    request<ClientInvitation>(`/studio/v1/organizations/${organizationId}/client-invitations`, {
      method: 'POST',
      headers: commandHeaders(command),
      body: JSON.stringify(body),
    }),

  /**
   * `OP-REL-021`. Leaves one invitation ready while Allfit One reviews the organization;
   * it goes out when the organization is activated. `409` once it no longer waits.
   */
  holdClientInvitation: (
    organizationId: string,
    body: HeldClientInvitationPut,
    command: CommandHeaders,
  ) =>
    request<HeldClientInvitation>(
      `/studio/v1/organizations/${organizationId}/held-client-invitation`,
      {
        method: 'PUT',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
      },
    ),

  /** `OP-ORG-027`. How far a new organization is from its first client. */
  organizationSetup: (organizationId: string, signal?: AbortSignal) =>
    request<OrganizationSetup>(
      `/studio/v1/organizations/${organizationId}/setup`,
      signal ? { signal } : {},
    ),

  assignRelationshipHolder: (
    organizationId: string,
    relationshipId: string,
    body: RelationshipHolderAssignment,
    command: CommandHeaders,
  ) =>
    request<RelationshipHolder>(
      `/studio/v1/organizations/${organizationId}/relationships/${relationshipId}/professional-assignments`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
      },
    ),

  reassignRelationshipHolder: (
    organizationId: string,
    relationshipId: string,
    body: RelationshipHolderAssignment,
    command: CommandHeaders,
  ) =>
    request<RelationshipReassignment>(
      `/studio/v1/organizations/${organizationId}/relationships/${relationshipId}/professional-assignments/reassignment`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
      },
    ),

  proposeRelationshipSubstitution: (
    organizationId: string,
    relationshipId: string,
    body: RelationshipSubstitutionProposalCreate,
    command: CommandHeaders,
  ) =>
    request<RelationshipSubstitutionProposal>(
      `/studio/v1/organizations/${organizationId}/relationships/${relationshipId}/substitutions`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
      },
    ),

  /**
   * `OP-REL-006`. No body: what the command acts on is entirely in the path, so
   * the request hash that makes it idempotent is derived there too.
   */
  endRelationshipSubstitution: (
    organizationId: string,
    relationshipId: string,
    substitutionId: string,
    command: CommandHeaders,
  ) =>
    request<RelationshipSubstitutionTermination>(
      `/studio/v1/organizations/${organizationId}/relationships/${relationshipId}` +
        `/substitutions/${substitutionId}/termination`,
      {
        method: 'POST',
        headers: commandHeaders(command),
      },
    ),

  /**
   * `OP-REL-008`. The body is optional and carries at most a reason: a gym owes
   * the system no justification for ending a relationship.
   */
  terminateRelationship: (
    organizationId: string,
    relationshipId: string,
    body: RelationshipTerminationCreate,
    command: CommandHeaders,
  ) =>
    request<RelationshipTermination>(
      `/studio/v1/organizations/${organizationId}/relationships/${relationshipId}/termination`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
      },
    ),

  grantMembershipRole: (
    organizationId: string,
    membershipId: string,
    body: OrganizationRoleGrantCreate,
    command: CommandHeaders,
  ) =>
    request<OrganizationRoleGrant>(
      `/studio/v1/organizations/${organizationId}/memberships/${membershipId}/roles`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
      },
    ),

  /*
   * The role travels in the path, not in a body: `DELETE` is what the contract
   * publishes for `OP-ORG-008`, and a body on a DELETE is ignored by enough
   * intermediaries that it cannot carry the one argument the command needs.
   */
  revokeMembershipRole: (
    organizationId: string,
    membershipId: string,
    roleCode: AssignableOrganizationRoleCode,
    command: CommandHeaders,
  ) =>
    request<OrganizationRoleRevocation>(
      `/studio/v1/organizations/${organizationId}/memberships/${membershipId}/roles/${roleCode}`,
      {
        method: 'DELETE',
        headers: commandHeaders(command),
      },
    ),

  /*
   * No body: the membership and the organization are the whole command, and
   * the contract says so. Converges without effect on a membership that was
   * already terminated.
   */
  terminateMembership: (organizationId: string, membershipId: string, command: CommandHeaders) =>
    request<OrganizationMembershipTermination>(
      `/studio/v1/organizations/${organizationId}/memberships/${membershipId}/termination`,
      {
        method: 'POST',
        headers: commandHeaders(command),
      },
    ),

  /*
   * No membership id in the path, and that is the whole difference: the command
   * resolves your own active membership from the person in the session, so this
   * route cannot be pointed at anybody else.
   */
  resignMembership: (organizationId: string, command: CommandHeaders) =>
    request<OrganizationMembershipResignation>(
      `/studio/v1/organizations/${organizationId}/me/membership/resignation`,
      {
        method: 'POST',
        headers: commandHeaders(command),
      },
    ),

  /*
   * OP-ORG-012. No body: the organization comes from the path and the actor
   * from the session, and one transaction coordinates six domains — so there
   * is nothing to parameterise and nothing partial to undo.
   */
  closeOrganization: (organizationId: string, command: CommandHeaders) =>
    request<OrganizationClosure>(`/studio/v1/organizations/${organizationId}/closure`, {
      method: 'POST',
      headers: commandHeaders(command),
    }),

  organization: (organizationId: string, signal?: AbortSignal) =>
    request<Organization>(`/studio/v1/organizations/${organizationId}`, signal ? { signal } : {}),

  updateOrganization: (
    organizationId: string,
    body: OrganizationUpdate,
    expectedRevision: number,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<Organization>(`/studio/v1/organizations/${organizationId}`, {
      method: 'PATCH',
      headers: commandHeaders(command),
      // The revision in the body, not in `If-Match`, for the reason spelled out
      // on `updateOrganizationSite` below: the Edge answers a conditional write
      // before the function runs.
      body: JSON.stringify({ ...body, expected_revision: expectedRevision }),
      ...(signal ? { signal } : {}),
    }),

  createOrganizationSite: (
    organizationId: string,
    body: OrganizationSiteCreate,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<OrganizationSite>(`/studio/v1/organizations/${organizationId}/sites`, {
      method: 'POST',
      headers: commandHeaders(command),
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    }),

  updateOrganizationSite: (
    organizationId: string,
    siteId: string,
    body: OrganizationSiteUpdate,
    expectedRevision: number,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<OrganizationSite>(`/studio/v1/organizations/${organizationId}/sites/${siteId}`, {
      method: 'PATCH',
      headers: commandHeaders(command),
      /*
       * The revision this edit was based on, in the body and not in `If-Match`.
       * Without it the server answers 428 rather than guessing the screen was
       * current.
       *
       * It used to be a header, and that broke the screen in production: this
       * API is one function mounted at `/`, and Vercel's Edge evaluates
       * conditional requests against that single cache key before the function
       * runs. A write carrying `If-Match` was answered `412` by the Edge after
       * the row had already been written, and with no CORS headers, so this
       * client could not read the refusal and reported a failure for a change
       * that was saved.
       */
      body: JSON.stringify({ ...body, expected_revision: expectedRevision }),
      ...(signal ? { signal } : {}),
    }),

  organizationRoles: (organizationId: string, signal?: AbortSignal) =>
    request<OrganizationRoleCatalog>(
      `/studio/v1/organizations/${organizationId}/roles`,
      signal ? { signal } : {},
    ),

  revokeTeamInvitation: (
    organizationId: string,
    invitationId: string,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<AllfitV1Schemas['TeamInvitationRevoked']>(
      `/studio/v1/organizations/${organizationId}/invitations/${invitationId}/revocation`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify({}),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-ITL-025`. One word about a client this caller attends: the assistant
   * watches her for him, or the first reason nothing of it reaches him.
   *
   * It reads only, and **a read is recorded under her training before it
   * answers**, so it is asked once per visit. That she has not agreed to the use
   * of AI is the same answer whether she never did or took it back.
   */
  clientAssistantState: (organizationId: string, personId: string, signal?: AbortSignal) =>
    request<AllfitV1Schemas['IntelligenceClientState']>(
      `${assistantBase(organizationId, personId)}/state`,
      signal ? { signal } : {},
    ),

  /**
   * `OP-ITL-007`. What the assistant left ready for this caller about one
   * client, newest first and twenty at most. Only what was written for him.
   *
   * `changes` carry the plan's unit; `sessions` are in kilograms and are read
   * from what he may see today, so one she hid since is simply not there.
   */
  clientAssistantProposals: (organizationId: string, personId: string, signal?: AbortSignal) =>
    request<AssistantProposalList>(
      `${assistantBase(organizationId, personId)}/proposals`,
      signal ? { signal } : {},
    ),

  /**
   * `OP-ITL-009`. Confirms a proposal: `{}` as it was written, `changes` with
   * other values, or `observation` with other words. All its changes enter or
   * none does, with this caller as the author.
   *
   * **The 409 stands for several facts**: the plan moved since, it was already
   * decided, it expired or was cancelled. The list read again says which.
   */
  confirmClientAssistantProposal: (
    organizationId: string,
    personId: string,
    proposalId: string,
    body: AssistantProposalConfirmation,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<AssistantProposalState>(
      `${assistantBase(organizationId, personId)}/proposals/${proposalId}/confirmation`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      },
    ),

  /** `OP-ITL-008`. Dismisses a proposal with its reason. Her plan does not move. */
  dismissClientAssistantProposal: (
    organizationId: string,
    personId: string,
    proposalId: string,
    reason: AssistantDismissalReason,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<AssistantProposalState>(
      `${assistantBase(organizationId, personId)}/proposals/${proposalId}/dismissal`,
      {
        method: 'POST',
        headers: commandHeaders(command),
        body: JSON.stringify({ reason }),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-ITL-032`. What the assistant advised her during one session, in its order. Read
   * under the same conditions as the session itself.
   */
  clientSessionTips: (
    organizationId: string,
    personId: string,
    executionId: string,
    signal?: AbortSignal,
  ) =>
    request<AllfitV1Schemas['ClientSessionTipList']>(
      `${assistantBase(organizationId, personId)}/session-tips/${executionId}`,
      signal ? { signal } : {},
    ),

  /** `OP-ITL-023`. What the assistant told this caller about one client, newest first. */
  clientAssistantNotices: (organizationId: string, personId: string, signal?: AbortSignal) =>
    request<AssistantNoticeList>(
      `${assistantBase(organizationId, personId)}/notices`,
      signal ? { signal } : {},
    ),

  /** `OP-ITL-013`. «Visto». It has no body, and seen stays as it was first seen. */
  acknowledgeClientAssistantNotice: (
    organizationId: string,
    personId: string,
    noticeId: string,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<AssistantNoticeSeen>(
      `${assistantBase(organizationId, personId)}/notices/${noticeId}/acknowledgement`,
      { method: 'POST', headers: commandHeaders(command), ...(signal ? { signal } : {}) },
    ),

  /** `OP-ITL-013`. The kinds of signal this caller muted about her, oldest first. */
  clientAssistantMutes: (organizationId: string, personId: string, signal?: AbortSignal) =>
    request<AssistantMuteList>(
      `${assistantBase(organizationId, personId)}/mutes`,
      signal ? { signal } : {},
    ),

  /**
   * `OP-ITL-013`. «No me avises de esto», for this client and this kind, and
   * its undo. Only this caller stops being told; both answer the list as it is.
   */
  setClientAssistantMute: (
    organizationId: string,
    personId: string,
    signalKind: AssistantSignalKind,
    muted: boolean,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<AssistantMuteList>(`${assistantBase(organizationId, personId)}/mutes/${signalKind}`, {
      method: muted ? 'PUT' : 'DELETE',
      headers: commandHeaders(command),
      ...(signal ? { signal } : {}),
    }),

  /**
   * `OP-ITL-014`. How far the assistant goes for this caller in this gym: what
   * he chose, the gym's maximum and the lower of the two, which is what counts.
   */
  assistantLevel: (organizationId: string, signal?: AbortSignal) =>
    request<ProfessionalAssistantLevel>(
      `/studio/v1/organizations/${organizationId}/intelligence/level`,
      signal ? { signal } : {},
    ),

  putAssistantLevel: (
    organizationId: string,
    level: AssistantLevel,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<ProfessionalAssistantLevel>(
      `/studio/v1/organizations/${organizationId}/intelligence/level`,
      {
        method: 'PUT',
        headers: commandHeaders(command),
        body: JSON.stringify({ level }),
        ...(signal ? { signal } : {}),
      },
    ),

  /** `OP-ITL-026`. Whether this caller gets the daily email of what waits in this gym. */
  assistantDailyEmail: (organizationId: string, signal?: AbortSignal) =>
    request<AllfitV1Schemas['ProfessionalIntelligenceDailyEmail']>(
      `/studio/v1/organizations/${organizationId}/intelligence/daily-email`,
      signal ? { signal } : {},
    ),

  putAssistantDailyEmail: (
    organizationId: string,
    enabled: boolean,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<AllfitV1Schemas['ProfessionalIntelligenceDailyEmail']>(
      `/studio/v1/organizations/${organizationId}/intelligence/daily-email`,
      {
        method: 'PUT',
        headers: commandHeaders(command),
        body: JSON.stringify({ enabled }),
        ...(signal ? { signal } : {}),
      },
    ),

  /**
   * `OP-ITL-015`. The most the assistant may do for anybody in this gym. Read
   * and set only with the `set_assistant_maximum` capability, else 403.
   */
  assistantMaximumLevel: (organizationId: string, signal?: AbortSignal) =>
    request<AllfitV1Schemas['IntelligenceLevel']>(
      `/studio/v1/organizations/${organizationId}/intelligence/maximum-level`,
      signal ? { signal } : {},
    ),

  putAssistantMaximumLevel: (
    organizationId: string,
    level: AssistantLevel,
    command: CommandHeaders,
    signal?: AbortSignal,
  ) =>
    request<AllfitV1Schemas['IntelligenceLevel']>(
      `/studio/v1/organizations/${organizationId}/intelligence/maximum-level`,
      {
        method: 'PUT',
        headers: commandHeaders(command),
        body: JSON.stringify({ level }),
        ...(signal ? { signal } : {}),
      },
    ),
}

function assistantBase(organizationId: string, personId: string): string {
  return `/studio/v1/organizations/${organizationId}/clients/${personId}/intelligence`
}

export type { CommandHeaders }

/**
 * The formats live in the contract package because Space needs them too, and an
 * app may never import another app. Only the web sources of randomness and time
 * stay here.
 */
export function newCommand(): CommandHeaders {
  return createCommand(
    { randomBytes: (length) => crypto.getRandomValues(new Uint8Array(length)) },
    Date.now(),
  )
}

interface RequestTelemetryContext {
  flowStep?: 'invitation_accepted' | 'invitation_rejected'
}

/** The IANA timezone the browser reports, or null where it reports none. */
function viewerTimezone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null
  } catch {
    return null
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  telemetry: RequestTelemetryContext = {},
): Promise<T> {
  const response = await fetchApi(path, init, telemetry)
  if (!response.ok) throw await responseError(response)
  return (await response.json()) as T
}

/** A `204` has no body to parse: success is the status alone. */
async function requestNoContent(path: string, init: RequestInit): Promise<void> {
  const response = await fetchApi(path, init)
  if (!response.ok) throw await responseError(response)
}

let answerFromMemory: ((path: string) => Response) | undefined

/** For the window of the setup, whose document shows samples: from here on it reaches no server. */
export function answerStudioApiFromMemory(answer: (path: string) => Response): void {
  answerFromMemory = answer
}

async function fetchApi(
  path: string,
  init: RequestInit = {},
  telemetry: RequestTelemetryContext = {},
): Promise<Response> {
  if (answerFromMemory) return answerFromMemory(path)
  const startedAt = performance.now()
  const method = requestMethod(init.method)
  const operation = studioOperation(path, method)
  let response: Response | undefined
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
    })
    if (response.status === 401) {
      setStudioTelemetryIdentity(null)
      notifyStudioUnauthenticated()
    } else if (response.ok) {
      notifyStudioAuthenticated()
    }
    return response
  } finally {
    if (operation) {
      captureStudioApiRequest({
        operation,
        method,
        durationMs: performance.now() - startedAt,
        ...telemetry,
        ...(response ? { response } : {}),
      })
    }
  }
}

export function invitationDecisionFlowStep(
  decision: string | undefined,
): RequestTelemetryContext['flowStep'] {
  if (decision === 'accepted') return 'invitation_accepted'
  if (decision === 'rejected') return 'invitation_rejected'
  return undefined
}

function telemetryContext(flowStep: RequestTelemetryContext['flowStep']): RequestTelemetryContext {
  return flowStep ? { flowStep } : {}
}

function requestMethod(method: string | undefined): 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT' {
  return method === 'DELETE' || method === 'PATCH' || method === 'POST' || method === 'PUT'
    ? method
    : 'GET'
}

function studioOperation(
  path: string,
  method: 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT',
): ClientOperation | undefined {
  const pathname = path.split('?')[0] ?? ''
  const exact: Record<string, ClientOperation> = {
    '/studio/v1/session': 'studio.session',
    '/studio/v1/entry-context': 'studio.entry_context',
    '/studio/v1/onboarding-attempts': 'studio.onboarding.start',
    '/studio/v1/me/memberships': 'studio.memberships',
    '/studio/v1/organization-types': 'studio.catalog.organization_types',
    '/studio/v1/me': 'studio.me',
    '/studio/v1/professional-specialties': 'studio.catalog.professional_specialties',
    '/studio/v1/professional-credential-types': 'studio.catalog.credential_types',
    '/studio/v1/me/professional-profile': 'studio.professional.profile_update',
    '/studio/v1/me/professional-credentials': 'studio.professional.credential_declare',
    '/studio/v1/organizations': 'studio.organization.create',
    '/studio/v1/invitations/resolve': 'studio.invitation.resolve',
    '/studio/v1/invitations/decisions': 'studio.invitation.decide',
    '/studio/v1/ownership-invitations/resolve': 'studio.invitation.resolve',
    '/studio/v1/ownership-invitations/decisions': 'studio.invitation.decide',
  }
  if (exact[pathname]) return exact[pathname]
  if (/^\/studio\/v1\/onboarding-attempts\/[^/]+\/eligibility-evidence$/.test(pathname)) {
    return 'studio.onboarding.eligibility'
  }
  if (/^\/studio\/v1\/onboarding-attempts\/[^/]+\/completion$/.test(pathname)) {
    return 'studio.onboarding.complete'
  }
  if (/^\/studio\/v1\/me\/professional-credentials\/[^/]+\/revisions$/.test(pathname)) {
    return 'studio.professional.credential_revise'
  }
  if (/^\/studio\/v1\/me\/professional-credentials\/[^/]+\/retirement$/.test(pathname)) {
    return 'studio.professional.credential_retire'
  }
  if (/^\/studio\/v1\/organizations\/[^/]+\/memberships$/.test(pathname)) {
    return 'studio.organization.memberships'
  }
  if (/^\/studio\/v1\/organizations\/[^/]+\/roles$/.test(pathname)) {
    return 'studio.catalog.organization_roles'
  }
  if (/^\/studio\/v1\/organizations\/[^/]+\/invitations\/[^/]+\/revocation$/.test(pathname)) {
    return 'studio.invitation.revoke'
  }
  if (/^\/studio\/v1\/organizations\/[^/]+\/invitations$/.test(pathname)) {
    return method === 'POST' ? 'studio.invitation.create' : 'studio.invitation.list'
  }
  return undefined
}

async function responseError(response: Response): Promise<StudioApiError> {
  const payload = await response.json().catch(() => undefined)
  return new StudioApiError(
    response.status,
    errorCode(payload) ?? problemCode(payload) ?? `http-${response.status}`,
    errorDetail(payload),
    { issues: problemIssues(payload), currentState: problemField(payload, 'current_state') },
  )
}

/** An RFC 9457 problem is named by the last segment of its `type`. */
function problemCode(value: unknown): string | undefined {
  const type = problemField(value, 'type')
  if (typeof type !== 'string') return undefined
  const code = type.split('/').at(-1)
  return code ? code : undefined
}

function problemIssues(value: unknown): StudioApiIssue[] {
  const errors = problemField(value, 'errors')
  if (!Array.isArray(errors)) return []
  return errors.flatMap((issue: unknown) => {
    if (!issue || typeof issue !== 'object') return []
    const code = 'code' in issue ? issue.code : undefined
    const path = 'path' in issue ? issue.path : undefined
    return typeof code === 'string' ? [{ code, path: typeof path === 'string' ? path : '' }] : []
  })
}

function problemField(value: unknown, field: string): unknown {
  if (!value || typeof value !== 'object' || !(field in value)) return undefined
  return (value as Record<string, unknown>)[field]
}

function commandHeaders(command: CommandHeaders): HeadersInit {
  return {
    'Idempotency-Key': command.idempotencyKey,
    'Command-Id': command.commandId,
  }
}

/* Every read through a case names it: the access record says which case it went through. */
function historicalCaseHeaders(caseId: string): HeadersInit {
  return { 'X-Historical-Access-Case': caseId }
}

function pageSearch(query: { limit: number; cursor?: string }): URLSearchParams {
  const search = new URLSearchParams({ limit: String(query.limit) })
  if (query.cursor) search.set('cursor', query.cursor)
  return search
}

function errorCode(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || !('error' in value)) return undefined
  const error = value.error
  if (!error || typeof error !== 'object' || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

function errorDetail(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || !('error' in value)) return undefined
  const error = value.error
  if (!error || typeof error !== 'object' || !('detail' in error)) return undefined
  return typeof error.detail === 'string' ? error.detail : undefined
}

/**
 * An image the API streams after rechecking the reader's grant, as bytes rather
 * than an address. The route checks `Origin`, which only a request made here
 * carries; an `<img src>` would be refused, and would also leave a link behind.
 */
async function requestImage(path: string, signal?: AbortSignal): Promise<Blob> {
  const response = await fetchApi(path, {
    cache: 'no-store',
    headers: { Accept: 'image/jpeg' },
    ...(signal ? { signal } : {}),
  })
  if (!response.ok) throw await responseError(response)
  return response.blob()
}

/* Her days travel with every nutrition read: both ends included, at most thirty-one. */
function rangeSearch(query: {
  from: string
  to: string
  limit?: number
  cursor?: string
}): URLSearchParams {
  const search = new URLSearchParams({ from: query.from, to: query.to })
  if (query.limit !== undefined) search.set('limit', String(query.limit))
  if (query.cursor) search.set('cursor', query.cursor)
  return search
}
