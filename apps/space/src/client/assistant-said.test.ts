import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import {
  LEVELS,
  SESSION_NOTE_WINDOW_MS,
  calendarDay,
  movementName,
  mutedKinds,
  mutedLine,
  noteAfterSession,
  noteAnswerLine,
  noteForHome,
  noteForProgress,
  noteView,
  paintText,
  signalName,
  withAnswer,
  type AssistantNote,
  type Reader,
} from './assistant-said'

const es: Reader = { text: textFor('es'), locale: 'es', mass: 'kg' }
const en: Reader = { text: textFor('en'), locale: 'en', mass: 'lb' }

function note(overrides: Partial<AssistantNote> = {}): AssistantNote {
  return {
    id: '019f9000-0000-7000-8000-0000000000a1',
    signal_kind: 'progress',
    movement: { id: '0b6f2f4e-1c1d-4a2b-8c3d-0000000000b1', name: 'Sentadilla trasera' },
    language: 'es',
    message: 'Subiste {m1} a {q1} × {q2}. Es tu mejor serie en {q3} semanas.',
    figures: {
      q1: { kind: 'load', value: 100, unit: 'kg' },
      q2: { kind: 'count', value: 5, of: 'reps' },
      q3: { kind: 'count', value: 8, of: 'weeks' },
    },
    created_at: '2026-12-23T15:12:00.000Z',
    reaction: null,
    ...overrides,
  }
}

describe('a text of the assistant is painted, never trusted for its numbers', () => {
  test('T-SPC-UNIT-887 each reference becomes its figure and the movement its name', () => {
    const shown = noteView(note(), es)
    expect(shown.title).toBe(
      'Subiste Sentadilla trasera a 100 kg × 5. Es tu mejor serie en 8 semanas.',
    )
  })

  test('T-SPC-UNIT-888 a load reads in her unit, whatever unit it was written in', () => {
    const figures = { q1: { kind: 'load' as const, value: 100, unit: 'kg' as const } }
    expect(paintText('{q1}', { figures, movement: null }, es)).toBe('100 kg')
    expect(paintText('{q1}', { figures, movement: null }, en)).toBe('220.5 lb')
    const pounds = { q1: { kind: 'load' as const, value: 220.5, unit: 'lb' as const } }
    expect(paintText('{q1}', { figures: pounds, movement: null }, es)).toBe('100 kg')
  })

  test('T-SPC-UNIT-889 a number, a nutrient and a day read in her language', () => {
    const figures = {
      q1: { kind: 'count' as const, value: 2.5, of: 'weeks' as const },
      q2: { kind: 'nutrient' as const, value: 142.5, unit: 'g' as const },
      q3: { kind: 'date' as const, value: '2026-12-16' },
    }
    expect(paintText('{q1} · {q2} · {q3}', { figures, movement: null }, es)).toBe(
      '2,5 · 142,5 g · 16 dic',
    )
    expect(paintText('{q1} · {q2} · {q3}', { figures, movement: null }, en)).toBe(
      '2.5 · 142.5 g · Dec 16',
    )
  })

  test('T-SPC-UNIT-890 a reference nobody knows stays as written, rather than a made-up number', () => {
    expect(paintText('Subiste {q9}.', { figures: {}, movement: null }, es)).toBe('Subiste {q9}.')
    expect(paintText('Subiste {q1}.', { figures: null, movement: null }, es)).toBe('Subiste {q1}.')
    expect(paintText('En {m1}.', { figures: {}, movement: null }, es)).toBe('En {m1}.')
  })

  test('T-SPC-UNIT-891 a movement the API could not name has words, never an identifier', () => {
    expect(movementName({ name: null }, es.text)).toBe('tu ejercicio')
    expect(movementName({ name: 'Press banca' }, es.text)).toBe('Press banca')
    expect(movementName(null, es.text)).toBeNull()
    expect(
      noteView(note({ movement: { id: 'x', name: null }, message: 'En {m1}.' }), es).title,
    ).toBe('En tu ejercicio.')
  })

  test('T-SPC-UNIT-892 a calendar day is the day that was written, whatever her zone', () => {
    expect(calendarDay('2026-12-01', es.text)).toBe('1 dic')
    expect(calendarDay('pronto', es.text)).toBe('pronto')
  })
})

