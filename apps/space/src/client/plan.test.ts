import { describe, expect, test } from 'bun:test'

import {
  comparisonRows,
  limitOf,
  openTo,
  opens,
  saidOf,
  saleLines,
  upgradeCopy,
  visibleFrom,
} from './plan'
import type { ProFeature } from './pro'
import { textFor } from '../i18n'

const es = textFor('es').plans
const en = textFor('en').plans

const feature = (code: string, enabled: boolean, limit_value: number | null): ProFeature => ({
  code,
  name: code,
  unit: null,
  enabled,
  limit_value,
})

const FREE: ProFeature[] = [
  feature('training_history_months', true, 1),
  feature('nutrition_history_months', true, 1),
  feature('active_personal_programs', true, 1),
  feature('own_routines', true, 3),
  feature('routine_duplication', false, null),
  feature('full_program_catalogue', false, null),
  feature('period_analysis', false, null),
  feature('body_measurements', false, null),
  feature('body_photos', false, null),
  feature('meal_photo_recognition', false, null),
]
const PRO: ProFeature[] = FREE.map((one) => feature(one.code, true, null))

describe('what a plan opens', () => {
  test('T-SPC-UNIT-PLAN-10 a function the plan declares closed is closed', () => {
    expect(opens(FREE, 'routine_duplication')).toBe(false)
    expect(opens(PRO, 'routine_duplication')).toBe(true)
  })

  test('T-SPC-UNIT-PLAN-11 a function the plan does not declare limits nothing', () => {
    expect(opens([], 'body_photos')).toBe(true)
    expect(limitOf([], 'own_routines')).toBeNull()
  })

  test('T-SPC-UNIT-PLAN-12 a limit is the number the plan declares, null when unlimited', () => {
    expect(limitOf(FREE, 'own_routines')).toBe(3)
    expect(limitOf(PRO, 'own_routines')).toBeNull()
  })

  test('T-SPC-UNIT-PLAN-13 the visible history starts a month back, at the start of the day', () => {
    expect(visibleFrom(FREE, 'training_history_months', new Date(2026, 9, 25, 15, 30))).toEqual(
      new Date(2026, 8, 25),
    )
    expect(visibleFrom(PRO, 'training_history_months', new Date(2026, 9, 25))).toBeNull()
  })
})

describe('the upgrade sheet', () => {
  test('T-SPC-UNIT-PLAN-14 says what Pro opens for the function that was refused', () => {
    expect(upgradeCopy('own_routines', FREE, es)).toEqual({
      title: 'Rutinas sin límite',
      body: 'Con Gratis guardas hasta 3 rutinas propias. Con Pro, las que quieras: las que ya tienes se quedan.',
    })
    expect(upgradeCopy('training_history_months', FREE, es).body).toContain('sigue guardado')
    expect(upgradeCopy('own_routines', FREE, en)).toEqual({
      title: 'Unlimited routines',
      body: 'On Free you keep up to 3 routines of your own. With Pro, as many as you like: the ones you have stay.',
    })
    expect(upgradeCopy('training_history_months', FREE, en).body).toBe(
      'On Free you see the last month. Everything older is still kept: with Pro you see it again.',
    )
  })

  test('T-SPC-UNIT-PLAN-15 a function the app does not know yet still gets a sentence', () => {
    expect(upgradeCopy('partner_programs', FREE, es).title).toBe('Esto es parte de Pro')
    expect(upgradeCopy('partner_programs', FREE, en).title).toBe('This is part of Pro')
  })
})

describe('the comparison', () => {
  test('T-SPC-UNIT-PLAN-16 every row says what each plan gives, from the catalogue', () => {
    const rows = comparisonRows(FREE, PRO, es)
    const history = rows.find((row) => row.key === 'training_history_months')
    const routines = rows.find((row) => row.key === 'own_routines')
    expect(history).toEqual({
      key: 'training_history_months',
      label: 'Historial',
      free: 'Último mes',
      pro: 'Completo',
    })
    expect(routines).toEqual({
      key: 'own_routines',
      label: 'Rutinas propias',
      free: 'Hasta 3',
      pro: 'Sin límite',
    })
    expect(comparisonRows(FREE, PRO, en).find((row) => row.key === 'own_routines')).toEqual({
      key: 'own_routines',
      label: 'Routines of your own',
      free: 'Up to 3',
      pro: 'Unlimited',
    })
  })

  test('T-SPC-UNIT-PLAN-17 what is always free reads as included in both', () => {
    const privacy = comparisonRows(FREE, PRO, es).find((row) => row.key === 'privacy')
    expect(privacy).toEqual({
      key: 'privacy',
      label: 'Privacidad y tus datos',
      free: true,
      pro: true,
    })
  })
})

describe('a function the server refused', () => {
  const CODE = 'period_analysis'

  test('T-SPC-UNIT-988 stays closed only while the plan says what it said when it was refused', () => {
    // Before the plan answers the function is open, and that is when Gratis is refused.
    expect(openTo(saidOf([], CODE), undefined)).toBe(true)
    const refusal = { under: saidOf([], CODE) }
    expect(openTo(saidOf([], CODE), refusal)).toBe(false)
    // The plan then says closed, which closes it whatever was refused.
    expect(openTo(saidOf(FREE, CODE), refusal)).toBe(false)
    // She goes Pro: the plan's word changed, so the old refusal no longer counts.
    expect(openTo(saidOf(PRO, CODE), refusal)).toBe(true)
    // A refusal under a plan that says open stands: the server knows what the phone has not heard.
    expect(openTo(saidOf(PRO, CODE), { under: true })).toBe(false)
  })
})

describe('the price of Pro with large text (TECH-465)', () => {
  const PRICE = '$ 39.900/mes'
  /** How Android hands over its own step of 1.3, which it keeps in 32 bits. */
  const ANDROID_LARGE = 1.2999999523162842
  const RENEWAL = 'Se renueva cada mes hasta que lo canceles en Google Play.'

  test('T-SPC-UNIT-1066 the price leaves the button when its one line would cut it', () => {
    expect(saleLines(PRICE, RENEWAL, 1, es)).toEqual({
      label: 'Hazte Pro · $ 39.900/mes',
      note: RENEWAL,
    })
    for (const fontScale of [ANDROID_LARGE, 1.3, 2]) {
      expect(saleLines(PRICE, RENEWAL, fontScale, es)).toEqual({
        label: 'Hazte Pro',
        note: `${PRICE}. ${RENEWAL}`,
      })
    }
  })

  test('T-SPC-UNIT-1067 with no price from the store, nothing is said of it at any size', () => {
    for (const fontScale of [1, 2]) {
      expect(saleLines(undefined, RENEWAL, fontScale, es)).toEqual({
        label: 'Hazte Pro',
        note: RENEWAL,
      })
    }
  })
})
