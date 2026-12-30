/**
 * What Inicio holds once the session left open is discarded (TECH-460).
 *
 * The server's yes is the whole answer. Reading the day and the week again to learn it made
 * a finished discard depend on two more requests, and one of them always refuses somebody
 * without a programme. So the session is taken out of what the screen already has, and the
 * reads that follow only bring it up to date.
 */

import type { Today } from './execution'
import type { WeekPlan } from './programs'

export function todayWithout(today: Today, executionId: string): Today {
  return {
    ...today,
    open_session:
      today.open_session?.executed_session_id === executionId ? null : today.open_session,
    open_free_session_id:
      today.open_free_session_id === executionId ? null : today.open_free_session_id,
  }
}

/** The day it belonged to is pending again, so its card offers to start. */
export function weekWithout(plan: WeekPlan, executionId: string): WeekPlan {
  return {
    ...plan,
    sessions: plan.sessions.map((session) =>
      session.open_execution_id === executionId ? { ...session, open_execution_id: null } : session,
    ),
  }
}
