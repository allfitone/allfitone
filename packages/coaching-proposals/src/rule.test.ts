/** The notice a rule writes when no model did (ADR-057, decision 5). */

import { describe, expect, test } from 'bun:test'

import { check } from './check.js'
import { materialFrom } from './context.js'
import { SIGNALS, type Material } from './document.js'
import { Ledger, render, type Figure } from './figures.js'
import { noticeByRule } from './rule.js'
import { stalled, top } from './testing.js'

const signal = (kind: string, about: string, evidence: object = {}) => ({
  signal: { kind, about, evidence },
})
const day = (nutrient: string, unit: string) => ({
  nutrition_days: [
    { day: '2026-11-20', nutrient, unit, total: 90, goal_least: 140, goal_most: null, away: true },
  ],
})
/** Every way a signal is told, with its figures and without any. */
const WAYS: readonly Record<string, unknown>[] = [
  signal('missed-sessions', 'training', { days_without_training: 15 }),
  { ...signal('missed-sessions', 'training', { days_without_training: 1 }), weeks: [] },
  {},
  signal('performance-drop', 'training', { abandoned_in_a_row: 2 }),
  { ...signal('performance-drop', 'movement'), weekly_top_sets: [top(0, 80, 8), top(1, 70, 8)] },
  { ...signal('performance-drop', 'movement'), weekly_top_sets: [top(0, 80, 8), top(1, 80, 3)] },
  { ...signal('progress', 'movement'), weekly_top_sets: [top(0, 77.5, 8), top(1, 80, 8)] },
  { ...signal('progress', 'movement'), weekly_top_sets: [top(0, 80, 6), top(1, 80, 8)] },
  signal('progress', 'training', { weeks_kept: 4 }),
  signal('progress', 'nutrition', { days_on_goal: 6, of_days: 7 }),
  { ...signal('nutrition-gap', 'nutrition'), ...day('protein', 'g') },
  { ...signal('nutrition-gap', 'nutrition'), ...day('vitamin_c', 'g') },
  signal('nutrition-gap', 'nutrition', { days_not_logged: 4 }),
  signal('plan-ending', 'assignment', { ends_on: '2026-11-29' }),
  ...SIGNALS.map((kind) => ({
    ...signal(kind, kind === 'stalled-progress' ? 'movement' : 'training'),
    weekly_top_sets: [],
    weeks: [],
  })),
]
const READERS = (['es', 'en'] as const).flatMap((language) =>
  (['professional', 'self'] as const).map((recipient) => ({ language, recipient })),
)

/** Its own figures, behind the same references, as `check` reads them. */
function problemsOf(way: Record<string, unknown>) {
  const context = stalled(way)
  const { message, figures } = noticeByRule(context)
  const ledger = new Ledger()
  for (const figure of Object.values(figures) as Figure[]) ledger.add(figure)
  const base = materialFrom(stalled({ language: context.language, recipient: context.recipient }))
  if (!base) throw new Error('there is no material')
  const material: Material = { ...base, signal: context.signal.kind, situation: null }
  const prepared = {
    material,
    ledger,
    offered: new Map(),
    silence: null,
    decided: [],
    document: '',
  }
  return check({ changes: [], message, for_person: null }, prepared).problems.filter(
    // An observation is the model's to write.
    (problem) => problem !== 'for-person-missing',
  )
}

describe('the notice of a rule', () => {
  test('T-CPR-UNIT-38 it holds what a draft must hold, in every way it may be told', () => {
    for (const reader of READERS) {
      for (const way of WAYS) {
        const { message } = noticeByRule(stalled({ ...way, ...reader }))
        expect({ message, problems: problemsOf({ ...way, ...reader }) }).toEqual({
          message,
          problems: [],
        })
        expect(message).not.toMatch(/undefined|null| {2}| [.,:]/)
      }
    }
  })

  test('T-CPR-UNIT-39 it says the figures of the signal, one as one', () => {
    const said = (way: Record<string, unknown>) => {
      const { message, figures, language } = noticeByRule(stalled(way))
      return render(message, { figures, language, movement: 'Press de banca', person: 'Ana' })
    }
    expect(said({})).toBe(
      'Ana lleva 3 semanas sin mejorar en Press de banca. Vale la pena revisar lo que pide su plan.',
    )
    expect(
      said({ ...signal('missed-sessions', 'training', { days_without_training: 1 }), weeks: [] }),
    ).toStartWith('Ana lleva 1 día sin entrenar.')
    expect(
      said({ ...signal('nutrition-gap', 'nutrition'), ...day('protein', 'g'), recipient: 'self' }),
    ).toBe(
      'Tu consumo de proteína se aleja de tu meta: 90 g al día en promedio, con una meta de 140 g.',
    )
  })

  test('T-CPR-UNIT-40 a movement somebody named is cited and never written', () => {
    const { message } = noticeByRule(stalled({ movement: null }))
    expect(message).toContain('{m1}')
  })
})
