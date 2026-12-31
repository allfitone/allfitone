import { isPublicEntryPath, signInPath, type Locale } from './locale'
import type { StudioSessionEndReason } from './session-activity'

/**
 * What a tab remembers while the close it sent to the API is out of its hands.
 *
 * The close is a navigation: it leaves for the API, passes by the identity
 * provider and always comes back to `/`. This note is how the tab knows, on
 * return, where the person was going, and that it already tried once. It is
 * tied to the ended session it closes, so a restored tab never reads an old one.
 */
const CLOSE_KEY = 'allfit-studio-close:v1'
const INVITATIONS_PATH = '/invitations'
const NOTICE_PARAM = 'ended'

export interface StudioClose {
  endedAt: number
  to: string
}

/** Why the sign-in screen appeared when nobody asked for it. */
export type SessionEndNotice = 'inactivity' | 'elsewhere'

export function signInAfterEnd(locale: Locale, notice?: SessionEndNotice): string {
  const query = notice ? `?${NOTICE_PARAM}=${notice}` : ''
  return `${signInPath(locale)}${query}`
}

export function readSessionEndNotice(params: {
  get(name: string): string | null
}): SessionEndNotice | undefined {
  const value = params.get(NOTICE_PARAM)
  return value === 'inactivity' || value === 'elsewhere' ? value : undefined
}

export function withoutSessionEndNotice(address: string): string {
  const url = new URL(address)
  url.searchParams.delete(NOTICE_PARAM)
  return url.toString()
}

/** `elsewhere` only holds for a close somebody pressed: any other end was nobody's doing. */
export function sessionEndNotice(
  reason: StudioSessionEndReason | undefined,
  endedElsewhere: boolean,
): SessionEndNotice | undefined {
  if (reason === 'inactivity') return 'inactivity'
  return reason === 'manual' && endedElsewhere ? 'elsewhere' : undefined
}

/**
 * Where a tab goes once its close comes back. A public page is where the person
 * chose to be, so they return to it; the workspace gives way to the sign-in screen.
 */
export function returnAfterClose({
  pathname,
  locale,
  notice,
  invitationPending,
}: {
  pathname: string
  locale: Locale
  notice?: SessionEndNotice | undefined
  invitationPending: boolean
}): string {
  if (invitationPending || pathname === INVITATIONS_PATH) return INVITATIONS_PATH
  if (isPublicEntryPath(pathname) && pathname !== signInPath(locale)) return pathname
  return signInAfterEnd(locale, notice)
}

export function rememberStudioClose(close: StudioClose): void {
  try {
    sessionStorage.setItem(CLOSE_KEY, JSON.stringify(close))
  } catch {
    // Without it the tab comes back to the landing, already closed.
  }
}

export function readStudioClose(endedAt: number): StudioClose | undefined {
  try {
    const close = parseStudioClose(sessionStorage.getItem(CLOSE_KEY))
    return close?.endedAt === endedAt ? close : undefined
  } catch {
    return undefined
  }
}

export function forgetStudioClose(): void {
  try {
    sessionStorage.removeItem(CLOSE_KEY)
  } catch {
    // Nothing was kept where nothing can be.
  }
}

/** Accepts only the addresses this module writes, so storage never picks a destination. */
export function parseStudioClose(raw: string | null): StudioClose | undefined {
  if (!raw) return undefined
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return undefined
    const { endedAt, to } = parsed as Record<string, unknown>
    if (typeof endedAt !== 'number' || !Number.isFinite(endedAt) || typeof to !== 'string') {
      return undefined
    }
    const pathname = pathOf(to)
    if (pathname !== INVITATIONS_PATH && !isPublicEntryPath(pathname)) return undefined
    return { endedAt, to }
  } catch {
    return undefined
  }
}

export function pathOf(address: string): string {
  return address.split('?', 1)[0] ?? address
}
