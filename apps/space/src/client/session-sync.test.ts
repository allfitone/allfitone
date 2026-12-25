/**
 * Keeping a session in progress so that no ticked set is lost (TECH-400).
 *
 * The rules that went wrong quietly: a change waited 1.2 s before anything kept it, two
 * saves left with the same revision and the second was refused, a failed save waited
 * for the next edit, and a save confirmed late made every later one a conflict. The
 * clock and the server are fakes the test drives.
 */
import { describe, expect, test } from 'bun:test'

import { ApiError, type ApiFailure } from './api-error'
import {
  createSessionSync,
  retryDelay,
  saveFailureOf,
  SEND_DELAY_MS,
  type KeptSession,
  type SaveFailure,
} from './session-sync'

class Conflict extends Error {}
class Refused extends Error {}

/** A clock the test moves: what is due runs, in order. */
function clock() {
  let now = 0
  let timers: { at: number; run: () => void; live: boolean }[] = []
  return {
    later(ms: number, run: () => void) {
      const timer = { at: now + ms, run, live: true }
      timers.push(timer)
      return () => {
        timer.live = false
      }
    },
    async advance(ms: number) {
      const until = now + ms
      for (;;) {
        const due = timers
          .filter((one) => one.live && one.at <= until)
          .sort((a, b) => a.at - b.at)[0]
        if (!due) break
        now = due.at
        due.live = false
        due.run()
        await settle()
      }
      now = until
      timers = timers.filter((one) => one.live)
      await settle()
    },
    pending: () => timers.filter((one) => one.live).map((one) => one.at - now),
  }
}

/** Lets every promise already resolved run its handlers. */
const settle = async () => {
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve()
}

const offline = async (): Promise<number> => {
  throw new Error('offline')
}

function harness(revision = 1, serverRevision = revision, openedWith?: string) {
  const time = clock()
  const sent: { revision: number; state: string }[] = []
  let answer: (revision: number) => Promise<number> = async (at) => at + 1
  const kept: KeptSession<string>[] = []
  const sync = createSessionSync<string>(
    {
      send: (at, state) => {
        sent.push({ revision: at, state })
        return answer(at)
      },
      readRevision: async () => serverRevision,
      kindOf: (error): SaveFailure =>
        error instanceof Conflict ? 'conflict' : error instanceof Refused ? 'refused' : 'transient',
      keep: (copy) => kept.push(copy),
      later: time.later,
    },
    revision,
    openedWith,
  )
  const answers = (next: typeof answer) => {
    answer = next
  }
  return { time, sent, answers, kept, sync }
}

