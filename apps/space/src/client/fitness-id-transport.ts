/**
 * The native half of «Mi Fitness ID»: her training added up (`OP-EXE-033`) and the log of
 * who read her data (`OP-PRV-015`), behind the same refresh the other flows use.
 */

import type { AccessPage } from './access-log'
import type { TrainingSummary } from './fitness-id'
import { authorizedGet } from './index'
import { authenticated } from './session'

export function readTrainingSummary(timezone: string): Promise<TrainingSummary> {
  return authenticated((token) =>
    authorizedGet<TrainingSummary>(
      `/space/v1/fitness-id?timezone=${encodeURIComponent(timezone)}`,
      token,
    ),
  )
}

/** Several reads can be one visit, so a page holds more of them than a screen has lines. */
const ACCESS_PAGE = 50

export function readAccessPage(cursor: string | null = null): Promise<AccessPage> {
  const after = cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''
  return authenticated((token) =>
    authorizedGet<AccessPage>(
      `/space/v1/access-events?limit=${String(ACCESS_PAGE)}${after}`,
      token,
    ),
  )
}
