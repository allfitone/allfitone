import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import { ApiError } from './api-error'
import {
  RECENT_CHANGE_MS,
  adjustProblem,
  adjustedChanges,
  cardReader,
  changeLines,
  decisionFailure,
  outcomeView,
  professionalChangeView,
  proposalStatus,
  proposalView,
  recentChange,
  sessionLines,
  settledProposals,
  startingValues,
  waitingProposals,
  type AssistantProposal,
  type ChangeOutcome,
  type ProfessionalChange,
  type ProposalChange,
} from './assistant-proposals'
import type { Reader } from './assistant-said'

const es: Reader = { text: textFor('es'), locale: 'es', mass: 'kg' }
const pounds: Reader = { ...es, mass: 'lb' }

const load: ProposalChange = {
  kind: 'target_load',
  from: 60,
  to: 57.5,
  unit: 'kg',
  confirmed: null,
}
const sets: ProposalChange = { kind: 'target_sets', from: 4, to: 3, unit: null, confirmed: null }

/** A local instant, so the day a sentence says does not depend on the runner's zone. */
const at = (month: number, day: number) => new Date(2026, month - 1, day, 10).toISOString()

function proposal(overrides: Partial<AssistantProposal> = {}): AssistantProposal {
  return {
    id: '0b6f2f4e-1c1d-4a2b-8c3d-0000000000c1',
    status: 'pending',
    created_at: at(12, 24),
    expires_at: new Date(2027, 0, 7, 10).toISOString(),
    settled_at: null,
    reason: null,
    signal_kind: 'stalled-progress',
    change: 'routine',
    movement: { id: '0b6f2f4e-1c1d-4a2b-8c3d-0000000000b1', name: 'Press banca' },
    language: 'es',
    message: 'Llevas {q1} semanas en {q2} de {m1}. Baja a {q3} esta semana y vuelve a subir.',
    for_person: null,
    figures: {
      q1: { kind: 'count', value: 3, of: 'weeks' },
      q2: { kind: 'load', value: 60, unit: 'kg' },
      q3: { kind: 'load', value: 57.5, unit: 'kg' },
    },
    changes: [load],
    outcome: null,
    sessions: [
      { id: 's1', trained_on: '2026-12-16', sets: 4, best_load_kg: 60, best_reps: 6 },
      { id: 's2', trained_on: '2026-12-09', sets: 4, best_load_kg: 60, best_reps: 7 },
    ],
    ...overrides,
  } as AssistantProposal
}

describe('what waits and what is settled', () => {
  test('T-SPC-UNIT-902 a pending proposal waits; every other ending is history', () => {
    const list = [
      proposal({ id: 'a' }),
      proposal({ id: 'b', status: 'confirmed' }),
      proposal({ id: 'c', status: 'expired' }),
    ]
    expect(waitingProposals(list).map((one) => one.id)).toEqual(['a'])
    expect(settledProposals(list).map((one) => one.id)).toEqual(['b', 'c'])
  })
})

describe('a proposal, as she reads it', () => {
  test('T-SPC-UNIT-903 it says why, what changes from which value to which, and when it expires', () => {
    const shown = proposalView(proposal(), es)
    expect(shown.title).toBe(
      'Llevas 3 semanas en 60 kg de Press banca. Baja a 57,5 kg esta semana y vuelve a subir.',
    )
    expect(shown.changes).toEqual([
      { kind: 'target_load', label: 'Press banca · Carga', from: '60 kg', to: '57,5 kg' },
    ])
    expect(shown.evidence).toBe('Me apoyo en estas 2 sesiones')
    expect(shown.waits).toBe('Tu rutina no cambia hasta que la apliques. Vence el 7 ene.')
  })

  test('T-SPC-UNIT-904 the sessions it rests on read with their day and best set', () => {
    expect(sessionLines(proposal().sessions, es)).toEqual([
      { id: 's1', day: '16 dic', best: '60 kg × 6' },
      { id: 's2', day: '9 dic', best: '60 kg × 7' },
    ])
    const bare = { id: 's3', trained_on: '2026-12-02', sets: 1, best_load_kg: null, best_reps: 8 }
    expect(sessionLines([bare], es)[0]?.best).toBe('8 repeticiones')
    expect(sessionLines([{ ...bare, best_reps: null }], es)[0]?.best).toBe('1 serie')
  })

  /*
   * A routine is written in the unit she chose for that exercise, and the change is read
   * as her routine reads. What it rests on is shown beside it, so it takes that unit too.
   */
  test('T-SPC-UNIT-905 a card reads in one unit: the routine’s when it changes a load, hers otherwise', () => {
    expect(cardReader([load], pounds).mass).toBe('kg')
    expect(cardReader([sets], pounds).mass).toBe('lb')
    expect(proposalView(proposal(), pounds).title).toContain('60 kg')
    const counted = proposalView(proposal({ changes: [sets] }), pounds)
    expect(counted.title).toContain('132,3 lb')
    expect(counted.changes).toEqual([
      { kind: 'target_sets', label: 'Press banca · Series', from: '4', to: '3' },
    ])
  })

  test('T-SPC-UNIT-906 once applied, the line says what entered, which she may have adjusted', () => {
    expect(changeLines([{ ...load, confirmed: 55 }], 'Press banca', es)[0]).toMatchObject({
      from: '60 kg',
      to: '55 kg',
    })
  })

  test('T-SPC-UNIT-907 one whose words were emptied keeps how it ended and nothing it said', () => {
    const emptied = proposalView(
      proposal({
        status: 'confirmed',
        message: null,
        figures: null,
        movement: null,
        settled_at: at(12, 5),
      }),
      es,
    )
    expect(emptied.title).toBe('Propuesta sin contenido')
    expect(emptied.status).toBe('La aplicaste el 5 dic')
    expect(emptied.waits).toBeUndefined()
  })
})

