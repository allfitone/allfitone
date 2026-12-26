import { describe, expect, test } from 'bun:test'

import type { HistoryImport } from './history-import'
import { createImportRunner, pauseBefore, type RunPhase } from './history-import-runner'

const ID = '019e4000-0000-7000-8000-000000000601'

const document = (status: HistoryImport['status'], pending: number | null): HistoryImport => ({
  id: ID,
  source: 'hevy_csv',
  status,
  timezone: 'America/Bogota',
  session_count: 60,
  set_count: 900,
  imported_count: 60 - (pending ?? 0),
  pending_count: pending,
  issues: [],
  created_at: '2026-11-03T15:00:00+00:00',
  committed_at: null,
  undone_at: null,
  expires_at: null,
  preview: null,
  highlights: [],
  first_session_on: null,
})

class Offline extends Error {}

/** A timer the test fires by hand, and every phase the runner went through. */
function harness(answers: (HistoryImport | Error)[]) {
  const pauses: { then: () => void; ms: number; cancelled: boolean }[] = []
  const settled: string[] = []
  let calls = 0
  const runner = createImportRunner({
    commit: () => {
      const answer = answers[calls]
      calls += 1
      if (answer === undefined) return Promise.reject(new Error('no more answers'))
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)
    },
    retryable: (error) => error instanceof Offline,
    timer: (then, ms) => {
      const pause = { then, ms, cancelled: false }
      pauses.push(pause)
      return () => {
        pause.cancelled = true
      }
    },
    onSettled: (importId) => settled.push(importId),
  })
  const phases: (RunPhase | undefined)[] = []
  runner.subscribe(() => phases.push(runner.current()?.phase))
  return { runner, pauses, phases, settled, calls: () => calls }
}

const settle = async () => {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve()
}

describe('an import that goes on by itself (ADR-044 §5)', () => {
  test('T-SPC-UNIT-IMP-14 the parts follow each other until nothing is pending', async () => {
    const { runner, phases, settled, calls } = harness([
      document('committing', 35),
      document('committing', 10),
      document('committed', null),
    ])

    runner.start(ID, 'America/Bogota')
    await settle()

    expect(calls()).toBe(3)
    expect(phases).toEqual(['running', 'running', 'running', 'done'])
    expect(runner.current()?.document?.status).toBe('committed')
    expect(settled).toEqual([ID])
  })

  test('T-SPC-UNIT-IMP-15 a part that moves nothing stops it instead of spinning', async () => {
    const { runner, calls } = harness([document('committing', 35), document('committing', 35)])

    runner.start(ID, 'America/Bogota')
    await settle()

    expect(calls()).toBe(2)
    expect(runner.current()?.phase).toBe('stopped')
  })

  test('T-SPC-UNIT-IMP-18 a lost connection is waited out, longer each time, and then it goes on', async () => {
    const { runner, pauses, phases, calls } = harness([
      document('committing', 35),
      new Offline(),
      new Offline(),
      document('committed', null),
    ])

    runner.start(ID, 'America/Bogota')
    await settle()
    expect(runner.current()?.phase).toBe('waiting')
    // What already came back is still what the screen shows.
    expect(runner.current()?.document?.pending_count).toBe(35)
    expect(pauses.map((pause) => pause.ms)).toEqual([2000])

    pauses[0]?.then()
    await settle()
    expect(pauses.map((pause) => pause.ms)).toEqual([2000, 4000])

    pauses[1]?.then()
    await settle()
    expect(calls()).toBe(4)
    expect(runner.current()?.phase).toBe('done')
    expect(phases).toContain('waiting')
    expect(pauseBefore(1)).toBe(2000)
    expect(pauseBefore(9)).toBe(30_000)
  })

  test('T-SPC-UNIT-IMP-19 asking, or coming back to the app, tries at once', async () => {
    const { runner, pauses, calls } = harness([new Offline(), document('committed', null)])

    runner.start(ID, 'America/Bogota')
    await settle()
    expect(runner.current()?.phase).toBe('waiting')

    runner.hurry()
    await settle()

    expect(pauses[0]?.cancelled).toBe(true)
    expect(calls()).toBe(2)
    expect(runner.current()?.phase).toBe('done')
  })

  test('T-SPC-UNIT-IMP-20 a refusal is not asked again, and she can ask herself', async () => {
    const { runner, pauses, calls } = harness([new Error('refused'), document('committed', null)])

    runner.start(ID, 'America/Bogota', document('committing', 35))
    await settle()
    expect(runner.current()?.phase).toBe('stopped')
    expect(runner.current()?.document?.pending_count).toBe(35)
    expect(pauses).toHaveLength(0)

    runner.start(ID, 'America/Bogota')
    await settle()
    expect(calls()).toBe(2)
    expect(runner.current()?.phase).toBe('done')
  })

  test('T-SPC-UNIT-IMP-21 starting twice is one run, and forgetting it ends the loop', async () => {
    const { runner, settled, calls } = harness([new Offline(), document('committing', 10)])

    runner.start(ID, 'America/Bogota')
    runner.start(ID, 'America/Bogota')
    await settle()
    expect(calls()).toBe(1)

    runner.forget()
    await settle()
    expect(runner.current()).toBeUndefined()
    expect(calls()).toBe(1)
    expect(settled).toEqual([ID])
  })
})
