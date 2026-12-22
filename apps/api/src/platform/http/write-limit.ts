/**
 * At most sixty writes a minute per account on Space (TECH-405).
 *
 * Only signing in was limited, and by address. An account with a script could write as
 * fast as its connection allowed and hold the database connections everybody shares.
 * Sixty a minute is far above what a person does — a workout saves a set every few
 * seconds at most — and low enough to stop a loop.
 *
 * **Per account, not per token.** The verified token's subject is the key: a renewed token
 * would otherwise start the count over. Verifying here again is a signature check against
 * cached keys, with no call to the provider.
 *
 * **Counted in memory.** It costs the database nothing, which is the resource it protects.
 * With more than one API task the bound holds per task; that still stops a loop.
 *
 * Reads are not counted, and a request without a valid token goes on to its route, which
 * answers 401 itself.
 */

import type { MiddlewareHandler } from 'hono'

import { problem } from './index.js'
import { spaceTokenVerifier, verifiedSpaceToken, type TokenVerifier } from './space-requests.js'

export const WRITES_PER_MINUTE = 60
const WINDOW_MS = 60_000
/** Past this many accounts the counter drops the ones with nothing left in the window. */
const SWEEP_ABOVE = 10_000
const WRITES: ReadonlySet<string> = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export interface WriteCounter {
  /** Counts the write and answers 0, or answers the seconds until one frees up. */
  take(account: string, now: number): number
}

export function createWriteCounter(limit = WRITES_PER_MINUTE, windowMs = WINDOW_MS): WriteCounter {
  const recent = new Map<string, number[]>()

  const sweep = (now: number) => {
    for (const [account, times] of recent) {
      if ((times.at(-1) ?? 0) <= now - windowMs) recent.delete(account)
    }
  }

  return {
    take(account, now) {
      if (recent.size > SWEEP_ABOVE) sweep(now)
      const inWindow = (recent.get(account) ?? []).filter((at) => at > now - windowMs)
      recent.set(account, inWindow)
      const [oldest] = inWindow
      if (inWindow.length >= limit && oldest !== undefined) {
        return Math.max(1, Math.ceil((oldest + windowMs - now) / 1000))
      }
      inWindow.push(now)
      return 0
    },
  }
}

export function spaceWriteLimit(
  verify: TokenVerifier = spaceTokenVerifier(),
  counter: WriteCounter = createWriteCounter(),
  now: () => number = Date.now,
): MiddlewareHandler {
  return async (c, next) => {
    if (!WRITES.has(c.req.method)) return next()
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return next()
    const wait = counter.take(token.subject, now())
    if (wait === 0) return next()
    c.header('Retry-After', String(wait))
    return problem(c, 'rate-limited')
  }
}
