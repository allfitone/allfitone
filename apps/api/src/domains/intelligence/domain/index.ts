/**
 * The assistant's domain, as far as it exists: the AI consent and the weekly summary of
 * Space (ADR-053, decisions 4, 6 to 8, 10 and 13), and the proposals it leaves ready for a
 * person to decide, in Space and in Studio (ADR-057, decision 10), and how much each one
 * asked to be told (decision 4).
 *
 * The assistant is one domain for Space and Studio. Its commercial name is copy, never
 * code; here it is `intelligence`. Every capability needs the person's consent before it
 * may send anything to a model, and each brings its own runs, ceiling and what it keeps.
 *
 * **The text in force is the API's to say, not the database's.** A version is a text, and
 * the text goes with where a person's data is sent. So the version in force belongs with the
 * code that decides where data goes, exactly as the meal-photo consent follows its
 * recogniser (ADR-045, decision 10): data cannot reach a vendor she did not accept,
 * whatever order code and migrations are released in. PostgreSQL keeps what is published
 * and what she holds.
 *
 * **What refuses a summary is PostgreSQL's to say, and it says it before reading.** Her
 * plan, her consent and her ceiling are decided in the transaction that would read her
 * weeks. The errors below are what those refusals are called here; none of them carries
 * anything she logged.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'
import type { BodyArea } from '@allfitone/coaching-proposals'
import type { DayLogged, MealItem, MealType, Nutrient } from '@allfitone/meal-suggestion'
import type { Source, WeeklySummary as SummaryText, WeeksLogged } from '@allfitone/weekly-summary'

export type IntelligenceConsent = AllfitV1Schemas['IntelligenceConsent']
export type WeeklySummary = AllfitV1Schemas['WeeklySummary']
export type WeeklySummaryAnswer = AllfitV1Schemas['WeeklySummaryAnswer']

/** The consent as the database keeps it; which text is in force is the API's to say. */
export type ConsentRow = Omit<IntelligenceConsent, 'current_version'>

/**
 * The text a person must hold for any capability to run, by the date a migration published
 * it. Its words are in `allfitone-docs`, with the stories of Space. Another text is another
 * version here and the migration that publishes it; null closes the consent for everyone.
 */
export const CURRENT_CONSENT_VERSION: string | null = '2026-12-26'

/** The texts that say the photo of a meal is sent, when she asks to recognise it. */
const TEXTS_WITH_MEAL_PHOTOS: ReadonlySet<string> = new Set([
  '2026-12-23',
  '2026-12-25',
  '2026-12-26',
])

/**
 * Whether what she accepted already allows recognising a photo, so nobody asks her twice.
 * It holds under an earlier text too: she agreed to the photo then, and withdrawing ends it.
 */
export function coversMealPhotos(consent: ConsentRow): boolean {
  return consent.accepted_version !== null && TEXTS_WITH_MEAL_PHOTOS.has(consent.accepted_version)
}

export interface IntelligenceCommand {
  idempotencyKey: string
  commandId: string
  requestHash: Uint8Array
}

/** How a run ends. `over-ceiling` is PostgreSQL's to say, never the API's. */
export type RunOutcome = 'answered' | 'unavailable' | 'refused' | 'over-ceiling' | 'nothing-logged'

/**
 * What the first half of `OP-ITL-004` answers. A refusal that leaves nothing behind (no
 * Pro, no consent, a week she may not ask about) is raised instead: its transaction rolls
 * back, so the same request can be sent again once it may.
 */
export type SummaryOpening =
  | { state: 'closed' }
  | { state: 'opened'; runId: string; model: string; logged: WeeksLogged }
  | { state: 'over-ceiling'; renewsAt: string }
  | { state: 'replayed'; outcome: RunOutcome; weekStartsOn: string; renewsAt: string }

export interface SummaryClosing {
  personId: string
  runId: string
  outcome: Exclude<RunOutcome, 'over-ceiling'>
  /** The exact model asked; null when none was. */
  model: string | null
  tokens: { input: number; output: number } | null
  /** What the model wrote and from which of her data, exactly when it answered. */
  summary: (SummaryText & { sources: readonly Source[] }) | null
}

