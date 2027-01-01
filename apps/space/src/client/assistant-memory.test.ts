import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import {
  declaredRows,
  limitationRows,
  memoryNoteRows,
  memoryProposalRows,
  muteRows,
  type AssistantMemory,
} from './assistant-memory'
import type { Reader } from './assistant-said'

const es: Reader = { text: textFor('es'), locale: 'es', mass: 'kg' }

/** A local instant, so the day a line says does not depend on the runner's zone. */
const at = (month: number, day: number) => new Date(2026, month - 1, day, 10).toISOString()

type Declared = AssistantMemory['declared'][number]
const declared = (attribute_code: string, value: string, day = 3): Declared => ({
  attribute_code,
  value,
  declared_at: at(12, day),
})

describe('what she declared, as the assistant reads it', () => {
  test('T-SPC-UNIT-922 each answer reads with the profile’s own words, never its stored value', () => {
    const rows = declaredRows(
      [
        declared('training_experience', 'some_practice'),
        declared('primary_training_goal', 'build_muscle'),
        declared('training_days_per_week', '4', 10),
      ],
      es.text,
    )
    expect(rows).toEqual([
      {
        code: 'primary_training_goal',
        name: 'Objetivo',
        value: 'Construir músculo',
        since: 'Desde el 3 dic',
      },
      {
        code: 'training_experience',
        name: 'Experiencia',
        value: 'Tengo algo de práctica',
        since: 'Desde el 3 dic',
      },
      {
        code: 'training_days_per_week',
        name: 'Días por semana',
        value: '4 días',
        since: 'Desde el 10 dic',
      },
    ])
  })

  test('T-SPC-UNIT-923 an answer with several values is one row, dated by its newest', () => {
    const rows = declaredRows(
      [declared('training_place', 'gym', 3), declared('training_place', 'home', 12)],
      es.text,
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]?.name).toBe('Dónde entrenas')
    expect(rows[0]?.since).toBe('Desde el 12 dic')
  })

  /* The screen says this is everything it keeps, so nothing is left out for lacking words. */
  test('T-SPC-UNIT-924 an answer this build has no words for is still listed, without its raw value', () => {
    const rows = declaredRows([declared('favourite_bar', 'ohio_power')], es.text)
    expect(rows).toEqual([
      {
        code: 'favourite_bar',
        name: 'Otro dato de tu perfil fitness',
        value: undefined,
        since: 'Desde el 3 dic',
      },
    ])
  })
})

describe('her discomforts and what she muted', () => {
  test('T-SPC-UNIT-925 a discomfort shows its kind and area, and never her words', () => {
    const rows = limitationRows(
      [
        { id: 'l1', type: 'pain', area: 'shoulder', since: at(12, 3) },
        { id: 'l2', type: 'recovery', area: null, since: at(11, 20) },
      ],
      es.text,
    )
    expect(rows).toEqual([
      { id: 'l1', name: 'Dolor · Hombro', since: 'Desde el 3 dic' },
      { id: 'l2', name: 'Recuperación', since: 'Desde el 20 nov' },
    ])
  })

  test('T-SPC-UNIT-926 a muted kind reads with its name and since when', () => {
    expect(muteRows([{ signal_kind: 'nutrition-gap', muted_at: at(12, 3) }], es.text)).toEqual([
      { kind: 'nutrition-gap', name: 'Nutrición', since: 'Silenciado el 3 dic' },
    ])
  })
})

