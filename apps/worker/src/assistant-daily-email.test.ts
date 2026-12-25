import { describe, expect, test } from 'bun:test'
import type postgres from 'postgres'

import { NotificationDeliveryError } from '@allfitone/notifications'
import type { Queue, QueueMessage } from '@allfitone/queue'

import {
  createAssistantDailyEmailBatchProcessor,
  createDailyEmailDay,
  type DailyEmailDay,
  type DailyEmailTaken,
} from './assistant-daily-email.js'

const BRAND = 'https://studio.example.test/email/lockup.png'
const BASE = 'https://studio.example.test'
const GYM = '019fa200-0000-7000-8000-002000000001'
const LEFT = 'intelligence.left_for_professional.v1'

const EVENT: QueueMessage = {
  id: '019fa200-0000-7000-8000-0000000000e1',
  topic: LEFT,
  payload: {
    membership_id: '019fa200-0000-7000-8000-003000000011',
    person_id: '019fa200-0000-7000-8000-001000000001',
    relationship_id: '019fa200-0000-7000-8000-004000000001',
    proposal_id: '019fa200-0000-7000-8000-00b000000001',
  },
  attempt: 1,
}

const TAKEN: DailyEmailTaken = {
  contact: 'camilo@example.test',
  locale: 'es',
  organizationId: GYM,
  organizationName: 'Allfit Gym',
  first: 'proposal',
  waiting: 1,
}

function queueWith(messages: QueueMessage[]) {
  const claimed: string[] = []
  const acked: string[] = []
  const nacked: Array<{ id: string; reason: string; retryable: boolean }> = []
  const queue = {
    claim: async (topic: string) => {
      claimed.push(topic)
      return messages.filter((message) => message.topic === topic)
    },
    ack: async (id: string) => {
      acked.push(id)
    },
    nack: async (id: string, reason: string, retryable: boolean) => {
      nacked.push({ id, reason, retryable })
    },
  } as unknown as Queue
  return { queue, claimed, acked, nacked }
}

/** A day as the database keeps it: the first event that asks takes it, and only it gives it back. */
function dayOf(answer: DailyEmailTaken | null = TAKEN) {
  const asked: string[] = []
  let holder: string | null = null
  const day: DailyEmailDay = {
    take: async (eventId) => {
      asked.push(`take ${eventId}`)
      if (answer === null || holder !== null) return null
      holder = eventId
      return answer
    },
    giveBack: async (eventId) => {
      asked.push(`give back ${eventId}`)
      if (holder === eventId) holder = null
    },
  }
  return { day, asked, held: () => holder }
}

function deliver(
  messages: QueueMessage[],
  overrides: Partial<Parameters<typeof createAssistantDailyEmailBatchProcessor>[0]> = {},
  answer: DailyEmailTaken | null = TAKEN,
) {
  const held = queueWith(messages)
  const kept = dayOf(answer)
  const sent: Array<Record<string, unknown>> = []
  const run = createAssistantDailyEmailBatchProcessor({
    queue: held.queue,
    email: { send: async (email: Record<string, unknown>) => void sent.push(email) } as never,
    day: kept.day,
    publicBaseUrl: BASE,
    brandAssetUrl: BRAND,
    ...overrides,
  })
  return { ...held, ...kept, run, sent }
}

const failing = (error: unknown) =>
  ({
    send: async () => {
      throw error
    },
  }) as never

