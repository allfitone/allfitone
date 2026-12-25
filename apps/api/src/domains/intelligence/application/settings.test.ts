import { describe, expect, test } from 'bun:test'

import type { SettingsDatabase } from '../domain/index.js'
import { createMySettingsService, createProfessionalSettingsService } from './settings.js'

const COACH = '019f1400-0000-7000-8000-000000000012'
const ORGANIZATION = '019f1400-0000-7000-8000-000000000101'
const CLIENT = '019f1400-0000-7000-8000-000000000001'
const command = {
  idempotencyKey: 'f7111111-1111-4111-8111-111111111401',
  commandId: '019f1400-0000-7000-8000-000000000401',
  requestHash: new Uint8Array(32),
}
const theirs = { level: 'flags', maximum_level: 'proposes', effective_level: 'flags' } as const

function harness() {
  const asked: [string, unknown][] = []
  const noting =
    <I, O>(name: string, answer: O) =>
    async (input: I): Promise<O> => {
      asked.push([name, input])
      return answer
    }
  const database: SettingsDatabase = {
    readMyLevel: noting('readMyLevel', 'proposes'),
    setMyLevel: noting('setMyLevel', { value: 'flags', replayed: false }),
    listMyMutes: noting('listMyMutes', []),
    setMyMute: noting('setMyMute', { value: [], replayed: false }),
    readProfessionalLevel: noting('readProfessionalLevel', theirs),
    setProfessionalLevel: noting('setProfessionalLevel', { value: theirs, replayed: false }),
    readProfessionalDailyEmail: noting('readProfessionalDailyEmail', { enabled: true }),
    setProfessionalDailyEmail: noting('setProfessionalDailyEmail', {
      value: { enabled: false },
      replayed: false,
    }),
    readOrganizationLevel: noting('readOrganizationLevel', 'proposes'),
    setOrganizationLevel: noting('setOrganizationLevel', { value: 'off', replayed: true }),
    listClientMutes: noting('listClientMutes', []),
    setClientMute: noting('setClientMute', { value: [], replayed: false }),
  }
  return { database, asked }
}

describe('how much the assistant tells each one (ADR-057, decision 4)', () => {
  test('T-ITL-API-UNIT-23 a person reads and sets only her own level and mutes', async () => {
    const { database, asked } = harness()
    const service = createMySettingsService(database)
    const level = { personId: CLIENT, level: 'flags', ...command } as const
    const mute = { personId: CLIENT, signalKind: 'progress', muted: true, ...command } as const
    expect(await service.readMyLevel({ personId: CLIENT })).toBe('proposes')
    expect(await service.setMyLevel(level)).toEqual({ value: 'flags', replayed: false })
    expect(await service.listMyMutes({ personId: CLIENT })).toEqual([])
    expect(await service.setMyMute(mute)).toEqual({ value: [], replayed: false })
    expect(asked).toEqual([
      ['readMyLevel', { personId: CLIENT }],
      ['setMyLevel', level],
      ['listMyMutes', { personId: CLIENT }],
      ['setMyMute', mute],
    ])
    // Nothing of a gym is reachable from Space.
    expect(Object.keys(service).sort()).toEqual([
      'listMyMutes',
      'readMyLevel',
      'setMyLevel',
      'setMyMute',
    ])
  })

  test('T-ITL-API-UNIT-24 a professional reads and sets theirs in one gym, its email, its maximum, and mutes about one client', async () => {
    const { database, asked } = harness()
    const service = createProfessionalSettingsService(database)
    const within = { personId: COACH, organizationId: ORGANIZATION }
    const about = { ...within, subjectPersonId: CLIENT }
    const level = { ...within, level: 'flags', ...command } as const
    const most = { ...within, level: 'off', ...command } as const
    const email = { ...within, enabled: false, ...command } as const
    const mute = { ...about, signalKind: 'missed-sessions', muted: false, ...command } as const
    expect(await service.professionalLevel(within)).toEqual(theirs)
    expect(await service.setProfessionalLevel(level)).toEqual({ value: theirs, replayed: false })
    expect(await service.professionalDailyEmail(within)).toEqual({ enabled: true })
    expect(await service.setProfessionalDailyEmail(email)).toEqual({
      value: { enabled: false },
      replayed: false,
    })
    expect(await service.organizationLevel(within)).toBe('proposes')
    expect(await service.setOrganizationLevel(most)).toEqual({ value: 'off', replayed: true })
    expect(await service.clientMutes(about)).toEqual([])
    expect(await service.setClientMute(mute)).toEqual({ value: [], replayed: false })
    expect(asked).toEqual([
      ['readProfessionalLevel', within],
      ['setProfessionalLevel', level],
      ['readProfessionalDailyEmail', within],
      ['setProfessionalDailyEmail', email],
      ['readOrganizationLevel', within],
      ['setOrganizationLevel', most],
      ['listClientMutes', about],
      ['setClientMute', mute],
    ])
    // Her own level and mutes are hers: Studio has no way to them.
    expect(Object.keys(service).sort()).toEqual([
      'clientMutes',
      'organizationLevel',
      'professionalDailyEmail',
      'professionalLevel',
      'setClientMute',
      'setOrganizationLevel',
      'setProfessionalDailyEmail',
      'setProfessionalLevel',
    ])
  })
})