export interface ConsentDatabase {
  /** Null when PostgreSQL does not answer for this person as the actor. */
  readConsent(input: { personId: string; requestId: string }): Promise<ConsentRow | null>
  giveConsent(
    input: IntelligenceCommand & { personId: string; version: string },
  ): Promise<ConsentRow>
  withdrawConsent(input: IntelligenceCommand & { personId: string }): Promise<ConsentRow>
}

export interface WeeklySummaryDatabase {
  /** Decides, reads her two weeks as herself and opens the run, in one transaction. */
  beginWeeklySummary(
    input: IntelligenceCommand & {
      personId: string
      weekStartsOn: string
      timezone: string
      consentVersion: string | null
      contract: string
    },
  ): Promise<SummaryOpening>
  /** Closes the run and keeps the summary it wrote, in another transaction. */
  finishWeeklySummary(input: SummaryClosing): Promise<WeeklySummary | null>
  readWeeklySummary(input: {
    personId: string
    weekStartsOn: string
  }): Promise<WeeklySummary | null>
  listWeeklySummaries(input: {
    personId: string
    before: string | null
    limit: number
    requestId: string
  }): Promise<WeeklySummaryList>
  deleteWeeklySummary(
    input: IntelligenceCommand & { personId: string; weekStartsOn: string },
  ): Promise<void>
}

export type MealSuggestion = AllfitV1Schemas['MealSuggestion']
export type MealSuggestionAnswer = AllfitV1Schemas['MealSuggestionAnswer']
/** The meal a suggestion became: a meal of hers like any other, as nutrition reads it. */
export type SuggestedMeal = AllfitV1Schemas['NutritionMeal']

/** How a run of a meal suggestion ends. `over-ceiling` is PostgreSQL's to say. */
export type MealRunOutcome =
  'answered' | 'unavailable' | 'refused' | 'over-ceiling' | 'nothing-logged' | 'nothing-left'

/**
 * What the first half of `OP-ITL-028` answers. `closed` is said before anything is decided
 * or read: no model has passed its evaluation for it, or it spent what it may in a day. A
 * refusal that leaves nothing behind (her plan, her consent) is raised instead.
 */
export type MealOpening =
  | { state: 'closed' }
  | { state: 'opened'; runId: string; model: string; day: DayLogged }
  | { state: 'over-ceiling'; renewsAt: string }
  | { state: 'replayed'; outcome: MealRunOutcome; runId: string; renewsAt: string }

export interface MealClosing {
  personId: string
  runId: string
  outcome: Exclude<MealRunOutcome, 'over-ceiling'>
  /** The exact model asked; null when none was. */
  model: string | null
  tokens: { input: number; output: number } | null
  /** What was put together and for which day of hers, exactly when the model answered. */
  suggestion: {
    localDate: string
    mealType: MealType
    title: string
    /** What the meal is for. */
    aim: Nutrient
    /** Null when her goal has no protein left to reach. */
    proteinLeftG: number | null
    energyLeftKcal: number | null
    items: readonly MealItem[]
  } | null
}

export interface MealSuggestionDatabase {
  /** Decides, reads her day as herself and opens the run, in one transaction. */
  beginMealSuggestion(
    input: IntelligenceCommand & {
      personId: string
      timezone: string
      mealType: MealType
      consentVersion: string | null
      contract: string
    },
  ): Promise<MealOpening>
  /** Closes the run and keeps the meal put together, in another transaction. */
  finishMealSuggestion(input: MealClosing): Promise<MealSuggestion | null>
  readMealSuggestion(input: { personId: string; runId: string }): Promise<MealSuggestion | null>
  /** `OP-ITL-029`. The meal is recorded as herself; the command's id is the meal's. */
  addSuggestedMeal(
    input: IntelligenceCommand & { personId: string; suggestionId: string; timezone: string },
  ): Promise<SuggestedMeal>
}

