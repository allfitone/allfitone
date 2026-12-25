import { describe, expect, test } from 'bun:test'

import {
  adjustedChanges,
  adjustProblem,
  calendarDay,
  changeValue,
  clientAssistantPath,
  clientStateNote,
  decisionFailure,
  evidenceLoad,
  noticeMarkState,
  outcomeSentence,
  paintAssistantText,
  planUnit,
  seenNotices,
  sessionLine,
  settledProposals,
  settledSentence,
  signalLabel,
  signalMuted,
  unseenNotices,
  waitingProposals,
} from './client-assistant'
import type {
  AssistantChangeOutcome,
  AssistantClientState,
  AssistantNotice,
  AssistantProposal,
} from './studio-api'

type Change = AssistantProposal['changes'][number]

const load: Change = {
  kind: 'target_load',
  from: 80,
  to: 75,
  unit: 'kg',
  confirmed: null,
}
const sets: Change = { ...load, kind: 'target_sets', from: 4, to: 3, unit: null }

function proposal(overrides: Partial<AssistantProposal>): AssistantProposal {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    status: 'pending',
    created_at: '2026-12-22T14:00:00.000Z',
    expires_at: '2027-01-05T14:00:00.000Z',
    settled_at: null,
    reason: null,
    signal_kind: 'stalled-progress',
    change: 'prescription',
    movement: 'Press banca',
    changes: [load],
    sessions: [],
    ...overrides,
  } as AssistantProposal
}

function notice(overrides: Partial<AssistantNotice>): AssistantNotice {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    signal_kind: 'missed-sessions',
    movement: null,
    language: 'es',
    message: '{person} lleva {q1} sin entrenar.',
    figures: { q1: { kind: 'count', value: 9, of: 'days' } },
    created_at: '2026-12-23T14:00:00.000Z',
    seen_at: null,
    ...overrides,
  } as AssistantNotice
}

describe('where the screen lives', () => {
  test('it is a child of the client card, so the card stays one step back', () => {
    expect(clientAssistantPath('org-1', 'person-1')).toBe(
      '/organizations/org-1/clients/people/person-1/assistant',
    )
  })
})

describe('a text of the assistant is painted, never trusted for its numbers', () => {
  const shown = {
    figures: {
      q1: { kind: 'load', value: 82.5, unit: 'kg' },
      q2: { kind: 'count', value: 3, of: 'weeks' },
      q3: { kind: 'date', value: '2026-12-16' },
    },
    language: 'es',
    movement: 'Press banca',
    person: 'Ana',
  } as Parameters<typeof paintAssistantText>[1]

  test("each reference becomes its figure, in the reader's number format", () => {
    expect(paintAssistantText('{person} lleva {q2} en {q1} de {m1} desde el {q3}.', shown)).toBe(
      'Ana lleva 3 en 82,5 kg de Press banca desde el 16 de diciembre.',
    )
  })

  test('a reference nobody knows stays as written, rather than a made-up number', () => {
    expect(paintAssistantText('Subió {q9}.', shown)).toBe('Subió {q9}.')
    expect(paintAssistantText('En {m1}.', { ...shown, movement: null })).toBe('En {m1}.')
    expect(paintAssistantText('Subió {q1}.', { ...shown, figures: null })).toBe('Subió {q1}.')
  })

  test("a calendar day is the day that was written, whatever the reader's zone", () => {
    expect(calendarDay('2026-12-01')).toBe('1 de diciembre')
    expect(calendarDay('2026-12-01', 'en')).toBe('December 1')
    expect(calendarDay('pronto')).toBe('pronto')
  })
})

describe('what a signal is called', () => {
  test('a stored kind is never shown: it has a name and a way to be muted', () => {
    expect(signalLabel('stalled-progress')).toBe('Estancamiento')
    expect(signalMuted('nutrition-gap')).toBe('su nutrición')
  })

  test('only a notice that asks him to act is drawn as an alert', () => {
    expect(noticeMarkState('missed-sessions')).toBe('alert')
    expect(noticeMarkState('performance-drop')).toBe('alert')
    expect(noticeMarkState('progress')).toBeUndefined()
  })
})