describe('a note, as its card', () => {
  test('T-SPC-UNIT-893 missed sessions and a drop are drawn as an alert; the rest as a note', () => {
    expect(noteView(note({ signal_kind: 'missed-sessions' }), es)).toMatchObject({
      label: 'Spot · Aviso',
      state: 'alert',
    })
    expect(noteView(note({ signal_kind: 'performance-drop' }), es).state).toBe('alert')
    const plain = noteView(note(), es)
    expect(plain.label).toBe('Spot · Nota')
    expect(plain.state).toBeUndefined()
  })

  test('T-SPC-UNIT-894 a stored kind is never shown: it has a name', () => {
    expect(signalName('stalled-progress', es.text)).toBe('Estancamiento')
    expect(signalName('nutrition-gap', en.text)).toBe('Nutrition')
  })

  test('T-SPC-UNIT-895 what she answered is said back, and nothing while she has not', () => {
    expect(noteAnswerLine(note(), es.text)).toBeUndefined()
    expect(noteAnswerLine(note({ reaction: 'useful' }), es.text)).toBe('Te sirvió')
    expect(noteAnswerLine(note({ reaction: 'not_useful' }), es.text)).toBe('No te sirvió')
  })

  test('T-SPC-UNIT-896 her answer is kept on the note the list holds, and on no other', () => {
    const other = note({ id: '019f9000-0000-7000-8000-0000000000a2' })
    const held = withAnswer([note(), other], { id: note().id, reaction: 'not_useful' })
    expect(held.map((one) => one.reaction)).toEqual(['not_useful', null])
  })

  test('T-SPC-UNIT-897 the third «no me sirve» says what went quiet and where it is lifted', () => {
    expect(mutedLine('progress', es.text)).toBe(
      'Ya no te aviso de tu progreso. Lo vuelves a encender en «Lo que Spot sabe de ti».',
    )
  })
})

describe('the note of a finished session', () => {
  const ended = '2026-12-23T15:00:00.000Z'

  test('T-SPC-UNIT-898 it is the training note written after it ended, within the window', () => {
    const after = note({ created_at: '2026-12-23T15:12:00.000Z' })
    expect(noteAfterSession([after], ended)?.id).toBe(after.id)
  })

  test('T-SPC-UNIT-899 a note from before, from long after, or about something else is not hers', () => {
    const before = note({ created_at: '2026-12-23T14:59:00.000Z' })
    const late = note({
      created_at: new Date(Date.parse(ended) + SESSION_NOTE_WINDOW_MS).toISOString(),
    })
    const nutrition = note({ signal_kind: 'nutrition-gap' })
    const ending = note({ signal_kind: 'plan-ending' })
    expect(noteAfterSession([before, late, nutrition, ending], ended)).toBeUndefined()
    expect(noteAfterSession([note()], null)).toBeUndefined()
  })
})

describe('the note Inicio shows', () => {
  const now = Date.parse('2026-12-26T12:00:00.000Z')

  test('T-SPC-UNIT-971 the newest one she has not answered, while it is still news', () => {
    const answered = note({
      id: 'answered',
      created_at: '2026-12-26T09:00:00.000Z',
      reaction: 'useful',
    })
    const fresh = note({ id: 'fresh', created_at: '2026-12-25T09:00:00.000Z' })
    const older = note({ id: 'older', created_at: '2026-12-24T09:00:00.000Z' })
    expect(noteForHome([answered, fresh, older], now)?.id).toBe('fresh')
  })

  test('T-SPC-UNIT-972 nothing once it is a week old, answered, or there is none', () => {
    const stale = note({ created_at: '2026-12-19T11:59:00.000Z' })
    expect(noteForHome([stale], now)).toBeUndefined()
    expect(noteForHome([note({ reaction: 'not_useful' })], now)).toBeUndefined()
    expect(noteForHome([], now)).toBeUndefined()
  })
})

describe('the note Progreso shows', () => {
  const now = Date.parse('2026-12-26T12:00:00.000Z')

  test('T-SPC-UNIT-974 the newest unanswered one about her training, not the rest', () => {
    const food = note({
      id: 'food',
      signal_kind: 'nutrition-gap',
      created_at: '2026-12-26T09:00:00.000Z',
    })
    const lifted = note({
      id: 'lifted',
      signal_kind: 'progress',
      created_at: '2026-12-25T09:00:00.000Z',
    })
    const stalled = note({
      id: 'stalled',
      signal_kind: 'stalled-progress',
      created_at: '2026-12-24T09:00:00.000Z',
    })
    expect(noteForProgress([food, lifted, stalled], now)?.id).toBe('lifted')
  })

  test('T-SPC-UNIT-975 nothing when it is old, answered, or about something else', () => {
    const stale = note({ signal_kind: 'progress', created_at: '2026-12-19T11:59:00.000Z' })
    const answered = note({ signal_kind: 'progress', reaction: 'useful' })
    const ending = note({ signal_kind: 'plan-ending' })
    expect(noteForProgress([stale, answered, ending], now)).toBeUndefined()
    expect(noteForProgress([], now)).toBeUndefined()
  })
})

describe('how much it does, and what she muted', () => {
  test('T-SPC-UNIT-900 the three levels are offered from the most to the least', () => {
    expect(LEVELS).toEqual(['proposes', 'flags', 'off'])
    expect(LEVELS.map((level) => es.text.assistant.level.options[level].name)).toEqual([
      'Avisa y propone',
      'Avisa',
      'Apagado',
    ])
  })

  test('T-SPC-UNIT-901 a muted kind is known by its kind, for the button that mutes it', () => {
    expect(mutedKinds([{ signal_kind: 'progress', muted_at: '2026-12-03T10:00:00.000Z' }])).toEqual(
      ['progress'],
    )
    expect(mutedKinds([])).toEqual([])
  })
})