describe('what the assistant wrote to her', () => {
  test('T-SPC-UNIT-927 a note reads painted, with its day and what she answered', () => {
    const rows = memoryNoteRows(
      [
        {
          id: 'n1',
          signal_kind: 'progress',
          movement: { id: 'm', name: 'Sentadilla trasera' },
          language: 'es',
          message: '{m1}: tu mejor serie en {q1} semanas.',
          figures: { q1: { kind: 'count', value: 8, of: 'weeks' } },
          created_at: at(12, 23),
          reaction: 'useful',
        },
        {
          id: 'n2',
          signal_kind: 'stalled-progress',
          movement: null,
          language: 'es',
          message: 'Tres sesiones seguidas sin subir carga.',
          figures: {},
          created_at: at(12, 18),
          reaction: null,
        },
      ],
      es,
    )
    expect(rows).toEqual([
      {
        id: 'n1',
        title: 'Sentadilla trasera: tu mejor serie en 8 semanas.',
        caption: '23 dic · Te sirvió',
      },
      { id: 'n2', title: 'Tres sesiones seguidas sin subir carga.', caption: '18 dic' },
    ])
  })

  type Proposal = AssistantMemory['proposals'][number]
  const proposal = (overrides: Partial<Proposal>): Proposal =>
    ({
      id: 'p1',
      status: 'pending',
      created_at: at(12, 24),
      expires_at: new Date(2027, 0, 7, 10).toISOString(),
      settled_at: null,
      reason: null,
      signal_kind: 'stalled-progress',
      change: 'routine',
      movement: { id: 'm', name: 'Press banca' },
      language: 'es',
      message: 'Baja a {q1}.',
      for_person: null,
      figures: { q1: { kind: 'load', value: 57.5, unit: 'kg' } },
      changes: [{ kind: 'target_load', from: 60, to: 57.5, unit: 'kg', confirmed: null }],
      outcome: null,
      sessions: [],
      ...overrides,
    }) as Proposal

  test('T-SPC-UNIT-928 a proposal reads as its change and how it stands', () => {
    const rows = memoryProposalRows(
      [
        proposal({}),
        proposal({
          id: 'p2',
          status: 'confirmed',
          settled_at: at(12, 5),
          movement: { id: 'm2', name: 'Remo con barra' },
          changes: [{ kind: 'target_sets', from: 4, to: 3, unit: null, confirmed: 3 }],
        }),
      ],
      es,
    )
    expect(rows).toEqual([
      {
        id: 'p1',
        name: 'Press banca · Carga 60 kg → 57,5 kg',
        caption: 'Espera tu respuesta · vence el 7 ene',
        waiting: true,
        applied: false,
      },
      {
        id: 'p2',
        name: 'Remo con barra · Series 4 → 3',
        caption: 'La aplicaste el 5 dic',
        waiting: false,
        applied: true,
      },
    ])
  })

  test('T-SPC-UNIT-929 one that was forgotten keeps how it ended and says it holds nothing', () => {
    const rows = memoryProposalRows(
      [
        proposal({
          status: 'confirmed',
          settled_at: at(12, 5),
          message: null,
          figures: null,
          movement: null,
          changes: [],
        }),
      ],
      es,
    )
    expect(rows[0]).toMatchObject({
      name: 'Propuesta sin contenido',
      caption: 'La aplicaste el 5 dic',
    })
  })
})

describe('what the screen says it holds (TECH-463)', () => {
  const spanish = textFor('es').assistant
  const english = textFor('en').assistant

  /** What the newest consent says the assistant uses, one by one, and the photo of a meal. */
  const used = ({ consent }: typeof spanish, photo: string) => {
    const newest = Object.keys(consent.texts).sort().at(-1) ?? ''
    const body = consent.texts[newest]?.sections[0]?.body.toLowerCase() ?? ''
    expect(body).toContain(photo)
    // The last of the list is what she told the app, and the screen shows that itself.
    return [...(body.split('.')[0]?.split(', ').slice(0, -1) ?? []), photo]
  }

  test('T-SPC-UNIT-1060 it names all the consent says it uses, in both languages', () => {
    const inSpanish = used(spanish, 'foto de una comida')
    expect(inSpanish).toContain('tus medidas')
    for (const data of inSpanish) expect(spanish.memory.lead).toContain(data)
    const inEnglish = used(english, 'photo of a meal')
    expect(inEnglish).toContain('your measurements')
    for (const data of inEnglish) expect(english.memory.lead).toContain(data)
  })

  test('T-SPC-UNIT-1061 it says it takes her authorization, and never that there is no more', () => {
    expect(spanish.memory.lead).toContain('si me autorizas')
    expect(spanish.memory.lead).not.toMatch(/todo|nada más/)
    expect(english.memory.lead).toContain('if you authorize me')
    expect(english.memory.lead).not.toMatch(/everything|nothing else/)
  })
})
