import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import type { AccessEvent } from './access-log'
import {
  cardLine,
  facts,
  lastReader,
  markLine,
  trainedFor,
  watchers,
  whenSaid,
  type TrainingSummary,
} from './fitness-id'
import type { FitnessProfile } from './fitness-profile'
import type { Consent } from './sharing'

const es = textFor('es')
const en = textFor('en')
const words = es.fitnessId

const trained: TrainingSummary = {
  sessions: { total: 206, imported: 184, recorded: 22 },
  training_since: '2025-08-04',
  sessions_per_week: 2.8,
  sets: 3914,
  marks: [],
}
const untrained: TrainingSummary = {
  sessions: { total: 0, imported: 0, recorded: 0 },
  training_since: null,
  sessions_per_week: null,
  sets: 0,
  marks: [],
}

function profile(answers: Readonly<Record<string, string>>): FitnessProfile {
  return {
    attributes: Object.entries(answers).map(([attribute_code, value]) => ({
      attribute_code,
      values: [value],
      provenance: 'person_declared',
      alternatives: [],
    })),
  } as unknown as FitnessProfile
}

describe('the line under her name', () => {
  test('T-SPC-UNIT-1078 her number first, then since when she trains, then «Empieza hoy»', () => {
    expect(cardLine({ founding_member_number: 37 }, trained, words)).toBe('Founding Member 037')
    expect(cardLine({ founding_member_number: 37 }, undefined, words)).toBe('Founding Member 037')
    expect(cardLine({ founding_member_number: null }, trained, words)).toBe(
      'Entrena desde agosto de 2025',
    )
    expect(cardLine({ founding_member_number: null }, trained, en.fitnessId)).toBe(
      'Training since August 2025',
    )
    expect(cardLine({ founding_member_number: null }, untrained, words)).toBe('Empieza hoy')
  })

  test('T-SPC-UNIT-1079 nothing while her training is not known: «Empieza hoy» is a claim', () => {
    expect(cardLine({ founding_member_number: null }, undefined, words)).toBeUndefined()
  })
})

describe('the figures under the card', () => {
  const said = (of: Parameters<typeof facts>[0], locale: 'es' | 'en' = 'es') =>
    facts(of, textFor(locale), locale).map((fact) => `${fact.label}: ${fact.value}`)

  test('T-SPC-UNIT-1080 her goal, her rhythm, her sessions and for how long', () => {
    const known = {
      profile: profile({ primary_training_goal: 'build_muscle' }),
      training: trained,
      today: '2027-01-01',
    }
    expect(said(known)).toEqual([
      'Objetivo: Construir músculo',
      'Ritmo: 2,8 por semana',
      'Sesiones: 206',
      'Entrenando: 17 meses',
    ])
    expect(said(known, 'en')).toContain('Pace: 2.8 a week')
  })

  test('T-SPC-UNIT-1081 what she has not said, and a rhythm of none, are not listed', () => {
    expect(
      said({
        profile: profile({}),
        training: { ...trained, sessions_per_week: 0 },
        today: '2027-01-01',
      }),
    ).toEqual(['Sesiones: 206', 'Entrenando: 17 meses'])
  })

  test('T-SPC-UNIT-1082 before the first session, what she set out to do', () => {
    const declared = profile({
      primary_training_goal: 'build_muscle',
      training_days_per_week: '3',
    })
    expect(said({ profile: declared, training: untrained, today: '2027-01-01' })).toEqual([
      'Objetivo: Construir músculo',
      'Tu meta: 3 por semana',
    ])
    expect(said({ profile: profile({}), training: untrained, today: '2027-01-01' })).toEqual([])
  })

  test('T-SPC-UNIT-1083 the time since her first session grows from days to years', () => {
    const since = (day: string) => trainedFor(day, '2027-01-01', words)
    expect(since('2027-01-01')).toBe('1 día')
    expect(since('2026-12-25')).toBe('8 días')
    expect(since('2026-12-04')).toBe('4 semanas')
    expect(since('2026-10-15')).toBe('3 meses')
    expect(since('2024-06-01')).toBe('2 años')
    // A phone behind the day of a session recorded in another zone.
    expect(since('2027-01-02')).toBe('1 día')
  })
})

