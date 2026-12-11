/**
 * The sessions Hoy has just started, kept until the week has caught up with them.
 *
 * After «Empezar», the week on screen can still be a read from before the start: back
 * on Hoy, the card said «Empezar» again and a second tap opened a second session of the
 * same routine (TECH-384). Until a week read asked after the start lands, the session
 * started here is a hint, and the server confirms it is still open before it is reused:
 * finished or discarded in the meantime, a new one starts as it should.
 */

import type { Execution } from './execution'

type ExecutionStatus = Execution['execution_status']

export interface StartedSessions {
  remember(plannedSessionId: string, executionId: string): void
  /** The session started here for this day, if the server still has it open. */
  open(
    plannedSessionId: string,
    statusOf: (executionId: string) => Promise<ExecutionStatus>,
  ): Promise<string | undefined>
  /** A week read asked at `askedAt` has landed; it knows every start before it. */
  settle(askedAt: number): void
}

const CLOSED: readonly ExecutionStatus[] = ['completed', 'abandoned']

export function createStartedSessions(now: () => number = Date.now): StartedSessions {
  const started = new Map<string, { executionId: string; at: number }>()
  return {
    remember: (plannedSessionId, executionId) => {
      started.set(plannedSessionId, { executionId, at: now() })
    },
    open: async (plannedSessionId, statusOf) => {
      const start = started.get(plannedSessionId)
      if (!start) return undefined
      // Unread, it is still the likelier answer than a second session.
      const status = await statusOf(start.executionId).catch(() => undefined)
      if (status && CLOSED.includes(status)) {
        started.delete(plannedSessionId)
        return undefined
      }
      return start.executionId
    },
    settle: (askedAt) => {
      for (const [plannedSessionId, start] of started) {
        if (start.at <= askedAt) started.delete(plannedSessionId)
      }
    },
  }
}
