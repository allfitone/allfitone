/**
 * The changes the assistant leaves ready (HU-SP-130) and the ones her professional
 * confirmed (HU-SP-131): what each says, how it stands, how it went, and what she may
 * send back. The rules a screen branches on, apart from the transport.
 *
 * **Only who trains alone decides.** A proposal here is over her own routine. What was
 * written for a professional is never listed to her: she reads it once he confirms it,
 * as a change of her plan with its explanation, or as his observation.
 *
 * **A card reads in one unit.** A routine is written in the unit she chose for that
 * exercise, and a change of load is read as her routine reads. What it rests on and how
 * it went sit beside it, so they take that unit too; with no load in play, hers.
 *
 * **Nothing is computed that the server decides.** Whether a proposal still applies is
 * its `status`; a refused decision is read back from the list rather than guessed.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import type { Dictionary } from '../i18n'
import { intlLocale } from '../i18n/locale'
import { ApiError } from './api-error'
import { shortDay } from './assistant'
import { calendarDay, loadIn, movementName, paintText, type Reader } from './assistant-said'

export type AssistantProposal = AllfitV1Schemas['IntelligenceProposal']
export type AssistantProposalList = AllfitV1Schemas['IntelligenceProposalList']
export type ProposalState = AllfitV1Schemas['IntelligenceProposalState']
export type ProposalChange = AssistantProposal['changes'][number]
export type ProposalSession = AssistantProposal['sessions'][number]
export type ChangeKind = ProposalChange['kind']
export type ChangeOutcome = AllfitV1Schemas['IntelligenceChangeOutcome']
export type ConfirmedChange = AllfitV1Schemas['IntelligenceConfirmedChange']
export type DismissalReason = AllfitV1Schemas['IntelligenceProposalDismissal']['reason']
export type ProfessionalChange = AllfitV1Schemas['IntelligenceProfessionalChange']
export type ProfessionalChangeList = AllfitV1Schemas['IntelligenceProfessionalChangeList']

export function waitingProposals(list: readonly AssistantProposal[]): AssistantProposal[] {
  return list.filter((proposal) => proposal.status === 'pending')
}

export function settledProposals(list: readonly AssistantProposal[]): AssistantProposal[] {
  return list.filter((proposal) => proposal.status !== 'pending')
}

// ———————————————————————————————————————— what it says

type AnyChange = Pick<ProposalChange, 'kind' | 'from' | 'to' | 'unit'> & {
  readonly confirmed?: number | null
}

/** The reader a card paints with: the routine's unit when it changes a load, hers otherwise. */
export function cardReader(changes: readonly AnyChange[], reader: Reader): Reader {
  const unit = changes.find((change) => change.kind === 'target_load')?.unit
  return unit === 'kg' || unit === 'lb' ? { ...reader, mass: unit } : reader
}

/** A value of the plan as the plan writes it: a load with its unit, a count bare. */
function planValue(value: number, unit: AnyChange['unit'], reader: Reader): string {
  const written = value.toLocaleString(intlLocale(reader.locale), {
    maximumFractionDigits: 2,
    useGrouping: false,
  })
  return unit === null ? written : `${written} ${unit}`
}

export interface ChangeLine {
  readonly kind: ChangeKind
  /** «Press banca · Carga», or the kind alone when it names no movement. */
  readonly label: string
  readonly from: string
  /** What it would ask, or what entered once it was applied. */
  readonly to: string
}

export function changeLines(
  changes: readonly AnyChange[],
  movement: string | null,
  reader: Reader,
): ChangeLine[] {
  const words = reader.text.assistant.proposal
  return changes.map((change) => ({
    kind: change.kind,
    label:
      movement === null
        ? words.kinds[change.kind]
        : words.change(movement, words.kinds[change.kind]),
    from: planValue(change.from, change.unit, reader),
    to: planValue(change.confirmed ?? change.to, change.unit, reader),
  }))
}

