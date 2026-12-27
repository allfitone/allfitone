import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import { ApiError } from './api-error'
import { accessLevelLabel, scopeDescription, scopeTitle } from './gym-affiliation'
import {
  acceptedCount,
  canConfirm,
  decisionBody,
  isAnswered,
  openOptions,
  raisesLevel,
  requestIsGone,
  type ScopeRequest,
  type ScopeRequestOption,
  shownAnswer,
  waitingRequests,
} from './scope-requests'

const es = textFor('es')
const en = textFor('en')

function option(partial: Partial<ScopeRequestOption> = {}): ScopeRequestOption {
  return {
    scope_code: 'relationship_training',
    offered_access_level: 'contribute',
    purpose: 'Prescribir tu entrenamiento y revisar cómo te va.',
    presented_snapshot_schema_version: 1,
    presented_snapshot: {
      display_name: 'Entrenamiento con nosotros',
      description: 'Las sesiones que te asignemos y sus resultados.',
      version_number: 1,
    },
    shared_access_level: 'read',
    decision: null,
    ...partial,
  }
}

function request(
  options: ScopeRequestOption[] = [option()],
  status: ScopeRequest['status'] = 'pending',
): ScopeRequest {
  return {
    id: '019b3000-0000-7000-8000-000000000a01',
    relationship_id: '019b3000-0000-7000-8000-000000000701',
    organization_id: '019b3000-0000-7000-8000-000000000101',
    organization_name: 'Allfit Gym',
    status,
    requested_at: '2026-12-25T15:00:00.000Z',
    expires_at: '2027-01-01T15:00:00.000Z',
    options,
  }
}

const bodyProgress = option({
  scope_code: 'body_progress',
  offered_access_level: 'read',
  shared_access_level: null,
  presented_snapshot: { display_name: 'Progreso corporal', description: 'Medidas y tendencias.' },
})

describe('HU-SP-134 what a gym asks her for later', () => {
  test('T-SPC-UNIT-937 a higher level of what she shares reads as a raise', () => {
    expect(raisesLevel(option())).toBe(true)
  })

  test('T-SPC-UNIT-938 a category she does not share is not a raise', () => {
    expect(raisesLevel(bodyProgress)).toBe(false)
    expect(
      raisesLevel(option({ shared_access_level: null, offered_access_level: 'contribute' })),
    ).toBe(false)
  })

  test('T-SPC-UNIT-939 each category reads by the wording frozen when it was asked', () => {
    expect(scopeTitle(option(), es.gyms)).toBe('Entrenamiento con nosotros')
    expect(scopeDescription(option())).toBe('Las sesiones que te asignemos y sus resultados.')
    expect(accessLevelLabel(option().offered_access_level, es.gyms)).toBe(
      'Lectura y cambios a tu plan',
    )
    expect(accessLevelLabel(bodyProgress.offered_access_level, en.gyms)).toBe('View only')
  })

  test('T-SPC-UNIT-940 what she leaves untouched is not an answer, and nothing is sent for it', () => {
    const asked = request([option(), bodyProgress])

    expect(decisionBody(asked, {})).toEqual({ scope_decisions: {} })
    expect(canConfirm(asked, {})).toBe(false)
    expect(canConfirm(asked, { relationship_training: 'accepted' })).toBe(false)
  })

  test('T-SPC-UNIT-941 every category asked is answered, and only those', () => {
    const asked = request([option(), bodyProgress])
    const answers = {
      relationship_training: 'accepted',
      body_progress: 'rejected',
      nutrition_intake: 'accepted',
    } as const

    expect(canConfirm(asked, answers)).toBe(true)
    expect(decisionBody(asked, answers)).toEqual({
      scope_decisions: { relationship_training: 'accepted', body_progress: 'rejected' },
    })
  })

  test('T-SPC-UNIT-942 the count on the button is what she accepted of what was asked', () => {
    const asked = request([option(), bodyProgress])

    expect(acceptedCount(asked, {})).toBe(0)
    expect(acceptedCount(asked, { body_progress: 'accepted', nutrition_intake: 'accepted' })).toBe(
      1,
    )
    expect(es.gyms.request.confirm(1, 2)).toBe('Confirmar · aceptas 1 de 2')
    expect(en.gyms.request.confirm(1, 2)).toBe('Confirm · you accept 1 of 2')
  })

  test('T-SPC-UNIT-943 a request that lapsed or was answered is gone, not a failure to retry', () => {
    expect(requestIsGone(new ApiError('conflict'))).toBe(true)
    expect(requestIsGone(new ApiError('not-found'))).toBe(true)
  })

  test('T-SPC-UNIT-944 a lost connection is not a request that is gone', () => {
    expect(requestIsGone(new ApiError('unavailable'))).toBe(false)
    expect(requestIsGone(new TypeError('Network request failed'))).toBe(false)
  })

  test('T-SPC-UNIT-945 the row on «Hoy» names the gym that asks', () => {
    expect(es.gyms.request.asks('Allfit Gym')).toBe('Allfit Gym te pide algo más')
    expect(en.gyms.request.asks('Allfit Gym')).toBe('Allfit Gym is asking for more')
  })
})

