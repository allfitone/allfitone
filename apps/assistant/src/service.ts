/**
 * The assistant as a long-lived container (ECS), apart from the worker so that a fault here
 * never holds an email or a payment (ADR-057, decision 13).
 *
 * This version evaluates nobody: it looks at its inbox every thirty seconds and says how
 * far it is let out and how late the inbox runs, which is what the alarms read. The rules
 * arrive with phase 1, and only then does it claim a person.
 *
 * It starts before its migration or its password may have arrived. That is a wait, not a
 * failure: the container stays healthy, says why it waits and looks again.
 */

import { createServer, type Server } from 'node:http'

import type { Inbox } from './inbox.js'

export const LOOK_EVERY_MS = 30_000

/** One line of JSON: the metric filters of `infra/production` read these fields. */
export type Entry =
  | { event: 'level'; level: string }
  | { event: 'inbox'; level: string; pending: number; late_seconds: number; dead_last_day: number }
  | { event: 'waiting'; code: string }

export interface Service {
  server: Server
  stop(): Promise<void>
}

/** The code of PostgreSQL or of the network, never the message: it may quote an address. */
export function reasonOf(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null
  return typeof code === 'string' && /^[A-Z0-9_]{1,40}$/.test(code) ? code : 'unknown'
}

export function createLook(inbox: Pick<Inbox, 'read'>, log: (entry: Entry) => void) {
  let known: string | undefined
  return async (): Promise<void> => {
    try {
      const state = await inbox.read()
      if (state.level !== known) log({ event: 'level', level: state.level })
      known = state.level
      // Off, nothing is claimed: what may be left there is late for nobody.
      if (state.level === 'off') return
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
  }
}

export function healthStatus(method?: string, path?: string, running = true): number {
  if (method !== 'GET' || path !== '/health') return 404
  return running ? 200 : 503
}

export function startService(options: {
  inbox: Inbox
  port: number
  everyMs?: number
  log: (entry: Entry) => void
}): Service {
  const stopping = new AbortController()
  const look = createLook(options.inbox, options.log)

  // The next wait starts when the look ends, so two never overlap.
  const looking = (async () => {
    while (!stopping.signal.aborted) {
      await look()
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
