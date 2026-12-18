/**
 * `T-SP-LIB-01..04, 06, 07` — that the catalogue is walked once for the whole flow, that a
 * failure does not stick to it, and that Hoy reads the muscles without the movements.
 */

import { beforeEach, describe, expect, test } from 'bun:test'

import type { ContentFlow, Movement } from './content'
import { forgetExerciseLibrary, readExerciseLibrary, readMuscleTerms } from './exercise-library'

const MOVEMENT: Movement = {
  id: 'm-1',
  discipline_code: 'strength',
  name: 'Sentadilla con barra',
  muscles: ['quadriceps'],
  equipment: ['barbell'],
} as Movement

function flowThatCounts(failing?: 'movements' | 'muscles') {
  const calls = { movements: 0, muscles: 0, equipment: 0 }
  const flow = {
    searchMovements: () => {
      calls.movements += 1
      return failing === 'movements'
        ? Promise.reject(new Error('sin señal'))
        : Promise.resolve([MOVEMENT])
    },
    readMuscles: () => {
      calls.muscles += 1
      return failing === 'muscles' ? Promise.reject(new Error('sin señal')) : Promise.resolve([])
    },
    readEquipment: () => {
      calls.equipment += 1
      return Promise.resolve([])
    },
  } as unknown as ContentFlow
  return { flow, calls }
}

describe('the catalogue behind the picking flow', () => {
  beforeEach(() => {
    forgetExerciseLibrary()
  })

  test('T-SP-LIB-01 three screens asking is one walk of the cursor', async () => {
    const { flow, calls } = flowThatCounts()

    const library = await readExerciseLibrary(flow)
    await readExerciseLibrary(flow)
    await readExerciseLibrary(flow)

    expect(calls).toEqual({ movements: 1, muscles: 1, equipment: 1 })
    expect(library.movements).toEqual([MOVEMENT])
  })

  test('T-SP-LIB-02 two screens mounting at once share the one in flight', async () => {
    const { flow, calls } = flowThatCounts()

    await Promise.all([readExerciseLibrary(flow), readExerciseLibrary(flow)])

    expect(calls.movements).toBe(1)
  })

  test('T-SP-LIB-03 a failure is not remembered, or one bad moment stays broken', async () => {
    const failing = flowThatCounts('movements')
    await expect(readExerciseLibrary(failing.flow)).rejects.toThrow('sin señal')

    const working = flowThatCounts()
    await readExerciseLibrary(working.flow)

    expect(working.calls.movements).toBe(1)
  })

  test('T-SP-LIB-04 forgetting it sends the next read out again', async () => {
    const { flow, calls } = flowThatCounts()
    await readExerciseLibrary(flow)

    await readMuscleTerms(flow)

    forgetExerciseLibrary()
    await readExerciseLibrary(flow)
    await readMuscleTerms(flow)

    expect(calls.movements).toBe(2)
    // The library read once each time and the muscles alone once each time.
    expect(calls.muscles).toBe(4)
  })

  test('T-SP-LIB-06 Hoy lights its figures from the muscles, without walking the movements', async () => {
    // TECH-394: Hoy walked four pages of movements to read the one list it draws with,
    // and each page took six to nine seconds in production.
    const { flow, calls } = flowThatCounts()

    await readMuscleTerms(flow)
    await readMuscleTerms(flow)

    expect(calls).toEqual({ movements: 0, muscles: 1, equipment: 0 })
  })

  test('T-SP-LIB-07 and a failed read of them is not remembered either', async () => {
    const failing = flowThatCounts('muscles')
    await expect(readMuscleTerms(failing.flow)).rejects.toThrow('sin señal')

    const working = flowThatCounts()
    await readMuscleTerms(working.flow)

    expect(working.calls.muscles).toBe(1)
  })
})
