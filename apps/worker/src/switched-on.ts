/**
 * The settings of a job that may be switched on, or nothing when it stays off.
 *
 * The worker builds every job before its first batch, and it used to build them so that
 * one missing setting stopped all of them. From 2026-12-12 to 2026-12-21 client
 * invitations were switched on without `CLIENT_INVITATION_PUBLIC_BASE_URL`: every batch
 * answered 500, and notices, invitations, photo deletions and account erasures waited
 * behind an email nobody could send. Now a job whose settings cannot be read stays off,
 * as if its switch were, the others run, and the log says which and why.
 *
 * The line is what the production alarm watches, so its words are part of the contract.
 * Only a missing variable is named: any other message may carry the value it rejected.
 */

const MISSING = /^([A-Z][A-Z0-9_]*) is not set/

export function switchedOn<T>(
  job: string,
  enabled: boolean,
  settings: () => T,
  report: (line: string) => void = (line) => console.error(line),
): T | undefined {
  if (!enabled) return undefined
  try {
    return settings()
  } catch (error) {
    report(`[worker] ${job} is switched on but not configured: ${reasonOf(error)}. It stays off.`)
    return undefined
  }
}

function reasonOf(error: unknown): string {
  const missing = error instanceof Error ? MISSING.exec(error.message) : null
  return missing ? `${missing[1]} is not set` : 'its settings are invalid'
}
