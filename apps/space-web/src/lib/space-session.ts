/**
 * The Space web's own session: what lets a person who signed in on space.allfit.one pay a
 * gym's plan as herself (ADR-056).
 *
 * The API has no CORS and answers Space's tokens in the body, so the browser never holds
 * them. This app's server signs in on the person's behalf, seals the token pair with
 * AES-256-GCM under `SPACE_WEB_SESSION_KEY` and keeps it in one first-party cookie:
 *
 * - HttpOnly, Secure and SameSite=Lax, so no script reads it and no other site sends it
 *   with a state-changing request. State-changing requests also need the exact `Origin`.
 * - The envelope is `v1.nonce.ciphertext.tag` in base64url, and the cookie's name is the
 *   authenticated data, so an envelope sealed for anything else does not open here.
 * - Any failure to open is simply no session: a tampered cookie, a rotated key and garbage
 *   all mean signing in again, and nothing here logs a token.
 * - Without the key there are no sessions at all; the pages then ask to sign in and fail
 *   closed instead of storing tokens in the clear.
 */

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

export const SESSION_COOKIE = 'allfit_space_session'

/** Long enough to choose and pay a plan; the API's refresh token outlives it. */
const SESSION_COOKIE_MAX_AGE = 12 * 60 * 60

/** Refresh a little early so a request never reaches the API with a token about to lapse. */
const REFRESH_MARGIN_MS = 60_000

const VERSION = 'v1'

/**
 * The command that created a pending subscription. The API has no read of one subscription,
 * so the return page replays this exact command to learn the payment page and the status.
 */
export interface PendingCheckout {
  subscriptionId: string
  planVersionId: string
  idempotencyKey: string
  commandId: string
}

export interface SpaceWebSession {
  accessToken: string
  refreshToken: string
  /** Epoch milliseconds when the access token stops verifying. */
  accessExpiresAt: number
  checkout?: PendingCheckout
}

/** The 32-byte key, or `null` when this deployment has none worth using. */
export function sessionKeyFromEnv(
  env: Readonly<Record<string, string | undefined>>,
): Buffer | null {
  const encoded = env.SPACE_WEB_SESSION_KEY
  if (!encoded) return null
  const key = Buffer.from(encoded, 'base64')
  return key.length === 32 ? key : null
}

export function sealSession(session: SpaceWebSession, key: Buffer): string {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  cipher.setAAD(Buffer.from(SESSION_COOKIE, 'utf8'))
  const plaintext = JSON.stringify({
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    accessExpiresAt: session.accessExpiresAt,
    ...(session.checkout
      ? {
          checkout: {
            subscriptionId: session.checkout.subscriptionId,
            planVersionId: session.checkout.planVersionId,
            idempotencyKey: session.checkout.idempotencyKey,
            commandId: session.checkout.commandId,
          },
        }
      : {}),
  })
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  return [
    VERSION,
    nonce.toString('base64url'),
    body.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
  ].join('.')
}

export function openSession(sealed: string, key: Buffer): SpaceWebSession | null {
  try {
    return sessionFrom(decrypt(sealed, key))
  } catch {
    return null
  }
}

export function sessionCookie(sealed: string): string {
  return `${SESSION_COOKIE}=${sealed}; Path=/; Max-Age=${String(SESSION_COOKIE_MAX_AGE)}; HttpOnly; Secure; SameSite=Lax`
}

export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`
}

/** The session the `Cookie` header carries, or `null` when there is none that opens. */
export function sessionFromCookies(
  cookieHeader: string | null,
  key: Buffer,
): SpaceWebSession | null {
  for (const part of (cookieHeader ?? '').split(';')) {
    const [name, ...value] = part.trim().split('=')
    if (name === SESSION_COOKIE) return openSession(value.join('='), key)
  }
  return null
}

export function needsRefresh(session: SpaceWebSession, now: number): boolean {
  return session.accessExpiresAt - now <= REFRESH_MARGIN_MS
}

/** A state-changing request must name this site exactly; a missing `Origin` is refused. */
export function isExactOrigin(request: Request, siteOrigin: string): boolean {
  return request.headers.get('origin') === siteOrigin
}

function decrypt(sealed: string, key: Buffer): string {
  const parts = sealed.split('.')
  const [version, nonce, body, tag] = parts
  if (parts.length !== 4 || version !== VERSION || !nonce || !body || !tag) {
    throw new Error('not a sealed session')
  }
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(nonce, 'base64url'))
  decipher.setAAD(Buffer.from(SESSION_COOKIE, 'utf8'))
  decipher.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([
    decipher.update(Buffer.from(body, 'base64url')),
    decipher.final(),
  ]).toString('utf8')
}

function sessionFrom(plaintext: string): SpaceWebSession {
  const value: unknown = JSON.parse(plaintext)
  if (typeof value !== 'object' || value === null) throw new Error('not a session payload')
  const { accessToken, refreshToken, accessExpiresAt, checkout } = value as Record<string, unknown>
  if (
    typeof accessToken !== 'string' ||
    typeof refreshToken !== 'string' ||
    typeof accessExpiresAt !== 'number' ||
    !Number.isFinite(accessExpiresAt)
  ) {
    throw new Error('not a session payload')
  }
  const pending = checkoutFrom(checkout)
  return { accessToken, refreshToken, accessExpiresAt, ...(pending ? { checkout: pending } : {}) }
}

/** A remembered checkout that does not read back whole is dropped, never half-trusted. */
function checkoutFrom(value: unknown): PendingCheckout | null {
  if (typeof value !== 'object' || value === null) return null
  const { subscriptionId, planVersionId, idempotencyKey, commandId } = value as Record<
    string,
    unknown
  >
  if (
    typeof subscriptionId !== 'string' ||
    typeof planVersionId !== 'string' ||
    typeof idempotencyKey !== 'string' ||
    typeof commandId !== 'string'
  ) {
    return null
  }
  return { subscriptionId, planVersionId, idempotencyKey, commandId }
}
