import { randomBytes } from 'node:crypto'

import { describe, expect, test } from 'bun:test'

import {
  SESSION_COOKIE,
  clearedSessionCookie,
  isExactOrigin,
  needsRefresh,
  openSession,
  sealSession,
  sessionCookie,
  sessionFromCookies,
  sessionKeyFromEnv,
  type SpaceWebSession,
} from './space-session'

const KEY = randomBytes(32)
/** Where the access token's text starts in the sealed JSON, which `sealSession` writes first. */
const TOKEN_START = '{"accessToken":"'.length
const NOW = Date.parse('2026-12-09T12:00:00Z')
const SESSION: SpaceWebSession = {
  accessToken: 'access.token.value',
  refreshToken: 'refresh-token-value',
  accessExpiresAt: NOW + 3_600_000,
}

describe('the session key', () => {
  test('is read from SPACE_WEB_SESSION_KEY as 32 bytes of base64', () => {
    const key = sessionKeyFromEnv({ SPACE_WEB_SESSION_KEY: KEY.toString('base64') })
    expect(key?.equals(KEY)).toBe(true)
  })

  test('missing or of the wrong length means no sessions at all', () => {
    expect(sessionKeyFromEnv({})).toBeNull()
    expect(
      sessionKeyFromEnv({ SPACE_WEB_SESSION_KEY: randomBytes(16).toString('base64') }),
    ).toBeNull()
  })
})

describe('sealing a session', () => {
  test('opens back to the same session under the same key', () => {
    expect(openSession(sealSession(SESSION, KEY), KEY)).toEqual(SESSION)
  })

  test('never carries a token in the clear', () => {
    const sealed = sealSession(SESSION, KEY)
    expect(sealed).not.toContain(SESSION.accessToken)
    expect(sealed).not.toContain(SESSION.refreshToken)
    expect(sealed.split('.')).toHaveLength(4)
    expect(sealed.startsWith('v1.')).toBe(true)
  })

  test('uses a fresh nonce every time', () => {
    expect(sealSession(SESSION, KEY)).not.toBe(sealSession(SESSION, KEY))
  })

  test('does not open under another key', () => {
    expect(openSession(sealSession(SESSION, KEY), randomBytes(32))).toBeNull()
  })

  test('does not open once tampered with', () => {
    const [version, nonce, body = '', tag] = sealSession(SESSION, KEY).split('.')
    // One bit of the token's first letter: the text still parses, so only the tag can
    // refuse it. A base64 letter picked at random sometimes changed nothing at all.
    const tampered = Buffer.from(body, 'base64url')
    tampered.writeUInt8(tampered.readUInt8(TOKEN_START) ^ 0x01, TOKEN_START)
    expect(
      openSession([version, nonce, tampered.toString('base64url'), tag].join('.'), KEY),
    ).toBeNull()
  })

  test('garbage opens to nothing instead of throwing', () => {
    for (const value of ['', 'v1', 'v2.a.b.c', 'v1.a.b.c', 'not-a-session']) {
      expect(openSession(value, KEY)).toBeNull()
    }
  })
})

describe('the session cookie', () => {
  test('is HttpOnly, Secure, SameSite=Lax and scoped to the whole site', () => {
    const cookie = sessionCookie('sealed-value')
    expect(cookie.startsWith(`${SESSION_COOKIE}=sealed-value;`)).toBe(true)
    for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) {
      expect(cookie).toContain(attribute)
    }
  })

  test('clearing it expires it at once', () => {
    const cookie = clearedSessionCookie()
    expect(cookie.startsWith(`${SESSION_COOKIE}=;`)).toBe(true)
    expect(cookie).toContain('Max-Age=0')
  })

  test('is read back from the Cookie header among others', () => {
    const sealed = sealSession(SESSION, KEY)
    const header = `other=1; ${SESSION_COOKIE}=${sealed}; last=2`
    expect(sessionFromCookies(header, KEY)).toEqual(SESSION)
  })

  test('a missing or foreign cookie is no session', () => {
    expect(sessionFromCookies(null, KEY)).toBeNull()
    expect(sessionFromCookies('other=1', KEY)).toBeNull()
    expect(sessionFromCookies(`${SESSION_COOKIE}=forged`, KEY)).toBeNull()
  })
})

describe('refreshing', () => {
  test('is due within a minute of the access token expiring', () => {
    expect(needsRefresh(SESSION, NOW)).toBe(false)
    expect(needsRefresh({ ...SESSION, accessExpiresAt: NOW + 30_000 }, NOW)).toBe(true)
    expect(needsRefresh({ ...SESSION, accessExpiresAt: NOW - 1 }, NOW)).toBe(true)
  })
})

describe('the origin of a state-changing request', () => {
  const site = 'https://space.allfit.one'
  const request = (origin?: string) =>
    new Request(`${site}/api/space/subscriptions`, {
      method: 'POST',
      headers: origin === undefined ? {} : { origin },
    })

  test('must be exactly this site', () => {
    expect(isExactOrigin(request(site), site)).toBe(true)
  })

  test('anything else is refused, including no Origin at all', () => {
    for (const origin of [
      undefined,
      'null',
      'https://evil.example',
      'http://space.allfit.one',
      'https://space.allfit.one.evil.example',
      'https://space.allfit.one:8443',
    ]) {
      expect(isExactOrigin(request(origin), site)).toBe(false)
    }
  })
})
