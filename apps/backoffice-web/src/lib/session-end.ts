import type {
  ActiveBackofficeSession,
  BackofficeSessionEndReason,
  EndedBackofficeSession,
} from './session-activity'

/**
 * What the sign-in says when nobody asked for it, and how a close is finished.
 *
 * The tab keeps the notice across the reload that takes it to the access screen.
 * It is per tab on purpose: the shared record is dropped by the first tab that
 * arrives, and only the tab that did not press «Cerrar sesión» needs telling.
 */
const NOTICE_KEY = 'allfit-backoffice-session-end:v1'

/** How long the tab that ended the session keeps the first turn at closing it. */
const CLOSE_GRACE_MS = 2_000
const CLOSE_RETRIES_MS = [1_000, 2_000]

export type SessionEndNotice = 'inactivity' | 'elsewhere' | 'expired'

/** A close somebody pressed is only news in the tabs where they did not press it. */
export function sessionEndNotice(
  reason: BackofficeSessionEndReason,
  endedElsewhere: boolean,
): SessionEndNotice | undefined {
  if (reason === 'inactivity') return 'inactivity'
  if (reason === 'unknown') return 'expired'
  return endedElsewhere ? 'elsewhere' : undefined
}

/** The twelve-hour limit, or a session withdrawn before its deadline, is not inactivity. */
export function endedByInactivity(session: ActiveBackofficeSession, at = Date.now()): boolean {
  return (
    session.inactivityExpiresAt <= at && session.inactivityExpiresAt < session.absoluteExpiresAt
  )
}

/** The waits before each attempt, so tabs that end together do not all send the same close. */
export function closeAttemptDelays(ended: EndedBackofficeSession, now = Date.now()): number[] {
  const elapsed = Math.max(0, now - ended.endedAt)
  return [Math.max(0, CLOSE_GRACE_MS - elapsed), ...CLOSE_RETRIES_MS]
}

export function rememberSessionEnd(notice: SessionEndNotice | undefined): void {
  try {
    if (notice) sessionStorage.setItem(NOTICE_KEY, notice)
    else sessionStorage.removeItem(NOTICE_KEY)
  } catch {
    // The sign-in opens without the reason, which it never needs to work.
  }
}

/** Read once: a later visit to the sign-in is an ordinary one. */
export function takeSessionEnd(): SessionEndNotice | undefined {
  try {
    const notice = parseSessionEndNotice(sessionStorage.getItem(NOTICE_KEY))
    sessionStorage.removeItem(NOTICE_KEY)
    return notice
  } catch {
    return undefined
  }
}

export function parseSessionEndNotice(raw: string | null): SessionEndNotice | undefined {
  return raw === 'inactivity' || raw === 'elsewhere' || raw === 'expired' ? raw : undefined
}
