import { describe, expect, test } from 'bun:test'

import {
  answerLine,
  answeredOptions,
  askLine,
  askableScopes,
  blockedScopes,
  defaultLevel,
  requestConsequences,
  scopeName,
  scopeRequestBody,
  scopeRequestFailure,
  waitsFor,
} from './client-scope-request'
import {
  StudioApiError,
  type RelationshipScopeRequestState,
  type RequestableScope,
  type ScopeRequest,
} from './studio-api'

const NOW = new Date('2026-12-25T12:00:00.000Z')

function scope(partial: Partial<RequestableScope> = {}): RequestableScope {
  return {
    scope_code: 'relationship_training',
    display_name: 'Entrenamiento con nosotros',
    description: 'Las sesiones que te asignemos y sus resultados.',
    purpose: 'Prescribir tu entrenamiento.',
    shared_access_level: 'read',
    requestable_access_levels: ['contribute'],
    blocked_until: null,
    ...partial,
  }
}

function request(partial: Partial<ScopeRequest> = {}): ScopeRequest {
  return {
    id: '019f4900-0000-7000-8000-00000000a001',
    relationship_id: '019f4900-0000-7000-8000-00000000a101',
    status: 'pending',
    requested_at: '2026-12-25T10:00:00.000Z',
    expires_at: '2027-01-01T10:00:00.000Z',
    decided_at: null,
    options: [
      {
        scope_code: 'relationship_training',
        display_name: 'Entrenamiento con nosotros',
        access_level: 'contribute',
        decision: null,
      },
    ],
    ...partial,
  }
}

function state(
  partial: Partial<RelationshipScopeRequestState> = {},
): RelationshipScopeRequestState {
  return {
    relationship_id: '019f4900-0000-7000-8000-00000000a101',
    scopes: [
      scope(),
      scope({
        scope_code: 'body_progress',
        display_name: 'Progreso corporal',
        shared_access_level: null,
        requestable_access_levels: ['read'],
      }),
      scope({
        scope_code: 'health_context',
        display_name: 'Contexto de salud',
        shared_access_level: 'read',
        requestable_access_levels: [],
      }),
    ],
    pending: null,
    last_answered: null,
    ...partial,
  }
}

describe('what can be asked', () => {
  test('only what still admits a level, and nothing she closed for now', () => {
    const closed = state({
      scopes: [
        scope(),
        scope({
          scope_code: 'body_progress',
          shared_access_level: null,
          requestable_access_levels: ['read'],
          blocked_until: '2027-01-20T00:00:00.000Z',
        }),
        scope({ scope_code: 'health_context', requestable_access_levels: [] }),
      ],
    })

    expect(askableScopes(closed, NOW).map((entry) => entry.scope_code)).toEqual([
      'relationship_training',
    ])
    expect(blockedScopes(closed, NOW).map((entry) => entry.scope_code)).toEqual(['body_progress'])
  })

  test('a date already past closes nothing', () => {
    const past = state({
      scopes: [scope({ blocked_until: '2026-12-01T00:00:00.000Z' })],
    })

    expect(askableScopes(past, NOW)).toHaveLength(1)
    expect(blockedScopes(past, NOW)).toHaveLength(0)
  })

  test('the level proposed is the lowest one still open', () => {
    expect(defaultLevel(scope({ requestable_access_levels: ['read', 'contribute'] }))).toBe('read')
    expect(defaultLevel(scope({ requestable_access_levels: ['contribute'] }))).toBe('contribute')
  })
})

describe('what is sent', () => {
  test('codes and levels only, in the order the server listed them', () => {
    const body = scopeRequestBody(
      { body_progress: 'read', relationship_training: 'contribute' },
      state(),
    )

    expect(body).toEqual({
      scopes: [
        { scope_code: 'relationship_training', access_level: 'contribute' },
        { scope_code: 'body_progress', access_level: 'read' },
      ],
    })
  })

  test('nothing ticked sends nothing', () => {
    expect(scopeRequestBody({}, state())).toEqual({ scopes: [] })
  })
})

