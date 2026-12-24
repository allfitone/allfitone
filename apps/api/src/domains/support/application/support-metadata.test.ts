import { describe, expect, test } from 'bun:test'

import type {
  KeptAssistantRuns,
  KeptShadowText,
  SupportBusinessDatabase,
  SupportMetadataDatabase,
} from '../domain/index.js'

import { createSupportBusinessService, createSupportMetadataService } from './index.js'

const READER = {
  actorPersonId: '019a5000-0000-7000-8000-000000000003',
  actorSessionId: '019a5000-0000-7000-8000-000000000023',
}
const SEARCH = {
  requestId: '019a5000-0000-7000-8000-000000000901',
  caseReference: null,
  query: 'epsi',
  limit: 25,
}

function database(found: unknown): SupportMetadataDatabase {
  return {
    search: () => Promise.resolve(found as Awaited<ReturnType<SupportMetadataDatabase['search']>>),
    read: () => Promise.reject(new Error('not read here')),
    payments: () => Promise.reject(new Error('not read here')),
    billingFollowUp: () => Promise.reject(new Error('not read here')),
  }
}

describe('finding a person (HU-BO-006)', () => {
  test('T-SUP-UNIT-01 each match answers its five fields, whatever else the database sends', async () => {
    // A database ahead of the API may answer more; the search passes on only its contract.
    const answer = await createSupportMetadataService(
      database({
        matches: [
          {
            person_id: '019a5000-0000-7000-8000-000000000005',
            display_name: 'Epsilon Ramírez',
            contact_email: 'subject.epsilon@example.test',
            contact_phone: null,
            account_status: 'active',
            contact_email_masked: '••••••••on@example.test',
            active_session_count: 2,
          },
        ],
        has_more: true,
      }),
    ).search(READER, SEARCH)

    expect(answer).toEqual({
      outcome: 'found',
      items: [
        {
          person_id: '019a5000-0000-7000-8000-000000000005',
          display_name: 'Epsilon Ramírez',
          contact_email: 'subject.epsilon@example.test',
          contact_phone: null,
          account_status: 'active',
        },
      ],
      has_more: true,
    })
  })

  test('T-SUP-UNIT-02 no match is said, not answered as an empty list', async () => {
    const answer = await createSupportMetadataService(
      database({ matches: [], has_more: false }),
    ).search(READER, SEARCH)

    expect(answer).toEqual({ outcome: 'not_found', items: [], has_more: false })
  })
})

describe('reading what the assistant wrote in shadow (HU-BO-039)', () => {
  const kept = (change: Partial<KeptShadowText> = {}): KeptShadowText => ({
    id: '019a5000-0000-7000-8000-000000000201',
    kind: 'proposal',
    written_by: 'model',
    written_on: '2026-12-24',
    signal_kind: 'stalled-progress',
    recipient: 'professional',
    language: 'es',
    message: '{person} no mejora en {m1}. Propongo {q1} esta semana.',
    for_person: 'Esta semana bajamos la carga en {m1}, hasta el {q2}.',
    figures: {
      q1: { kind: 'load', value: 72.5, unit: 'kg' },
      q2: { kind: 'date', value: '2026-12-31' },
      q3: { kind: 'load', value: 'heavy', unit: 'kg' },
    },
    movement: { name: 'Press de banca' },
    changes: [{ kind: 'target_load', from: 80, to: 72.5, unit: 'kg' }],
    ...change,
  })
  const read = async (...texts: KeptShadowText[]) => {
    const runs = { texts } as KeptAssistantRuns
    const database = { readAssistantRuns: () => Promise.resolve(runs) } as unknown
    const service = createSupportBusinessService(database as SupportBusinessDatabase)
    return (await service.readAssistantRuns(READER, { requestId: SEARCH.requestId })).texts
  }

  test('T-SUP-UNIT-03 a text is painted as its recipient would read it, and nobody is named', async () => {
    const [text] = await read(kept())
    expect(text).toEqual({
      id: '019a5000-0000-7000-8000-000000000201',
      kind: 'proposal',
      written_by: 'model',
      written_on: '2026-12-24',
      signal_kind: 'stalled-progress',
      recipient: 'professional',
      language: 'es',
      message: 'Tu cliente no mejora en Press de banca. Propongo 72,5 kg esta semana.',
      for_person: 'Esta semana bajamos la carga en Press de banca, hasta el 31 de diciembre.',
      changes: [{ kind: 'target_load', from: 80, to: 72.5, unit: 'kg' }],
    })
  })

  test('T-SUP-UNIT-04 a movement somebody named is not, and what is no figure stays a reference', async () => {
    const [own, english, none, inside] = await read(
      kept({ movement: { name: null }, message: '{person}: {m1}, {q3}.', for_person: null }),
      kept({ language: 'en', movement: { name: null }, message: '{person}: {m1}, {q1}.' }),
      kept({ movement: null, message: 'Llevas {q9} días. {m1}', figures: null }),
      kept({ message: 'El plan de {person} termina. {person} no tiene otro. ¿{person} sigue?' }),
    )
    expect(own?.message).toBe('Tu cliente: un ejercicio propio, {q3}.')
    expect(own?.for_person).toBeNull()
    expect(english?.message).toBe('Your client: an exercise of their own, 72.5 kg.')
    expect(none?.message).toBe('Llevas {q9} días. {m1}')
    expect(inside?.message).toBe(
      'El plan de tu cliente termina. Tu cliente no tiene otro. ¿Tu cliente sigue?',
    )
  })
})
