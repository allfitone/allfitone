import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import { ApiError } from './api-error'
import { accessLevelLabel, scopeDescription, scopeTitle } from './gym-affiliation'
import {
  acceptedCount,
  decisionBody,
  raisesLevel,
  requestIsGone,
  type ScopeRequest,
  type ScopeRequestOption,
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
    ...partial,
  }
}

function request(options: ScopeRequestOption[] = [option()]): ScopeRequest {
  return {
    id: '019b3000-0000-7000-8000-000000000a01',
    relationship_id: '019b3000-0000-7000-8000-000000000701',
    organization_id: '019b3000-0000-7000-8000-000000000101',
    organization_name: 'Allfit Gym',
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

  test('T-SPC-UNIT-940 what she leaves untouched is sent as a no', () => {
    expect(decisionBody(request([option(), bodyProgress]), {})).toEqual({
      scope_decisions: { relationship_training: 'rejected', body_progress: 'rejected' },
    })
  })

  test('T-SPC-UNIT-941 every category asked is answered, and only those', () => {
    const body = decisionBody(request([option(), bodyProgress]), {
      relationship_training: 'accepted',
      nutrition_intake: 'accepted',
    })

    expect(body).toEqual({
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
