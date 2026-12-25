/**
 * What Hoy may say about a programme, including before `today` has answered.
 *
 * Not knowing yet is not having none. Drawn as «sin programa», the wait told somebody
 * halfway through a programme to choose one, beside a button that creates another
 * (TECH-378). While it is `unknown`, Hoy says it is loading and offers nothing.
 */

import type { Today } from './execution'

export type Programme = 'unknown' | 'none' | 'assigned'

export function programmeOf(today: Pick<Today, 'current_assignment'> | undefined): Programme {
  if (today === undefined) return 'unknown'
  return today.current_assignment === null ? 'none' : 'assigned'
}