describe('the change and what it rests on read in one unit', () => {
  test("a load carries the plan's unit and a count carries none", () => {
    expect(changeValue(82.5, 'kg')).toBe('82,5 kg')
    expect(changeValue(3, null)).toBe('3')
  })

  test("the plan's unit is the one its load is written in, kilograms without a load", () => {
    expect(planUnit([{ ...load, unit: 'lb' }])).toBe('lb')
    expect(planUnit([sets])).toBe('kg')
  })

  test("evidence kept in kilograms is shown in the plan's unit", () => {
    expect(evidenceLoad(80, 'kg')).toBe('80 kg')
    expect(evidenceLoad(80, 'lb')).toBe('176,4 lb')
  })

  test('a session says its sets and the best of them, or only what it has', () => {
    const session = { id: 's', trained_on: '2026-12-16', sets: 4, best_load_kg: 80, best_reps: 6 }
    expect(sessionLine(session, 'kg')).toBe('4 series · mejor 80 kg × 6')
    expect(sessionLine({ ...session, sets: 1, best_load_kg: null }, 'kg')).toBe(
      '1 serie · mejor 6 repeticiones',
    )
    expect(sessionLine({ ...session, best_load_kg: null, best_reps: null }, 'kg')).toBe('4 series')
  })
})

describe('what waits and what is settled', () => {
  test('a pending proposal waits; every other ending is history', () => {
    const list = [
      proposal({ id: 'a' }),
      proposal({ id: 'b', status: 'confirmed' }),
      proposal({ id: 'c', status: 'expired' }),
    ]
    expect(waitingProposals(list).map((one) => one.id)).toEqual(['a'])
    expect(settledProposals(list).map((one) => one.id)).toEqual(['b', 'c'])
  })

  test('a notice is unseen until he marks it', () => {
    const list = [notice({ id: 'a' }), notice({ id: 'b', seen_at: '2026-12-24T10:00:00.000Z' })]
    expect(unseenNotices(list).map((one) => one.id)).toEqual(['a'])
    expect(seenNotices(list).map((one) => one.id)).toEqual(['b'])
  })
})

describe('how a proposal ended, in one sentence', () => {
  const settled_at = new Date(2026, 11, 24, 10, 0).toISOString()

  test('what he decided is said with its day', () => {
    expect(settledSentence(proposal({ status: 'confirmed', settled_at }))).toBe(
      'La confirmaste el 24 de diciembre.',
    )
    expect(
      settledSentence(proposal({ status: 'confirmed', change: 'observation', settled_at })),
    ).toBe('Le enviaste la observación el 24 de diciembre.')
    expect(
      settledSentence(proposal({ status: 'dismissed', reason: 'wrong_data', settled_at })),
    ).toBe('La descartaste el 24 de diciembre: los datos están mal.')
  })

  test('what ended by itself says why', () => {
    expect(settledSentence(proposal({ status: 'expired' }))).toBe(
      'Venció a los 14 días sin decisión.',
    )
    expect(
      settledSentence(proposal({ status: 'superseded', reason: 'plan_changed', settled_at })),
    ).toBe('Dejó de aplicar el 24 de diciembre: el plan cambió después de que se escribió.')
    expect(
      settledSentence(proposal({ status: 'cancelled', reason: 'assignment_ended', settled_at })),
    ).toBe('Se canceló el 24 de diciembre: dejaste de ser quien la atiende.')
  })

  /*
   * HU-STUDIO-090: a coach is not told that she withdrew her consent, nor when,
   * and a session she hid is hers to hide. The sentence carries neither.
   */
  test('a choice that is hers alone is told without the choice and without its day', () => {
    const withdrawn = settledSentence(
      proposal({ status: 'cancelled', reason: 'consent_withdrawn', settled_at }),
    )
    const hidden = settledSentence(
      proposal({ status: 'cancelled', reason: 'session_hidden', settled_at }),
    )

    expect(withdrawn).toBe('Se canceló: Spot ya no puede proponer esto.')
    expect(hidden).toBe('Se canceló: las sesiones en que se apoyaba cambiaron.')
    expect(`${withdrawn} ${hidden}`).not.toContain('24 de diciembre')
  })
})

