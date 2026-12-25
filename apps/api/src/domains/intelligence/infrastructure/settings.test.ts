/**
 * How the levels, the mutes and a professional's daily email reach PostgreSQL (`OP-ITL-013`,
 * `014`, `015`, `018`, `020`, `026`).
 *
 * The handler tests mock the service and the pgTAP tests call the functions directly, so
 * neither would notice a binding in the wrong position: the professional and the client
 * swapped, a mute sent as lifted, or the answer of a command read without what it says
 * about having been answered before. These assert the bindings and what the rows become.
 */
import { describe, expect, test } from 'bun:test'
import type postgres from 'postgres'

import type { IntelligenceMute, ProfessionalLevel } from '../domain/index.js'
import { createSettingsDatabase } from './settings.js'

interface CapturedQuery {
  text: string
  values: unknown[]
}

function recordingDatabase(
  captured: CapturedQuery[],
  answer: unknown,
): ReturnType<typeof postgres> {
  const client = Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('$')
      captured.push({ text, values })
      return Promise.resolve(text.includes('set_config') ? [{}] : [{ document: answer }])
    },
    { begin: (operation: (transaction: unknown) => Promise<unknown>) => operation(client) },
  )
  return client as unknown as ReturnType<typeof postgres>
}

const COACH = '019f1400-0000-7000-8000-000000000012'
const ORGANIZATION = '019f1400-0000-7000-8000-000000000101'
const CLIENT = '019f1400-0000-7000-8000-000000000001'
const HASH = new Uint8Array(32).fill(7)
const COMMAND = {
  idempotencyKey: '5d1a1c4e-2b3d-4c5e-9f60-7a8b9c0d1e2f',
  commandId: '019f1400-0000-7000-8000-000000000401',
  requestHash: HASH,
}
const RECEIPT = [COMMAND.idempotencyKey, COMMAND.commandId, HASH]
const IN = { personId: COACH, organizationId: ORGANIZATION }
const ABOUT = { ...IN, subjectPersonId: CLIENT }
const MUTE: IntelligenceMute = {
  signal_kind: 'missed-sessions',
  muted_at: '2026-12-24T15:00:00.654321+00:00',
}
const THEIRS: ProfessionalLevel = {
  level: 'proposes',
  maximum_level: 'flags',
  effective_level: 'flags',
}

/** The one statement a call runs, after naming the person who asks as the actor. */
function ran(captured: CapturedQuery[], actor: string) {
  expect(captured).toHaveLength(2)
  const [context, call] = captured
  expect(context?.text).toContain("set_config('app.actor_person_id'")
  expect(context?.values[0]).toBe(actor)
  return call
}

async function asked<T>(
  answer: unknown,
  actor: string,
  call: (database: ReturnType<typeof createSettingsDatabase>) => Promise<T>,
) {
  const captured: CapturedQuery[] = []
  const result = await call(createSettingsDatabase(recordingDatabase(captured, answer)))
  const statement = ran(captured, actor)
  return { result, text: statement?.text ?? '', values: statement?.values }
}