export type IntelligenceProposal = AllfitV1Schemas['IntelligenceProposal']
export type IntelligenceProfessionalChange = AllfitV1Schemas['IntelligenceProfessionalChange']
export type IntelligenceProposalState = AllfitV1Schemas['IntelligenceProposalState']
export type DismissalReason = AllfitV1Schemas['IntelligenceProposalDismissal']['reason']

/** Why a person says no to a proposal. PostgreSQL holds the same list. */
export const DISMISSAL_REASONS: readonly DismissalReason[] = [
  'not_now',
  'disagree',
  'already_handled',
  'wrong_data',
  'other',
]

export type ConfirmedChange = AllfitV1Schemas['IntelligenceConfirmedChange']

/** What a proposal may change in a plan. PostgreSQL holds the same list. */
export const CHANGE_KINDS: readonly ConfirmedChange['kind'][] = [
  'target_load',
  'target_sets',
  'target_reps',
]

/**
 * The values a confirmation brings, as either surface reads them: one positive number per
 * kind, whole for sets and repetitions. Undefined for anything else.
 */
export function confirmedChanges(sent: unknown): ConfirmedChange[] | undefined {
  if (!Array.isArray(sent) || sent.length < 1 || sent.length > CHANGE_KINDS.length) return undefined
  const items: unknown[] = sent
  const changes: ConfirmedChange[] = []
  for (const item of items) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return undefined
    if (Object.keys(item).length !== 2 || !('kind' in item) || !('value' in item)) return undefined
    const kind = CHANGE_KINDS.find((known) => known === item.kind)
    const value = item.value
    if (!kind || typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
      return undefined
    if (kind !== 'target_load' && !Number.isInteger(value)) return undefined
    if (changes.some((change) => change.kind === kind)) return undefined
    changes.push({ kind, value })
  }
  return changes
}

/** The coach, resolved from the session, and the client the path names. */
export interface ClientProposalQuery {
  personId: string
  organizationId: string
  subjectPersonId: string
}

/** Nothing shared names the category it would take; everything else is the answer. */
export type ClientProposals =
  | { outcome: 'found'; proposals: IntelligenceProposal[] }
  | { outcome: 'scope_required'; requiredScope: { code: string; level: 'read' } }

/** How a proposal ended, none of its words, and whether the command had been answered. */
export interface ProposalDismissal {
  state: IntelligenceProposalState
  replayed: boolean
}

/**
 * How a confirmation ended, none of its words, and whether the command had been answered.
 * `superseded` when the plan no longer asked what it was written over: nothing entered.
 */
export interface ProposalConfirmation {
  state: IntelligenceProposalState
  replayed: boolean
}

/**
 * What the assistant left ready for a person to decide (ADR-057, decision 10). Who may
 * read a proposal, whether it still waits and how it ends are PostgreSQL's answers.
 */
export interface ProposalDatabase {
  /** `OP-ITL-011`. Only what was written for whoever trains alone: never a coach's. */
  listMyProposals(input: { personId: string }): Promise<IntelligenceProposal[]>
  /** `OP-ITL-024`. Only what her professional confirmed: never one that waits or he dismissed. */
  listMyConfirmedChanges(input: { personId: string }): Promise<IntelligenceProfessionalChange[]>
  /** `OP-ITL-012`. */
  dismissMyProposal(
    input: IntelligenceCommand & { personId: string; proposalId: string; reason: DismissalReason },
  ): Promise<ProposalDismissal>
  /** `OP-ITL-010`. Null values apply it to her own routine as it was written. */
  confirmMyProposal(
    input: IntelligenceCommand & {
      personId: string
      proposalId: string
      changes: readonly ConfirmedChange[] | null
    },
  ): Promise<ProposalConfirmation>
  /** `OP-ITL-007`. The read is recorded, allowed or refused, before it answers. */
  listClientProposals(input: ClientProposalQuery & { requestId: string }): Promise<ClientProposals>
  /** `OP-ITL-008`. */
  dismissClientProposal(
    input: IntelligenceCommand &
      ClientProposalQuery & { proposalId: string; reason: DismissalReason },
  ): Promise<ProposalDismissal>
  /** `OP-ITL-009`. Null values and null words confirm it as it was written. */
  confirmClientProposal(
    input: IntelligenceCommand &
      ClientProposalQuery & {
        proposalId: string
        changes: readonly ConfirmedChange[] | null
        observation: string | null
      },
  ): Promise<ProposalConfirmation>
}

