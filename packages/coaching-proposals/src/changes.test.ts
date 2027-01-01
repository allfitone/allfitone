import { describe, expect, test } from 'bun:test'

import { allowedChanges, problemWith, silenceOf, type Situation, type Step } from './changes.js'
import { BODY_AREAS } from './guide.js'

const BENCH: Step = {
  sets: 4,
  reps: 8,
  load: { value: 80, unit: 'kg' },
  muscles: ['chest', 'triceps', 'shoulders'],
}

const stalled = (changes: Partial<Situation> = {}): Situation => ({
  signal: 'stalled-progress',
  decider: 'professional',
  step: BENCH,
  adherence: 11 / 12,
  weeksInProgram: 10,
  starting: false,
  weeksOfDrop: 0,
  daysAway: 3,
  daysSinceManualChange: null,
  daysSinceDismissal: null,
  turnedDown: [],
  tried: {},
  discomforts: [],
  ...changes,
})
const dropped = (changes: Partial<Situation> = {}): Situation =>
  stalled({ signal: 'performance-drop', weeksOfDrop: 2, ...changes })

const load = (to: number) => ({ kind: 'target_load', to }) as const
const reps = (to: number) => ({ kind: 'target_reps', to }) as const
const sets = (to: number) => ({ kind: 'target_sets', to }) as const

describe('what the adjustment guide admits (ADR-057)', () => {
  test('T-CPR-UNIT-01 a stalled exercise takes 5 to 10 % off or adds up to two repetitions', () => {
    expect(allowedChanges(stalled())).toEqual([load(75), load(72.5), reps(9), reps(10)])
  })

  test('T-CPR-UNIT-02 who trains alone has the shorter range', () => {
    expect(allowedChanges(stalled({ decider: 'self' }))).toEqual([load(75), reps(9)])
  })

  test('T-CPR-UNIT-03 a drop takes load or one set off, and never adds', () => {
    expect(allowedChanges(dropped())).toEqual([load(75), load(72.5), sets(3)])
    expect(allowedChanges(dropped({ step: { ...BENCH, sets: 2 } }))).toEqual([load(75), load(72.5)])
  })

  test('T-CPR-UNIT-04 a load is a multiple of its unit, inside the range or not at all', () => {
    const at = (value: number, unit: string) =>
      allowedChanges(stalled({ step: { ...BENCH, reps: null, load: { value, unit } } }))
    expect(at(50, 'kg')).toEqual([load(47.5), load(45)])
    expect(at(185, 'lb')).toEqual([load(175), load(170)])
    expect(at(20, 'kg')).toEqual([])
    expect(at(0, 'kg')).toEqual([])
    expect(at(80, 'stone')).toEqual([])
  })

  test('T-CPR-UNIT-05 no load ever goes up or stays, whatever the plan says', () => {
    for (let value = 0; value <= 300; value += 1.25) {
      for (const unit of ['kg', 'lb']) {
        const step = { ...BENCH, load: { value, unit } }
        for (const situation of [stalled({ step }), dropped({ step, decider: 'self' })]) {
          for (const change of allowedChanges(situation)) {
            if (change.kind !== 'target_load') continue
            expect(change.to).toBeLessThanOrEqual(value * 0.95 + 1e-6)
            expect(change.to).toBeGreaterThanOrEqual(value * 0.9 - 1e-6)
          }
        }
      }
    }
  })

  test('T-CPR-UNIT-06 a declared discomfort adds nothing to the exercises of its area', () => {
    const adds = (discomforts: Situation['discomforts'], step = BENCH) =>
      allowedChanges(stalled({ discomforts, step })).some((change) => change.kind === 'target_reps')
    expect(adds(['shoulder'])).toBe(false)
    expect(adds(['knee'])).toBe(true)
    expect(adds([null])).toBe(false)
    for (const area of BODY_AREAS) {
      expect(adds([area], { ...BENCH, muscles: ['whole_body'] })).toBe(false)
    }
    expect(allowedChanges(stalled({ discomforts: ['shoulder'] }))).toEqual([load(75), load(72.5)])
  })

  test('T-CPR-UNIT-07 the guide says when to propose nothing, and why', () => {
    const cases = [
      [stalled({ adherence: 0.74 }), 'low-adherence'],
      [stalled({ adherence: null }), 'low-adherence'],
      [stalled({ weeksInProgram: 5 }), 'new-program'],
      [stalled({ starting: true, weeksInProgram: 11 }), 'starting-out'],
      [dropped({ weeksOfDrop: 1 }), 'single-drop'],
      [dropped({ daysAway: 14 }), 'back-from-a-break'],
      [stalled({ daysSinceManualChange: 7 }), 'changed-by-hand'],
      [dropped({ daysSinceDismissal: 14 }), 'dismissed-lately'],
      [stalled({ step: { ...BENCH, load: null, reps: null } }), 'nothing-fits'],
      [stalled({ step: { ...BENCH, load: null, reps: 2 } }), 'nothing-fits'],
    ] as const
    for (const [situation, reason] of cases) {
      expect(silenceOf(situation)).toBe(reason)
      expect(allowedChanges(situation)).toEqual([])
    }
    for (const situation of [
      stalled({ adherence: 0.75, weeksInProgram: 6 }),
      stalled({ starting: true, weeksInProgram: 12 }),
      stalled({ daysSinceManualChange: 8, daysSinceDismissal: 15 }),
      dropped({ adherence: 0.2, weeksInProgram: 1, daysAway: 13 }),
    ]) {
      expect(silenceOf(situation)).toBeNull()
    }
  })

  test('T-CPR-UNIT-42 a kind of change somebody disagreed with is not offered', () => {
    expect(allowedChanges(stalled({ turnedDown: ['target_load'] }))).toEqual([reps(9), reps(10)])
    expect(allowedChanges(dropped({ turnedDown: ['target_sets'] }))).toEqual([load(75), load(72.5)])
    const all = dropped({ turnedDown: ['target_load', 'target_sets'] })
    expect([silenceOf(all), allowedChanges(all)]).toEqual(['turned-down', []])
    expect(problemWith([load(75)], stalled({ turnedDown: ['target_load'] }))).toBe(
      'outside-the-guide',
    )
    // One that leaves nothing by itself is not somebody's decision.
    const bare = { ...BENCH, load: null, reps: null }
    expect(silenceOf(stalled({ step: bare, turnedDown: ['target_load'] }))).toBe('nothing-fits')
  })

  test('T-CPR-UNIT-43 how it went the last time takes nothing off the list', () => {
    expect(allowedChanges(stalled({ tried: { target_load: 'did not help' } }))).toEqual(
      allowedChanges(stalled()),
    )
  })

  test('T-CPR-UNIT-08 a draft is held to the list', () => {
    expect(problemWith([load(75)], stalled())).toBeNull()
    expect(problemWith([load(75), sets(3)], dropped())).toBeNull()
    expect(problemWith([], stalled())).toBe('no-change')
    expect(problemWith([load(75), reps(9), sets(3)], stalled())).toBe('too-many-changes')
    expect(problemWith([load(75), load(72.5)], stalled())).toBe('repeated-kind')
    for (const change of [load(82.5), load(80), load(76), load(70), reps(11), sets(3)]) {
      expect(problemWith([change], stalled())).toBe('outside-the-guide')
    }
    expect(problemWith([load(75)], stalled({ adherence: 0.5 }))).toBe('outside-the-guide')
  })
})
