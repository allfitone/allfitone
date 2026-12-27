/**
 * The assistant as a long-lived container (ECS), apart from the worker so that a fault here
 * never holds an email or a payment (ADR-057, decision 13).
 *
 * It looks at its inbox every thirty seconds and says how far it is let out and how late the
 * inbox runs and how the models do, which is what the alarms read. Let out, it measures the
 * people who consented:
 * at each look, those whose events went quiet, and every hour, those whose local day ended.
 * What it finds is kept as signals and the gate decides about each. What the gate allows is
 * written, one run at a time, and kept: nobody is told yet.
 *
 * Every hour, at any level, it asks for the census of the days that closed, which is sums
 * about nobody, measures how the changes confirmed three weeks ago went, and deletes what
 * outlived its term.
 *
 * It starts before its migration or its password may have arrived. That is a wait, not a
 * failure: the container stays healthy, says why it waits and looks again.
 */

import { createServer, type Server } from 'node:http'

import type { Inbox, Measure } from './inbox.js'
import { reasonOf } from './reason.js'
import type { Outcome } from './writer.js'

export const LOOK_EVERY_MS = 30_000
export const HOUR_MS = 3_600_000
/** So that a long line of people never keeps the next look, which the alarms wait for. */
export const PEOPLE_A_LOOK = 50
/** A run takes seconds: past this no other is taken up until the next look. */
export const WRITING_MS = 60_000

/** One line of JSON: the metric filters of `infra/production` read these fields. */
export type Entry =
  | { event: 'level'; level: string }
  | { event: 'inbox'; level: string; pending: number; late_seconds: number; dead_last_day: number }
  | {
      event: 'models'
      spent_percent: number
      by_rule_percent: number | null
      refused_percent: number | null
      retiring: number
    }
  | { event: 'models_failed'; code: string }
  | { event: 'waiting'; code: string }
  | { event: 'census'; days: number }
  | { event: 'census_failed'; code: string }
  | { event: 'outcomes'; measured: number }
  | { event: 'outcomes_failed'; code: string }
  | { event: 'purge'; rows: number }
  | { event: 'purge_failed'; code: string }
  | {
      event: 'written'
      runs: number
      proposals: number
      notices: number
      /** Of those, how many a rule wrote because no model did. */
      by_rule: number
      cancelled: number
      let_go: number
    }
  | { event: 'run_failed'; code: string }
  | {
      event: 'measured'
      after: 'events' | 'day'
      people: number
      opened: number
      closed: number
      proposals: number
      notices: number
      silenced: number
      failed: number
    }

export interface Service {
  server: Server
  stop(): Promise<void>
}

export function createLook(inbox: Pick<Inbox, 'read'>, log: (entry: Entry) => void) {
  let known: string | undefined
  return async (): Promise<string | undefined> => {
    try {
      const state = await inbox.read()
      if (state.level !== known) log({ event: 'level', level: state.level })
      known = state.level
      // Off, nothing is claimed: what may be left there is late for nobody.
      if (state.level === 'off') return known
      log({
        event: 'inbox',
        level: state.level,
        pending: state.pending,
        late_seconds: state.lateSeconds,
        dead_last_day: state.deadLastDay,
      })
    } catch (error) {
      known = undefined
      log({ event: 'waiting', code: reasonOf(error) })
    }
    return known
  }
}

/** Says how the models do. Without that figure the assistant goes on with its work. */
export function createWatch(inbox: Pick<Inbox, 'readModels'>, log: (entry: Entry) => void) {
  return async (): Promise<void> => {
    try {
      const health = await inbox.readModels()
      log({
        event: 'models',
        spent_percent: health.spentPercent,
        by_rule_percent: health.byRulePercent,
        refused_percent: health.refusedPercent,
        retiring: health.retiring,
      })
    } catch (error) {
      log({ event: 'models_failed', code: reasonOf(error) })
    }
  }
}

/** What runs every hour at any level. Asking again costs nothing: what is done is not redone. */
export function createChores(
  inbox: Pick<Inbox, 'takeCensus' | 'measureOutcomes' | 'purge'>,
  log: (entry: Entry) => void,
  now: () => number = Date.now,
) {
  let next = 0
  return async (): Promise<void> => {
    if (now() < next) return
    next = now() + HOUR_MS
    try {
      const days = await inbox.takeCensus()
      if (days > 0) log({ event: 'census', days })
    } catch (error) {
      log({ event: 'census_failed', code: reasonOf(error) })
    }
    try {
      const measured = await inbox.measureOutcomes()
      if (measured > 0) log({ event: 'outcomes', measured })
    } catch (error) {
      log({ event: 'outcomes_failed', code: reasonOf(error) })
    }
    try {
      const rows = await inbox.purge()
      if (rows > 0) log({ event: 'purge', rows })
    } catch (error) {
      log({ event: 'purge_failed', code: reasonOf(error) })
    }
  }
}

