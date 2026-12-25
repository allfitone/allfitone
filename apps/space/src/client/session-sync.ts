/**
 * Keeps a session in progress on the phone and on the server, so that no ticked set is
 * lost (TECH-400).
 *
 * Every change is kept on the phone before anything else, and the server gets the newest
 * copy, one save at a time, each under the revision the one before it answered. A save
 * that fails is tried again on its own, waiting longer each time. One refused for an old
 * revision — a save confirmed after the phone gave up on it — takes the server's revision
 * and sends this copy over it: the session is sent whole, and the phone holds the
 * person's latest. Only a refusal the server would repeat (the session closed elsewhere,
 * a shape it will not take) stops the retries, until the next change.
 *
 * The clock and the transport are dependencies, so the rules are tested without either.
 */
import { ApiError, type ApiFailure } from './api-error'

/** Changes that come close together leave as one save. */
export const SEND_DELAY_MS = 1_200
const FIRST_RETRY_MS = 1_000
const LONGEST_RETRY_MS = 30_000

/** Asking again cannot change these answers. */
const REFUSED_FOR_GOOD: ReadonlySet<ApiFailure> = new Set<ApiFailure>([
  'invalid-request',
  'validation-failed',
  'forbidden',
  'not-found',
])

export type SaveFailure = 'conflict' | 'refused' | 'transient'

/** `waiting` and `refused` are the two the person hears about. */
export type SyncStatus = 'saved' | 'saving' | 'waiting' | 'refused'

/** What the phone keeps; `pending` while the server has not confirmed `state`. */
export interface KeptSession<T> {
  readonly revision: number
  readonly state: T
  readonly pending: boolean
  /** While pending, what the server holds instead: signing out says what would be lost. */
  readonly confirmed?: T | undefined
}

export interface SessionSyncDependencies<T> {
  /** Saves `state` over `revision` and answers the revision it became. */
  send(revision: number, state: T): Promise<number>
  readRevision(): Promise<number>
  kindOf(error: unknown): SaveFailure
  keep(copy: KeptSession<T>): void
  /** Runs `run` after `ms` and answers how to cancel it. */
  later(ms: number, run: () => void): () => void
}

export interface SessionSync<T> {
  update(state: T): void
  /** Sends now; settles once the newest change is on the server, or rejects on a failed try. */
  flush(): Promise<void>
  /** Sends a change still waiting once, and then nothing more: no retry, no copy. */
  stop(): void
  status(): SyncStatus
  subscribe(listener: (status: SyncStatus) => void): () => void
}

export function retryDelay(failures: number): number {
  return Math.min(FIRST_RETRY_MS * 2 ** failures, LONGEST_RETRY_MS)
}

export function saveFailureOf(cause: unknown): SaveFailure {
  if (!(cause instanceof ApiError)) return 'transient'
  if (cause.failure === 'conflict') return 'conflict'
  return REFUSED_FOR_GOOD.has(cause.failure) ? 'refused' : 'transient'
}

interface Waiter {
  readonly version: number
  readonly resolve: () => void
  readonly reject: (cause: unknown) => void
}

export function createSessionSync<T>(
  dependencies: SessionSyncDependencies<T>,
  openedAt: number,
  /** The session as the server had it when it opened. */
  openedWith?: T,
): SessionSync<T> {
  let revision = openedAt
  let latest: { readonly version: number; readonly state: T } | undefined
  let confirmed = 0
  let held = openedWith
  let sending = false
  let stale = false
  let failures = 0
  let stopped = false
  let cancelTimer: (() => void) | undefined
  let current: SyncStatus = 'saved'
  let waiters: Waiter[] = []
  const listeners = new Set<(status: SyncStatus) => void>()

  const become = (next: SyncStatus) => {
    if (next === current) return
    current = next
    for (const listener of listeners) listener(next)
  }

  const cancel = () => {
    cancelTimer?.()
    cancelTimer = undefined
  }

  const sendIn = (ms: number) => {
    cancel()
    cancelTimer = dependencies.later(ms, () => {
      cancelTimer = undefined
      void send()
    })
  }

  const unsent = () => latest !== undefined && latest.version !== confirmed

  const keep = (state: T) => {
    const pending = unsent()
    dependencies.keep({ revision, state, pending, ...(pending ? { confirmed: held } : {}) })
  }

  const settleWaiters = (cause?: unknown) => {
    const due = cause === undefined ? waiters.filter((one) => one.version <= confirmed) : waiters
    waiters = waiters.filter((one) => !due.includes(one))
    for (const one of due) {
      if (cause === undefined) one.resolve()
      else one.reject(cause)
    }
  }

  const succeeded = (version: number, state: T) => {
    failures = 0
    confirmed = version
    held = state
    if (!stopped && latest) keep(latest.state)
    settleWaiters()
    // A change made while this one was out, whose wait has already run.
    if (unsent() && !cancelTimer) void send()
    else become(unsent() ? 'saving' : 'saved')
  }

  const failed = (cause: unknown) => {
    settleWaiters(cause)
    if (stopped) return
    const kind = dependencies.kindOf(cause)
    if (kind === 'refused') {
      become('refused')
      return
    }
    if (kind === 'conflict') stale = true
    // A conflict is the phone catching up, not something the person must hear about.
    become(kind === 'conflict' ? 'saving' : 'waiting')
    sendIn(retryDelay(failures))
    failures += 1
  }

  async function send(): Promise<void> {
    if (sending || !latest || !unsent()) return
    sending = true
    const { version, state } = latest
    try {
      if (stale) {
        revision = await dependencies.readRevision()
        stale = false
      }
      revision = await dependencies.send(revision, state)
      sending = false
      succeeded(version, state)
    } catch (cause) {
      sending = false
      failed(cause)
    }
  }

  return {
    update(state) {
      if (stopped) return
      latest = { version: (latest?.version ?? 0) + 1, state }
      keep(state)
      if (current === 'saved' || current === 'refused') become('saving')
      sendIn(SEND_DELAY_MS)
    },
    flush() {
      if (!latest || !unsent()) return Promise.resolve()
      const { version } = latest
      cancel()
      const done = new Promise<void>((resolve, reject) => {
        waiters.push({ version, resolve, reject })
      })
      void send()
      return done
    },
    stop() {
      if (stopped) return
      stopped = true
      cancel()
      listeners.clear()
      void send()
    },
    status: () => current,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
