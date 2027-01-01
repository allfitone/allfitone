import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import type { Goals } from './nutrition'
import { programNutritionCopy, replacesGoal } from './program-nutrition'

const es = textFor('es').training.nutrition
const en = textFor('en').training.nutrition

const nutrition = {
  goal_code: 'build_muscle' as const,
  targets: [
    {
      nutrient_code: 'energy' as const,
      mode: 'range' as const,
      minimum: 2800,
      maximum: 3100,
      exact: null,
      unit: 'kcal' as const,
    },
    {
      nutrient_code: 'protein' as const,
      mode: 'exact' as const,
      minimum: null,
      maximum: null,
      exact: 160,
      unit: 'g' as const,
    },
    {
      nutrient_code: 'carbohydrates' as const,
      mode: 'exact' as const,
      minimum: null,
      maximum: null,
      exact: 360,
      unit: 'g' as const,
    },
    {
      nutrient_code: 'fat' as const,
      mode: 'exact' as const,
      minimum: null,
      maximum: null,
      exact: 70,
      unit: 'g' as const,
    },
  ],
}

describe("the programme's nutrition, as the detail says it", () => {
  test('T-SPC-UNIT-308 energy as a range of kcal, and what the goal is for', () => {
    const copy = programNutritionCopy(nutrition, 5, 'es', es)
    expect(copy.energy).toBe('2.800–3.100')
    expect(copy.purpose).toBe('Para ganar músculo con 5 días por semana')
  })

  test('T-SPC-UNIT-309 the three macros in order, each with its share of the energy', () => {
    const copy = programNutritionCopy(nutrition, 5, 'es', es)
    expect(copy.macros.map((macro) => [macro.code, macro.value, macro.label])).toEqual([
      ['protein', '160 g', 'Proteína'],
      ['carbohydrates', '360 g', 'Carbos'],
      ['fat', '70 g', 'Grasa'],
    ])
    // 160 g × 4 kcal of the 2.950 kcal midpoint.
    expect(copy.macros[0]?.share).toBeCloseTo(640 / 2950)
  })

  test('T-SPC-UNIT-310 a goal for a race or for staying fit says so', () => {
    expect(
      programNutritionCopy({ ...nutrition, goal_code: 'run_a_race' }, 4, 'es', es).purpose,
    ).toBe('Para preparar una carrera con 4 días por semana')
    expect(
      programNutritionCopy({ ...nutrition, goal_code: 'lose_weight' }, 1, 'es', es).purpose,
    ).toBe('Para perder grasa con 1 día por semana')
  })
})

describe('what taking the goal of a programme replaces (TECH-464)', () => {
  const goal = { goal_version_id: 'one' } as unknown as NonNullable<Goals['active']>

  test('T-SPC-UNIT-1063 it replaces a goal only when she has one in force', () => {
    expect(replacesGoal({ active: goal, proposals: [] })).toBe(true)
    expect(replacesGoal({ active: null, proposals: [] })).toBe(false)
    // One that somebody proposed is not hers yet.
    expect(replacesGoal({ active: null, proposals: [goal] })).toBe(false)
    expect(replacesGoal(undefined)).toBe(false)
  })
})

describe("the programme's nutrition in English (TECH-44)", () => {
  test('T-SP-PROGRAM-27 the purpose and the macros read in English, figures grouped as English does', () => {
    const copy = programNutritionCopy(nutrition, 1, 'en', en)
    expect(copy.energy).toBe('2,800–3,100')
    expect(copy.purpose).toBe('To build muscle, training 1 day a week')
    expect(copy.macros.map((macro) => macro.label)).toEqual(['Protein', 'Carbs', 'Fat'])
  })
})
