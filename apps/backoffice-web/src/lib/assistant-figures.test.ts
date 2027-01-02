import { describe, expect, test } from 'bun:test'

import {
  duration,
  figuresHeadline,
  figuresMessage,
  figuresRows,
  fiveFigures,
  type AssistantFigures,
  type AssistantFiguresLine,
} from './assistant-figures'

const line = (overrides: Partial<AssistantFiguresLine> = {}): AssistantFiguresLine => ({
  availability: 'available',
  decided: 12,
  confirmed: 7,
  dismissed: 5,
  expired: 2,
  confirmed_share: 0.583,
  confirmed_with_values: 6,
  confirmed_unadjusted: 4,
  unadjusted_share: 0.667,
  hours_to_decision: 9.5,
  measured: 4,
  improved: 3,
  improved_share: 0.75,
  notes_reacted: 8,
  notes_useful: 5,
  useful_share: 0.625,
  ...overrides,
})

const nothing = line({
  decided: 0,
  confirmed: 0,
  dismissed: 0,
  expired: 0,
  confirmed_share: null,
  confirmed_with_values: 0,
  confirmed_unadjusted: 0,
  unadjusted_share: null,
  hours_to_decision: null,
  measured: 0,
  improved: 0,
  improved_share: null,
  notes_reacted: 0,
  notes_useful: 0,
  useful_share: null,
})

const withheld = Object.fromEntries(
  Object.keys(nothing).map((key) => [key, key === 'availability' ? 'below_threshold' : null]),
) as AssistantFiguresLine

const figures = (total: AssistantFiguresLine = line()): AssistantFigures => ({
  generated_at: '2026-12-24T12:00:00.000Z',
  window_days: 90,
  minimum_aggregate: 5,
  confirmed_share_goal: 0.5,
  total,
  recipients: [
    {
      ...nothing,
      notes_reacted: 8,
      notes_useful: 5,
      useful_share: 0.625,
      recipient: 'self',
      signals: [{ ...withheld, signal_kind: 'progress' }],
    },
    {
      ...line({ notes_reacted: 0, notes_useful: 0, useful_share: null }),
      recipient: 'professional',
      signals: [
        { ...withheld, signal_kind: 'missed-sessions' },
        { ...line(), signal_kind: 'stalled-progress' },
      ],
    },
  ],
})

describe('what the figures say before any of them', () => {
  test('at the goal or over it, it says the share and that the goal is met', () => {
    expect(figuresHeadline(figures())).toEqual({
      variant: 'success',
      title: 'Se confirma el 58,3\u00a0% de lo que se decide',
      detail:
        'La meta para abrir Spot a todos es el 50\u00a0%. Es la única de las cinco cifras con meta.',
    })
    expect(figuresHeadline(figures(line({ confirmed_share: 0.5 }))).variant).toBe('success')
  })

  test('under the goal it warns, with the goal beside it', () => {
    expect(figuresHeadline(figures(line({ confirmed_share: 0.417 })))).toEqual({
      variant: 'warning',
      title: 'Se confirma el 41,7\u00a0% de lo que se decide',
      detail:
        'Está por debajo de la meta para abrir Spot a todos, que es el 50\u00a0%. Es la única de las cinco cifras con meta.',
    })
  })

  test('with nothing decided it says so, and a zero is not a failure', () => {
    const headline = figuresHeadline(figures(nothing))
    expect(headline.variant).toBe('info')
    expect(headline.title).toBe('Todavía nadie ha decidido una propuesta')
    expect(headline.detail).toContain('90 días')
  })

  test('a total withheld says how many people a figure needs', () => {
    const headline = figuresHeadline(figures(withheld))
    expect(headline.variant).toBe('info')
    expect(headline.title).toBe('Hay muy pocas personas para publicar cifras')
    expect(headline.detail).toContain('al menos 5 personas')
  })
})

