import { describe, expect, test } from 'bun:test'

import type { Execution } from './execution'
import { createStartedSessions } from './started-sessions'

type Status = Execution['execution_status']
const answers = (status: Status) => async () => status

describe('a session started from Hoy', () => {
  test('T-SPC-UNIT-790 is the one a second «Empezar» opens until a later week read knows it (TECH-384)', async () => {
    const started = createStartedSessions(() => 1_000)
    let asked = 0
    const counted = async () => {
      asked += 1
      return 'in_progress' as const
    }

    expect(await started.open('pierna', counted)).toBeUndefined()
    expect(asked).toBe(0)

    started.remember('pierna', 'attempt-1')
    expect(await started.open('pierna', answers('in_progress'))).toBe('attempt-1')
    expect(await started.open('pierna', answers('paused'))).toBe('attempt-1')
    expect(await started.open('torso', answers('in_progress'))).toBeUndefined()

    // A week read asked before the start cannot know about it: the memory stays.
    started.settle(999)
    expect(await started.open('pierna', answers('in_progress'))).toBe('attempt-1')

    // Asked after it, the week itself says whether the session is still open.
    started.settle(1_500)
    expect(await started.open('pierna', counted)).toBeUndefined()
    expect(asked).toBe(0)
  })

  test('T-SPC-UNIT-791 a session finished or discarded meanwhile is not reopened (TECH-384)', async () => {
    for (const closed of ['completed', 'abandoned'] as const) {
      const started = createStartedSessions(() => 1_000)
      started.remember('pierna', 'attempt-1')
      expect(await started.open('pierna', answers(closed))).toBeUndefined()
      expect(await started.open('pierna', answers('in_progress'))).toBeUndefined()
    }

    // Unread, reopening it is likelier right than opening a second session.
    const started = createStartedSessions(() => 1_000)
    started.remember('pierna', 'attempt-1')
    expect(await started.open('pierna', () => Promise.reject(new Error('offline')))).toBe(
      'attempt-1',
    )
  })
})
