import { describe, expect, test } from 'bun:test'

import { apiErrorFrom, failureFor } from './api-error'

describe('failureFor', () => {
  test('T-SPC-UNIT-317 a refusal is not mistaken for a dropped connection', () => {
    expect(failureFor(403)).toBe('forbidden')
    expect(failureFor(404)).toBe('not-found')
    expect(failureFor(503)).toBe('unavailable')
    expect(failureFor(500)).toBe('unavailable')
  })
})

describe('apiErrorFrom', () => {
  const problem = (body: unknown, status = 403) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/problem+json' },
    })

  test('T-SPC-UNIT-PLAN-01 a plan limit says which function it refused', async () => {
    const error = await apiErrorFrom(
      problem({
        type: 'https://errors.allfit.invalid/plan-limit-reached',
        status: 403,
        feature: 'own_routines',
      }),
    )
    expect(error.failure).toBe('plan-limit')
    expect(error.feature).toBe('own_routines')
  })

  test('T-SPC-UNIT-870 a missing consent of the assistant is told apart from a plain refusal', async () => {
    const error = await apiErrorFrom(
      problem({ type: 'https://errors.allfit.invalid/consent-required', status: 403 }),
    )
    expect(error.failure).toBe('consent-required')
  })

  test('T-SPC-UNIT-871 a ceiling says when it lifts, and one without a date still reads as a ceiling', async () => {
    const dated = await apiErrorFrom(
      problem(
        {
          type: 'https://errors.allfit.invalid/rate-limited',
          status: 429,
          renews_at: '2026-12-28T05:00:00.000Z',
        },
        429,
      ),
    )
    const bare = await apiErrorFrom(new Response('', { status: 429 }))
    const odd = await apiErrorFrom(problem({ renews_at: 7 }, 429))

    expect(dated.failure).toBe('rate-limited')
    expect(dated.renewsAt).toBe('2026-12-28T05:00:00.000Z')
    expect(bare.failure).toBe('rate-limited')
    expect(bare.renewsAt).toBeUndefined()
    expect(odd.renewsAt).toBeUndefined()
  })

  test('T-SPC-UNIT-872 a command still being worked on is not a conflict to give up on', async () => {
    const working = await apiErrorFrom(
      problem({ type: 'https://errors.allfit.invalid/idempotency-in-progress', status: 409 }, 409),
    )
    const other = await apiErrorFrom(
      problem({ type: 'https://errors.allfit.invalid/conflict', status: 409 }, 409),
    )

    expect(working.failure).toBe('in-progress')
    expect(other.failure).toBe('conflict')
  })

  test('T-SPC-UNIT-921 a routine with changes she has not published is told apart from a proposal that ended', async () => {
    const unpublished = await apiErrorFrom(
      problem({ type: 'https://errors.allfit.invalid/unpublished-changes', status: 409 }, 409),
    )

    expect(unpublished.failure).toBe('unpublished-changes')
  })

  test('T-SPC-UNIT-PLAN-02 any other refusal stays what its status says', async () => {
    const forbidden = await apiErrorFrom(
      problem({ type: 'https://errors.allfit.invalid/forbidden', status: 403 }),
    )
    const odd = await apiErrorFrom(
      problem({ type: 'https://errors.allfit.invalid/plan-limit-reached', feature: 7 }),
    )
    const empty = await apiErrorFrom(new Response('', { status: 403 }))
    const missing = await apiErrorFrom(problem({}, 404))
    expect([forbidden.failure, odd.failure, empty.failure, missing.failure]).toEqual([
      'forbidden',
      'forbidden',
      'forbidden',
      'not-found',
    ])
    expect(forbidden.feature).toBeUndefined()
  })

  test('T-SPC-UNIT-GYM-01 a gym that cannot take her says why, not that something conflicted', async () => {
    const refusal = (code: string) =>
      apiErrorFrom(
        new Response(JSON.stringify({ error: { code } }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    const paused = await refusal('organization-not-operating')
    const full = await refusal('guest-quota-exhausted')
    const other = await refusal('conflict')
    const empty = await apiErrorFrom(new Response('', { status: 409 }))
    expect([paused.failure, full.failure, other.failure, empty.failure]).toEqual([
      'organization-not-operating',
      'guest-quota-exhausted',
      'conflict',
      'conflict',
    ])
  })

  // TECH-410: the routes answer it in either envelope, and the app must hear both.
  test('T-SPC-UNIT-823 an erased account is told apart from any other refusal', async () => {
    const legacy = await apiErrorFrom(problem({ error: { code: 'account-closed' } }))
    const rfc = await apiErrorFrom(
      problem({ type: 'https://errors.allfit.invalid/account-closed', status: 403 }),
    )
    const other = await apiErrorFrom(problem({ error: { code: 'registration-incomplete' } }))
    expect([legacy.failure, rfc.failure, other.failure]).toEqual([
      'account-closed',
      'account-closed',
      'forbidden',
    ])
  })

  // TECH-398: these come as RFC 9457 problems, the code in `type`, not in `error.code`.
  test('T-SPC-UNIT-815 an erasure refused for an owner or an admin says which', async () => {
    const problem = (code: string) =>
      apiErrorFrom(
        new Response(
          JSON.stringify({ type: `https://errors.allfit.invalid/${code}`, status: 409 }),
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      )
    const owner = await problem('account-owns-organization')
    const admin = await problem('account-has-platform-role')
    const unknown = await problem('something-else')
    expect([owner.failure, admin.failure, unknown.failure]).toEqual([
      'account-owns-organization',
      'account-has-platform-role',
      'conflict',
    ])
  })

  test('T-SPC-UNIT-PWD-01 a password change tells a wrong current password from a refused new one', async () => {
    const wrong = await apiErrorFrom(
      problem({ type: 'https://errors.allfit.invalid/wrong-password', status: 422 }, 422),
    )
    const weak = await apiErrorFrom(
      problem({ type: 'https://errors.allfit.invalid/weak-password', status: 422 }, 422),
    )
    const other = await apiErrorFrom(
      problem({ type: 'https://errors.allfit.invalid/validation-failed', status: 422 }, 422),
    )

    expect(wrong.failure).toBe('wrong-password')
    expect(weak.failure).toBe('weak-password')
    expect(other.failure).toBe('validation-failed')
  })

  test('T-SPC-UNIT-PWD-02 the legacy envelope and an unreadable 422 stay a plain refusal', async () => {
    const legacy = await apiErrorFrom(problem({ error: { code: 'weak-password' } }, 422))
    const unreadable = await apiErrorFrom(new Response('not json', { status: 422 }))

    expect(legacy.failure).toBe('validation-failed')
    expect(unreadable.failure).toBe('validation-failed')
  })

  test('T-SPC-UNIT-PWD-03 too many attempts is its own answer, not a dropped connection', async () => {
    expect(failureFor(429)).toBe('rate-limited')
    expect((await apiErrorFrom(problem({ status: 429 }, 429))).failure).toBe('rate-limited')
  })

  test('T-SPC-UNIT-IMP-01 an unusable request says what was wrong with it, and where', async () => {
    const error = await apiErrorFrom(
      problem(
        {
          type: 'https://errors.allfit.invalid/validation-failed',
          status: 422,
          errors: [
            { code: 'unreadable_date', path: '/content/37', message: 'A date cannot be read.' },
          ],
        },
        422,
      ),
    )
    expect(error.failure).toBe('validation-failed')
    expect(error.issues).toEqual([{ code: 'unreadable_date', path: '/content/37' }])
  })

  test('T-SPC-UNIT-IMP-02 a 422 without a readable problem has no issues, and is still a 422', async () => {
    const empty = await apiErrorFrom(new Response('', { status: 422 }))
    const odd = await apiErrorFrom(problem({ errors: [{ code: 7 }, 'x'] }, 422))
    expect([empty.failure, odd.failure]).toEqual(['validation-failed', 'validation-failed'])
    expect([empty.issues, odd.issues]).toEqual([[], []])
  })
})
