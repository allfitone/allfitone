/**
 * `T-API-LIMIT-05..07` — at most sixty writes a minute per account on Space (TECH-405).
 *
 * The counting is tested with a clock of its own; the middleware with a verifier that
 * names the account, because the bound is per account and not per token.
 */
import { describe, expect, test } from 'bun:test'
import { Hono } from 'hono'

import { createWriteCounter, spaceWriteLimit, WRITES_PER_MINUTE } from './write-limit.js'

const MINUTE = 60_000

describe('the writes an account may send (TECH-405)', () => {
  test('T-API-LIMIT-05 sixty in a minute, and the next waits for the oldest to leave', () => {
    const counter = createWriteCounter()
    const answers = Array.from({ length: WRITES_PER_MINUTE }, (_, at) =>
      counter.take('a', at * 100),
    )
    expect(answers.every((wait) => wait === 0)).toBe(true)
    // The first went at 0: at 10 s it leaves the window in 50 s.
    expect(counter.take('a', 10_000)).toBe(50)
  })

  test('T-API-LIMIT-06 each account counts apart, and the window moves on', () => {
    const counter = createWriteCounter()
    for (let at = 0; at < WRITES_PER_MINUTE; at += 1) counter.take('a', 0)
    expect(counter.take('a', 1_000)).toBeGreaterThan(0)
    expect(counter.take('b', 1_000)).toBe(0)
    expect(counter.take('a', MINUTE)).toBe(0)
  })

  test('T-API-LIMIT-07 a write past the limit answers 429; reads and unsigned requests go on', async () => {
    const app = new Hono()
    let clock = 0
    app.use(
      '/space/v1/*',
      spaceWriteLimit(
        async (token) => ({
          subject: token,
          sessionId: 's',
          surface: 'space',
          authenticatedAt: null,
        }),
        createWriteCounter(),
        () => clock,
      ),
    )
    app.post('/space/v1/thing', (c) => c.json({ ok: true }, 201))
    app.get('/space/v1/thing', (c) => c.json({ ok: true }, 200))
    const send = (method: string, token?: string) =>
      app.request('/space/v1/thing', {
        method,
        headers: token ? { authorization: `Bearer ${token}` } : {},
      })

    for (let at = 0; at < WRITES_PER_MINUTE; at += 1) {
      expect((await send('POST', 'account-a')).status).toBe(201)
    }
    clock = 15_000
    const refused = await send('POST', 'account-a')
    expect(refused.status).toBe(429)
    expect(refused.headers.get('retry-after')).toBe('45')
    expect((await send('GET', 'account-a')).status).toBe(200)
    expect((await send('POST', 'account-b')).status).toBe(201)
    // No token: the route decides, as it does today.
    expect((await send('POST')).status).toBe(201)
  })
})
