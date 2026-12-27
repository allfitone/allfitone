import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import { ApiError } from './api-error'
import {
  askableWeeks,
  askFailure,
  askOutcome,
  ceilingLine,
  consentStanding,
  earlierSummaries,
  fullDay,
  summarySections,
  versionDay,
  weekRange,
  weekStanding,
  weekView,
  writtenLine,
  type AskOutcome,
  type AssistantConsent,
  type WeeklySummary,
} from './assistant'

const es = textFor('es')
const en = textFor('en')
const TEXTS = es.assistant.consent.texts
const IN_FORCE = '2026-12-23'

function consent(overrides: Partial<AssistantConsent>): AssistantConsent {
  return {
    current_version: IN_FORCE,
    accepted_version: null,
    accepted_at: null,
    withdrawn_at: null,
    ...overrides,
  }
}

function summary(overrides: Partial<WeeklySummary>): WeeklySummary {
  return {
    week_starts_on: '2026-12-14',
    overview: 'Entrenaste 4 de 5 sesiones.',
    training: 'Hiciste Tirón, Empuje, Pierna y Tirón.',
    nutrition: 'Registraste comidas 6 de 7 días.',
    changes: 'Una sesión más que la semana anterior.',
    sources: ['training', 'nutrition', 'nutrition_goal'],
    model: 'bedrock/anthropic.claude-sonnet-4-6',
    generated_at: '2026-12-21T14:00:00.000Z',
    ...overrides,
  }
}

describe('consentStanding', () => {
  test('T-SPC-UNIT-873 with no text in force, or one this build has no words for, nothing is shown', () => {
    expect(consentStanding(consent({ current_version: null }), TEXTS)).toEqual({ kind: 'hidden' })
    expect(consentStanding(consent({ current_version: '2031-01-01' }), TEXTS)).toEqual({
      kind: 'hidden',
    })
    // A key every object inherits is not a version somebody published.
    expect(consentStanding(consent({ current_version: 'constructor' }), TEXTS)).toEqual({
      kind: 'hidden',
    })
  })

  test('T-SPC-UNIT-874 she is invited until she holds the text in force, and only then is it granted', () => {
    const never = consentStanding(consent({}), TEXTS)
    const withdrawn = consentStanding(consent({ withdrawn_at: '2026-12-25T10:00:00.000Z' }), TEXTS)
    const older = consentStanding(
      consent({ accepted_version: '2026-01-01', accepted_at: '2026-01-02T10:00:00.000Z' }),
      TEXTS,
    )
    const held = consentStanding(
      consent({ accepted_version: IN_FORCE, accepted_at: '2026-12-24T15:00:00.000Z' }),
      TEXTS,
    )

    expect(never).toMatchObject({ kind: 'invite', version: IN_FORCE, reason: 'never' })
    expect(withdrawn).toMatchObject({ kind: 'invite', reason: 'withdrawn' })
    expect(older).toMatchObject({ kind: 'invite', reason: 'text-changed' })
    expect(held).toMatchObject({
      kind: 'granted',
      version: IN_FORCE,
      acceptedAt: '2026-12-24T15:00:00.000Z',
    })
    if (held.kind !== 'granted') throw new Error('expected the consent to be granted')
    expect(held.text.title).toBe('Spot mira tu progreso para ayudarte')
  })

  test('T-SPC-UNIT-875 both languages hold the same versions, each with its six parts', () => {
    expect(Object.keys(en.assistant.consent.texts)).toEqual(Object.keys(TEXTS))
    const spanish = TEXTS[IN_FORCE]
    const english = en.assistant.consent.texts[IN_FORCE]
    expect(spanish?.sections.map((one) => one.heading)).toEqual([
      'Qué usa.',
      'A dónde va.',
      'Qué no se envía.',
      'Si entrenas con un profesional.',
      'Cuánto se guarda.',
      'Tú mandas.',
    ])
    expect(english?.sections).toHaveLength(6)
    expect(english?.title).toBe('Spot watches your progress to help you')
  })
})