function bestSet(
  set: { readonly load_kg: number | null; readonly reps: number | null },
  reader: Reader,
): string | undefined {
  const words = reader.text.assistant.figures
  if (set.load_kg !== null && set.reps !== null) {
    return words.set(loadIn(set.load_kg, reader), set.reps)
  }
  if (set.load_kg !== null) return loadIn(set.load_kg, reader)
  return set.reps === null ? undefined : words.reps(set.reps)
}

export interface SessionLine {
  readonly id: string
  readonly day: string
  readonly best: string
}

/** Each session it rests on: its day and its best set, or how many sets with neither. */
export function sessionLines(sessions: readonly ProposalSession[], reader: Reader): SessionLine[] {
  return sessions.map((session) => ({
    id: session.id,
    day: calendarDay(session.trained_on, reader.text),
    best:
      bestSet({ load_kg: session.best_load_kg, reps: session.best_reps }, reader) ??
      reader.text.assistant.figures.sets(session.sets),
  }))
}

type Standing = Pick<AssistantProposal, 'status' | 'reason' | 'settled_at' | 'expires_at'>

const SESSIONS_CHANGED: readonly AssistantProposal['reason'][] = [
  'session_annulled',
  'session_hidden',
]

/** How a proposal stands, in one line; a stored status or reason is never shown. */
export function proposalStatus(proposal: Standing, text: Dictionary): string {
  const words = text.assistant.proposal.status
  const settled = proposal.settled_at === null ? '' : shortDay(proposal.settled_at, text)
  switch (proposal.status) {
    case 'pending':
      return words.pending(shortDay(proposal.expires_at, text))
    case 'confirmed':
      return words.confirmed(settled)
    case 'dismissed':
      return words.dismissed(settled)
    case 'expired':
      return words.expired
    case 'superseded':
      return proposal.reason === 'plan_changed'
        ? words.superseded.plan_changed
        : words.superseded.other
    case 'cancelled':
      if (proposal.reason === 'professional_assigned') return words.cancelled.professional_assigned
      if (proposal.reason === 'plan_not_own') return words.cancelled.plan_not_own
      if (proposal.reason === 'consent_withdrawn') return words.cancelled.consent_withdrawn
      return SESSIONS_CHANGED.includes(proposal.reason)
        ? words.cancelled.sessions
        : words.cancelled.other
  }
}

export interface ProposalView {
  /** Why, painted; the words for one that was emptied. */
  readonly title: string
  readonly changes: readonly ChangeLine[]
  readonly sessions: readonly SessionLine[]
  /** «Me apoyo en estas 3 sesiones», with none of them left to show, nothing. */
  readonly evidence: string | undefined
  /** That nothing changes until she applies it, and when it expires; only while it waits. */
  readonly waits: string | undefined
  readonly status: string
  readonly outcome: OutcomeView | undefined
}

export function proposalView(proposal: AssistantProposal, reader: Reader): ProposalView {
  const card = cardReader(proposal.changes, reader)
  const words = card.text.assistant.proposal
  const movement = movementName(proposal.movement, card.text)
  const sessions = sessionLines(proposal.sessions, card)
  return {
    title:
      proposal.message === null
        ? words.emptied
        : paintText(proposal.message, { figures: proposal.figures, movement }, card),
    changes: changeLines(proposal.changes, movement, card),
    sessions,
    evidence: sessions.length === 0 ? undefined : words.evidence(sessions.length),
    waits:
      proposal.status === 'pending'
        ? words.waits(shortDay(proposal.expires_at, card.text))
        : undefined,
    status: proposalStatus(proposal, card.text),
    outcome: proposal.outcome === null ? undefined : outcomeView(proposal.outcome, card),
  }
}

// ———————————————————————————————————————— how it went

export interface OutcomeView {
  readonly result: ChangeOutcome['result']
  readonly badge: string
  readonly sentence: string
}

/** Three weeks later: the result as a word and both best sets, or why there is none. */
export function outcomeView(outcome: ChangeOutcome, reader: Reader): OutcomeView {
  const words = reader.text.assistant.outcome
  const before = outcome.before === null ? undefined : bestSet(outcome.before, reader)
  const after = outcome.after === null ? undefined : bestSet(outcome.after, reader)
  const sentence =
    before === undefined || after === undefined
      ? words.unknown
      : before === after
        ? words.same(after)
        : words.sets(before, after)
  return { result: outcome.result, badge: words.results[outcome.result], sentence }
}

