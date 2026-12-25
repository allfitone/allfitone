/**
 * How a request failed, and the error that carries it.
 *
 * Apart from the transport on purpose. The failure vocabulary is what screens branch on
 * to decide what to tell somebody, and that decision is pure logic worth testing — but
 * `index.ts` reaches for `fetch`, `expo-crypto` and the stored session, none of which
 * load in the test runner. Splitting the word from the wire is what lets the wording of
 * a failure be asserted at all.
 */

export type ApiFailure =
  /** The request was malformed. Only reachable if client validation drifts. */
  | 'invalid-request'
  /** Wrong code, wrong password, unknown address — one answer, by design. */
  | 'unauthenticated'
  /**
   * The request was well formed and the server would not take it.
   *
   * Deliberately **not** named after one of its cases. A `422` is a password the
   * provider refused, an image that will not decode, or anything else a route declares
   * as unusable; the screen that sent it knows which of those it asked for and says so.
   */
  | 'validation-failed'
  /** Something else already holds what was asked for. Only a username, today. */
  | 'conflict'
  /**
   * Not there, or not yours. The API answers both the same way on purpose: a
   * distinguishable "forbidden" would make somebody else's catalogue enumerable one
   * identifier at a time.
   */
  | 'not-found'
  /** Known, but not for this account: an invitation sent to another address. */
  | 'forbidden'
  /** The account was erased, and this token outlived it (TECH-410). */
  | 'account-closed'
  /** The API or the provider did not answer. Retryable; nothing else is. */
  | 'unavailable'
  /**
   * The person's plan does not open this, or its limit was reached (DT-018). The error
   * carries the function, so the screen offers Pro for exactly that.
   */
  | 'plan-limit'
  /** The gym has no guest place left for her right now (HU-STUDIO-087). */
  | 'guest-quota-exhausted'
  /** The gym is suspended and takes nobody new until it operates again (HU-BO-016). */
  | 'organization-not-operating'
  /** Erasing the account would leave her gym without its owner (TECH-398). */
  | 'account-owns-organization'
  /** An Allfit administrator's account is not erased from Space (TECH-398). */
  | 'account-has-platform-role'
  /** The current password typed to change it is not the one in force (`OP-IDN-066`). */
  | 'wrong-password'
  /** The new password was refused: too common, or known from a breach (`OP-IDN-066`). */
  | 'weak-password'
  /** Too many attempts for now; asking again later works. The error may say from when. */
  | 'rate-limited'
  /** The assistant may not use her data until she gives its consent (`OP-ITL-004`). */
  | 'consent-required'
  /** The same command is still being worked on: the answer is coming, not refused. */
  | 'in-progress'
  /** A long command got no answer at all, so nobody knows whether it was done. */
  | 'no-answer'
  /** Her routine holds changes she has not published, so nothing was applied (`OP-ITL-010`). */
  | 'unpublished-changes'

/** The `409`s a person can do something about, told apart by the code in the body. */
const GYM_REFUSALS: readonly ApiFailure[] = ['guest-quota-exhausted', 'organization-not-operating']
// These arrive as RFC 9457 problems, the code at the end of `type` (TECH-398).
const PROBLEM_REFUSALS: readonly ApiFailure[] = [
  'account-owns-organization',
  'account-has-platform-role',
  'unpublished-changes',
]
const IN_PROGRESS = 'idempotency-in-progress'
const CONSENT_REQUIRED = 'https://errors.allfit.invalid/consent-required'

/** What a `422` said was wrong with the request, and where in it. */
export interface ApiIssue {
  readonly code: string
  readonly path: string
}

export class ApiError extends Error {
  constructor(
    readonly failure: ApiFailure,
    readonly feature?: string,
    /** When a ceiling lifts, for a `rate-limited` that says so. */
    readonly renewsAt?: string,
    /** What a `422` named as wrong; empty for every other refusal. */
    readonly issues: readonly ApiIssue[] = [],
  ) {
    super(failure)
    this.name = 'ApiError'
  }
}

/** A screen with no words of its own for waiting says what it says for no connection. */
export function unreachable(error: ApiError): boolean {
  return (
    error.failure === 'unavailable' ||
    error.failure === 'rate-limited' ||
    error.failure === 'no-answer'
  )
}

