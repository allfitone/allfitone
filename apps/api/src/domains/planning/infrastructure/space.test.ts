/**
 * What Space reads while the database is one migration behind the API.
 *
 * Merging deploys the API and the database deploy follows by hand, so for a while
 * `read_week_plan` is the older function: it names no next session and its sessions
 * do not say the day they fall on. The answer still has to hold the contract, so the
 * day falls back to the one the programme wrote, which is the only one known then.
 *
 * The programme detail is in the same place: the older `read_program_version` does not
 * say whose the programme is. It only ever answered Allfit's and the person's own, so
 * nobody manages what it answers.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import type postgres from 'postgres'

import { setDatabase } from '../../../platform/db/index.js'
import { createSpacePlanningDatabase } from './space.js'

const PERSON_ID = '019d0000-0000-7000-8000-000000000001'

const session = {
  planned_session_id: '019d0000-0000-7000-8000-000000000601',
  template_version_id: '019d0000-0000-7000-8000-000000000401',
  title: 'Pierna',
  discipline_code: 'strength',
  status: 'scheduled',
  program_day: 3,
  scheduled_at: '2026-09-02T05:00:00Z',
  exercise_count: 4,
  set_count: 12,
  done: false,
  open_execution_id: null,
  hold: null,
  last_time: null,
}

const week = {
  assignment_id: '019d0000-0000-7000-8000-000000000011',
  program_version_id: '019d0000-0000-7000-8000-000000000006',
  program_title: 'Torso y pierna',
  program_week: 2,
  week_starts_on: new Date('2026-08-31T00:00:00Z'),
}

/** Every query answers the same rows: the actor context ignores them and the read takes them. */
function answering(rows: readonly unknown[]): ReturnType<typeof postgres> {
  const client = Object.assign(() => Promise.resolve(rows), {
    begin: (operation: (transaction: unknown) => Promise<unknown>) => operation(client),
    end: () => Promise.resolve(),
  })
  return client as unknown as ReturnType<typeof postgres>
}

const followed = {
  assignment_id: week.assignment_id,
  program_version_id: week.program_version_id,
  title: 'Torso y pierna',
  starts_on: new Date('2026-08-31T00:00:00Z'),
}

const stored = {
  program_version_id: '019d0000-0000-7000-8000-000000000006',
  title: 'Torso y pierna',
  notes: null,
  weeks: 8,
  days_per_week: 3,
  sex_affinity: null,
  goals: [],
  levels: [],
  emphases: [],
  days: [],
  cover_object_key: null,
  nutrition: null,
  in_force: true,
}

const readDetail = () =>
  createSpacePlanningDatabase().readProgramVersion({
    personId: PERSON_ID,
    requestId: '019d0000-0000-7000-8000-000000000902',
    programVersionId: stored.program_version_id,
  })

const read = () =>
  createSpacePlanningDatabase().readWeekPlan({
    personId: PERSON_ID,
    requestId: '019d0000-0000-7000-8000-000000000901',
    timezone: 'America/Bogota',
  })

afterEach(async () => {
  await setDatabase(undefined)
})

describe('The week plan as the database answers it', () => {
  test('T-PLN-UNIT-16 a database one migration behind still answers each session’s day and nothing next', async () => {
    await setDatabase(answering([{ ...week, sessions: [session] }]))
    const plan = await read()
    expect(plan?.sessions[0]?.scheduled_on).toBe('2026-09-02')
    expect(plan?.next_session).toBeNull()
  })

  test('T-PLN-UNIT-17 the day the database answers stands, whatever the programme day', async () => {
    // The first week moved this Wednesday session to the day the programme started.
    const moved = { ...session, scheduled_on: '2026-09-04' }
    await setDatabase(answering([{ ...week, sessions: [moved], next_session: null }]))
    expect((await read())?.sessions[0]?.scheduled_on).toBe('2026-09-04')
  })
})

describe('A programme that is over, as the database answers it', () => {
  const mine = () =>
    createSpacePlanningDatabase().readMyPrograms({
      personId: PERSON_ID,
      requestId: '019d0000-0000-7000-8000-000000000903',
    })

  test('T-PLN-UNIT-20 a database one migration behind never says one is over', async () => {
    await setDatabase(answering([{ ...week, sessions: [] }]))
    expect((await read())?.finished).toBe(false)

    await setDatabase(answering([followed]))
    expect((await mine())[0]?.finished).toBe(false)
  })

  test('T-PLN-UNIT-21 and what it does say travels, in the week and in the list', async () => {
    await setDatabase(answering([{ ...week, finished: true, sessions: [] }]))
    expect((await read())?.finished).toBe(true)

    await setDatabase(answering([{ ...followed, finished: true }]))
    expect((await mine())[0]?.finished).toBe(true)
  })
})

describe('Taking a programme', () => {
  /** The values of every piece of SQL sent: what a statement does not name is in none. */
  const sent = async (replaces: { replacesAssignmentId?: string }) => {
    const values: unknown[] = []
    const client = Object.assign(
      (_text: TemplateStringsArray, ...pieces: unknown[]) => {
        values.push(...pieces)
        return Promise.resolve([{ ...followed, duration_weeks: 8 }])
      },
      {
        begin: (operation: (transaction: unknown) => Promise<unknown>) => operation(client),
        end: () => Promise.resolve(),
      },
    )
    await setDatabase(client as unknown as ReturnType<typeof postgres>)
    await createSpacePlanningDatabase().selfAssignProgram({
      personId: PERSON_ID,
      programVersionId: stored.program_version_id,
      timezone: 'America/Bogota',
      adoptNutrition: false,
      idempotencyKey: 'f3c1f2f0-0000-4000-8000-000000000001',
      commandId: '019d0000-0000-7000-8000-000000000904',
      requestHash: Buffer.from('hash'),
      ...replaces,
    })
    return values
  }

  test('T-PLN-UNIT-22 names what it replaces only when there is one, so an older database still takes it', async () => {
    const leaving = '019d0000-0000-7000-8000-000000000012'
    expect(await sent({ replacesAssignmentId: leaving })).toContain(leaving)
    // One argument more, even null, is a function an older database does not have.
    expect((await sent({})).filter((value) => value === undefined || value === null)).toEqual([])
  })
})

describe('The programme detail as the database answers it', () => {
  test('T-PLN-UNIT-18 a database one migration behind answers a programme nobody manages', async () => {
    await setDatabase(answering([stored]))
    const detail = await readDetail()
    expect(detail?.managed_by).toBeNull()
    expect(detail?.owned).toBe(false)
  })

  test('T-PLN-UNIT-19 the gym the database names travels, and so does whose it is', async () => {
    await setDatabase(answering([{ ...stored, managed_by: 'Allfit Gym', owned: false }]))
    expect((await readDetail())?.managed_by).toBe('Allfit Gym')

    await setDatabase(answering([{ ...stored, managed_by: null, owned: true }]))
    expect((await readDetail())?.owned).toBe(true)
  })
})
