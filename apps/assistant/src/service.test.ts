import { afterEach, expect, test } from 'bun:test'

import { releaseCode, type Inbox, type InboxState, type Measure } from './inbox.js'
import { reasonOf } from './reason.js'
import {
  createChores,
  createLook,
  createRounds,
  createWatch,
  createWriting,
  healthStatus,
  HOUR_MS,
  PEOPLE_A_LOOK,
  startService,
  WRITING_MS,
  type Entry,
} from './service.js'
import type { Outcome } from './writer.js'

const quiet: InboxState = { level: 'off', pending: 0, lateSeconds: 0, deadLastDay: 0 }

const idle: Omit<Inbox, 'read' | 'close'> = {
  readModels: () =>
    Promise.resolve({ spentPercent: 0, byRulePercent: null, refusedPercent: null, retiring: 0 }),
  takeCensus: () => Promise.resolve(0),
  evaluateNext: () => Promise.resolve(null),
  sweepNext: () => Promise.resolve(null),
  measureOutcomes: () => Promise.resolve(0),
  purge: () => Promise.resolve(0),
}

/** Answers each look with the next of these; an error is thrown. */
function answering(...answers: (InboxState | Error)[]): Pick<Inbox, 'read'> {
  return {
    read: () => {
      const next = answers.shift() ?? quiet
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
    },
  }
}

async function entriesOf(looks: number, inbox: Pick<Inbox, 'read'>): Promise<Entry[]> {
  const entries: Entry[] = []
  const look = createLook(inbox, (entry) => entries.push(entry))
  for (let n = 0; n < looks; n += 1) await look()
  return entries
}

const refused = (code: string) =>
  Object.assign(new Error('password authentication failed for user at db.internal'), { code })

const services: { stop(): Promise<void> }[] = []
afterEach(async () => {
  await Promise.all(services.splice(0).map((service) => service.stop()))
})

test('T-ITL-SERVICE-01 off, it says so once and reports nothing, whatever is left in the inbox', async () => {
  const left = { ...quiet, pending: 4, lateSeconds: 9000, deadLastDay: 1 }
  expect(await entriesOf(3, answering(left, left, left))).toEqual([
    { event: 'level', level: 'off' },
  ])
})

test('T-ITL-SERVICE-02 let out, every look says how late the inbox runs and what died', async () => {
  const late = { level: 'shadow', pending: 2, lateSeconds: 400, deadLastDay: 1 }
  const report = {
    event: 'inbox',
    level: 'shadow',
    pending: 2,
    late_seconds: 400,
    dead_last_day: 1,
  } as const
  expect(await entriesOf(3, answering(quiet, late, late))).toEqual([
    { event: 'level', level: 'off' },
    { event: 'level', level: 'shadow' },
    report,
    report,
  ])
})

test('T-ITL-SERVICE-03 with no migration or no password yet it waits, and goes on when they arrive', async () => {
  const entries = await entriesOf(3, answering(refused('28P01'), refused('42883'), quiet))
  expect(entries).toEqual([
    { event: 'waiting', code: '28P01' },
    { event: 'waiting', code: '42883' },
    { event: 'level', level: 'off' },
  ])
})

test('T-ITL-SERVICE-04 why it waits is a code, never a message', () => {
  expect(reasonOf(refused('ECONNREFUSED'))).toBe('ECONNREFUSED')
  expect(reasonOf(refused('role at db.internal'))).toBe('unknown')
  expect(reasonOf(new Error('db.internal'))).toBe('unknown')
  expect(reasonOf(null)).toBe('unknown')
})

test('T-ITL-SERVICE-05 it answers its own check and nothing else', () => {
  expect(healthStatus('GET', '/health')).toBe(200)
  expect(healthStatus('GET', '/health', false)).toBe(503)
  expect(healthStatus('POST', '/health')).toBe(404)
  expect(healthStatus('GET', '/')).toBe(404)
})

test('T-ITL-SERVICE-06 waiting is healthy, and stopping ends the look in flight and the connection', async () => {
  let looks = 0
  let closed = false
  let finish = () => {}
  const service = startService({
    inbox: {
      read: () => {
        looks += 1
        return new Promise((_, reject) => {
          finish = () => reject(refused('28P01'))
        })
      },
      ...idle,
      close: () => {
        closed = true
        return Promise.resolve()
      },
    },
    port: 0,
    everyMs: 60_000,
    log: () => {},
  })
  services.push(service)
  await new Promise((resolve) => service.server.once('listening', resolve))
  const address = service.server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  expect((await fetch(`http://127.0.0.1:${port}/health`)).status).toBe(200)

  const stopped = services.pop()?.stop()
  expect(closed).toBe(false)
  finish()
  await stopped
  expect(closed).toBe(true)
  expect(looks).toBe(1)
})