describe('the daily email of what the assistant left for a professional (TECH-416)', () => {
  test('T-WRK-ASSISTANT-10 the event that takes the day reaches the address the database gives, once, and leads to the gym in Studio', async () => {
    const { run, sent, acked, claimed, asked } = deliver([EVENT])

    expect(await run()).toEqual({ claimed: 1, delivered: 1, deadOrDelayed: 0, skipped: 0 })
    expect(claimed).toEqual([LEFT])
    expect(asked).toEqual([`take ${EVENT.id}`])
    expect(sent).toHaveLength(1)
    expect(sent[0]?.to).toBe('camilo@example.test')
    expect(sent[0]?.subject).toBe('Spot dejó una propuesta para ti en Allfit Gym')
    expect(sent[0]?.idempotencyKey).toBe(`assistant-daily-email/${EVENT.id}`)
    expect(String(sent[0]?.text)).toContain(`${BASE}/organizations/${GYM}`)
    expect(String(sent[0]?.html)).toContain(`href="${BASE}/organizations/${GYM}"`)
    expect(acked).toEqual([EVENT.id])
  })

  test('T-WRK-ASSISTANT-11 answered nothing, there is nothing to send, to retry or to give back', async () => {
    const { run, sent, acked, nacked, asked } = deliver([EVENT], {}, null)

    expect(await run()).toEqual({ claimed: 1, delivered: 0, deadOrDelayed: 0, skipped: 1 })
    expect(sent).toHaveLength(0)
    expect(asked).toEqual([`take ${EVENT.id}`])
    expect(acked).toEqual([EVENT.id])
    expect(nacked).toHaveLength(0)
  })

  test('T-WRK-ASSISTANT-12 it says what opened it and how many wait, in the language the database answers', async () => {
    const { run, sent } = deliver(
      [EVENT],
      {},
      { ...TAKEN, locale: 'en', first: 'alert', waiting: 3 },
    )
    await run()

    expect(sent[0]?.subject).toBe('Spot left a note for you at Allfit Gym')
    expect(String(sent[0]?.text)).toContain('In all you have 3 to review')
  })

  test('T-WRK-ASSISTANT-13 two events of the same day send one email', async () => {
    const second = { ...EVENT, id: '019fa200-0000-7000-8000-0000000000e2' }
    const { run, sent, acked } = deliver([EVENT, second])

    expect(await run()).toEqual({ claimed: 2, delivered: 1, deadOrDelayed: 0, skipped: 1 })
    expect(sent).toHaveLength(1)
    expect(acked.sort()).toEqual([EVENT.id, second.id])
  })

  test('T-WRK-ASSISTANT-14 an email the provider did not take gives the day back, and is retried as the provider says', async () => {
    for (const [code, retryable] of [
      ['provider_rejected', false],
      ['provider_throttled', true],
      ['provider_unavailable', true],
    ] as const) {
      const refused = deliver([EVENT], {
        email: failing(new NotificationDeliveryError(code, retryable)),
      })

      expect((await refused.run()).deadOrDelayed).toBe(1)
      expect(refused.asked).toEqual([`take ${EVENT.id}`, `give back ${EVENT.id}`])
      expect(refused.held()).toBeNull()
      expect(refused.nacked).toEqual([{ id: EVENT.id, reason: code, retryable }])
    }
  })

  test('T-WRK-ASSISTANT-15 a send nobody answered keeps the day, so its retry sends nothing', async () => {
    let attempts = 0
    const unanswered = deliver([EVENT], {
      email: {
        send: async () => {
          attempts += 1
          throw new NotificationDeliveryError('network_error', true)
        },
      } as never,
    })

    expect((await unanswered.run()).deadOrDelayed).toBe(1)
    expect(unanswered.nacked).toEqual([{ id: EVENT.id, reason: 'network_error', retryable: true }])
    expect(unanswered.held()).toBe(EVENT.id)

    // The queue hands the event over again: the day is taken, by this very event.
    expect(await unanswered.run()).toEqual({
      claimed: 1,
      delivered: 0,
      deadOrDelayed: 0,
      skipped: 1,
    })
    expect(attempts).toBe(1)
    expect(unanswered.asked.filter((step) => step.startsWith('give back'))).toEqual([])
  })

  test('T-WRK-ASSISTANT-16 a failure after the email went keeps the day too', async () => {
    const held = queueWith([EVENT])
    let acks = 0
    const queue = {
      ...held.queue,
      ack: async () => {
        acks += 1
        throw new Error('queue down')
      },
    } as unknown as Queue
    const { run, sent, asked } = deliver([EVENT], { queue })

    expect((await run()).deadOrDelayed).toBe(1)
    expect(sent).toHaveLength(1)
    expect(acks).toBe(1)
    expect(asked).toEqual([`take ${EVENT.id}`])
  })

  test('T-WRK-ASSISTANT-17 a database that fails is retried, with no day to give back', async () => {
    const { run, sent, nacked, asked } = deliver([EVENT], {
      day: {
        take: async () => {
          throw new Error('database down')
        },
        giveBack: async () => {
          asked.push('give back')
        },
      },
    })

    expect((await run()).deadOrDelayed).toBe(1)
    expect(sent).toHaveLength(0)
    expect(asked).toEqual([])
    expect(nacked).toEqual([{ id: EVENT.id, reason: 'worker_error', retryable: true }])
  })

  test('T-WRK-ASSISTANT-18 the email carries nothing of what the event says', async () => {
    const { run, sent } = deliver([
      {
        ...EVENT,
        payload: { ...(EVENT.payload as object), message: 'Sube la sentadilla a 80 kg' },
      },
    ])
    await run()

    const said = `${String(sent[0]?.subject)} ${String(sent[0]?.text)} ${String(sent[0]?.html)}`
    expect(said).not.toContain('sentadilla')
    expect(said).not.toContain('80 kg')
    for (const id of Object.values(EVENT.payload as Record<string, string>)) {
      expect(said).not.toContain(id)
    }
  })

  test('T-WRK-ASSISTANT-19 delivery turned off claims nothing at all', async () => {
    const { run, claimed, sent, acked, asked } = deliver([EVENT], { deliveryEnabled: false })

    expect(await run()).toEqual({ claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 })
    expect(claimed).toHaveLength(0)
    expect(asked).toHaveLength(0)
    expect(sent).toHaveLength(0)
    expect(acked).toHaveLength(0)
  })

  test('T-WRK-ASSISTANT-20 the link is built on a base that can be trusted, or the worker does not start', () => {
    for (const publicBaseUrl of [
      'http://studio.example.test',
      'https://user:pass@studio.example.test',
    ]) {
      expect(() =>
        createAssistantDailyEmailBatchProcessor({
          queue: queueWith([]).queue,
          day: dayOf().day,
          email: failing(new Error('never sent')),
          publicBaseUrl,
          brandAssetUrl: BRAND,
          environment: { NODE_ENV: 'production' },
        }),
      ).toThrow('trusted HTTPS URL')
    }
  })
})