describe('how a proposal stands, in one line', () => {
  test('T-SPC-UNIT-908 what she decided is said with its day, and what waits with its deadline', () => {
    expect(proposalStatus(proposal(), es.text)).toBe('Espera tu respuesta · vence el 7 ene')
    expect(proposalStatus(proposal({ status: 'confirmed', settled_at: at(12, 5) }), es.text)).toBe(
      'La aplicaste el 5 dic',
    )
    expect(proposalStatus(proposal({ status: 'dismissed', settled_at: at(12, 6) }), es.text)).toBe(
      'La descartaste el 6 dic',
    )
  })

  test('T-SPC-UNIT-909 what ended by itself says why, and never a stored reason', () => {
    const ended = (status: AssistantProposal['status'], reason: AssistantProposal['reason']) =>
      proposalStatus(proposal({ status, reason, settled_at: at(12, 6) }), es.text)

    expect(ended('expired', null)).toBe('Venció sin respuesta')
    expect(ended('superseded', 'plan_changed')).toBe('Dejó de aplicar: cambiaste tu rutina')
    expect(ended('superseded', 'signal_closed')).toBe('Dejó de aplicar: lo que vi ya no pasa')
    expect(ended('cancelled', 'professional_assigned')).toBe(
      'Se canceló: ahora un profesional decide los cambios de tu plan',
    )
    expect(ended('cancelled', 'plan_not_own')).toBe(
      'Se canceló: ese plan no es tuyo para cambiarlo',
    )
    expect(ended('cancelled', 'consent_withdrawn')).toBe(
      'Se canceló cuando retiraste tu autorización',
    )
    expect(ended('cancelled', 'session_hidden')).toBe(
      'Se canceló: las sesiones en que me apoyaba cambiaron',
    )
    expect(ended('cancelled', 'relationship_ended')).toBe('Se canceló')
  })
})

describe('adjusting before applying', () => {
  test('T-SPC-UNIT-910 the fields open on what was proposed', () => {
    expect(startingValues([load, sets])).toEqual({ target_load: 57.5, target_sets: 3 })
  })

  test('T-SPC-UNIT-911 a value that cannot be sent is caught before anybody presses anything', () => {
    expect(adjustProblem('target_load', undefined)).toBe('empty')
    expect(adjustProblem('target_load', 0)).toBe('out-of-range')
    expect(adjustProblem('target_sets', 3.5)).toBe('not-whole')
    expect(adjustProblem('target_reps', 0)).toBe('out-of-range')
    expect(adjustProblem('target_load', 55)).toBeNull()
    expect(adjustProblem('target_reps', 8)).toBeNull()
  })

  test('T-SPC-UNIT-912 only what she changed is named; the rest enters as proposed', () => {
    expect(adjustedChanges([load, sets], { target_load: 55, target_sets: 3 })).toEqual([
      { kind: 'target_load', value: 55 },
    ])
    expect(adjustedChanges([load, sets], { target_load: 57.5, target_sets: 3 })).toEqual([])
  })

  test('T-SPC-UNIT-913 one field that cannot be sent holds the whole application', () => {
    expect(adjustedChanges([load, sets], { target_load: 55 })).toBeNull()
  })
})

describe('a decision the API refused, in words', () => {
  test('T-SPC-UNIT-914 each refusal says what happened and whether the list must be read again', () => {
    const words = es.text.assistant.proposal.failures
    expect(decisionFailure(new ApiError('unpublished-changes'), es.text)).toEqual({
      message: words.unpublished,
      reread: false,
    })
    expect(decisionFailure(new ApiError('conflict'), es.text)).toEqual({
      message: words.ended,
      reread: true,
    })
    expect(decisionFailure(new ApiError('not-found'), es.text)).toEqual({
      message: words.gone,
      reread: true,
    })
    expect(decisionFailure(new ApiError('validation-failed'), es.text).message).toBe(words.values)
    expect(decisionFailure(new ApiError('unavailable'), es.text)).toEqual({
      message: words.other,
      reread: false,
    })
    expect(decisionFailure(new Error('boom'), es.text).message).toBe(words.other)
  })
})