export type IntelligenceLevel = AllfitV1Schemas['IntelligenceLevelName']
export type ProfessionalLevel = AllfitV1Schemas['ProfessionalIntelligenceLevel']
export type ProfessionalDailyEmail = AllfitV1Schemas['ProfessionalIntelligenceDailyEmail']
export type SignalKind = AllfitV1Schemas['IntelligenceSignalKind']
export type IntelligenceMute = AllfitV1Schemas['IntelligenceMute']

/** The three levels, the lowest first. PostgreSQL holds the same list and has the last word. */
export const LEVELS: readonly IntelligenceLevel[] = ['off', 'flags', 'proposes']

/** The kinds of signal there are to mute: the ones the gate has an answer for. */
export const SIGNAL_KINDS: readonly SignalKind[] = [
  'missed-sessions',
  'stalled-progress',
  'performance-drop',
  'progress',
  'nutrition-gap',
  'plan-ending',
]

/** How a setting stands after a command, and whether the command had been answered. */
export interface Settled<T> {
  value: T
  replayed: boolean
}

/** The professional, resolved from the session, and the gym the path names. */
export interface MembershipQuery {
  personId: string
  organizationId: string
}

/**
 * How much the assistant tells each one, and what it keeps quiet about (ADR-057, decision
 * 4). Whose a level or a mute is, who may set the maximum of a gym and whether a level
 * goes above it are PostgreSQL's answers. Each call reads only what the caller set.
 */
export interface SettingsDatabase {
  /** `OP-ITL-020`. */
  readMyLevel(input: { personId: string }): Promise<IntelligenceLevel>
  /** `OP-ITL-020`. */
  setMyLevel(
    input: IntelligenceCommand & { personId: string; level: IntelligenceLevel },
  ): Promise<Settled<IntelligenceLevel>>
  /** `OP-ITL-018`. Never what a professional muted about her. */
  listMyMutes(input: { personId: string }): Promise<IntelligenceMute[]>
  /** `OP-ITL-018`. `muted` false lifts it. */
  setMyMute(
    input: IntelligenceCommand & { personId: string; signalKind: SignalKind; muted: boolean },
  ): Promise<Settled<IntelligenceMute[]>>
  /** `OP-ITL-014`. What they chose, what the gym allows and the lower of the two. */
  readProfessionalLevel(input: MembershipQuery): Promise<ProfessionalLevel>
  /** `OP-ITL-014`. A level above the maximum of the gym is refused. */
  setProfessionalLevel(
    input: IntelligenceCommand & MembershipQuery & { level: IntelligenceLevel },
  ): Promise<Settled<ProfessionalLevel>>
  /** `OP-ITL-026`. On for whoever never chose. */
  readProfessionalDailyEmail(input: MembershipQuery): Promise<ProfessionalDailyEmail>
  /** `OP-ITL-026`. In this gym and no other; their level is not touched. */
  setProfessionalDailyEmail(
    input: IntelligenceCommand & MembershipQuery & { enabled: boolean },
  ): Promise<Settled<ProfessionalDailyEmail>>
  /** `OP-ITL-015`. Only who may set it reads it here. */
  readOrganizationLevel(input: MembershipQuery): Promise<IntelligenceLevel>
  /** `OP-ITL-015`. */
  setOrganizationLevel(
    input: IntelligenceCommand & MembershipQuery & { level: IntelligenceLevel },
  ): Promise<Settled<IntelligenceLevel>>
  /** `OP-ITL-013`. Only what this coach muted about her. */
  listClientMutes(input: ClientProposalQuery): Promise<IntelligenceMute[]>
  /** `OP-ITL-013`. `muted` false lifts it. */
  setClientMute(
    input: IntelligenceCommand & ClientProposalQuery & { signalKind: SignalKind; muted: boolean },
  ): Promise<Settled<IntelligenceMute[]>>
}

