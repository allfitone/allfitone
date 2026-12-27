import { describe, expect, test } from 'bun:test'

import { homeFood } from './home-food'
import type { GoalTarget } from './nutrition'

const exact: GoalTarget = {
  nutrient_code: 'energy',
  mode: 'exact',
  minimum: null,
  maximum: null,
  exact: 2400,
  unit: 'kcal',
}
const range: GoalTarget = {
  nutrient_code: 'energy',
  mode: 'range',
  minimum: 2400,
  maximum: 2700,
  exact: null,
  unit: 'kcal',
}

describe('the food line of Inicio', () => {
  test('T-SPC-UNIT-968 without a goal it says what she ate today and invites her to set one', () => {
    expect(homeFood(undefined, 854.4, 'es')).toEqual({
      figure: '854',
      line: 'Hoy',
      share: null,
      over: false,
      setGoal: true,
    })
  })

  test('T-SPC-UNIT-969 against a range it says what Comida says: what is missing for the minimum', () => {
    expect(homeFood(range, 290, 'es')).toEqual({
      figure: '2.110',
      line: 'Te faltan para tu mínimo',
      share: 0.12,
      over: false,
      setGoal: false,
    })
    // Inside the range the ring is full and the line counts down to the maximum.
    expect(homeFood(range, 2500, 'es')).toMatchObject({
      figure: '200',
      line: 'Margen hasta tu máximo',
      share: 1,
      over: false,
    })
    expect(homeFood(range, 2900, 'es')).toMatchObject({
      figure: '200',
      line: 'Por encima de tu máximo',
      share: 1,
      over: true,
    })
  })

  test('T-SPC-UNIT-970 against a single figure it counts what is left for today', () => {
    expect(homeFood(exact, 600, 'es')).toEqual({
      figure: '1.800',
      line: 'Restante para hoy',
      share: 0.25,
      over: false,
      setGoal: false,
    })
    expect(homeFood(exact, 600, 'en')).toMatchObject({ figure: '1,800', line: 'Left for today' })
  })
})