export function failureFor(status: number): ApiFailure {
  if (status === 400) return 'invalid-request'
  if (status === 401) return 'unauthenticated'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not-found'
  if (status === 409) return 'conflict'
  if (status === 422) return 'validation-failed'
  if (status === 429) return 'rate-limited'
  return 'unavailable'
}

const PLAN_LIMIT = 'https://errors.allfit.invalid/plan-limit-reached'
const ACCOUNT_CLOSED = 'account-closed'
const PASSWORD_REFUSALS: Readonly<Record<string, ApiFailure>> = {
  'https://errors.allfit.invalid/wrong-password': 'wrong-password',
  'https://errors.allfit.invalid/weak-password': 'weak-password',
}

/** What a refused response means; the body tells a plan, a gym, a password or a 422's issues. */
export async function apiErrorFrom(response: Response): Promise<ApiError> {
  if (response.status === 409) return new ApiError(await gymRefusal(response))
  if (response.status === 422) {
    const body = await problemOf(response)
    return new ApiError(passwordRefusal(body), undefined, undefined, issuesOf(body))
  }
  if (response.status === 429) {
    return new ApiError('rate-limited', undefined, await renewal(response))
  }
  if (response.status !== 403) return new ApiError(failureFor(response.status))
  let body: unknown
  try {
    body = await response.json()
  } catch {
    return new ApiError('forbidden')
  }
  if (typeof body === 'object' && body !== null && 'type' in body && body.type === PLAN_LIMIT) {
    const feature = 'feature' in body ? body.feature : undefined
    if (typeof feature === 'string') return new ApiError('plan-limit', feature)
  }
  if (
    typeof body === 'object' &&
    body !== null &&
    'type' in body &&
    body.type === CONSENT_REQUIRED
  ) {
    return new ApiError('consent-required')
  }
  return new ApiError(closedAccount(body) ? 'account-closed' : 'forbidden')
}

/** When the ceiling lifts, if the refusal says it; a body that cannot be read says nothing. */
async function renewal(response: Response): Promise<string | undefined> {
  try {
    const body: unknown = await response.json()
    const at = typeof body === 'object' && body !== null && 'renews_at' in body ? body.renews_at : 0
    return typeof at === 'string' ? at : undefined
  } catch {
    return undefined
  }
}

/** Some routes answer in the `error.code` envelope and some as a problem: both say it. */
function closedAccount(body: unknown): boolean {
  if (typeof body !== 'object' || body === null) return false
  const error = 'error' in body ? body.error : null
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null
  const type = 'type' in body ? body.type : null
  return code === ACCOUNT_CLOSED || type === `https://errors.allfit.invalid/${ACCOUNT_CLOSED}`
}

/** Any other `409`, or one whose body cannot be read, stays a plain conflict. */
async function gymRefusal(response: Response): Promise<ApiFailure> {
  let body: unknown
  try {
    body = await response.json()
  } catch {
    return 'conflict'
  }
  const error = typeof body === 'object' && body !== null && 'error' in body ? body.error : null
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null
  const type = typeof body === 'object' && body !== null && 'type' in body ? body.type : null
  const named = typeof type === 'string' ? type.slice(type.lastIndexOf('/') + 1) : null
  if (named === IN_PROGRESS || code === IN_PROGRESS) return 'in-progress'
  return (
    GYM_REFUSALS.find((failure) => failure === code) ??
    PROBLEM_REFUSALS.find((failure) => failure === named) ??
    'conflict'
  )
}

/** Only a problem whose type names one of the two password refusals is told apart. */
function passwordRefusal(body: unknown): ApiFailure {
  const type = typeof body === 'object' && body !== null && 'type' in body ? body.type : null
  return (typeof type === 'string' ? PASSWORD_REFUSALS[type] : undefined) ?? 'validation-failed'
}

async function problemOf(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    return undefined
  }
}

/** Only entries of the contract's shape are believed; anything else is dropped. */
function issuesOf(body: unknown): readonly ApiIssue[] {
  if (typeof body !== 'object' || body === null || !('errors' in body)) return []
  if (!Array.isArray(body.errors)) return []
  return body.errors.flatMap((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return []
    const { code, path } = entry as { code?: unknown; path?: unknown }
    return typeof code === 'string' && typeof path === 'string' ? [{ code, path }] : []
  })
}