export type IntelligenceNote = AllfitV1Schemas['IntelligenceNote']
export type IntelligenceNotice = AllfitV1Schemas['IntelligenceNotice']
export type NoteReaction = AllfitV1Schemas['IntelligenceNoteReactionName']
export type NoteAnswer = AllfitV1Schemas['IntelligenceNoteAnswer']
export type IntelligenceMemory = AllfitV1Schemas['IntelligenceMemory']
export type NoticeAcknowledgement = AllfitV1Schemas['IntelligenceNoticeAcknowledgement']

/** What a person may answer to a note. PostgreSQL holds the same list and has the last word. */
export const NOTE_REACTIONS: readonly NoteReaction[] = ['useful', 'not_useful']

export interface NotePage {
  data: IntelligenceNote[]
  /** The note the next page starts before; null on the last page. */
  nextBefore: string | null
}

/** Nothing shared names the category it would take; everything else is the answer. */
export type ClientNotices =
  | { outcome: 'found'; notices: IntelligenceNotice[] }
  | { outcome: 'scope_required'; requiredScope: { code: string; level: 'read' } }

/**
 * Whether the assistant watches a client for the coach who asks, or the first reason it
 * does not. Nothing shared answers the category, and nothing of her choice or her plan.
 */
export type ClientState =
  | { outcome: 'found'; state: AllfitV1Schemas['IntelligenceClientState']['state'] }
  | { outcome: 'scope_required'; requiredScope: { code: string; level: 'read' } }

/** A command that leaves nothing to read back: only whether it had been answered. */
export interface Forgotten {
  replayed: boolean
}

/**
 * What the assistant said, read and answered by whoever it was said to (ADR-057, decisions
 * 8 and 12): a note was written to the person, a notice to whoever attends her.
 */
export interface NotesDatabase {
  /** `OP-ITL-016`. Only what was written to her, never what her professional was told. */
  listMyNotes(input: { personId: string; before: string | null; limit: number }): Promise<NotePage>
  /** `OP-ITL-016`. */
  deleteMyNote(
    input: IntelligenceCommand & { personId: string; noteId: string },
  ): Promise<Forgotten>
  /** `OP-ITL-017`. The answer says whether the kind of the note is muted for her now. */
  reactToMyNote(
    input: IntelligenceCommand & { personId: string; noteId: string; reaction: NoteReaction },
  ): Promise<Settled<NoteAnswer>>
  /** `OP-ITL-019`. Nothing that belongs to whoever attends her. */
  readMyMemory(input: { personId: string }): Promise<IntelligenceMemory>
  /** `OP-ITL-019`. One that still waits is refused: it is decided first. */
  forgetMyProposal(
    input: IntelligenceCommand & { personId: string; proposalId: string },
  ): Promise<Forgotten>
  /** `OP-ITL-023`. The read is recorded, allowed or refused, before it answers. */
  listClientNotices(input: ClientProposalQuery & { requestId: string }): Promise<ClientNotices>
  /** `OP-ITL-013`. Seen stays as it was first seen. */
  acknowledgeClientNotice(
    input: IntelligenceCommand & ClientProposalQuery & { noticeId: string },
  ): Promise<Settled<NoticeAcknowledgement>>
  /** `OP-ITL-025`. The read is recorded, allowed or refused, before it answers. */
  readClientState(input: ClientProposalQuery & { requestId: string }): Promise<ClientState>
}

export type SessionTip = AllfitV1Schemas['SessionTip']
export type SessionTipKind = AllfitV1Schemas['SessionTipKind']
export type ClientSessionTip = AllfitV1Schemas['ClientSessionTip']
export type SessionTipContext = AllfitV1Schemas['SessionTipContext']

export const SESSION_TIP_KINDS: readonly SessionTipKind[] = [
  'start',
  'raise',
  'hold',
  'lower',
  'rest',
  'record',
  'aim',
  'improved',
]
export const SESSION_TIPS_AT_MOST = 100

