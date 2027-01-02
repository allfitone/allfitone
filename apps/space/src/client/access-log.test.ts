import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import { accessDays, type AccessEvent } from './access-log'

const text = textFor('es')
const NOW = new Date('2027-01-01T20:00:00.000Z')
const ZONE = 'America/Bogota'

function event(overrides: Partial<AccessEvent> = {}): AccessEvent {
  return {
    occurred_at: '2026-12-31T23:42:10.000Z',
    actor: { kind: 'professional', display_name: 'Carlos Mesa' },
    organization: { id: '019c8000-0000-7000-8000-000000000101', display_name: 'Allfit Gym' },
    attendance: 'holder',
    access_mode: 'live',
    scope_code: 'prior_training_history',
    scope_version: 1,
    resource: 'client_training',
    result: 'allowed',
    purpose: null,
    ...overrides,
  }
}

const said = (events: readonly AccessEvent[], words = text) =>
  accessDays(events, NOW, ZONE, words).map((day) => [
    day.title,
    ...day.lines.map((line) =>
      [line.name, line.what, line.detail, line.time].filter(Boolean).join(' | '),
    ),
  ])

describe('who has opened her data', () => {
  test('T-SPC-UNIT-1092 by day in the zone of the phone, each line with its time', () => {
    expect(
      said([
        event({ occurred_at: '2027-01-01T14:05:00.000Z' }),
        event(),
        event({ occurred_at: '2026-12-30T16:09:00.000Z', scope_code: 'relationship_training' }),
        event({ occurred_at: '2025-12-30T16:09:00.000Z' }),
      ]),
    ).toEqual([
      ['Hoy', 'Carlos Mesa | Tu historial previo | 09:05'],
      ['Ayer', 'Carlos Mesa | Tu historial previo | 18:42'],
      ['Miércoles 30 de diciembre', 'Carlos Mesa | Tu entrenamiento con ellos | 11:09'],
      ['Martes 30 de diciembre de 2025', 'Carlos Mesa | Tu historial previo | 11:09'],
    ])
  })

  test('T-SPC-UNIT-1093 what one person reads in a minute is one line that names it all', () => {
    const at = (second: string) => `2026-12-31T23:42:${second}.000Z`
    expect(
      said([
        event({ occurred_at: at('12') }),
        event({ occurred_at: at('11'), actor: { kind: 'professional', display_name: 'Sara' } }),
        event({ occurred_at: at('10'), scope_code: 'nutrition_intake' }),
        event({ occurred_at: at('09') }),
      ]),
    ).toEqual([
      [
        'Ayer',
        'Carlos Mesa | Tu historial previo y tus comidas | 18:42',
        'Sara | Tu historial previo | 18:42',
      ],
    ])
  })

  test('T-SPC-UNIT-1094 a refused attempt never reads as a reading, nor joins one', () => {
    expect(said([event(), event({ result: 'denied' })])).toEqual([
      [
        'Ayer',
        'Carlos Mesa | Tu historial previo | 18:42',
        'Carlos Mesa | Intentó abrir tu historial previo | 18:42',
      ],
    ])
  })

  test('T-SPC-UNIT-1095 Spot says what it read, what for and for which gym (HU-SP-128)', () => {
    const spot = { kind: 'assistant' as const, display_name: null }
    expect(
      said([
        event({ actor: spot, purpose: 'assistant_for_professional' }),
        event({ actor: spot, purpose: 'assistant_for_person', organization: null }),
        event({ actor: spot, purpose: 'assistant_for_person', result: 'denied' }),
      ]),
    ).toEqual([
      [
        'Ayer',
        'Spot | Para ayudar a tu coach de Allfit Gym | Leyó tu historial previo | 18:42',
        'Spot | Para ayudarte a ti | Leyó tu historial previo | 18:42',
        'Spot | Para ayudarte a ti | Intentó abrir tu historial previo | 18:42',
      ],
    ])
  })

  test('T-SPC-UNIT-1096 the Allfit One team is said to be the team, by name', () => {
    const team = {
      actor: { kind: 'allfit_team' as const, display_name: 'Laura Ruiz' },
      organization: null,
      access_mode: 'break_glass' as const,
      attendance: null,
    }
    expect(said([event({ ...team, scope_code: null, scope_version: null })])).toEqual([
      ['Ayer', 'Laura Ruiz | Equipo de Allfit One: datos de tu cuenta | 18:42'],
    ])
  })

  test('T-SPC-UNIT-1097 a category this version does not know never shows its code', () => {
    const unknown = event({ scope_code: 'sleep_history' as AccessEvent['scope_code'] })
    expect(said([unknown])).toEqual([['Ayer', 'Carlos Mesa | Datos de tu cuenta | 18:42']])
    expect(said([event({ actor: { kind: 'professional', display_name: null } })])[0]?.[1]).toBe(
      'Alguien de Allfit Gym | Tu historial previo | 18:42',
    )
  })

  test('T-SPC-UNIT-1098 in English too', () => {
    expect(said([event({ result: 'denied' })], textFor('en'))).toEqual([
      ['Yesterday', 'Carlos Mesa | Tried to open your past training | 18:42'],
    ])
  })
})