/** Measures who is due, one person at a time. It logs how many, never who. */
export function createRounds(
  inbox: Pick<Inbox, 'evaluateNext' | 'sweepNext'>,
  log: (entry: Entry) => void,
  options: { signal?: AbortSignal; now?: () => number } = {},
) {
  const now = options.now ?? Date.now
  let nextSweep = 0

  /** Answers whether somebody may be left. */
  async function round(after: 'events' | 'day', measureNext: () => Promise<Measure | null>) {
    const total = {
      people: 0,
      opened: 0,
      closed: 0,
      proposals: 0,
      notices: 0,
      silenced: 0,
      failed: 0,
    }
    let left = true
    try {
      while (left && total.people < PEOPLE_A_LOOK && !options.signal?.aborted) {
        const measured = await measureNext()
        if (!measured) {
          left = false
        } else {
          total.people += 1
          total.opened += measured.opened
          total.closed += measured.closed
          total.proposals += measured.proposals
          total.notices += measured.notices
          total.silenced += measured.silenced
          if (measured.failed) total.failed += 1
        }
      }
    } catch (error) {
      log({ event: 'waiting', code: reasonOf(error) })
    }
    if (total.people > 0) log({ event: 'measured', after, ...total })
    return left
  }

  return async (): Promise<void> => {
    await round('events', () => inbox.evaluateNext())
    if (now() < nextSweep) return
    // With people left it goes on at the next look instead of waiting an hour.
    if (!(await round('day', () => inbox.sweepNext()))) nextSweep = now() + HOUR_MS
  }
}

/** Writes what the gate allowed, until nothing is left or its time ends. Never about whom. */
export function createWriting(
  writeNext: () => Promise<Outcome | null>,
  log: (entry: Entry) => void,
  options: { signal?: AbortSignal; now?: () => number } = {},
) {
  const now = options.now ?? Date.now
  return async (): Promise<void> => {
    const until = now() + WRITING_MS
    const total = { runs: 0, proposals: 0, notices: 0, by_rule: 0, cancelled: 0, let_go: 0 }
    try {
      while (now() < until && !options.signal?.aborted) {
        const outcome = await writeNext()
        if (!outcome) break
        total.runs += 1
        if (outcome.left === 'let-go') total.let_go += 1
        else if (outcome.left === 'cancelled') total.cancelled += 1
        else {
          total[outcome.left === 'proposal' ? 'proposals' : 'notices'] += 1
          if (!outcome.byModel) total.by_rule += 1
        }
      }
    } catch (error) {
      // Its lease ends and the run is tried again; the database counts the tries.
      log({ event: 'run_failed', code: reasonOf(error) })
    }
    if (total.runs > 0) log({ event: 'written', ...total })
  }
}

export function healthStatus(method?: string, path?: string, running = true): number {
  if (method !== 'GET' || path !== '/health') return 404
  return running ? 200 : 503
}

export function startService(options: {
  inbox: Inbox
  /** Given the signal that says the service stops; absent, nothing is written. */
  writer?: ((stopping: AbortSignal) => () => Promise<Outcome | null>) | undefined
  port: number
  everyMs?: number
  log: (entry: Entry) => void
}): Service {
  const stopping = new AbortController()
  const look = createLook(options.inbox, options.log)
  const watch = createWatch(options.inbox, options.log)
  const chores = createChores(options.inbox, options.log)
  const rounds = createRounds(options.inbox, options.log, { signal: stopping.signal })
  const writing =
    options.writer &&
    createWriting(options.writer(stopping.signal), options.log, { signal: stopping.signal })

  // The next wait starts when the look ends, so two never overlap.
  const looking = (async () => {
    while (!stopping.signal.aborted) {
      const level = await look()
      if (level && level !== 'off' && !stopping.signal.aborted) {
        await rounds()
        await writing?.()
        // After writing, so that what this look spent and wrote is already counted.
        await watch()
      }
      if (!stopping.signal.aborted) await chores()
      if (!stopping.signal.aborted) await pause(options.everyMs ?? LOOK_EVERY_MS, stopping.signal)
    }
  })()

  // Only for the container's own check: no port is published.
  const server = createServer((request, response) => {
    const status = healthStatus(request.method, request.url, !stopping.signal.aborted)
    response.writeHead(status, { 'cache-control': 'no-store' }).end()
  })
  server.listen(options.port)

  return {
    server,
    async stop() {
      stopping.abort()
      await looking
      await options.inbox.close()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    },
  }
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done, { once: true })
  })
}