/** What PostgreSQL answers: where it hurts, which this layer turns into muscles to hold. */
export interface SessionTipReading {
  enabled: boolean
  managed: boolean
  discomforts: (BodyArea | null)[]
  movements: SessionTipContext['movements']
}

export type ClientSessionTips =
  | { outcome: 'found'; tips: ClientSessionTip[] }
  | { outcome: 'scope_required'; requiredScope: { code: string; level: 'read' } }

/** What the assistant says between two sets (ADR-057; HU-SP-136, HU-STUDIO-096). */
export interface SessionTipsDatabase {
  /** `OP-ITL-030`. Not enabled answers nothing of hers, whatever the reason. */
  readSessionTips(input: {
    personId: string
    executionId: string
    consentVersion: string
  }): Promise<SessionTipReading>
  /** `OP-ITL-031`. The whole list of the session. */
  keepSessionTips(
    input: IntelligenceCommand & {
      personId: string
      executionId: string
      consentVersion: string
      tips: readonly SessionTip[]
    },
  ): Promise<{ replayed: boolean }>
  /** `OP-ITL-032`. The read is recorded, allowed or refused, before it answers. */
  listClientSessionTips(
    input: ClientProposalQuery & { executionId: string; requestId: string },
  ): Promise<ClientSessionTips>
}

export type IntelligenceDatabase = ConsentDatabase &
  WeeklySummaryDatabase &
  MealSuggestionDatabase &
  ProposalDatabase &
  SettingsDatabase &
  NotesDatabase &
  SessionTipsDatabase

export interface WeeklySummaryList {
  data: WeeklySummary[]
  /** The week the next page starts before; null on the last page. */
  nextBefore: string | null
}

/** The version named is not the text in force, or no text is in force at all. */
export class ConsentTextNotInForce extends Error {
  constructor() {
    super('the consent text named is not the one in force')
    this.name = 'ConsentTextNotInForce'
  }
}

/**
 * Her routine has changes she has not published, so no proposal is applied over it.
 * Nothing changed and the proposal still waits.
 */
export class RoutineHasUnpublishedChanges extends Error {
  constructor() {
    super('the routine has changes that were not published')
    this.name = 'RoutineHasUnpublishedChanges'
  }
}

/** She does not hold the consent in force. Nothing of hers was read. */
export class ConsentRequired extends Error {
  constructor() {
    super('the AI consent in force is required')
    this.name = 'ConsentRequired'
  }
}

/** Her ceiling of the week is reached. Nothing of hers was read. */
export class SummaryCeilingReached extends Error {
  constructor(readonly renewsAt: string) {
    super('the weekly summary ceiling is reached')
    this.name = 'SummaryCeilingReached'
  }
}

/**
 * No summary can be given now: no model is configured, the model did not answer, or its
 * answer may not be shown. `reason` is a closed value and never anything a model wrote.
 */
export class SummaryUnavailable extends Error {
  constructor(readonly reason: string) {
    super(`the weekly summary is unavailable: ${reason}`)
    this.name = 'SummaryUnavailable'
  }
}

/** The request ran, and she has deleted the summary it wrote since. */
export class SummaryDisposed extends Error {
  constructor() {
    super('the weekly summary this request wrote was deleted')
    this.name = 'SummaryDisposed'
  }
}

/** Her ceiling of the day is reached. Nothing of hers was read. */
export class MealCeilingReached extends Error {
  constructor(readonly renewsAt: string) {
    super('the meal suggestion ceiling is reached')
    this.name = 'MealCeilingReached'
  }
}

/**
 * No meal can be put together now: nobody answers for it yet, the model did not answer, or
 * its answer may not be shown. `reason` is a closed value and never anything a model wrote.
 */
export class MealSuggestionUnavailable extends Error {
  constructor(readonly reason: string) {
    super(`the meal suggestion is unavailable: ${reason}`)
    this.name = 'MealSuggestionUnavailable'
  }
}

/** The request ran, and the suggestion it kept is gone since. */
export class MealSuggestionDisposed extends Error {
  constructor() {
    super('the meal suggestion this request kept is gone')
    this.name = 'MealSuggestionDisposed'
  }
}
