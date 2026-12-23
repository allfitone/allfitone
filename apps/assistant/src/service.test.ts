import { afterEach, expect, test } from 'bun:test'

import type { Inbox, InboxState } from './inbox.js'
import {
  CENSUS_EVERY_MS,
  createCensus,
  createLook,
  healthStatus,
  reasonOf,
  startService,
  type Entry,
} from './service.js'

const quiet: InboxState = { level: 'off', pending: 0, lateSeconds: 0, deadLastDay: 0 }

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
      takeCensus: () => Promise.reject(new Error('nobody counts while it stops')),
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

test('T-ITL-SERVICE-10 every hour it asks for the census, and says only what was counted', async () => {
  const answers: (number | Error)[] = [14, 0, refused('57014'), 2]
  const entries: Entry[] = []
  let time = 1_000
  let asked = 0
  const census = createCensus(
    {
      takeCensus: () => {
        asked += 1
        const next = answers.shift() ?? 0
        return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
      },
    },
    (entry) => entries.push(entry),
    () => time,
  )

  await census()
  time += CENSUS_EVERY_MS - 1
  await census()
  expect(asked).toBe(1)

  time += 1
  await census()
  time += CENSUS_EVERY_MS
  await census()
  time += CENSUS_EVERY_MS
  await census()
  expect(asked).toBe(4)
  expect(entries).toEqual([
    { event: 'census', days: 14 },
    { event: 'census_failed', code: '57014' },
    { event: 'census', days: 2 },
  ])
})
