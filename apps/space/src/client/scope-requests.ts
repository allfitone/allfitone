/**
 * What a gym asks her for after the relationship began, and her answer to it:
 * `HU-SP-134`. The pure half, so the test runner can load it; the transport
 * lives in `gym-affiliation-transport.ts`.
 *
 * The rules are the database's. A request waits seven days, a no closes that
 * category for thirty, and a yes to a higher level raises the permission she
 * already gave. This file only shapes what she reads and what she sends.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import { ApiError } from './api-error'
import type { Decision } from './gym-affiliation'

export type ScopeRequest = AllfitV1Schemas['SpaceScopeRequest']
export type ScopeRequestOption = AllfitV1Schemas['SpaceScopeRequestOption']
export type ScopeRequestDecisionBody = AllfitV1Schemas['SpaceScopeRequestDecisionCreate']

/** Her answers so far, by category. A category missing here is a no. */
export type ScopeRequestAnswers = Readonly<Record<string, Decision>>

/** She already shares it to read, and what is asked is the higher level. */
export function raisesLevel(option: ScopeRequestOption): boolean {
  return option.shared_access_level === 'read' && option.offered_access_level === 'contribute'
}

/**
 * Every category answered, the untouched ones as a no: not answering one is
 * never a yes, and the server reads a missing key the same way.
 */
export function decisionBody(
  request: ScopeRequest,
  answers: ScopeRequestAnswers,
): ScopeRequestDecisionBody {
  return {
    scope_decisions: Object.fromEntries(
      request.options.map((option) => [
        option.scope_code,
        answers[option.scope_code] === 'accepted' ? 'accepted' : 'rejected',
      ]),
    ),
  }
}

export function acceptedCount(request: ScopeRequest, answers: ScopeRequestAnswers): number {
  return request.options.filter((option) => answers[option.scope_code] === 'accepted').length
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
