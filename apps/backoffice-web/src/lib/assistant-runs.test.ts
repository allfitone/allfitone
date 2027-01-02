import { describe, expect, test } from 'bun:test'

import {
  WRITERS,
  changeLine,
  reasonLabel,
  runsHeadline,
  runsMessage,
  textAddressee,
  usd,
  type AssistantRuns,
  type AssistantShadowText,
} from './assistant-runs'

const runs = (summary: Partial<AssistantRuns['summary']> = {}): AssistantRuns => ({
  generated_at: '2026-12-24T12:00:00.000Z',
  days_needed: 14,
  without_model_limit: 0.2,
  refused_limit: 0.15,
  proposals_needed: 30,
  summary: {
    days_counted: 9,
    runs: 76,
    by_model: 64,
    by_rule: 9,
    cancelled: 3,
    broken: 0,
    without_model_share: 0.1233,
    drafts: 71,
    refused_share: 0.0986,
    proposals_in_shadow: 21,
    cost_usd: 0.8742,
    verdict: 'waiting',
    ...summary,
  },
  days: [],
  reasons: [],
  texts: [],
})

const text = (overrides: Partial<AssistantShadowText> = {}): AssistantShadowText => ({
  id: '019a5000-0000-7000-8000-000000000201',
  kind: 'proposal',
  written_by: 'model',
  written_on: '2026-12-24',
  signal_kind: 'stalled-progress',
  recipient: 'professional',
  language: 'es',
  message: 'Tu cliente no mejora en Press de banca.',
  for_person: null,
  changes: [],
  ...overrides,
})

describe('what the runs let the team do', () => {
  test('before the first run it says that there is none, and counts nothing', () => {
    const none = runsHeadline(runs({ days_counted: 0, runs: 0, proposals_in_shadow: 0 }))
    expect([none.variant, none.title]).toEqual(['info', 'Spot no ha hecho ninguna ejecución'])
  })

  test('counts the days and the proposals that are missing, each in its number', () => {
    expect(runsHeadline(runs()).title).toBe('Faltan 5 días por medir y 9 propuestas por escribir')
    expect(runsHeadline(runs({ days_counted: 13, proposals_in_shadow: 30 })).title).toBe(
      'Falta 1 día por medir',
    )
    expect(runsHeadline(runs({ days_counted: 14, proposals_in_shadow: 29 })).title).toBe(
      'Falta 1 propuesta por escribir',
    )
  })

  test('more proposals than needed are not days that are missing', () => {
    expect(runsHeadline(runs({ days_counted: 8, proposals_in_shadow: 35 })).title).toBe(
      'Faltan 6 días por medir',
    )
  })

  test('inside the limits it leaves the reading, which no figure does', () => {
    const met = runsHeadline(runs({ days_counted: 14, proposals_in_shadow: 31, verdict: 'met' }))
    expect([met.variant, met.title]).toEqual(['success', 'Se cumplen los tres límites'])
    expect(met.detail).toContain('quien firma la guía')
  })

  test('over a limit it says which, with the figure and the most it may be', () => {
    const broken = runsHeadline(runs({ broken: 1, verdict: 'exceeded' }))
    expect([broken.variant, broken.title]).toEqual(['warning', 'Hay ejecuciones rotas'])
    expect(broken.detail).toBe('1 ejecución se abandonó después de todos los intentos.')

    const both = runsHeadline(
      runs({ without_model_share: 0.31, refused_share: 0.2, verdict: 'exceeded' }),
    )
    expect(both.title).toBe('Spot está sobre un límite')
    expect(both.detail).toBe(
      'El 31\u00a0% de los textos se escribió sin modelo (debe ser menos del 20\u00a0%); la revisión rechazó el 20\u00a0% de los borradores (debe ser menos del 15\u00a0%).',
    )

    const atIt = runsHeadline(runs({ without_model_share: 0.2, verdict: 'exceeded' }))
    expect(atIt.detail).toBe(
      'El 20\u00a0% de los textos se escribió sin modelo (debe ser menos del 20\u00a0%).',
    )
  })
})

describe('a text in shadow', () => {
  test('says what it is and who would read it, never as it is stored', () => {
    expect(textAddressee(text())).toBe('Propuesta para el profesional')
    expect(textAddressee(text({ kind: 'notice', recipient: 'self', language: 'en' }))).toBe(
      'Aviso para la persona, en inglés',
    )
    expect([WRITERS.model.label, WRITERS.rule.label]).toEqual(['Modelo', 'Regla'])
  })

  test('names each change with its unit, and a count with none', () => {
    expect(changeLine({ kind: 'target_load', from: 80, to: 72.5, unit: 'kg' })).toBe(
      'Carga: de 80\u00a0kg a 72,5\u00a0kg',
    )
    expect(changeLine({ kind: 'target_sets', from: 4, to: 3, unit: null })).toBe('Series: de 4 a 3')
  })
})

describe('why a run did not end in a text of a model', () => {
  test('is said in words', () => {
    expect(reasonLabel('not-for-a-model')).toBe('Ejercicio propio o sin cifras')
    expect(reasonLabel('day-ceiling')).toBe('Se alcanzó el tope de gasto del día')
  })
})

describe('what the runs cost', () => {
  test('is cents, and what rounds to nothing does not read as free', () => {
    expect([usd(0), usd(0.8742), usd(12.5)]).toEqual([
      'USD\u00a00,00',
      'USD\u00a00,87',
      'USD\u00a012,50',
    ])
    expect(usd(0.004)).toBe('Menos de USD\u00a00,01')
  })
})

describe('when the screen cannot be read', () => {
  test('a refusal names the duty that opens it', () => {
    expect(runsMessage('forbidden')).toContain('«Ver métricas de plataforma»')
    expect(runsMessage('anything-else')).toBe('No se pudieron leer las ejecuciones.')
  })
})
