import { describe, expect, test } from 'bun:test'

import {
  ConsentRequired,
  type SessionTipReading,
  type SessionTipsDatabase,
} from '../domain/index.js'
import { createMySessionTipsService } from './session-tips.js'

const PERSON = '019f1400-0000-7000-8000-000000000001'
const EXECUTION = '019f1400-0000-7000-8000-000000000701'
const command = {
  idempotencyKey: 'f7111111-1111-4111-8111-111111111401',
  commandId: '019f1400-0000-7000-8000-000000000401',
  requestHash: new Uint8Array(32),
}
const read: SessionTipReading = { enabled: true, managed: false, discomforts: [], movements: [] }

function harness(reading: Partial<SessionTipReading> = {}, consent: string | null = '2026-12-26') {
  const asked: unknown[] = []
  const database: SessionTipsDatabase = {
    readSessionTips: async (input) => {
      asked.push(input)
      return { ...read, ...reading }
    },
    keepSessionTips: async (input) => {
      asked.push(input)
      return { replayed: false }
    },
    listClientSessionTips: async () => ({ outcome: 'found', tips: [] }),
  }
  return { asked, service: createMySessionTipsService(database, consent) }
}

const ask = { personId: PERSON, executionId: EXECUTION }

describe('what a device advises with', () => {
  test('T-ITL-API-UNIT-43 what hurts becomes the muscles to hold, and is not said', async () => {
    const { service } = harness({ discomforts: ['shoulder', 'neck'] })
    const context = await service.readSessionTips(ask)
    expect(context.held_muscles).toEqual([
      'chest',
      'lats',
      'neck',
      'shoulders',
      'trapezius',
      'triceps',
      'upper_back',
      'whole_body',
    ])
    expect(context.hold_everything).toBe(false)
    expect(JSON.stringify(context)).not.toContain('discomfort')
  })

  test('T-ITL-API-UNIT-44 one said without a place holds everything, and none holds nothing', async () => {
    const unplaced = await harness({ discomforts: [null] }).service.readSessionTips(ask)
    expect(unplaced.hold_everything).toBe(true)
    const none = await harness().service.readSessionTips(ask)
    expect([none.hold_everything, none.held_muscles]).toEqual([false, []])
  })

  test('T-ITL-API-UNIT-45 both calls name the text in force, and with none nothing is asked', async () => {
    const open = harness()
    await open.service.readSessionTips(ask)
    await open.service.keepSessionTips({ ...ask, ...command, tips: [] })
    expect(open.asked).toEqual([
      { ...ask, consentVersion: '2026-12-26' },
      { ...ask, ...command, tips: [], consentVersion: '2026-12-26' },
    ])
    const closed = harness({}, null)
    expect((await closed.service.readSessionTips(ask)).enabled).toBe(false)
    expect(closed.service.keepSessionTips({ ...ask, ...command, tips: [] })).rejects.toThrow(
      ConsentRequired,
    )
    expect(closed.asked).toEqual([])
  })
})
