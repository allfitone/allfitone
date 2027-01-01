/** What was proposed and told before, as the next draft is given it (ADR-057, decision 7). */

import { describe, expect, test } from 'bun:test'

import { CASES } from '../eval/cases.js'
import { allowedChanges, silenceOf } from './changes.js'
import { check } from './check.js'
import { materialFrom } from './context.js'
import { prepare, type Material } from './document.js'
import { count, load } from './figures.js'
import { proposed, stalled } from './testing.js'

const materialOf = (change: Record<string, unknown>): Material => {
  const material = materialFrom(stalled(change))
  if (!material) throw new Error('there is no material')
  return material
}
const after = (...earlier_proposals: readonly unknown[]) => materialOf({ earlier_proposals })
const situationOf = (...earlier: readonly unknown[]) => {
  const { situation } = after(...earlier)
  if (!situation) throw new Error('there is no situation')
  return situation
}
const WENT = {
  result: 'flat',
  before: { load_kg: 80, reps: 8 },
  after: { load_kg: 80, reps: 7 },
}

describe('what the assistant remembers', () => {
  test('T-CPR-UNIT-44 after a dismissal nothing is proposed for fourteen days', () => {
    for (const reason of ['not_now', 'disagree', 'already_handled', 'wrong_data', 'other', null]) {
      const at = (days_ago: number) =>
        situationOf(proposed({ ended: 'dismissed', reason, days_ago }))
      expect(silenceOf(at(14))).toBe('dismissed-lately')
      expect(silenceOf(at(15))).toBeNull()
    }
    expect(silenceOf(situationOf(proposed({ ended: 'expired', days_ago: 2 })))).toBeNull()
    const both = situationOf(
      proposed({ ended: 'expired', days_ago: 2 }),
      proposed({ ended: 'dismissed', reason: 'not_now', days_ago: 9 }),
      proposed({ ended: 'dismissed', reason: 'not_now', days_ago: 90 }),
    )
    expect(both.daysSinceDismissal).toBe(9)
  })

  test('T-CPR-UNIT-45 a kind turned down by disagreement rests eight weeks; for any other reason, not', () => {
    const kinds = (reason: string, days_ago: number) =>
      new Set(
        allowedChanges(situationOf(proposed({ ended: 'dismissed', reason, days_ago }))).map(
          (change) => change.kind,
        ),
      )
    expect([...kinds('disagree', 56)]).toEqual(['target_reps'])
    expect([...kinds('disagree', 57)]).toEqual(['target_load', 'target_reps'])
    expect([...kinds('not_now', 30)]).toEqual(['target_load', 'target_reps'])
  })

  test('T-CPR-UNIT-46 a choice says how its kind went the last time it was accepted', () => {
    const shown = (...earlier: readonly unknown[]) => {
      const document = JSON.parse(prepare(after(...earlier)).document) as {
        changes_you_may_choose: { kind: string; last_time: string | null }[]
      }
      return new Map(document.changes_you_may_choose.map((one) => [one.kind, one.last_time]))
    }
    const accepted = (days_ago: number, result: string) =>
      proposed({ ended: 'confirmed', days_ago, outcome: { ...WENT, result } })
    expect(shown(accepted(40, 'flat')).get('target_load')).toBe('did not help')
    expect(shown(accepted(40, 'declined')).get('target_load')).toBe('did not help')
    expect(shown(accepted(40, 'improved'), accepted(90, 'flat')).get('target_load')).toBe('helped')
    expect(shown(accepted(40, 'flat')).get('target_reps')).toBeNull()
    expect(shown(accepted(40, 'unknown')).get('target_load')).toBeNull()
    expect(shown(proposed({ ended: 'confirmed', days_ago: 10 })).get('target_load')).toBeNull()
  })

  test('T-CPR-UNIT-47 each one is a row of figures under a closed label', () => {
    const { earlierProposals } = after(
      proposed({ ended: 'dismissed', reason: 'disagree', days_ago: 6 }),
      proposed({ ended: 'confirmed', days_ago: 40, entered: 77.5, outcome: WENT }),
    )
    expect(earlierProposals).toEqual([
      {
        about: 'less load, turned down: they disagree',
        figures: { days_ago: count(6, 'days'), from: load(80, 'kg'), proposed: load(75, 'kg') },
      },
      {
        about: 'less load, accepted with another value, no better after',
        figures: {
          weeks_ago: count(6, 'weeks'),
          from: load(80, 'kg'),
          proposed: load(75, 'kg'),
          entered: load(77.5, 'kg'),
          best_load_before: load(80, 'kg'),
          best_repetitions_before: count(8, 'reps'),
          best_load_after: load(80, 'kg'),
          best_repetitions_after: count(7, 'reps'),
        },
      },
    ])
  })

  test('T-CPR-UNIT-48 an outcome without its figures keeps its word, and she reads whose change it was', () => {
    const hidden = { result: 'improved', before: null, after: null }
    const { earlierProposals } = materialOf({
      recipient: 'self',
      step: null,
      earlier_proposals: [
        proposed({ ended: 'confirmed', days_ago: 30, entered: 75, outcome: hidden }),
      ],
    })
    expect(earlierProposals).toEqual([
      {
        about: 'less load, accepted by their professional, better after',
        figures: { weeks_ago: count(4, 'weeks'), from: load(80, 'kg'), proposed: load(75, 'kg') },
      },
    ])
  })

  test('T-CPR-UNIT-49 a message about missed sessions has no figure but its time', () => {
    const { earlierProposals, alreadyTold } = materialOf({
      signal: { kind: 'missed-sessions', about: 'training', evidence: {} },
      movement: null,
      step: null,
      earlier_proposals: [proposed({ ended: 'expired', days_ago: 20, changes: [] })],
      already_told: [
        { days_ago: 9, reaction: 'not_useful' },
        { days_ago: 30, reaction: null },
      ],
    })
    expect(earlierProposals).toEqual([
      {
        about: 'a message to the client, left unanswered',
        figures: { weeks_ago: count(3, 'weeks') },
      },
    ])
    expect(alreadyTold).toEqual([
      {
        about: 'the reader was told, and said it was not useful',
        figures: { days_ago: count(9, 'days') },
      },
      { about: 'the reader was told', figures: { weeks_ago: count(4, 'weeks') } },
    ])
  })

  test('T-CPR-UNIT-54 a message somebody turned down says it was never sent', () => {
    const { earlierProposals } = materialOf({
      signal: { kind: 'missed-sessions', about: 'training', evidence: {} },
      movement: null,
      step: null,
      earlier_proposals: [
        proposed({ ended: 'dismissed', reason: 'already_handled', days_ago: 5, changes: [] }),
      ],
    })
    expect(earlierProposals[0]?.about).toBe(
      'a message to the client, turned down and never sent: they had already handled it',
    )
  })

  test('T-CPR-UNIT-50 a database that does not say it yet is one with nothing to remember', () => {
    const material = materialOf({})
    expect([material.earlierProposals, material.alreadyTold]).toEqual([[], []])
    expect(material.situation).toMatchObject({
      daysSinceDismissal: null,
      turnedDown: [],
      tried: {},
    })
  })

  test('T-CPR-UNIT-51 what a professional decided never reaches the text for the client', () => {
    const prepared = prepare(
      after(proposed({ ended: 'dismissed', reason: 'not_now', days_ago: 30 })),
    )
    const [earlier] = prepared.decided
    if (!earlier) throw new Error('no figure of an earlier proposal')
    const answer = {
      changes: ['c1'],
      message: `{person} no mejora en {m1}. Hace {${earlier}} semanas lo dejaste para luego; propongo {q1}.`,
      for_person: 'Esta semana bajamos la carga en {m1} para que recuperes.',
    }
    expect(check(answer, prepared).problems).toEqual([])
    const told = { ...answer, for_person: `Hace {${earlier}} semanas lo pensamos en {m1}.` }
    expect(check(told, prepared).problems).toEqual(['decision-told'])
  })

  test('T-CPR-UNIT-53 a draft reproaches no earlier decision, and says weeks of what', () => {
    const prepared = prepare(after(proposed({ ended: 'expired', days_ago: 21 })))
    const problems = (message: string) =>
      check({ changes: [], message, for_person: null }, prepared).problems
    const [ago] = prepared.decided
    for (const said of [
      'Rechazaste bajar la carga en {m1} y el plan sigue como está.',
      'La propuesta de {m1} quedó sin respuesta, y el plan sigue como está.',
      'Ya te lo dije en {m1} y no cambió nada en el plan.',
    ]) {
      expect(problems(said)).toEqual(['reproach'])
    }
    expect(problems('Preferiste no bajar la carga en {m1}, y el plan sigue como está.')).toEqual([])
    const english = prepare(
      materialOf({
        language: 'en',
        earlier_proposals: [proposed({ ended: 'expired', days_ago: 21 })],
      }),
    )
    const told = (message: string) =>
      check({ changes: [], message, for_person: null }, english).problems
    expect(
      told(`Less load was tried in {m1} {${String(ago)}} ago and the plan is the same.`),
    ).toEqual(['bare-count'])
    expect(
      told(`Less load was tried in {m1} {${String(ago)}} weeks ago, the plan is the same.`),
    ).toEqual([])
    expect(told('You rejected less load in {m1}, and the plan is the same.')).toEqual(['reproach'])
  })

  test('T-CPR-UNIT-52 the eval holds every scene to what the guide admits with that memory', () => {
    const remembering = CASES.filter((one) => one.key.startsWith('memory-'))
    expect(remembering.length).toBeGreaterThanOrEqual(16)
    for (const { key, material, expect: wanted, avoids } of remembering) {
      const kinds = [...prepare(material).offered.values()].map((change) => change.kind)
      if (wanted === 'change') expect([key, kinds.length > 0]).toEqual([key, true])
      if (avoids) expect([key, kinds.some((kind) => kind !== avoids)]).toEqual([key, true])
      if (wanted === 'none') expect([key, kinds]).toEqual([key, []])
    }
  })
})
