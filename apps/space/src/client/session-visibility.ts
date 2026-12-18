/**
 * Which of her gyms see one session, and what she still hides (HU-SP-032..034, TECH-399).
 *
 * A gym she accepted reads her training history, and until now she could not keep one
 * session out of it: the routes existed and no screen called them. Hiding is per gym —
 * one session can be kept from one gym and not another — and it is undone the same way.
 *
 * **A gym she left still counts.** An ended relationship keeps a frozen history, and a
 * session hidden from it then or later stays out of it, so the question is still hers
 * to answer. It comes after the gyms she trains with.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

export type VisibilityDenial = AllfitV1Schemas['SessionVisibilityDenial']

type Gym = Pick<
  AllfitV1Schemas['SpaceRelationship'],
  'relationship_id' | 'organization_name' | 'status'
>

export interface GymSeeing {
  readonly relationshipId: string
  readonly name: string
  /** Whether this gym reads this session now. */
  readonly sees: boolean
  readonly ended: boolean
}

export function gymsSeeing(
  gyms: readonly Gym[],
  denials: readonly VisibilityDenial[],
  executionId: string,
): GymSeeing[] {
  const hiddenFrom = new Set(
    denials
      .filter((one) => one.status === 'active' && one.executed_session_id === executionId)
      .map((one) => one.relationship_id),
  )
  return gyms
    .map((one) => ({
      relationshipId: one.relationship_id,
      name: one.organization_name,
      sees: !hiddenFrom.has(one.relationship_id),
      ended: one.status !== 'active',
    }))
    .sort((a, b) => Number(a.ended) - Number(b.ended) || a.name.localeCompare(b.name))
}

/**
 * What is hidden now, newest first: a session shown again is no longer hidden. `sort` on
 * the filtered copy, not `toSorted`: Hermes on the phone does not have it, and Bun does.
 */
export function stillHidden(denials: readonly VisibilityDenial[]): VisibilityDenial[] {
  return denials
    .filter((one) => one.status === 'active')
    .sort((a, b) => b.denied_at.localeCompare(a.denied_at))
}
