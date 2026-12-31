'use client'

import { usePathname } from 'next/navigation'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Card, CardContent } from '@allfitone/react/components/card'
import { Spinner } from '@allfitone/react/components/spinner'

import { LoadingCard, LoadingStage } from './studio-frame'
import { useAnnouncedWait } from '@/lib/announced-wait'
import { readPendingInvitationToken } from '@/lib/invitation-token'
import { DEFAULT_LOCALE, isLocale, isPublicEntryPath, type Locale } from '@/lib/locale'
import {
  announceStudioLogout,
  readStudioSessionActivity,
  STUDIO_IDLE_TIMEOUT_MS,
  studioSessionEvents,
  writeStudioSessionActivity,
  type StudioSessionActivity,
} from '@/lib/session-activity'
import {
  forgetStudioClose,
  pathOf,
  readStudioClose,
  rememberStudioClose,
  returnAfterClose,
  sessionEndNotice,
  signInAfterEnd,
} from '@/lib/session-close'
import { StudioApiError, studioApi } from '@/lib/studio-api'

type EndedSession = Extract<StudioSessionActivity, { status: 'ended' }>

/**
 * `ending` and `closing` are the same fact seen from two places. `ending` belongs to
 * the tab where somebody just pressed the logout button: that person knows what they
 * asked for, so the workspace stays in place, inert and illegible, until the redirect
 * lands. `closing` belongs to every other surface — a second tab, an idle timeout, a
 * close left halfway — where the workspace goes and the sign-in screen says why.
 *
 * `unfinished` is a close the API could not confirm. It is only ever shown on a
 * public page, as a notice: the workspace is never mounted over it.
 */
type GuardState =
  // `silent` marks the checks that run on the way out of a session. "Preparando tu
  // espacio…" under the full Studio chrome is the wrong promise there: a bare canvas
  // says nothing rather than saying the opposite of what is about to happen.
  | { kind: 'checking'; silent: boolean }
  | { kind: 'ready' }
  | { kind: 'ending' }
  | { kind: 'closing'; retrying: boolean }
  | { kind: 'unfinished' }

const CLOSING_RECOVERY_DELAY_MS = 10_000
/** Waits between checks while the workspace is covered: a laptop waking up finds its network late. */
const CLOSE_RETRY_DELAYS_MS = [1_000, 2_000]

interface SessionClose {
  state: 'settled' | 'unfinished' | 'retrying'
  retry: () => void
}

const SessionCloseContext = createContext<SessionClose>({
  state: 'settled',
  retry: () => undefined,
})

/** Whether the previous session is still waiting to be closed, and how to try again. */
export function useSessionClose(): SessionClose {
  return useContext(SessionCloseContext)
}

