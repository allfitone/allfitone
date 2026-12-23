/**
 * What has to be true when somebody signs out.
 *
 * The two claims that matter are the two criteria of `HU-SP-003`, and they are the
 * ones a screen would get wrong: the phone forgets **even when everything fails**, and
 * it does **not** forget while a workout is still unsynced and nobody has been asked.
 */

import { describe, expect, test } from 'bun:test'

import { createSignOutFlow, type SignOutDependencies } from './sign-out'

const EXECUTION_ID = '019f9000-0000-7000-8000-000000000099'

function harness(overrides: Partial<SignOutDependencies> = {}) {
  const calls: string[] = []
  const flow = createSignOutFlow({
    transport: {
      revoke: async () => {
        calls.push('revoke')
      },
    },
    clearSession: async () => {
      calls.push('clear')
    },
    unsentWorkouts: async () => [],
    openExecutionId: async () => null,
    ...overrides,
  })
  return { flow, calls }
}

describe('the phone forgets, whatever else happens', () => {
  test('T-SP-SIGNOUT-01 revokes first and erases second', () => {
    // Erasing first would leave no token to revoke with.
    const { flow, calls } = harness()

    return flow.signOut().then(() => {
      expect(calls).toEqual(['revoke', 'clear'])
    })
  })

  test('T-SP-SIGNOUT-02 erases even when the revocation fails', async () => {
    const { flow, calls } = harness({
      transport: {
        revoke: async () => {
          throw new Error('offline')
        },
      },
    })

    const outcome = await flow.signOut()

    expect(outcome).toEqual({ state: 'signed-out-locally' })
    expect(calls).toEqual(['clear'])
  })

  test('T-SP-SIGNOUT-03 says so when only the device was cleared', async () => {
    // The distinction is real: the provider still holds a live refresh token.
    const { flow } = harness({
      transport: {
        revoke: async () => {
          throw new Error('offline')
        },
      },
    })

    expect((await flow.signOut()).state).toBe('signed-out-locally')
  })

  test('T-SP-SIGNOUT-04 reports a clean sign-out when both halves worked', async () => {
    expect((await harness().flow.signOut()).state).toBe('signed-out')
  })
})

describe('an open workout stops it once', () => {
  const open = { openExecutionId: async () => EXECUTION_ID }

  test('T-SP-SIGNOUT-05 refuses the first time and names the workout', async () => {
    const { flow, calls } = harness(open)

    expect(await flow.signOut()).toEqual({
      state: 'open-workout',
      executionId: EXECUTION_ID,
    })
    expect(calls).toEqual([])
  })

  test('T-SP-SIGNOUT-06 and goes through when somebody insists', async () => {
    const { flow, calls } = harness(open)

    expect(await flow.signOut({ force: true })).toEqual({ state: 'signed-out' })
    expect(calls).toEqual(['revoke', 'clear'])
  })

  test('T-SP-SIGNOUT-07 not knowing is not a reason to keep somebody signed in', async () => {
    const { flow, calls } = harness({
      openExecutionId: async () => {
        throw new Error('offline')
      },
    })

    expect((await flow.signOut()).state).toBe('signed-out')
    expect(calls).toEqual(['revoke', 'clear'])
  })
})

describe('what only the phone has is not lost in silence (TECH-426)', () => {
  const offline = async () => {
    throw new Error('offline')
  }
  const workout = (sets: number, send: () => Promise<void> = offline, executionId = EXECUTION_ID) =>
    ({ executionId, sets, send }) as const

  test('T-SP-SIGNOUT-08 with no signal it stops, and says how many sets were not sent', async () => {
    const { flow, calls } = harness({
      unsentWorkouts: async () => [workout(3)],
      openExecutionId: offline,
    })

    expect(await flow.signOut()).toEqual({
      state: 'unsynced-workout',
      executionId: EXECUTION_ID,
      sets: 3,
    })
    expect(calls).toEqual([])
  })

  test('T-SP-SIGNOUT-09 with signal it sends them, and only the open workout is left to say', async () => {
    let sent = 0
    const { flow } = harness({
      unsentWorkouts: async () => [workout(3, async () => void (sent += 1))],
      openExecutionId: async () => EXECUTION_ID,
    })

    expect(await flow.signOut()).toEqual({ state: 'open-workout', executionId: EXECUTION_ID })
    expect(sent).toBe(1)
  })

  test('T-SP-SIGNOUT-10 counts the sets of every workout that could not go', async () => {
    const other = '019f9000-0000-7000-8000-000000000098'
    const { flow } = harness({
      unsentWorkouts: async () => [
        workout(4, async () => undefined),
        workout(1, offline, other),
        workout(2),
      ],
    })

    expect(await flow.signOut()).toEqual({
      state: 'unsynced-workout',
      executionId: other,
      sets: 3,
    })
  })

  test('T-SP-SIGNOUT-12 a copy that cannot be read never keeps her signed in', async () => {
    const { flow, calls } = harness({ unsentWorkouts: offline })

    expect((await flow.signOut()).state).toBe('signed-out')
    expect(calls).toEqual(['revoke', 'clear'])
  })

  test('T-SP-SIGNOUT-11 insisting signs out, with the sets still unsent', async () => {
    const { flow, calls } = harness({ unsentWorkouts: async () => [workout(3)] })

    expect(await flow.signOut({ force: true })).toEqual({ state: 'signed-out' })
    expect(calls).toEqual(['revoke', 'clear'])
  })
})

describe('the phone stops receiving push on the way out (TECH-44)', () => {
  test('T-SPC-UNIT-760 retires the push device first, while the session still holds', async () => {
    const calls: string[] = []
    const { flow } = harness({
      transport: {
        revoke: async () => {
          calls.push('revoke')
        },
      },
      clearSession: async () => {
        calls.push('clear')
      },
      retirePushDevice: async () => {
        calls.push('push')
      },
    })

    expect((await flow.signOut()).state).toBe('signed-out')
    expect(calls).toEqual(['push', 'revoke', 'clear'])
  })

  test('T-SPC-UNIT-761 a push retirement that fails never keeps her signed in', async () => {
    const { flow, calls } = harness({
      retirePushDevice: async () => {
        throw new Error('offline')
      },
    })

    expect((await flow.signOut()).state).toBe('signed-out')
    expect(calls).toEqual(['revoke', 'clear'])
  })

  test('T-SPC-UNIT-762 an open workout stops it before push is touched', async () => {
    let retired = false
    const { flow } = harness({
      openExecutionId: async () => EXECUTION_ID,
      retirePushDevice: async () => {
        retired = true
      },
    })

    expect((await flow.signOut()).state).toBe('open-workout')
    expect(retired).toBe(false)
  })
})