interface CapturedQuery {
  text: string
  values: unknown[]
}

function recordingDatabase(captured: CapturedQuery[], answer: () => unknown): postgres.Sql {
  const client = Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('$')
      captured.push({ text, values })
      return Promise.resolve(text.includes('set_config') ? [{}] : answer())
    },
    { begin: (operation: (transaction: unknown) => Promise<unknown>) => operation(client) },
  )
  return client as unknown as postgres.Sql
}

const ANSWERED = {
  contact: 'camilo@example.test',
  locale: 'en',
  organization_id: GYM,
  organization_name: 'Allfit Gym',
  first: 'alert',
  waiting: 2,
}

describe('the day of a professional, as the database is asked for it', () => {
  test('T-WRK-ASSISTANT-21 the day is asked as the worker for one event, and its answer is read whole', async () => {
    const captured: CapturedQuery[] = []
    const day = createDailyEmailDay(recordingDatabase(captured, () => [{ taken: ANSWERED }]))

    expect(await day.take(EVENT.id)).toEqual({
      contact: 'camilo@example.test',
      locale: 'en',
      organizationId: GYM,
      organizationName: 'Allfit Gym',
      first: 'alert',
      waiting: 2,
    })
    expect(captured[0]?.text).toContain("set_config('app.actor_kind', 'worker', true)")
    expect(captured[1]?.text).toContain('intelligence.take_daily_email(')
    expect(captured[1]?.values).toEqual([EVENT.id])

    expect(
      await createDailyEmailDay(recordingDatabase([], () => [{ taken: null }])).take(EVENT.id),
    ).toBeNull()
  })

  test('T-WRK-ASSISTANT-22 an answer it cannot read is a failure, never an email with a guess in it', async () => {
    const answers = [
      [],
      [{ taken: { ...ANSWERED, contact: '' } }],
      [{ taken: { ...ANSWERED, locale: 'fr' } }],
      [{ taken: { ...ANSWERED, organization_id: 'nope' } }],
      [{ taken: { ...ANSWERED, organization_name: null } }],
      [{ taken: { ...ANSWERED, first: 'note' } }],
      [{ taken: { ...ANSWERED, waiting: 0 } }],
      [{ taken: { ...ANSWERED, waiting: '2' } }],
      [{ taken: 'yes' }],
    ]
    for (const answer of answers) {
      await expect(
        createDailyEmailDay(recordingDatabase([], () => answer)).take(EVENT.id),
      ).rejects.toThrow('PostgreSQL')
    }
  })

  test('T-WRK-ASSISTANT-23 the day is given back as the worker, for the event that took it', async () => {
    const captured: CapturedQuery[] = []
    await createDailyEmailDay(recordingDatabase(captured, () => [{}])).giveBack(EVENT.id)

    expect(captured[0]?.text).toContain("set_config('app.actor_kind', 'worker', true)")
    expect(captured[1]?.text).toContain('intelligence.return_daily_email(')
    expect(captured[1]?.values).toEqual([EVENT.id])
  })
})
