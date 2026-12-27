/**
 * What a gym asks her for after the relationship began, and her answer to it:
 * `HU-SP-134`. The pure half, so the test runner can load it; the transport
 * lives in `gym-affiliation-transport.ts`.
 *
 * The rules are the database's. A request lives seven days, a no closes that
 * category to the gym for thirty, and a yes to a higher level raises the
 * permission she already gave. Nothing arrives answered: she chooses a yes or a
 * no for each category. A no she gave may become a yes until the request lapses
 * (TECH-454). This file only shapes what she reads and what she sends.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import { ApiError } from './api-error'
import type { Decision } from './gym-affiliation'

export type ScopeRequest = AllfitV1Schemas['SpaceScopeRequest']
export type ScopeRequestOption = AllfitV1Schemas['SpaceScopeRequestOption']
export type ScopeRequestDecisionBody = AllfitV1Schemas['SpaceScopeRequestDecisionCreate']

/** Her choices on this screen, by category. A category missing here has none yet. */
export type ScopeRequestAnswers = Readonly<Record<string, Decision>>

/** She already shares it to read, and what is asked is the higher level. */
export function raisesLevel(option: ScopeRequestOption): boolean {
  return option.shared_access_level === 'read' && option.offered_access_level === 'contribute'
}

/** She answered it already: what is left is turning a no into a yes. */
export function isAnswered(request: ScopeRequest): boolean {
  return request.status === 'decided'
}

/** «Hoy» keeps what waits for her answer; what she may change stays in «Tus gimnasios». */
export function waitingRequests(list: readonly ScopeRequest[]): readonly ScopeRequest[] {
  return list.filter((request) => !isAnswered(request))
}

/** What she can still choose on: every category that waits, or the noes she gave. */
export function openOptions(request: ScopeRequest): readonly ScopeRequestOption[] {
  if (!isAnswered(request)) return request.options
  return request.options.filter((option) => option.decision === 'rejected')
}

/** What the control shows: her choice here, else the answer she gave, else nothing. */
export function shownAnswer(
  option: ScopeRequestOption,
  answers: ScopeRequestAnswers,
): Decision | undefined {
  return answers[option.scope_code] ?? option.decision ?? undefined
}

/**
 * What is sent: on a first answer every category she chose on, and afterwards
 * only the noes she now accepts. Untouched is never a no: nothing is sent for it.
 */
export function decisionBody(
  request: ScopeRequest,
  answers: ScopeRequestAnswers,
): ScopeRequestDecisionBody {
  const changing = isAnswered(request)
  return {
    scope_decisions: Object.fromEntries(
      openOptions(request).flatMap((option): [string, Decision][] => {
        const answer = answers[option.scope_code]
        if (answer === undefined || (changing && answer !== 'accepted')) return []
        return [[option.scope_code, answer]]
      }),
    ),
  }
}

/** There is an answer to send: every category chosen, or one no turned into a yes. */
export function canConfirm(request: ScopeRequest, answers: ScopeRequestAnswers): boolean {
  const sent = Object.keys(decisionBody(request, answers).scope_decisions).length
  return isAnswered(request) ? sent > 0 : sent === request.options.length
}

export function acceptedCount(request: ScopeRequest, answers: ScopeRequestAnswers): number {
  return request.options.filter((option) => shownAnswer(option, answers) === 'accepted').length
}

/**
 * The request is no longer hers to answer: it lapsed, she answered it from
 * another device, or the relationship ended. Not a failure to retry.
 */
export function requestIsGone(cause: unknown): boolean {
  return (
    cause instanceof ApiError && (cause.failure === 'conflict' || cause.failure === 'not-found')
  )
}