describe('a session in progress is kept and sent (TECH-400)', () => {
  test('T-SPC-UNIT-807 a change is kept on the phone at once, and only the newest is sent', async () => {
    const { time, sent, kept, sync } = harness()
    sync.update('one set')
    expect(kept.at(-1)).toEqual({ revision: 1, state: 'one set', pending: true })
    expect(sent).toHaveLength(0)
    sync.update('two sets')
    await time.advance(SEND_DELAY_MS)
    expect(sent).toEqual([{ revision: 1, state: 'two sets' }])
    expect(kept.at(-1)).toEqual({ revision: 2, state: 'two sets', pending: false })
    expect(sync.status()).toBe('saved')
  })

  test('T-SPC-UNIT-848 what waits is kept beside what the server holds (TECH-426)', async () => {
    const { time, kept, answers, sync } = harness(1, 1, 'as it opened')
    sync.update('one set')
    expect(kept.at(-1)?.confirmed).toBe('as it opened')
    await time.advance(SEND_DELAY_MS)
    answers(offline)
    sync.update('two sets')
    await time.advance(SEND_DELAY_MS)
    expect(kept.at(-1)).toEqual({
      revision: 2,
      state: 'two sets',
      pending: true,
      confirmed: 'one set',
    })
  })

  test('T-SPC-UNIT-848 a change made while a save is out waits against that save', async () => {
    const { time, kept, answers, sync } = harness(1, 1, 'as it opened')
    let release: (() => void) | undefined
    answers((at) => new Promise((resolve) => (release = () => resolve(at + 1))))
    sync.update('one set')
    await time.advance(SEND_DELAY_MS)
    sync.update('two sets')
    answers(offline)
    release?.()
    await settle()
    expect(kept.at(-1)).toMatchObject({ state: 'two sets', confirmed: 'one set' })
  })

  test('T-SPC-UNIT-808 one save at a time, each under the revision the last one answered', async () => {
    const { time, sent, answers, sync } = harness()
    let release: (() => void) | undefined
    answers((at) => new Promise((resolve) => (release = () => resolve(at + 1))))
    sync.update('a')
    await time.advance(SEND_DELAY_MS)
    sync.update('b')
    await time.advance(SEND_DELAY_MS * 3)
    // The first is still out: nothing else leaves.
    expect(sent).toEqual([{ revision: 1, state: 'a' }])
    answers(async (at) => at + 1)
    release?.()
    await settle()
    expect(sent).toEqual([
      { revision: 1, state: 'a' },
      { revision: 2, state: 'b' },
    ])
  })

  test('T-SPC-UNIT-809 a failed save tries again on its own, waiting longer each time', async () => {
    const { time, sent, answers, kept, sync } = harness()
    answers(offline)
    sync.update('a')
    await time.advance(SEND_DELAY_MS)
    expect(sync.status()).toBe('waiting')
    expect(time.pending()).toEqual([retryDelay(0)])
    await time.advance(retryDelay(0))
    expect(time.pending()).toEqual([retryDelay(1)])
    answers(async (at) => at + 1)
    await time.advance(retryDelay(1))
    expect(sent).toHaveLength(3)
    expect(kept.at(-1)).toEqual({ revision: 2, state: 'a', pending: false })
    expect(sync.status()).toBe('saved')
    expect([retryDelay(0), retryDelay(1), retryDelay(9)]).toEqual([1_000, 2_000, 30_000])
  })

  test('T-SPC-UNIT-810 a conflict takes the server revision and sends this copy over it', async () => {
    const { time, sent, answers, sync } = harness(1, 7)
    answers(async (at) => {
      if (at !== 7) throw new Conflict()
      return 8
    })
    sync.update('mine')
    await time.advance(SEND_DELAY_MS)
    // Nothing is wrong that the person must hear about.
    expect(sync.status()).toBe('saving')
    await time.advance(retryDelay(0))
    expect(sent).toEqual([
      { revision: 1, state: 'mine' },
      { revision: 7, state: 'mine' },
    ])
    expect(sync.status()).toBe('saved')
  })

  test('T-SPC-UNIT-811 a refusal the server would repeat stops the retries until the next change', async () => {
    const { time, sent, answers, sync } = harness()
    answers(async () => {
      throw new Refused()
    })
    sync.update('a')
    await time.advance(SEND_DELAY_MS)
    expect(sync.status()).toBe('refused')
    expect(time.pending()).toEqual([])
    sync.update('b')
    await time.advance(SEND_DELAY_MS)
    expect(sent.map((one) => one.state)).toEqual(['a', 'b'])
  })

  test('T-SPC-UNIT-812 flush sends now and answers once the newest is on the server, or why not', async () => {
    const { time, sent, answers, sync } = harness()
    sync.update('a')
    await sync.flush()
    expect(sent).toEqual([{ revision: 1, state: 'a' }])
    expect(await sync.flush().then(() => 'nothing to send')).toBe('nothing to send')

    answers(offline)
    sync.update('b')
    const refused = await sync.flush().then(
      () => undefined,
      (cause: unknown) => cause,
    )
    expect(refused).toBeInstanceOf(Error)
    // The retry goes on behind it.
    expect(time.pending()).toEqual([retryDelay(0)])
  })

  test('T-SPC-UNIT-812 flush while a save is out sends the newest the moment it returns', async () => {
    const { time, sent, answers, sync } = harness()
    let release: (() => void) | undefined
    answers((at) => new Promise((resolve) => (release = () => resolve(at + 1))))
    sync.update('a')
    await time.advance(SEND_DELAY_MS)
    sync.update('b')
    const flushed = sync.flush()
    answers(async (at) => at + 1)
    release?.()
    await settle()
    expect(sent.map((one) => one.state)).toEqual(['a', 'b'])
    await flushed
  })

  test('T-SPC-UNIT-813 stopped, a waiting change goes once; nothing is kept or retried after', async () => {
    const { time, sent, answers, kept, sync } = harness()
    answers(offline)
    sync.update('a')
    sync.stop()
    await settle()
    expect(sent).toEqual([{ revision: 1, state: 'a' }])
    sync.update('b')
    await time.advance(SEND_DELAY_MS * 10)
    expect(sent).toHaveLength(1)
    // The copy stays as it was, for the next time the session opens.
    expect(kept).toEqual([{ revision: 1, state: 'a', pending: true }])
  })

  test('T-SPC-UNIT-814 what each failed save means for the next try', () => {
    const cases: [ApiFailure, SaveFailure][] = [
      ['conflict', 'conflict'],
      ['invalid-request', 'refused'],
      ['validation-failed', 'refused'],
      ['forbidden', 'refused'],
      ['not-found', 'refused'],
      ['unavailable', 'transient'],
      ['rate-limited', 'transient'],
      ['unauthenticated', 'transient'],
    ]
    for (const [failure, kind] of cases) expect(saveFailureOf(new ApiError(failure))).toBe(kind)
    expect(saveFailureOf(new TypeError('Network request failed'))).toBe('transient')
  })
})