export function SessionGuard({ children }: { children: ReactNode }) {
  const [guard, setGuard] = useState<GuardState>({ kind: 'checking', silent: false })
  // A public page protects nothing, so it paints from the server and stays readable
  // whatever the guard is doing.
  const publicEntry = isPublicEntryPath(usePathname())
  const activityRef = useRef<StudioSessionActivity | undefined>(undefined)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const closingRecoveryRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const closeFormRef = useRef<HTMLFormElement>(null)
  const closeReasonRef = useRef<HTMLInputElement>(null)
  const retryCloseRef = useRef<() => void>(() => undefined)

  useLayoutEffect(() => {
    delete document.documentElement.dataset.sessionLocked
  }, [guard])

  useEffect(() => {
    let disposed = false
    let closeSequence = 0
    let closing = false
    let endedElsewhere = false
    let logoutNavigationInFlight = false

    function commit(next: GuardState) {
      if (!disposed) setGuard(next)
    }

    function coverImmediately() {
      document.documentElement.dataset.sessionLocked = 'true'
    }

    function clearTimer() {
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
      timeoutRef.current = undefined
    }

    function clearClosingRecovery() {
      if (closingRecoveryRef.current) clearTimeout(closingRecoveryRef.current)
      closingRecoveryRef.current = undefined
    }

    /** Stops whatever close this tab was carrying: its answer no longer decides anything. */
    function abandonClose() {
      closeSequence += 1
      closing = false
      clearClosingRecovery()
    }

    function scheduleClosingRecovery() {
      clearClosingRecovery()
      closingRecoveryRef.current = setTimeout(() => void finishClose(), CLOSING_RECOVERY_DELAY_MS)
    }

    function cover(retrying = false) {
      closing = true
      clearTimer()
      if (!isPublicEntryPath(window.location.pathname)) coverImmediately()
      commit({ kind: 'closing', retrying })
    }

    /** Another tab is closing the session. This one only steps in if that never lands. */
    function closeInProgress() {
      cover()
      scheduleClosingRecovery()
    }

    function endHere() {
      clearTimer()
      commit({ kind: 'ending' })
      // The workspace stays on screen here, so a redirect that never lands must not
      // leave it visible forever.
      scheduleClosingRecovery()
    }

    function leaveFor(address: string) {
      clearTimer()
      coverImmediately()
      commit({ kind: 'checking', silent: true })
      window.location.replace(address)
    }

    function publicEntryIsCurrent() {
      const { pathname } = window.location
      return isPublicEntryPath(pathname) || pathname === '/invitations'
    }

    /** The API holds no session for this browser. */
    function revealUnauthenticatedEntry() {
      clearTimer()
      abandonClose()
      forgetStudioClose()
      const ended = readStudioSessionActivity()
      activityRef.current = ended
      if (publicEntryIsCurrent()) {
        commit({ kind: 'ready' })
        return
      }
      const notice =
        ended?.status === 'ended' ? sessionEndNotice(ended.reason, endedElsewhere) : undefined
      // `/` lets the proxy pick the landing's language.
      leaveFor(notice ? signInAfterEnd(pageLocale(), notice) : '/')
    }

    function expireForInactivity() {
      if (activityRef.current?.status !== 'active') return
      announceStudioLogout('inactivity')
    }

    function schedule(record: Extract<StudioSessionActivity, { status: 'active' }>): boolean {
      clearTimer()
      activityRef.current = record
      const remaining = record.lastActivityAt + STUDIO_IDLE_TIMEOUT_MS - Date.now()
      if (remaining <= 0) {
        expireForInactivity()
        return false
      }
      timeoutRef.current = setTimeout(expireForInactivity, remaining)
      return true
    }

    /**
     * Ends at the API a session this browser already ended, without asking anybody.
     *
     * It checks first, so a close that already happened costs no trip to the identity
     * provider and an unreachable API never throws the person onto an error page. The
     * close itself is submitted at once: waiting for a frame would hold it for as long
     * as the tab stays in the background, which is where an idle tab usually is.
     */
    async function finishClose(trigger: 'inactivity' | 'recovery' = 'recovery', retrying = false) {
      const turn = ++closeSequence
      clearClosingRecovery()
      cover(retrying)
      const waits = isPublicEntryPath(window.location.pathname) ? [] : CLOSE_RETRY_DELAYS_MS
      for (const wait of [0, ...waits]) {
        await networkAfter(wait)
        if (disposed || turn !== closeSequence) return
        try {
          await studioApi.session()
        } catch (caught) {
          if (disposed || turn !== closeSequence) return
          if (caught instanceof StudioApiError && caught.status === 401) {
            revealUnauthenticatedEntry()
            return
          }
          continue
        }
        if (disposed || turn !== closeSequence) return
        const ended = readStudioSessionActivity()
        // Somebody signed in meanwhile: the open session is theirs, not the one to close.
        if (ended?.status !== 'ended' || ended.confirmedAt !== undefined) {
          abandonClose()
          revalidateStoredActivity()
          return
        }
        // One try per ended session. A close that came back undone would only loop.
        if (!retrying && readStudioClose(ended.endedAt)) break
        submitClose(ended, trigger)
        return
      }
      leaveUnfinished()
    }

    function submitClose(ended: EndedSession, trigger: 'inactivity' | 'recovery') {
      rememberStudioClose({
        endedAt: ended.endedAt,
        to: returnAfterClose({
          pathname: window.location.pathname,
          locale: pageLocale(),
          notice: sessionEndNotice(ended.reason, endedElsewhere),
          invitationPending: readPendingInvitationToken() !== undefined,
        }),
      })
      logoutNavigationInFlight = true
      if (closeReasonRef.current) closeReasonRef.current.value = trigger
      closeFormRef.current?.requestSubmit()
      scheduleClosingRecovery()
    }

    /** Fail closed: the record stays ended, so no page mounts the workspace over it. */
    function leaveUnfinished() {
      abandonClose()
      logoutNavigationInFlight = false
      if (isPublicEntryPath(window.location.pathname)) {
        commit({ kind: 'unfinished' })
        return
      }
      leaveFor(signInAfterEnd(pageLocale()))
    }

    function revalidateStoredActivity() {
      const stored = readStudioSessionActivity()
      activityRef.current = stored
      if (stored?.status === 'ended') {
        if (stored.confirmedAt !== undefined) revealUnauthenticatedEntry()
        else void finishClose()
        return
      }
      if (stored?.status === 'active') {
        if (schedule(stored)) commit({ kind: 'ready' })
        return
      }
      commit({ kind: 'ready' })
    }

    /** A close always comes back to `/`; this takes the person on to where it was going. */
    function resumeClose(): boolean {
      const stored = readStudioSessionActivity()
      if (stored?.status !== 'ended') return false
      const sent = readStudioClose(stored.endedAt)
      const { pathname, search } = window.location
      // The landing explains a close only this browser could confirm, so that one stays.
      const partial = new URLSearchParams(search).get('logout') === 'partial'
      if (!sent || partial || pathOf(sent.to) === pathname) return false
      leaveFor(sent.to)
      return true
    }

    function activateFromAuthentication() {
      // The workspace stays mounted through a manual logout, so its in-flight requests
      // keep answering. Neither a 200 nor a 401 may move the guard while the logout
      // navigation is running: only the recovery verification below decides.
      if (logoutNavigationInFlight || closing) return
      const stored = readStudioSessionActivity()
      if (stored?.status === 'ended') {
        activityRef.current = stored
        if (stored.confirmedAt !== undefined) revealUnauthenticatedEntry()
        else void finishClose()
        return
      }
      const active =
        stored?.status === 'active'
          ? stored
          : { version: 1 as const, status: 'active' as const, lastActivityAt: Date.now() }
      if (!stored) writeStudioSessionActivity(active)
      if (schedule(active)) commit({ kind: 'ready' })
    }

    function confirmUnauthenticated() {
      // Replacing the location because a background request happened to see 401 would
      // cancel the logout navigation mid-flight and leave the provider session alive.
      if (logoutNavigationInFlight) return
      revealUnauthenticatedEntry()
    }

    function recordActivity() {
      if (activityRef.current?.status !== 'active') return
      const active = { version: 1 as const, status: 'active' as const, lastActivityAt: Date.now() }
      writeStudioSessionActivity(active)
      schedule(active)
    }

    function syncStorage(event: StorageEvent) {
      if (event.key !== studioSessionEvents.storageKey) return
      const stored = readStudioSessionActivity()
      activityRef.current = stored
      if (stored?.status === 'ended') {
        // This tab is already closing it: the other one's word changes nothing.
        if (logoutNavigationInFlight || (closing && stored.confirmedAt === undefined)) return
        endedElsewhere = true
        if (stored.confirmedAt !== undefined) revealUnauthenticatedEntry()
        else closeInProgress()
      } else if (stored?.status === 'active') {
        abandonClose()
        endedElsewhere = false
        if (schedule(stored)) commit({ kind: 'ready' })
      }
    }

    function closeFromLocalLogout() {
      const stored = readStudioSessionActivity()
      activityRef.current = stored
      if (stored?.status === 'ended' && stored.reason === 'manual') {
        logoutNavigationInFlight = true
        endHere()
        return
      }
      void finishClose('inactivity')
    }

    function handleVisibility() {
      // Looking at the tab again must not cancel the close that is already leaving.
      if (logoutNavigationInFlight) return
      if (document.visibilityState === 'visible') revalidateStoredActivity()
    }

    /**
     * `pageshow` fires on an ordinary load as well as on a restore from the
     * back/forward cache, and the ordinary load is already covered by the call
     * below. Verifying both ways cost two audited session reads on every
     * document that carried an ended session — the production build made both,
     * while the development server happened to attach this listener after the
     * event had passed and made one, which is why only production paid it.
     */
    function revalidateOnRestore(event: PageTransitionEvent) {
      if (!event.persisted) return
      logoutNavigationInFlight = false
      revalidateStoredActivity()
    }

    retryCloseRef.current = () => void finishClose('recovery', true)
    window.addEventListener(studioSessionEvents.authenticated, activateFromAuthentication)
    window.addEventListener(studioSessionEvents.unauthenticated, confirmUnauthenticated)
    window.addEventListener(studioSessionEvents.logout, closeFromLocalLogout)
    window.addEventListener('storage', syncStorage)
    window.addEventListener('pointerdown', recordActivity)
    window.addEventListener('keydown', recordActivity)
    window.addEventListener('touchstart', recordActivity, { passive: true })
    window.addEventListener('pageshow', revalidateOnRestore)
    document.addEventListener('visibilitychange', handleVisibility)
    if (!resumeClose()) revalidateStoredActivity()

    return () => {
      disposed = true
      closeSequence += 1
      clearTimer()
      clearClosingRecovery()
      retryCloseRef.current = () => undefined
      window.removeEventListener(studioSessionEvents.authenticated, activateFromAuthentication)
      window.removeEventListener(studioSessionEvents.unauthenticated, confirmUnauthenticated)
      window.removeEventListener(studioSessionEvents.logout, closeFromLocalLogout)
      window.removeEventListener('storage', syncStorage)
      window.removeEventListener('pointerdown', recordActivity)
      window.removeEventListener('keydown', recordActivity)
      window.removeEventListener('touchstart', recordActivity)
      window.removeEventListener('pageshow', revalidateOnRestore)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  const retry = useCallback(() => retryCloseRef.current(), [])
  const closeState =
    guard.kind === 'unfinished'
      ? 'unfinished'
      : guard.kind === 'closing' && guard.retrying
        ? 'retrying'
        : 'settled'
  const sessionClose = useMemo(() => ({ state: closeState, retry }) as const, [closeState, retry])

  // `silent` already covers the checks whose message would be wrong. This covers
  // the ones whose message arrives and leaves before it can be read: a reload
  // that finds a confirmed answer in storage resolves inside the first frame,
  // and announcing that wait paints a card nobody has time to see.
  const announceCheck = useAnnouncedWait(guard.kind === 'checking' && !guard.silent && !publicEntry)
  const checkingIsVisible = guard.kind === 'checking' && !guard.silent && announceCheck
  const announceClose = useAnnouncedWait(guard.kind === 'closing' && !publicEntry)
  const contentIsVisible = publicEntry || guard.kind === 'ready' || guard.kind === 'ending'

  return (
    <>
      {/* Every visible state must resolve to the same element in the same slot. A
          different branch would remount the whole workspace, restarting every request
          it makes at the exact moment the session is being torn down. */}
      {contentIsVisible ? (
        <div
          data-session-content
          data-session-ending={guard.kind === 'ending' ? '' : undefined}
          inert={guard.kind === 'ending'}
        >
          <SessionCloseContext value={sessionClose}>{children}</SessionCloseContext>
        </div>
      ) : guard.kind === 'closing' ? (
        <div data-session-closing>
          {announceClose ? <LoadingCard label="Cerrando tu sesión…" /> : null}
        </div>
      ) : (
        <div data-session-checking data-session-blank={checkingIsVisible ? undefined : ''}>
          {checkingIsVisible ? <LoadingStage /> : null}
        </div>
      )}
      {guard.kind === 'ending' ? (
        <div data-session-ending-overlay>
          <Card data-session-ending-status>
            <CardContent data-session-ending-body role="status" aria-live="polite">
              <Spinner role={undefined} aria-hidden="true" />
              <p>Cerrando tu sesión…</p>
            </CardContent>
          </Card>
        </div>
      ) : null}
      <form
        ref={closeFormRef}
        action={`${studioApi.apiUrl}/studio/v1/auth/logout`}
        method="post"
        hidden
      >
        <input ref={closeReasonRef} type="hidden" name="reason" defaultValue="recovery" />
      </form>
    </>
  )
}

function pageLocale(): Locale {
  const { lang } = document.documentElement
  return isLocale(lang) ? lang : DEFAULT_LOCALE
}

/** Resolves after the wait, and not before the browser has a network to use. */
async function networkAfter(delayMs: number): Promise<void> {
  if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs))
  if (navigator.onLine) return
  await new Promise((resolve) => window.addEventListener('online', resolve, { once: true }))
}