describe('the days a consent is told with', () => {
  test('T-SPC-UNIT-884 a version and the day she gave it read as dates, never as stored', () => {
    expect(versionDay('2026-12-23', es)).toBe('23 dic 2026')
    expect(versionDay('2026-12-23', en)).toBe('Dec 23, 2026')
    expect(fullDay(new Date(2026, 11, 24, 10, 0).toISOString(), es)).toBe('24 dic 2026')
  })
})

describe('the texts this build holds', () => {
  const FIRST = '2026-12-23'
  const SECOND = '2026-12-25'
  const THIRD = '2026-12-26'

  // The text sends her to a group of her profile, so it names it as that tab shows it.
  test('T-SPC-UNIT-934 the newest text names the group of her profile where it is taken back', () => {
    for (const words of [es, en]) {
      const texts = words.assistant.consent.texts
      const newest = Object.keys(texts).sort().pop() ?? ''
      const sections = texts[newest]?.sections ?? []
      expect(sections[sections.length - 1]?.body).toContain(words.profile.groups.privacy)
    }
  })

  test('T-SPC-UNIT-935 the second text is the first with that name and nothing else changed', () => {
    for (const [words, was] of [
      [es, 'Mis datos'],
      [en, 'My data'],
    ] as const) {
      const texts = words.assistant.consent.texts
      const renamed = JSON.stringify(texts[FIRST]).replace(was, words.profile.groups.privacy)
      expect(Object.keys(texts)).toEqual([FIRST, SECOND, THIRD])
      expect(JSON.stringify(texts[SECOND])).toBe(renamed)
      expect(texts[SECOND]).not.toEqual(texts[FIRST])
    }
  })

  test('T-SPC-UNIT-1013 the third text is the second without vendor or country, and nothing else changed', () => {
    for (const words of [es, en]) {
      const texts = words.assistant.consent.texts
      const [before, after] = [texts[SECOND], texts[THIRD]]
      expect({ ...after, sections: [] }).toEqual({ ...before, sections: [] })
      const changed = after?.sections.filter(
        (section, at) => section.body !== before?.sections[at]?.body,
      )
      expect(changed).toHaveLength(1)
      expect(changed?.[0]?.body).toMatch(
        /inteligencia artificial externa|external artificial intelligence/,
      )
      expect(JSON.stringify(after)).not.toMatch(
        /Claude|Anthropic|Amazon|Estados Unidos|United States/,
      )
    }
  })
})

describe('the rows that open a screen of the assistant', () => {
  // The longest caption seen whole on a phone has 35 characters; a longer one was cut.
  const ONE_LINE = 36

  // A row that ends in a chevron draws its caption on one line and cuts what does not fit.
  test('T-SPC-UNIT-936 their captions fit one line, in both languages', () => {
    for (const words of [es, en]) {
      const captions = [
        words.assistant.entry.caption,
        words.assistant.change.row.caption,
        words.assistant.memory.row.caption,
        words.assistant.authorization.row(fullDay('2026-12-25T15:00:00.000Z', words)),
      ]
      for (const caption of captions) expect(caption.length).toBeLessThanOrEqual(ONE_LINE)
    }
  })
})