test('T-ITL-SERVICE-07 it looks again by itself, and asks for the census once', async () => {
  let looks = 0
  let counts = 0
  const twice = new Promise<void>((resolve) => {
    services.push(
      startService({
        inbox: {
          read: () => {
            looks += 1
            if (looks === 2) resolve()
            return Promise.resolve(quiet)
          },
          ...idle,
          takeCensus: () => {
            counts += 1
            return Promise.resolve(0)
          },
          close: () => Promise.resolve(),
        },
        port: 0,
        everyMs: 5,
        log: () => {},
      }),
    )
  })
  await twice
  expect(looks).toBeGreaterThanOrEqual(2)
  expect(counts).toBe(1)
})

test('T-ITL-SERVICE-10 every hour it counts and purges, and says only what it did', async () => {
  const days: (number | Error)[] = [14, 0, refused('57014'), 2]
  const rows: (number | Error)[] = [0, 3, 1, refused('40P01')]
  const answer = (from: (number | Error)[]) => () => {
    const next = from.shift() ?? 0
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
  }
  const entries: Entry[] = []
  let time = 1_000
  const chores = createChores(
    { takeCensus: answer(days), measureOutcomes: () => Promise.resolve(0), purge: answer(rows) },
    (entry) => entries.push(entry),
    () => time,
  )

  await chores()
  time += HOUR_MS - 1
  await chores()
  expect(days).toHaveLength(3)

  time += 1
  await chores()
  time += HOUR_MS
  await chores()
  time += HOUR_MS
  await chores()
  expect(entries).toEqual([
    { event: 'census', days: 14 },
    { event: 'purge', rows: 3 },
    { event: 'census_failed', code: '57014' },
    { event: 'purge', rows: 1 },
    { event: 'census', days: 2 },
    { event: 'purge_failed', code: '40P01' },
  ])
})

test('T-ITL-SERVICE-19 every hour it measures how the confirmed changes went, and a failure keeps nothing else', async () => {
  const measured: (number | Error)[] = [0, 4, refused('57014')]
  const entries: Entry[] = []
  let time = 1_000
  let purges = 0
  const chores = createChores(
    {
      takeCensus: () => Promise.resolve(0),
      measureOutcomes: () => {
        const next = measured.shift() ?? 0
        return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
      },
      purge: () => {
        purges += 1
        return Promise.resolve(0)
      },
    },
    (entry) => entries.push(entry),
    () => time,
  )

  await chores()
  await chores()
  expect(measured).toHaveLength(2)
  time += HOUR_MS
  await chores()
  time += HOUR_MS
  await chores()
  expect(entries).toEqual([
    { event: 'outcomes', measured: 4 },
    { event: 'outcomes_failed', code: '57014' },
  ])
  // The purge still ran the hour the measuring failed.
  expect(purges).toBe(3)
})

/** Answers with these people, one a call, and then with nobody. */
const line = (people: (Measure | Error)[]) => () => {
  const next = people.shift() ?? null
  return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
}
const found = (opened: number, closed = 0, failed: string | null = null): Measure => ({
  opened,
  closed,
  failed,
  proposals: 0,
  notices: opened,
  silenced: closed,
})

test('T-ITL-SERVICE-11 it measures who is due and says how many, never who', async () => {
  const entries: Entry[] = []
  const rounds = createRounds(
    {
      evaluateNext: line([found(2), found(0, 1)]),
      sweepNext: line([found(1), found(0, 0, '22023')]),
    },
    (entry) => entries.push(entry),
  )
  await rounds()
  await rounds()
  expect(entries).toEqual([
    {
      event: 'measured',
      after: 'events',
      people: 2,
      opened: 2,
      closed: 1,
      proposals: 0,
      notices: 2,
      silenced: 1,
      failed: 0,
    },
    {
      event: 'measured',
      after: 'day',
      people: 2,
      opened: 1,
      closed: 0,
      proposals: 0,
      notices: 1,
      silenced: 0,
      failed: 1,
    },
  ])
})

test('T-ITL-SERVICE-12 the day is swept once an hour, and at the next look while people are left', async () => {
  const people = Array.from({ length: PEOPLE_A_LOOK + 1 }, () => found(0))
  let time = 1_000
  let heard = 0
  const rounds = createRounds(
    {
      evaluateNext: () => {
        heard += 1
        return Promise.resolve(null)
      },
      sweepNext: line(people),
    },
    () => {},
    { now: () => time },
  )
  await rounds()
  expect(people).toHaveLength(1)
  await rounds()
  expect(people).toHaveLength(0)

  people.push(found(0))
  await rounds()
  expect(people).toHaveLength(1)
  time += HOUR_MS
  await rounds()
  expect(people).toHaveLength(0)
  expect(heard).toBe(4)
})

test('T-ITL-SERVICE-13 without its database it says so, keeps what it measured and tries at the next look', async () => {
  const entries: Entry[] = []
  const rounds = createRounds(
    {
      evaluateNext: () => Promise.resolve(null),
      sweepNext: line([found(1), refused('ECONNRESET'), found(3)]),
    },
    (entry) => entries.push(entry),
  )
  await rounds()
  await rounds()
  expect(entries).toEqual([
    { event: 'waiting', code: 'ECONNRESET' },
    {
      event: 'measured',
      after: 'day',
      people: 1,
      opened: 1,
      closed: 0,
      proposals: 0,
      notices: 1,
      silenced: 0,
      failed: 0,
    },
    {
      event: 'measured',
      after: 'day',
      people: 1,
      opened: 3,
      closed: 0,
      proposals: 0,
      notices: 3,
      silenced: 0,
      failed: 0,
    },
  ])
})

