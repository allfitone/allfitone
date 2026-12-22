/**
 * Whether the session is over: a request refused, and its renewal refused too (TECH-402).
 *
 * Every screen used to find out on its own and say it its own way, and only Hoy offered
 * to sign in again. The keeper marks it here once, the root layout shows one notice with
 * «Iniciar sesión» over whatever screen is open, and a new session clears it.
 *
 * Kept as plain state with listeners, so the rule is tested without React.
 */

export interface SessionEnded {
  get(): boolean
  subscribe(listener: () => void): () => void
  /** The session is over; listeners hear it once, however many requests found out. */
  mark(): void
  /** A session was stored or cleared: whatever ended is no longer the session in use. */
  clear(): void
}

export function createSessionEnded(): SessionEnded {
  let ended = false
  const listeners = new Set<() => void>()
  const set = (next: boolean) => {
    if (ended === next) return
    ended = next
    for (const listener of listeners) listener()
  }
  return {
    get: () => ended,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    mark: () => set(true),
    clear: () => set(false),
  }
}

/** The app's one record of it. */
export const sessionEnded = createSessionEnded()

/**
 * The session is over because the account is gone (TECH-410): erased from another phone,
 * or signed in again before the identity provider deleted its user. Nobody signs in again.
 */
export const accountErased = createSessionEnded()