describe('the weeks a summary may be asked for', () => {
  test('T-SPC-UNIT-876 this week and the one before, whatever day it is', () => {
    expect(askableWeeks('2026-12-25')).toEqual(['2026-12-21', '2026-12-14'])
    expect(askableWeeks('2026-12-21')).toEqual(['2026-12-21', '2026-12-14'])
    expect(askableWeeks('2026-12-27')).toEqual(['2026-12-21', '2026-12-14'])
    expect(askableWeeks('2027-01-02')).toEqual(['2026-12-28', '2026-12-21'])
  })

  test('T-SPC-UNIT-877 a week reads as its days, with both months when it crosses one', () => {
    expect(weekRange('2026-12-21', es)).toBe('21 – 27 dic')
    expect(weekRange('2026-12-28', es)).toBe('28 dic – 3 ene')
    expect(weekRange('2026-12-21', en)).toBe('Dec 21 – 27')
    expect(weekRange('2026-12-28', en)).toBe('Dec 28 – Jan 3')
  })

  test('T-SPC-UNIT-878 a week is written or still to ask, and the earlier ones leave it out', () => {
    const held = [
      summary({ week_starts_on: '2026-12-07' }),
      summary({ week_starts_on: '2026-12-21' }),
      summary({ week_starts_on: '2026-12-14' }),
    ]

    expect(weekStanding('2026-12-21', held)).toMatchObject({
      kind: 'written',
      summary: { week_starts_on: '2026-12-21' },
    })
    expect(weekStanding('2026-12-28', held)).toEqual({ kind: 'askable' })
    expect(earlierSummaries(held, '2026-12-21').map((one) => one.week_starts_on)).toEqual([
      '2026-12-14',
      '2026-12-07',
    ])
  })
})

describe('asking for a summary', () => {
  test('T-SPC-UNIT-879 an answer is a summary or a week with nothing logged', () => {
    const written = summary({ week_starts_on: '2026-12-21' })

    expect(askOutcome({ outcome: 'summarized', summary: written })).toEqual({
      kind: 'written',
      summary: written,
    })
    expect(askOutcome({ outcome: 'nothing-logged', summary: null })).toEqual({
      kind: 'nothing-logged',
    })
    // An answer that says it wrote one and carries none is not shown as a summary.
    expect(askOutcome({ outcome: 'summarized', summary: null })).toEqual({ kind: 'failed' })
  })

  test('T-SPC-UNIT-880 each refusal is told apart, and anything else is a try that did not count', () => {
    expect(askFailure(new ApiError('consent-required'))).toEqual({ kind: 'needs-consent' })
    expect(askFailure(new ApiError('plan-limit', 'weekly_summary'))).toEqual({
      kind: 'needs-plan',
      feature: 'weekly_summary',
    })
    expect(askFailure(new ApiError('rate-limited', undefined, '2026-12-28T05:00:00.000Z'))).toEqual(
      { kind: 'ceiling', renewsAt: '2026-12-28T05:00:00.000Z' },
    )
    expect(askFailure(new ApiError('rate-limited'))).toEqual({ kind: 'ceiling', renewsAt: null })
    expect(askFailure(new ApiError('in-progress'))).toEqual({ kind: 'still-writing' })
    expect(askFailure(new ApiError('no-answer'))).toEqual({ kind: 'still-writing' })
    expect(askFailure(new ApiError('unavailable'))).toEqual({ kind: 'failed' })
    expect(askFailure(new ApiError('validation-failed'))).toEqual({ kind: 'failed' })
    expect(askFailure(new Error('anything'))).toEqual({ kind: 'failed' })
  })

  test('T-SPC-UNIT-881 a ceiling says the day it lifts, where she is, or only that it is reached', () => {
    // 05:00 UTC on Monday the 28th: midnight in Bogotá, where this phone is.
    const lifts = new Date(2026, 11, 28, 0, 0)

    expect(ceilingLine(lifts.toISOString(), es)).toBe('Puedes pedir otro desde el lunes 28 dic.')
    expect(ceilingLine(lifts.toISOString(), en)).toBe(
      'You can ask for another from Monday, Dec 28.',
    )
    expect(ceilingLine(null, es)).toBe('Puedes pedir otro la próxima semana.')
    expect(ceilingLine('not a date', es)).toBe('Puedes pedir otro la próxima semana.')
  })
})