test('T-ITL-SERVICE-14 off, it measures nobody', async () => {
  const levels = ['off', 'off', 'shadow']
  const measured: string[] = []
  const done = new Promise<void>((resolve) => {
    let level = 'off'
    services.push(
      startService({
        inbox: {
          ...idle,
          read: () => {
            level = levels.shift() ?? 'shadow'
            return Promise.resolve({ ...quiet, level })
          },
          evaluateNext: () => {
            measured.push(level)
            resolve()
            return Promise.resolve(null)
          },
          close: () => Promise.resolve(),
        },
        port: 0,
        everyMs: 5,
        log: () => {},
      }),
    )
  })
  await done
  expect(measured[0]).toBe('shadow')
  expect(levels).toHaveLength(0)
})

test('T-ITL-SERVICE-15 what could not be measured goes back with a code the inbox accepts', () => {
  expect(releaseCode(refused('22023'))).toBe('sql_22023')
  expect(releaseCode(new Error('db.internal'))).toBe('sql_unknown')
})

/** Answers with these, one a call, and then with nothing left. */
const writes = (outcomes: (Outcome | Error)[]) => () => {
  const next = outcomes.shift() ?? null
  return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
}
const byModel: Outcome = { left: 'proposal', byModel: true, reason: null }

test('T-ITL-SERVICE-16 it writes until nothing is left and says how many, never about whom', async () => {
  const entries: Entry[] = []
  const writing = createWriting(
    writes([
      byModel,
      { left: 'notice', byModel: false, reason: 'guardrail' },
      { left: 'cancelled', byModel: false, reason: 'signal-over' },
      { left: 'let-go' },
    ]),
    (entry) => entries.push(entry),
  )
  await writing()
  await writing()
  expect(entries).toEqual([
    { event: 'written', runs: 4, proposals: 1, notices: 1, by_rule: 1, cancelled: 1, let_go: 1 },
  ])
})

test('T-ITL-SERVICE-17 a run that breaks is said by its code, and the next look goes on', async () => {
  const entries: Entry[] = []
  const left = [byModel, refused('57014'), byModel]
  const writing = createWriting(writes(left), (entry) => entries.push(entry))
  await writing()
  expect(entries.map((entry) => entry.event)).toEqual(['run_failed', 'written'])
  expect(entries[0]).toEqual({ event: 'run_failed', code: '57014' })
  expect(left).toHaveLength(1)
})

test('T-ITL-SERVICE-18 writing gives the look back when its time ends', async () => {
  let time = 0
  const left = [byModel, byModel, byModel]
  await createWriting(
    () => {
      time += WRITING_MS / 2
      return writes(left)()
    },
    () => {},
    { now: () => time },
  )()
  expect(left).toHaveLength(1)
})

test('T-ITL-SERVICE-21 it says how the models do, and a share with too little behind it is null', async () => {
  const entries: Entry[] = []
  const healths = [
    { spentPercent: 82, byRulePercent: null, refusedPercent: 4, retiring: 0 },
    refused('42883'),
    { spentPercent: 0, byRulePercent: 40, refusedPercent: null, retiring: 1 },
  ]
  const watch = createWatch(
    {
      readModels: () => {
        const next = healths.shift()
        if (!next || next instanceof Error) return Promise.reject(next)
        return Promise.resolve(next)
      },
    },
    (entry) => entries.push(entry),
  )
  await watch()
  await watch()
  await watch()
  expect(entries).toEqual([
    { event: 'models', spent_percent: 82, by_rule_percent: null, refused_percent: 4, retiring: 0 },
    { event: 'models_failed', code: '42883' },
    { event: 'models', spent_percent: 0, by_rule_percent: 40, refused_percent: null, retiring: 1 },
  ])
})

test('T-ITL-SERVICE-22 let out, a reading of the models that fails does not stop the work', async () => {
  const entries: Entry[] = []
  let written = 0
  const service = startService({
    inbox: {
      ...idle,
      read: () => Promise.resolve({ ...quiet, level: 'internal' }),
      readModels: () => Promise.reject(refused('42883')),
      close: () => Promise.resolve(),
    },
    writer: () => () => {
      written += 1
      return Promise.resolve(null)
    },
    port: 0,
    everyMs: 1,
    log: (entry) => entries.push(entry),
  })
  services.push(service)
  while (written < 2) await new Promise((resolve) => setTimeout(resolve, 5))
  expect(entries).toContainEqual({ event: 'models_failed', code: '42883' })
  expect(entries.some((entry) => entry.event === 'waiting')).toBe(false)
})