describe('the levels and the mutes, as the database is asked for them', () => {
  test('T-ITL-API-46 her level and her mutes are asked as herself, and a command says whether it had been answered', async () => {
    const level = await asked({ level: 'flags' }, CLIENT, (database) =>
      database.readMyLevel({ personId: CLIENT }),
    )
    expect(level.text).toContain('intelligence.read_my_level(')
    expect(level.values).toEqual([CLIENT])
    expect(level.result).toBe('flags')

    const set = await asked({ level: 'off', replayed: true }, CLIENT, (database) =>
      database.setMyLevel({ personId: CLIENT, level: 'off', ...COMMAND }),
    )
    expect(set.text).toContain('intelligence.set_my_level(')
    expect(set.values).toEqual([CLIENT, 'off', ...RECEIPT])
    expect(set.result).toEqual({ value: 'off', replayed: true })

    const mutes = await asked({ mutes: [MUTE] }, CLIENT, (database) =>
      database.listMyMutes({ personId: CLIENT }),
    )
    expect(mutes.text).toContain('intelligence.list_my_mutes(')
    expect(mutes.values).toEqual([CLIENT])
    expect(mutes.result).toEqual([MUTE])

    const lifted = await asked({ mutes: [], replayed: false }, CLIENT, (database) =>
      database.setMyMute({ personId: CLIENT, signalKind: 'progress', muted: false, ...COMMAND }),
    )
    expect(lifted.text).toContain('intelligence.set_my_mute(')
    expect(lifted.values).toEqual([CLIENT, 'progress', false, ...RECEIPT])
    expect(lifted.result).toEqual({ value: [], replayed: false })
  })

  test('T-ITL-API-47 a professional’s level and the maximum name them and the gym, in that order', async () => {
    const theirs = await asked(THEIRS, COACH, (database) => database.readProfessionalLevel(IN))
    expect(theirs.text).toContain('intelligence.read_professional_level(')
    expect(theirs.values).toEqual([COACH, ORGANIZATION])
    expect(theirs.result).toEqual(THEIRS)

    const set = await asked({ ...THEIRS, level: 'flags', replayed: false }, COACH, (database) =>
      database.setProfessionalLevel({ ...IN, level: 'flags', ...COMMAND }),
    )
    expect(set.text).toContain('intelligence.set_professional_level(')
    expect(set.values).toEqual([COACH, ORGANIZATION, 'flags', ...RECEIPT])
    // What it says about the command is not part of how the level stands.
    expect(set.result).toEqual({ value: { ...THEIRS, level: 'flags' }, replayed: false })

    const most = await asked({ level: 'flags' }, COACH, (database) =>
      database.readOrganizationLevel(IN),
    )
    expect(most.text).toContain('intelligence.read_organization_level(')
    expect(most.values).toEqual([COACH, ORGANIZATION])
    expect(most.result).toBe('flags')

    const lowered = await asked({ level: 'off', replayed: true }, COACH, (database) =>
      database.setOrganizationLevel({ ...IN, level: 'off', ...COMMAND }),
    )
    expect(lowered.text).toContain('intelligence.set_organization_level(')
    expect(lowered.values).toEqual([COACH, ORGANIZATION, 'off', ...RECEIPT])
    expect(lowered.result).toEqual({ value: 'off', replayed: true })
  })

  test('T-ITL-API-80 a professional’s daily email names them and the gym, then whether it is on', async () => {
    const read = await asked({ enabled: true }, COACH, (database) =>
      database.readProfessionalDailyEmail(IN),
    )
    expect(read.text).toContain('intelligence.read_professional_daily_email(')
    expect(read.values).toEqual([COACH, ORGANIZATION])
    expect(read.result).toEqual({ enabled: true })

    const off = await asked({ enabled: false, replayed: true }, COACH, (database) =>
      database.setProfessionalDailyEmail({ ...IN, enabled: false, ...COMMAND }),
    )
    expect(off.text).toContain('intelligence.set_professional_daily_email(')
    expect(off.values).toEqual([COACH, ORGANIZATION, false, ...RECEIPT])
    // What it says about the command is not part of how the email stands.
    expect(off.result).toEqual({ value: { enabled: false }, replayed: true })
  })

  test('T-ITL-API-48 a mute about a client names the coach, the gym and her, then the kind and whether it is set', async () => {
    const mutes = await asked({ mutes: [MUTE] }, COACH, (database) =>
      database.listClientMutes(ABOUT),
    )
    expect(mutes.text).toContain('intelligence.list_client_mutes(')
    expect(mutes.values).toEqual([COACH, ORGANIZATION, CLIENT])
    expect(mutes.result).toEqual([MUTE])

    const muted = await asked({ mutes: [MUTE], replayed: false }, COACH, (database) =>
      database.setClientMute({ ...ABOUT, signalKind: 'missed-sessions', muted: true, ...COMMAND }),
    )
    expect(muted.text).toContain('intelligence.set_client_mute(')
    expect(muted.values).toEqual([COACH, ORGANIZATION, CLIENT, 'missed-sessions', true, ...RECEIPT])
    expect(muted.result).toEqual({ value: [MUTE], replayed: false })
  })

  test('T-ITL-API-49 a database that answers nothing is a failure, never a level nobody chose', async () => {
    const silent = createSettingsDatabase(recordingDatabase([], null))
    const asks = [
      () => silent.readMyLevel({ personId: CLIENT }),
      () => silent.setMyLevel({ personId: CLIENT, level: 'off', ...COMMAND }),
      () => silent.listMyMutes({ personId: CLIENT }),
      () => silent.setMyMute({ personId: CLIENT, signalKind: 'progress', muted: true, ...COMMAND }),
      () => silent.readProfessionalLevel(IN),
      () => silent.setProfessionalLevel({ ...IN, level: 'off', ...COMMAND }),
      () => silent.readProfessionalDailyEmail(IN),
      () => silent.setProfessionalDailyEmail({ ...IN, enabled: false, ...COMMAND }),
      () => silent.readOrganizationLevel(IN),
      () => silent.setOrganizationLevel({ ...IN, level: 'off', ...COMMAND }),
      () => silent.listClientMutes(ABOUT),
      () => silent.setClientMute({ ...ABOUT, signalKind: 'progress', muted: true, ...COMMAND }),
    ]
    for (const ask of asks) await expect(ask()).rejects.toThrow('PostgreSQL')
  })
})