describe('what the card of a week says', () => {
  const askable = { kind: 'askable' } as const
  const base = { standing: askable, asking: false, outcome: undefined, locked: false } as const

  test('T-SPC-UNIT-885 a week is offered, being written, written, or closed by the plan', () => {
    const written = { kind: 'written', summary: summary({ overview: 'Llevas 3 de 5.' }) } as const

    expect(weekView(base, es)).toEqual({
      mark: undefined,
      title: 'Te digo cómo te fue esta semana, con tus números.',
      body: 'Leo tu entrenamiento y tu nutrición de lunes a domingo.',
      actions: ['ask'],
      locked: false,
    })
    expect(weekView({ ...base, asking: true }, es)).toMatchObject({
      mark: 'thinking',
      title: 'Estoy leyendo tu semana…',
      actions: [],
    })
    expect(weekView({ ...base, standing: written }, es)).toMatchObject({
      title: 'Llevas 3 de 5.',
      body: null,
      actions: ['read', 'ask-again'],
    })
    expect(weekView({ ...base, locked: true }, es)).toMatchObject({
      title: 'El resumen semanal viene con Allfit Pro.',
      actions: ['upgrade'],
      locked: true,
    })
    // A summary she already holds stays readable without Pro (HU-SP-127).
    expect(weekView({ ...base, standing: written, locked: true }, es)).toMatchObject({
      title: 'Llevas 3 de 5.',
      actions: ['read'],
      locked: false,
    })
  })

  test('T-SPC-UNIT-886 what the last try answered is said, with what to do about it', () => {
    const after = (outcome: AskOutcome) => weekView({ ...base, outcome }, es)

    expect(after({ kind: 'nothing-logged' })).toMatchObject({
      title: 'Esta semana no tiene nada registrado.',
      actions: ['ask'],
    })
    expect(after({ kind: 'ceiling', renewsAt: null })).toMatchObject({
      title: 'Llegaste al límite de resúmenes de esta semana.',
      body: 'Puedes pedir otro la próxima semana.',
      actions: [],
    })
    expect(after({ kind: 'failed' })).toMatchObject({
      mark: 'alert',
      title: 'No pude escribir tu resumen.',
      actions: ['retry'],
    })
    expect(after({ kind: 'still-writing' })).toMatchObject({
      mark: 'thinking',
      title: 'Sigo escribiendo tu resumen.',
      actions: ['check'],
    })
    expect(after({ kind: 'needs-plan', feature: 'weekly_summary' })).toMatchObject({
      actions: ['upgrade'],
      locked: true,
    })
    // Asking again takes over whatever the last try said.
    expect(weekView({ ...base, asking: true, outcome: { kind: 'failed' } }, es).mark).toBe(
      'thinking',
    )
  })
})

describe('reading a summary', () => {
  test('T-SPC-UNIT-882 only the parts that were written are shown, each under its name', () => {
    expect(summarySections(summary({}), es)).toEqual([
      { key: 'training', title: 'Entrenamiento', body: 'Hiciste Tirón, Empuje, Pierna y Tirón.' },
      { key: 'nutrition', title: 'Nutrición', body: 'Registraste comidas 6 de 7 días.' },
      {
        key: 'changes',
        title: 'Frente a la semana anterior',
        body: 'Una sesión más que la semana anterior.',
      },
    ])
    expect(
      summarySections(summary({ nutrition: null, changes: null }), en).map((one) => one.title),
    ).toEqual(['Training'])
  })

  test('T-SPC-UNIT-883 what it was written from is said in words, never as stored', () => {
    const local = new Date(2026, 11, 21, 9, 0).toISOString()

    expect(writtenLine(summary({ generated_at: local }), es)).toBe(
      'Generado por Spot el 21 dic con tu entrenamiento, tu nutrición y tu meta de nutrición.',
    )
    expect(writtenLine(summary({ generated_at: local, sources: ['training'] }), es)).toBe(
      'Generado por Spot el 21 dic con tu entrenamiento.',
    )
    expect(
      writtenLine(summary({ generated_at: local, sources: ['training', 'nutrition'] }), en),
    ).toBe('Generated by Spot on Dec 21 from your training and your nutrition.')
  })
})