describe('how a request reads', () => {
  test('a raise says from what to what', () => {
    expect(askLine('Entrenamiento con nosotros', 'contribute', 'read')).toBe(
      'Entrenamiento con nosotros: subir de solo leer a leer y registrar',
    )
  })

  test('something she does not share says the level asked', () => {
    expect(askLine('Progreso corporal', 'read', null)).toBe('Progreso corporal: solo leer')
    expect(askLine('Objetivos nutricionales', 'contribute', null)).toBe(
      'Objetivos nutricionales: leer y registrar',
    )
  })

  test('her answer is a sentence per thing asked', () => {
    expect(answerLine('Progreso corporal', 'read', 'accepted')).toBe(
      'Aceptó Progreso corporal (solo leer)',
    )
    expect(answerLine('Progreso corporal', 'read', 'rejected')).toBe(
      'No aceptó Progreso corporal (solo leer)',
    )
  })

  test('the catalogue names a category before the request does', () => {
    const catalog = [
      {
        scope_code: 'body_progress' as const,
        display_name: 'Progreso corporal',
        summary: 'Medidas.',
        description: 'Medidas y tendencias.',
        default_purpose: 'Seguir tu cuerpo.',
      },
    ]

    expect(scopeName('body_progress', undefined, catalog)).toBe('Progreso corporal')
    expect(scopeName('relationship_training', state(), [])).toBe('Entrenamiento con nosotros')
    expect(scopeName('nutrition_media', undefined, undefined)).toBe('nutrition_media')
  })

  test('what she answered is split into yes and everything else', () => {
    const answered = request({
      status: 'decided',
      decided_at: '2026-12-26T10:00:00.000Z',
      options: [
        {
          scope_code: 'relationship_training',
          display_name: 'Entrenamiento con nosotros',
          access_level: 'contribute',
          decision: 'accepted',
        },
        {
          scope_code: 'body_progress',
          display_name: 'Progreso corporal',
          access_level: 'read',
          decision: 'rejected',
        },
      ],
    })

    const { accepted, declined } = answeredOptions(answered)
    expect(accepted.map((option) => option.scope_code)).toEqual(['relationship_training'])
    expect(declined.map((option) => option.scope_code)).toEqual(['body_progress'])
  })
})

describe('whether something already waits', () => {
  test('the same ask waits', () => {
    const waiting = state({ pending: request() })

    expect(
      waitsFor(waiting, { scope_code: 'relationship_training', access_level: 'contribute' }),
    ).toBe(true)
  })

  test('a higher level asked covers the lower one', () => {
    const waiting = state({ pending: request() })

    expect(waitsFor(waiting, { scope_code: 'relationship_training', access_level: 'read' })).toBe(
      true,
    )
  })

  test('a lower level asked does not cover the higher one', () => {
    const waiting = state({
      pending: request({
        options: [
          {
            scope_code: 'relationship_training',
            display_name: 'Entrenamiento con nosotros',
            access_level: 'read',
            decision: null,
          },
        ],
      }),
    })

    expect(
      waitsFor(waiting, { scope_code: 'relationship_training', access_level: 'contribute' }),
    ).toBe(false)
  })

  test('another category waiting is not this one, and nothing waiting is nothing', () => {
    const waiting = state({ pending: request() })

    expect(waitsFor(waiting, { scope_code: 'body_progress', access_level: 'read' })).toBe(false)
    expect(waitsFor(state(), { scope_code: 'body_progress', access_level: 'read' })).toBe(false)
    expect(waitsFor(undefined, { scope_code: 'body_progress', access_level: 'read' })).toBe(false)
  })
})

describe('what the dialog says before the click', () => {
  test('one thing asked does not talk about answering each separately', () => {
    const lines = requestConsequences(1)

    expect(lines).toHaveLength(3)
    expect(lines.join(' ')).toContain('siete días')
    expect(lines.join(' ')).toContain('treinta días')
    expect(lines.join(' ')).not.toContain('por separado')
  })

  test('several things asked say she answers each on its own', () => {
    expect(requestConsequences(2).join(' ')).toContain('por separado')
  })
})

describe('a refusal in words', () => {
  function failure(status: number): string {
    return scopeRequestFailure(new StudioApiError(status, 'conflict'))
  }

  test('each refusal says what happened and that nothing was asked', () => {
    expect(failure(409)).toContain('ya hay una solicitud esperando')
    expect(failure(422)).toContain('Ya comparte eso')
    expect(failure(403)).toContain('de quien la atiende')
    expect(failure(404)).toContain('No encontramos')
    expect(failure(503)).toContain('no cambió nada')
  })

  test('a failure that is not an answer is the connection', () => {
    expect(scopeRequestFailure(new TypeError('fetch failed'))).toContain('La conexión falló')
  })
})