describe('TECH-454 nothing arrives answered, and a no may become a yes', () => {
  const declined = option({ decision: 'rejected' })
  const acceptedMeals = option({
    scope_code: 'nutrition_intake',
    offered_access_level: 'read',
    shared_access_level: 'read',
    decision: 'accepted',
  })
  const answered = request([declined, acceptedMeals], 'decided')

  test('T-SPC-UNIT-946 at rest no category shows a choice', () => {
    expect(shownAnswer(option(), {})).toBeUndefined()
    expect(shownAnswer(option(), { relationship_training: 'rejected' })).toBe('rejected')
    expect(shownAnswer(option(), { relationship_training: 'accepted' })).toBe('accepted')
  })

  test('T-SPC-UNIT-947 a no she chose is an answer like a yes', () => {
    const asked = request([option(), bodyProgress])
    const answers = { relationship_training: 'rejected', body_progress: 'rejected' } as const

    expect(canConfirm(asked, answers)).toBe(true)
    expect(decisionBody(asked, answers)).toEqual({
      scope_decisions: { relationship_training: 'rejected', body_progress: 'rejected' },
    })
  })

  test('T-SPC-UNIT-948 a request she answered opens on her noes only', () => {
    expect(isAnswered(answered)).toBe(true)
    expect(isAnswered(request())).toBe(false)
    expect(openOptions(answered).map((open) => open.scope_code)).toEqual(['relationship_training'])
    expect(openOptions(request([option(), bodyProgress]))).toHaveLength(2)
  })

  test('T-SPC-UNIT-949 her no shows as she left it, and only a yes changes it', () => {
    expect(shownAnswer(declined, {})).toBe('rejected')
    expect(canConfirm(answered, {})).toBe(false)
    expect(canConfirm(answered, { relationship_training: 'rejected' })).toBe(false)
    expect(canConfirm(answered, { relationship_training: 'accepted' })).toBe(true)
  })

  test('T-SPC-UNIT-950 a change sends the noes she now accepts, and nothing else', () => {
    expect(
      decisionBody(answered, { relationship_training: 'accepted', nutrition_intake: 'rejected' }),
    ).toEqual({ scope_decisions: { relationship_training: 'accepted' } })
    expect(decisionBody(answered, { relationship_training: 'rejected' })).toEqual({
      scope_decisions: {},
    })
  })

  test('T-SPC-UNIT-951 the count on an answered request starts from what she accepted', () => {
    expect(acceptedCount(answered, {})).toBe(1)
    expect(acceptedCount(answered, { relationship_training: 'accepted' })).toBe(2)
  })

  test('T-SPC-UNIT-952 «Hoy» keeps what waits for her; what she may change stays in «Tus gimnasios»', () => {
    const waiting = request()

    expect(waitingRequests([answered, waiting])).toEqual([waiting])
  })

  test('T-SPC-UNIT-953 an answered request is offered as hers to change, in both languages', () => {
    expect(es.gyms.request.answered('Allfit Gym')).toBe('Tu respuesta a Allfit Gym')
    expect(en.gyms.request.answered('Allfit Gym')).toBe('Your answer to Allfit Gym')
    expect(es.gyms.request.stillYes('vence en 6 días')).toBe(
      'Aún puedes decir que sí · vence en 6 días',
    )
    expect(en.gyms.request.stillYes('expires in 6 days')).toBe(
      'You can still say yes · expires in 6 days',
    )
  })
})