describe('a mark', () => {
  test('T-SPC-UNIT-1084 where it began, where it is, and the difference between both', () => {
    expect(markLine({ first_kg: 90, best_kg: 130 }, 'kg', words, 'es')).toEqual({
      best: '130',
      started: 'Empezaste en 90 kg',
      gained: '+40 kg',
    })
    expect(markLine({ first_kg: 90, best_kg: 92.5 }, 'kg', words, 'es').gained).toBe('+2,5 kg')
  })

  test('T-SPC-UNIT-1085 in pounds the gain is the difference of the loads she reads', () => {
    const line = markLine({ first_kg: 61.24, best_kg: 70.31 }, 'lb', words, 'es')
    expect(line).toEqual({ best: '155', started: 'Empezaste en 135 lb', gained: '+20 lb' })
  })

  test('T-SPC-UNIT-1086 no gain is claimed while the best is still the first', () => {
    expect(markLine({ first_kg: 60, best_kg: 60 }, 'kg', words, 'es').gained).toBeUndefined()
    expect(markLine({ first_kg: 60, best_kg: 60.01 }, 'kg', words, 'es').gained).toBeUndefined()
  })
})

function consent(overrides: Partial<Consent> = {}): Consent {
  return {
    relationship_id: '019c8000-0000-7000-8000-000000000201',
    organization_id: '019c8000-0000-7000-8000-000000000101',
    organization_name: 'Allfit Gym',
    relationship_status: 'active',
    started_at: '2026-12-30T15:00:00.000Z',
    ended_at: null,
    scope_code: 'relationship_training',
    presented_snapshot: {},
    decision: 'accepted',
    decided_at: '2026-12-30T15:00:00.000Z',
    grant_id: '019c8000-0000-7000-8000-000000000501',
    grant_status: 'active',
    access_level: 'read',
    granted_at: '2026-12-30T15:00:00.000Z',
    frozen_at: null,
    revoked_at: null,
    ...overrides,
  }
}

describe('who can see it', () => {
  const caption = (...consents: Consent[]) =>
    watchers(consents, words).map((gym) => `${gym.name} · ${gym.standing} · ${gym.caption}`)

  test('T-SPC-UNIT-1087 each gym with what it is shown, in one line', () => {
    expect(caption(consent(), consent({ scope_code: 'prior_training_history' }))).toEqual([
      'Allfit Gym · active · Entrenamiento e historial previo',
    ])
    expect(
      caption(
        consent(),
        consent({ scope_code: 'prior_training_history' }),
        consent({ scope_code: 'body_progress' }),
        consent({ scope_code: 'nutrition_intake' }),
      ),
    ).toEqual(['Allfit Gym · active · Entrenamiento, progreso corporal y 2 más'])
  })

  test('T-SPC-UNIT-1088 a gym that is shown nothing says so', () => {
    expect(caption(consent({ grant_status: 'revoked' }))).toEqual([
      'Allfit Gym · active · No les compartes nada',
    ])
  })

  test('T-SPC-UNIT-1089 a gym she left is listed only while it keeps something', () => {
    const left = { relationship_status: 'terminated' as const, ended_at: '2026-12-31T15:00:00Z' }
    expect(caption(consent({ ...left, grant_status: 'frozen' }))).toEqual([
      'Allfit Gym · kept · Ya no ven nada nuevo',
    ])
    expect(caption(consent({ ...left, grant_status: 'revoked' }))).toEqual([])
  })
})

describe('the last person who opened it', () => {
  const event = (overrides: Partial<AccessEvent>): AccessEvent => ({
    occurred_at: '2026-12-31T23:42:00.000Z',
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
  })

  test('T-SPC-UNIT-1090 a person who read it: not Spot, and not a refused attempt', () => {
    const spot = event({ actor: { kind: 'assistant', display_name: null } })
    const refused = event({
      result: 'denied',
      actor: { kind: 'professional', display_name: 'Otra Persona' },
    })
    expect(lastReader([spot, refused, event({})])?.name).toBe('Carlos Mesa')
    expect(lastReader([spot, refused])).toBeUndefined()
  })

  test('T-SPC-UNIT-1091 the day is the one of her phone, not the one of the server', () => {
    const now = new Date('2027-01-01T20:00:00.000Z')
    const said = (at: string, zone = 'America/Bogota') => whenSaid(at, now, zone, words)
    // 02:00 in UTC on the first of January is still the evening before in Bogotá.
    expect(said('2027-01-01T02:00:00.000Z')).toBe('ayer')
    expect(said('2027-01-01T02:00:00.000Z', 'UTC')).toBe('hoy')
    expect(said('2026-12-30T16:00:00.000Z')).toBe('el 30 de diciembre')
  })
})
