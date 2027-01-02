/**
 * Taking a programme while another of her own is running (TECH-428).
 *
 * The plan used to answer first: on Gratis the second programme was refused and the
 * sheet that opened sold Pro, to somebody who wanted to change and not to follow two.
 * These rules let the screen ask beforehand, and the database still decides.
 *
 * **Only a programme of her own can leave.** A gym's is not hers to end, and never counts
 * against the plan. One that is over is not in the way either: nothing of it is left.
 *
 * **The first of her order is the one that leaves**, because it is the one her week is
 * read from. With several running, the rest stay where they were.
 */

import { limitOf, opens } from './plan'
import type { ProFeature } from './pro'
import type { MyProgram } from './programs'

/** The programme that enters, as the question draws it. */
export interface EnteringProgramme {
  readonly title: string
  /** «8 semanas · 4 días por semana». */
  readonly caption: string
  readonly coverUrl: string | null
}

const LIMIT = 'active_personal_programs'

const runningOf = (mine: readonly MyProgram[]): readonly MyProgram[] =>
  mine.filter((one) => one.managed_by === null && !one.finished)

/** The programme a new one would take the place of; undefined when nothing is in the way. */
export function programmeInTheWay(mine: readonly MyProgram[]): MyProgram | undefined {
  return runningOf(mine)[0]
}

/** Whether her plan leaves room for one more beside the ones she follows. */
export function canFollowBoth(
  mine: readonly MyProgram[],
  features: readonly ProFeature[],
): boolean {
  if (!opens(features, LIMIT)) return false
  const limit = limitOf(features, LIMIT)
  return limit === null || runningOf(mine).length < limit
}

/** The refusal that means «you already follow one», which a change answers better than Pro. */
export const isProgrammeLimit = (feature: string | undefined): boolean => feature === LIMIT
