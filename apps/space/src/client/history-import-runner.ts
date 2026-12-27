/**
 * The import under way, kept outside any screen (ADR-044 §5).
 *
 * Committing is a loop of short calls, each bringing in at most 25 sessions. It used to
 * live in the screen that started it, so its progress was lost on leaving, and a lost
 * connection ended it with a button to press. Here it belongs to the app: a screen
 * reads where it is, and leaving that screen changes nothing.
 *
 * **A lost connection is waited out, not reported as an end.** A part that fails for
 * the network is tried again after a growing pause, at once when the app comes back to
 * the front, and at once when the person asks. Trying again is safe by construction: a
 * part that did enter is not in the staging area any more, so it cannot enter twice.
 *
 * **Anything else stops it.** A refusal is not going to change by asking again, and a
 * call that leaves as much pending as the one before would never end.
 *
 * Pure: the wire, the clock and what counts as a network failure are given, so the
 * whole of it runs under `bun test`.
 */

import type { HistoryImport } from './history-import'

/**
 * `waiting`: a part failed for the network and will be tried again.
 * `stopped`: it will not go on by itself; the person can ask again.
 */
export type RunPhase = 'running' | 'waiting' | 'stopped' | 'done'

export interface ImportRun {
  readonly importId: string
  readonly phase: RunPhase
  /** The last answer, or what the screen knew when it started. */
  readonly document: HistoryImport | undefined
}

export interface RunnerDeps {
  /** One part: at most 25 sessions. */
  readonly commit: (importId: string, timezone: string) => Promise<HistoryImport>
  /** Whether a failure is the network's, and so worth trying again. */
  readonly retryable: (error: unknown) => boolean
  /** Runs `then` after `ms`, and answers how to call it off. */
  readonly timer?: (then: () => void, ms: number) => () => void
  /** Told each time a run ends or is forgotten, to drop what was kept about it. */
  readonly onSettled?: (importId: string) => void
}

export interface ImportRunner {
  current(): ImportRun | undefined
  subscribe(listener: () => void): () => void
  /** Starts, or wakes the run already going for this import. */
  start(importId: string, timezone: string, document?: HistoryImport): void
  /** Tries now instead of waiting out the pause. */
  hurry(): void
  /** Forgets the run: the import was undone, or the person signed out. */
  forget(): void
}

const FIRST_PAUSE_MS = 2000
const LONGEST_PAUSE_MS = 30_000

/** 2 s, 4 s, 8 s… up to half a minute between tries. */
export function pauseBefore(attempt: number): number {
  return Math.min(LONGEST_PAUSE_MS, FIRST_PAUSE_MS * 2 ** Math.max(0, attempt - 1))
}

const systemTimer = (then: () => void, ms: number): (() => void) => {
  const handle = setTimeout(then, ms)
  return () => clearTimeout(handle)
}

export function createImportRunner(deps: RunnerDeps): ImportRunner {
  const timer = deps.timer ?? systemTimer
  const listeners = new Set<() => void>()
  let run: ImportRun | undefined
  // Each start or forget takes a new number; a loop that finds another one is over.
  let generation = 0
  let wake: (() => void) | undefined

  const show = (next: ImportRun | undefined) => {
    run = next
    for (const listener of listeners) listener()
  }

  const pause = (ms: number) =>
    new Promise<void>((resolve) => {
      const cancel = timer(() => {
        wake = undefined
        resolve()
      }, ms)
      wake = () => {
        cancel()
        wake = undefined
        resolve()
      }
    })

  const loop = async (importId: string, timezone: string, mine: number) => {
    let attempt = 0
    let pending: number | null = null
    while (generation === mine) {
      try {
        const document = await deps.commit(importId, timezone)
        if (generation !== mine) return
        attempt = 0
        const left = document.pending_count ?? 0
        const stuck = pending !== null && left >= pending
        if (document.status !== 'committing' || stuck) {
          show({ importId, phase: stuck ? 'stopped' : 'done', document })
          deps.onSettled?.(importId)
          return
        }
        pending = left
        show({ importId, phase: 'running', document })
      } catch (error) {
        if (generation !== mine) return
        if (!deps.retryable(error)) {
          show({ importId, phase: 'stopped', document: run?.document })
          return
        }
        show({ importId, phase: 'waiting', document: run?.document })
        attempt += 1
        await pause(pauseBefore(attempt))
        if (generation !== mine) return
        show({ importId, phase: 'running', document: run?.document })
      }
    }
  }

  return {
    current: () => run,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    start(importId, timezone, document) {
      if (run?.importId === importId && (run.phase === 'running' || run.phase === 'waiting')) {
        wake?.()
        return
      }
      generation += 1
      wake?.()
      const known = run?.importId === importId ? run.document : undefined
      show({ importId, phase: 'running', document: document ?? known })
      void loop(importId, timezone, generation)
    },
    hurry() {
      wake?.()
    },
    forget() {
      const forgotten = run?.importId
      generation += 1
      wake?.()
      show(undefined)
      if (forgotten !== undefined) deps.onSettled?.(forgotten)
    },
  }
}
