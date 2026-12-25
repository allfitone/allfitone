/**
 * Signing out: what has to be true before the phone forgets.
 *
 * `HU-SP-003` has two criteria and they pull in opposite directions.
 *
 * Criterion 1 — nothing of mine consultable on the phone — means the erasure **cannot
 * fail**. Not on a plane, not during a provider outage, not because the API answered
 * badly. So the local clear is unconditional and the revocation is best effort.
 *
 * Criterion 2 — warn me if a workout is unsynced — means the erasure **must not be
 * immediate** either. The phone may hold sets the server has not seen, and erasing takes
 * them with it. So the flow tries to send them, asks if it could not, and only then
 * forgets. The phone is asked first because only it knows, and it answers with no signal
 * (TECH-426).
 *
 * The order matters and is the opposite of what it looks like: **revoke, then erase.**
 * Erasing first would leave no token to revoke with, and the revocation is the half
 * that stops a stolen refresh token.
 *
 * Before both, the phone stops receiving push (`OP-IDN-073`, ADR-054): it needs the
 * session too, and a phone signed out must not keep showing her notices. It is best
 * effort like the revocation, and never stops the erasure.
 */

export interface SignOutTransport {
  /** `OP-IDN-048`. Resolves whatever the answer, including an outage. */
  revoke(): Promise<void>
}

export interface SignOutDependencies {
  transport: SignOutTransport
  clearSession: () => Promise<void>
  /** The workouts with something only this phone has. */
  unsentWorkouts: () => Promise<readonly UnsentWorkout[]>
  /** The session left open on the server, planned or free, if any. */
  openExecutionId: () => Promise<string | null>
  /** `OP-IDN-073`: this phone stops receiving push. Its failure changes nothing. */
  retirePushDevice?: () => Promise<void>
}

export interface UnsentWorkout {
  readonly executionId: string
  /** The sets the server does not have; zero when what is missing is not a set. */
  readonly sets: number
  /** Sends it, or rejects. */
  readonly send: () => Promise<void>
}

export type SignOutOutcome =
  /** Gone: tokens erased, provider session revoked. */
  | { readonly state: 'signed-out' }
  /** Erased locally; the provider still holds the session and a worker will not fix it. */
  | { readonly state: 'signed-out-locally' }
  /** Signing out loses `sets`. Nothing was touched: ask, then `signOut({ force: true })`. */
  | { readonly state: 'unsynced-workout'; readonly executionId: string; readonly sets: number }
  /** Nothing would be lost, but a session is still open. Nothing was touched either. */
  | { readonly state: 'open-workout'; readonly executionId: string }

export interface SignOutFlow {
  signOut(options?: { readonly force?: boolean }): Promise<SignOutOutcome>
}

export function createSignOutFlow(dependencies: SignOutDependencies): SignOutFlow {
  return {
    async signOut(options) {
      if (options?.force !== true) {
        // Both failures are swallowed: not knowing whether a workout is open is not a
        // reason to keep somebody signed in. The warning is a courtesy, the erasure is
        // the promise.
        const unsent = await notSent(await dependencies.unsentWorkouts().catch(() => []))
        if (unsent) return { state: 'unsynced-workout', ...unsent }
        const open = await dependencies.openExecutionId().catch(() => null)
        if (open !== null) return { state: 'open-workout', executionId: open }
      }

      await dependencies.retirePushDevice?.().catch(() => undefined)

      let revoked = true
      try {
        await dependencies.transport.revoke()
      } catch {
        revoked = false
      }

      await dependencies.clearSession()
      return { state: revoked ? 'signed-out' : 'signed-out-locally' }
    },
  }
}

/** Sends each one, and answers what is left: one of them to go back to, and every set. */
async function notSent(
  workouts: readonly UnsentWorkout[],
): Promise<{ readonly executionId: string; readonly sets: number } | undefined> {
  const left: UnsentWorkout[] = []
  for (const workout of workouts) {
    await workout.send().catch(() => left.push(workout))
  }
  const [first] = left
  return (
    first && {
      executionId: first.executionId,
      sets: left.reduce((total, workout) => total + workout.sets, 0),
    }
  )
}