describe('how a confirmed change went', () => {
  const outcome = (overrides: Partial<AssistantChangeOutcome>): AssistantChangeOutcome =>
    ({
      result: 'improved',
      measured_at: '2027-01-14T10:00:00.000Z',
      before: { load_kg: 80, reps: 6 },
      after: { load_kg: 80, reps: 8 },
      ...overrides,
    }) as AssistantChangeOutcome

  test("it says both best sets, in the plan's unit", () => {
    expect(outcomeSentence(outcome({}), 'kg')).toBe(
      'Su mejor serie pasó de 80 kg × 6 a 80 kg × 8 en tres semanas.',
    )
  })

  test('with nothing to compare, it says she did not train it again', () => {
    expect(outcomeSentence(outcome({ result: 'unknown', before: null, after: null }), 'kg')).toBe(
      'No volvió a entrenar este ejercicio en las tres semanas siguientes.',
    )
  })
})

describe('why the assistant is silent about her', () => {
  test('watching, there is nothing to explain', () => {
    expect(clientStateNote('active')).toBeNull()
  })

  test('every other state has its reason, and only his own choice sends him to his account', () => {
    const states: AssistantClientState[] = [
      'no_consent',
      'not_in_plan',
      'used_up',
      'off_for_you',
      'off_for_organization',
      'told_to_substitute',
      'not_available',
    ]
    const notes = states.map((state) => clientStateNote(state))

    expect(notes.every((note) => note !== null && note.title.length > 0)).toBe(true)
    expect(states.filter((_, index) => notes[index]?.account)).toEqual(['off_for_you'])
  })
})

describe('adjusting before confirming', () => {
  test('a value that cannot be sent is caught before anybody presses anything', () => {
    expect(adjustProblem('target_load', '')).toBe('empty')
    expect(adjustProblem('target_load', 'mucho')).toBe('not-a-number')
    expect(adjustProblem('target_sets', '3,5')).toBe('not-whole')
    expect(adjustProblem('target_load', '0')).toBe('out-of-range')
    expect(adjustProblem('target_load', '77,5')).toBeNull()
    expect(adjustProblem('target_reps', ' 8 ')).toBeNull()
  })

  test('only what he changed is named; the rest enters as proposed', () => {
    expect(adjustedChanges([load, sets], { target_load: '77,5', target_sets: '3' })).toEqual([
      { kind: 'target_load', value: 77.5 },
    ])
    expect(adjustedChanges([load, sets], { target_load: '75', target_sets: '3' })).toEqual([])
  })

  test('one field that cannot be sent holds the whole confirmation', () => {
    expect(adjustedChanges([load, sets], { target_load: '77,5', target_sets: '' })).toBeNull()
  })
})

describe("a refused decision, in the coach's words", () => {
  test('each refusal says what happened and nothing is a bare code', () => {
    expect(decisionFailure(409, 'service-paused')).toContain('en pausa')
    expect(decisionFailure(409, 'proposal-not-pending')).toContain('ya no se puede decidir')
    expect(decisionFailure(403, undefined)).toContain('permiso')
    expect(decisionFailure(404, undefined)).toContain('ya no está a tu alcance')
    expect(decisionFailure(422, undefined)).toContain('reglas del plan')
    expect(decisionFailure(503, undefined)).toContain('No se cambió nada')
  })
})
