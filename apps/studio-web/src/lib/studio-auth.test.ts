import { describe, expect, test } from 'bun:test'

import { createStudioAuth } from './studio-auth'

interface Seen {
  url: string
  init: RequestInit
}

function client(status: number, body: unknown = null) {
  const seen: Seen[] = []
  const fetcher = async (url: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(url), init: init ?? {} })
    return new Response(body === null ? null : JSON.stringify(body), { status })
  }
  return { auth: createStudioAuth('http://api.test', fetcher as typeof fetch), seen }
}

function failing() {
  const fetcher = async () => {
    throw new TypeError('network down')
  }
  return createStudioAuth('http://api.test', fetcher as unknown as typeof fetch)
}

describe('signIn', () => {
  test('posts JSON with the browser cookie and reads 204 as signed in', async () => {
    const { auth, seen } = client(204)
    await expect(auth.signIn('ada@example.test', 'Secret123')).resolves.toBe('signed-in')
    expect(seen[0]?.url).toBe('http://api.test/studio/v1/auth/sessions')
    expect(seen[0]?.init.method).toBe('POST')
    expect(seen[0]?.init.credentials).toBe('include')
    expect(JSON.parse(String(seen[0]?.init.body))).toEqual({
      email: 'ada@example.test',
      password: 'Secret123',
    })
  })

  test('one outcome for every wrong credential', async () => {
    expect(await client(401).auth.signIn('a@b.test', 'x')).toBe('wrong-credentials')
  })

  test('a malformed request is invalid; a limit is rate-limited; the rest is unavailable', async () => {
    expect(await client(400).auth.signIn('a@b.test', 'x')).toBe('invalid')
    expect(await client(429).auth.signIn('a@b.test', 'x')).toBe('rate-limited')
    expect(await client(503).auth.signIn('a@b.test', 'x')).toBe('unavailable')
    expect(await failing().signIn('a@b.test', 'x')).toBe('unavailable')
  })
})

describe('register', () => {
  test('202 means a code was sent, whoever the address belongs to', async () => {
    const { auth, seen } = client(202)
    await expect(auth.register('ada@example.test', 'Secret123')).resolves.toBe('code-sent')
    expect(seen[0]?.url).toBe('http://api.test/studio/v1/auth/registrations')
  })

  test('a weak password is the one precise refusal', async () => {
    expect(await client(422).auth.register('a@b.test', 'Password1')).toBe('weak-password')
  })
})

describe('verifyRegistration', () => {
  test('sends the code and reads 204 as signed in', async () => {
    const { auth, seen } = client(204)
    await expect(auth.verifyRegistration('ada@example.test', 'Secret123', '123456')).resolves.toBe(
      'signed-in',
    )
    expect(seen[0]?.url).toBe('http://api.test/studio/v1/auth/registrations/verification')
    expect(JSON.parse(String(seen[0]?.init.body))).toEqual({
      email: 'ada@example.test',
      password: 'Secret123',
      code: '123456',
    })
  })

  test('a wrong code is wrong-credentials', async () => {
    expect(await client(401).auth.verifyRegistration('a@b.test', 'Secret123', '000000')).toBe(
      'wrong-credentials',
    )
  })
})

describe('requestPasswordReset', () => {
  test('202 is the uniform answer', async () => {
    const { auth, seen } = client(202)
    await expect(auth.requestPasswordReset('ada@example.test')).resolves.toBe('link-sent')
    expect(seen[0]?.url).toBe('http://api.test/studio/v1/auth/password-resets')
  })

  test('a rate limit is said, so the person knows to wait', async () => {
    expect(await client(429).auth.requestPasswordReset('a@b.test')).toBe('rate-limited')
  })
})
