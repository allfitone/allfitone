import { describe, expect, test } from 'bun:test'

import { tipAnswer, tipLine, tipMoment } from './client-session-tips'
import type { ClientSessionTip } from './studio-api'

const lowered: ClientSessionTip = {
  movement_id: '019f1400-0000-7000-8000-000000000301',
  movement_name: 'Press de banca',
  kind: 'lower',
  after_set: 3,
  load_value: 60,
  suggested_load_value: 55,
  load_unit_code: 'kg',
  target_reps: 8,
  achieved_reps: 6,
  answer: 'used',
}
const plain = { ...lowered, suggested_load_value: null, answer: null }

describe('what was advised in a session, read by her coach', () => {
  test('T-STU-UNIT-TIP-01 says when, what she did, what was suggested and what she did with it', () => {
    expect(tipMoment(lowered)).toBe('Press de banca · después de la serie 3')
    expect(tipLine(lowered)).toBe('Hizo 6 de 8 repeticiones con 60 kg. Spot sugirió bajar a 55 kg.')
    expect(tipAnswer(lowered)).toBe('Lo usó')
    expect(tipAnswer({ ...lowered, answer: 'kept' })).toBe('Siguió igual')
  })

  test('T-STU-UNIT-TIP-02 each kind reads whole, and no answer claims nothing', () => {
    expect(
      tipLine({ ...lowered, kind: 'raise', achieved_reps: 10, suggested_load_value: 62.5 }),
    ).toBe('Hizo 10 de 8 repeticiones con 60 kg. Spot sugirió subir a 62,5 kg.')
    const start = { ...lowered, kind: 'start' as const, after_set: 0, achieved_reps: null }
    expect(tipMoment(start)).toBe('Press de banca · al empezar')
    expect(tipLine({ ...start, suggested_load_value: 62.5 })).toBe(
      'La última vez hizo todas las series con 60 kg. Spot sugirió probar 62,5 kg.',
    )
    expect(tipLine({ ...plain, kind: 'hold', achieved_reps: 8 })).toContain('quedarse en 60 kg')
    expect(tipLine({ ...plain, kind: 'rest' })).toContain('repetir con 60 kg')
    expect(tipLine({ ...plain, kind: 'record', target_reps: null, achieved_reps: 1 })).toBe(
      'Hizo 1 repetición con 60 kg. Spot le avisó que estaba cerca de su mejor serie con esa carga.',
    )
    expect(tipAnswer(plain)).toBeNull()
  })

  test('T-STU-UNIT-TIP-03 what was aimed at before the first set, and the good news after one', () => {
    const light = { ...plain, load_value: 20, target_reps: null }
    const aim = { ...light, kind: 'aim' as const, after_set: 0, achieved_reps: null }
    expect(tipMoment(aim)).toBe('Press de banca · al empezar')
    expect(tipLine(aim)).toBe('Spot sugirió hacer una repetición más que la última vez con 20 kg.')
    expect(tipLine({ ...light, kind: 'improved', after_set: 1, achieved_reps: 11 })).toBe(
      'Hizo 11 repeticiones con 20 kg. Spot le dijo que mejoró frente a la última vez.',
    )
  })
})