// ———————————————————————————————————————— adjusting before applying

export type AdjustValues = Partial<Record<ChangeKind, number | undefined>>
export type AdjustProblem = 'empty' | 'not-whole' | 'out-of-range'

/** The fields open on what was proposed. */
export function startingValues(changes: readonly ProposalChange[]): AdjustValues {
  return Object.fromEntries(changes.map((change) => [change.kind, change.to]))
}

/** What stops a value from being sent; the exercise's own limits are the server's to say. */
export function adjustProblem(kind: ChangeKind, value: number | undefined): AdjustProblem | null {
  if (value === undefined || Number.isNaN(value)) return 'empty'
  if (kind !== 'target_load' && !Number.isInteger(value)) return 'not-whole'
  return value > 0 ? null : 'out-of-range'
}

/**
 * The values she applies with, naming only the ones she moved: a change she does not name
 * enters as proposed. `null` while a field cannot be sent.
 */
export function adjustedChanges(
  changes: readonly ProposalChange[],
  values: AdjustValues,
): ConfirmedChange[] | null {
  const named: ConfirmedChange[] = []
  for (const change of changes) {
    const value = values[change.kind]
    if (value === undefined || adjustProblem(change.kind, value) !== null) return null
    if (value !== change.to) named.push({ kind: change.kind, value })
  }
  return named
}

/** A refused decision in words, and whether the list has to be read again to say how it stands. */
export function decisionFailure(
  cause: unknown,
  text: Dictionary,
): { readonly message: string; readonly reread: boolean } {
  const words = text.assistant.proposal.failures
  const failure = cause instanceof ApiError ? cause.failure : undefined
  if (failure === 'unpublished-changes') return { message: words.unpublished, reread: false }
  if (failure === 'conflict') return { message: words.ended, reread: true }
  if (failure === 'not-found') return { message: words.gone, reread: true }
  if (failure === 'validation-failed') return { message: words.values, reread: false }
  return { message: words.other, reread: false }
}

// ———————————————————————————————————————— what her professional confirmed

export type ProfessionalChangeView =
  | {
      readonly kind: 'prescription'
      readonly id: string
      /** The explanation written for her; when he adjusted the values, that he did. */
      readonly title: string
      readonly changes: readonly ChangeLine[]
      readonly confirmed: string
      readonly outcome: OutcomeView | undefined
    }
  | {
      readonly kind: 'observation'
      readonly id: string
      readonly label: string
      readonly content: string
      readonly day: string
    }

export function professionalChangeView(
  change: ProfessionalChange,
  reader: Reader,
): ProfessionalChangeView {
  const words = reader.text.assistant.change
  if (change.observation !== null) {
    return {
      kind: 'observation',
      id: change.id,
      label: words.observation,
      content: change.observation.content,
      day: shortDay(change.observation.written_at, reader.text),
    }
  }
  const card = cardReader(change.changes, reader)
  const movement = movementName(change.movement, card.text)
  return {
    kind: 'prescription',
    id: change.id,
    title:
      change.explanation === null
        ? words.adjusted
        : paintText(
            change.explanation.message,
            { figures: change.explanation.figures, movement },
            card,
          ),
    changes: changeLines(change.changes, movement, card),
    confirmed: words.confirmed(shortDay(change.confirmed_at, card.text)),
    outcome: change.outcome === null ? undefined : outcomeView(change.outcome, card),
  }
}

/** Three weeks until its outcome is measured, and one more to read it. */
export const RECENT_CHANGE_MS = 28 * 86_400_000

/** The newest change of one of her plans while it is recent; `changes` come newest first. */
export function recentChange(
  changes: readonly ProfessionalChange[],
  assignmentIds: readonly string[],
  now: Date,
): ProfessionalChange | undefined {
  return changes.find(
    (change) =>
      change.assignment_id !== null &&
      assignmentIds.includes(change.assignment_id) &&
      now.getTime() - Date.parse(change.confirmed_at) <= RECENT_CHANGE_MS,
  )
}