describe('the five figures of a line', () => {
  test('each has its share or its time, and what it is made of', () => {
    expect(fiveFigures(line(), figures())).toEqual([
      {
        name: 'confirmed',
        label: 'Confirmadas sobre decididas',
        value: '58,3\u00a0%',
        note: '7 de 12 decididas. Meta: 50\u00a0%. Otras 2 vencieron sin decisión.',
      },
      {
        name: 'unadjusted',
        label: 'Confirmadas sin ajustar',
        value: '66,7\u00a0%',
        note: '4 de 6 confirmadas que cambiaban valores.',
      },
      {
        name: 'time',
        label: 'Tiempo hasta la decisión',
        value: '9,5\u00a0h',
        note: 'La mediana entre que aparece una propuesta y alguien la confirma o la descarta.',
      },
      {
        name: 'improved',
        label: 'Confirmadas que mejoraron',
        value: '75\u00a0%',
        note: '3 de 4 con resultado a las tres semanas.',
      },
      {
        name: 'useful',
        label: 'Notas que sirven',
        value: '62,5\u00a0%',
        note: '5 de 8 notas con reacción.',
      },
    ])
  })

  test('one that expired is said in the singular, and none is not said', () => {
    expect(fiveFigures(line({ expired: 1 }), figures())[0]?.note).toBe(
      '7 de 12 decididas. Meta: 50\u00a0%. Otra venció sin decisión.',
    )
    expect(fiveFigures(line({ expired: 0 }), figures())[0]?.note).toBe(
      '7 de 12 decididas. Meta: 50\u00a0%.',
    )
  })

  test('with nothing to divide by a figure is a dash, and its note says what it will count', () => {
    const tiles = fiveFigures(nothing, figures())
    expect(tiles.map((tile) => tile.value)).toEqual(['—', '—', '—', '—', '—'])
    expect(tiles.map((tile) => tile.note)).toEqual([
      'De las propuestas que alguien confirma o descarta. Meta: 50\u00a0%.',
      'De las confirmadas que cambiaban valores.',
      'La mediana entre que aparece una propuesta y alguien la confirma o la descarta.',
      'El resultado se mide tres semanas después de confirmar.',
      'De las notas a las que la persona reaccionó.',
    ])
  })

  test('a line withheld shows no figure and says why', () => {
    const tiles = fiveFigures(withheld, figures())
    expect(tiles.map((tile) => tile.value)).toEqual(['—', '—', '—', '—', '—'])
    expect(new Set(tiles.map((tile) => tile.note))).toEqual(
      new Set(['No se publica: hay menos de 5 personas detrás.']),
    )
  })
})

describe('the time to a decision', () => {
  test('is hours up to two days, and days from there', () => {
    expect(duration(null)).toBe('—')
    expect(duration(0)).toBe('Menos de 1\u00a0h')
    expect(duration(0.4)).toBe('Menos de 1\u00a0h')
    expect(duration(1)).toBe('1\u00a0h')
    expect(duration(30.5)).toBe('30,5\u00a0h')
    expect(duration(48)).toBe('2\u00a0días')
    expect(duration(60)).toBe('2,5\u00a0días')
    expect(duration(24 * 14)).toBe('14\u00a0días')
  })
})

describe('the lines of the table', () => {
  test('each side and then its kinds of signal, named as people say them', () => {
    expect(
      figuresRows(figures()).map((row) => [row.level, row.label, row.line.availability]),
    ).toEqual([
      ['side', 'Personas que entrenan solas', 'available'],
      ['signal', 'Progreso', 'below_threshold'],
      ['side', 'Profesionales', 'available'],
      ['signal', 'Sesiones perdidas', 'below_threshold'],
      ['signal', 'Estancamiento', 'available'],
    ])
  })

  test('every line has a key of its own', () => {
    const keys = figuresRows(figures()).map((row) => row.key)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('when the screen cannot be read', () => {
  test('a refusal names the duty that opens it', () => {
    expect(figuresMessage('forbidden')).toContain('«Ver métricas de plataforma»')
    expect(figuresMessage('network-unavailable')).toBe('No hay conexión con el API.')
    expect(figuresMessage('anything-else')).toBe('No se pudieron leer las cifras.')
  })
})