describe('how a confirmed change went', () => {
  const outcome = (overrides: Partial<ChangeOutcome> = {}): ChangeOutcome => ({
    result: 'improved',
    measured_at: at(12, 26),
    before: { e1rm_kg: 96, load_kg: 80, reps: 6, trained_on: '2026-12-02' },
    after: { e1rm_kg: 101.3, load_kg: 80, reps: 8, trained_on: '2026-12-23' },
    ...overrides,
  })

  test('T-SPC-UNIT-915 it says the result and both best sets, in the card’s unit', () => {
    expect(outcomeView(outcome(), es)).toEqual({
      result: 'improved',
      badge: 'Mejoró',
      sentence: 'Tu mejor serie pasó de 80 kg × 6 a 80 kg × 8.',
    })
    expect(outcomeView(outcome(), pounds).sentence).toBe(
      'Tu mejor serie pasó de 176,4 lb × 6 a 176,4 lb × 8.',
    )
  })

  test('T-SPC-UNIT-916 the same set twice reads as holding, and nothing to compare says why', () => {
    const same = outcome({ result: 'flat', after: outcome().before })
    expect(outcomeView(same, es).sentence).toBe('Tu mejor serie sigue en 80 kg × 6.')
    expect(outcomeView(outcome({ result: 'unknown', before: null, after: null }), es)).toEqual({
      result: 'unknown',
      badge: 'Sin dato',
      sentence: 'No volviste a entrenar este ejercicio en las tres semanas siguientes.',
    })
  })
})

describe('a change her professional confirmed', () => {
  function change(overrides: Partial<ProfessionalChange> = {}): ProfessionalChange {
    return {
      id: '0b6f2f4e-1c1d-4a2b-8c3d-0000000000d1',
      confirmed_at: at(12, 19),
      relationship_id: '0b6f2f4e-1c1d-4a2b-8c3d-0000000000e1',
      signal_kind: 'stalled-progress',
      change: 'prescription',
      movement: { id: '0b6f2f4e-1c1d-4a2b-8c3d-0000000000b1', name: 'Press banca' },
      assignment_id: '0b6f2f4e-1c1d-4a2b-8c3d-0000000000f1',
      changes: [
        {
          kind: 'target_load',
          planned_step_id: '0b6f2f4e-1c1d-4a2b-8c3d-0000000000a9',
          from: 80,
          to: 75,
          unit: 'kg',
        },
      ],
      explanation: {
        language: 'es',
        message: 'Esta semana bajamos {m1} a {q1} para que salgan las repeticiones completas.',
        figures: { q1: { kind: 'load', value: 75, unit: 'kg' } },
      },
      observation: null,
      outcome: null,
      ...overrides,
    } as ProfessionalChange
  }

  test('T-SPC-UNIT-917 it reads with its explanation, what entered her plan and who confirmed it', () => {
    expect(professionalChangeView(change(), es)).toEqual({
      kind: 'prescription',
      id: change().id,
      title: 'Esta semana bajamos Press banca a 75 kg para que salgan las repeticiones completas.',
      changes: [{ kind: 'target_load', label: 'Press banca · Carga', from: '80 kg', to: '75 kg' }],
      confirmed: 'Lo propuse y tu profesional lo confirmó el 19 dic.',
      outcome: undefined,
    })
  })

  test('T-SPC-UNIT-918 adjusted before confirming, it says so instead of an explanation of other values', () => {
    const adjusted = professionalChangeView(change({ explanation: null }), es)
    expect(adjusted).toMatchObject({
      kind: 'prescription',
      title: 'Tu profesional ajustó los valores antes de confirmarlo.',
    })
  })

  test('T-SPC-UNIT-919 an observation is her professional’s own words, with its day', () => {
    const observed = change({
      change: 'observation',
      movement: null,
      assignment_id: null,
      changes: [],
      explanation: null,
      observation: {
        id: '0b6f2f4e-1c1d-4a2b-8c3d-0000000000a7',
        execution_id: '0b6f2f4e-1c1d-4a2b-8c3d-0000000000a8',
        content: 'Ana, las dos últimas sesiones quedaron sin hacer.',
        written_at: at(12, 24),
      },
    })
    expect(professionalChangeView(observed, es)).toEqual({
      kind: 'observation',
      id: observed.id,
      label: 'Tu profesional te escribió',
      content: 'Ana, las dos últimas sesiones quedaron sin hacer.',
      day: '24 dic',
    })
  })

  test('T-SPC-UNIT-920 the plan shows the newest change of that plan while it is recent', () => {
    const now = new Date(2026, 11, 26, 10)
    const mine = change()
    const other = change({ id: 'other', assignment_id: 'another-plan' })
    const old = change({
      id: 'old',
      confirmed_at: new Date(now.getTime() - RECENT_CHANGE_MS - 1).toISOString(),
    })
    const note = change({ id: 'note', change: 'observation', assignment_id: null })

    expect(recentChange([note, other, mine, old], [mine.assignment_id ?? ''], now)?.id).toBe(
      mine.id,
    )
    expect(recentChange([old, other], [mine.assignment_id ?? ''], now)).toBeUndefined()
    expect(recentChange([mine], [], now)).toBeUndefined()
  })
})
