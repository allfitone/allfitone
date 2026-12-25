import { describe, expect, test } from 'bun:test'

import { NotificationDeliveryError } from '@allfitone/notifications'
import type { Queue, QueueMessage } from '@allfitone/queue'

import { createAssistantNoticeBatchProcessor } from './assistant-notices.js'

const BRAND = 'https://space.example.test/email/lockup.png'
const PERSON = '019fa100-0000-7000-8000-001000000002'
const PROPOSAL_WRITTEN = 'intelligence.proposal_written.v1'
const NOTICE_WRITTEN = 'intelligence.notice_written.v1'

const PROPOSAL: QueueMessage = {
  id: '019fa100-0000-7000-8000-0000000000e1',
  topic: PROPOSAL_WRITTEN,
  payload: { proposal_id: '019fa100-0000-7000-8000-00b000000001', person_id: PERSON },
  attempt: 1,
}

function written(kind: unknown, id = '019fa100-0000-7000-8000-0000000000e2'): QueueMessage {
  return {
    id,
    topic: NOTICE_WRITTEN,
    payload: {
      notice_id: '019fa100-0000-7000-8000-00c000000001',
      person_id: PERSON,
      notice_kind: kind,
    },
    attempt: 1,
  }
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

function deliver(
  messages: QueueMessage[],
  overrides: Partial<Parameters<typeof createAssistantNoticeBatchProcessor>[0]> = {},
) {
  const held = queueWith(messages)
  const sent: Array<Record<string, unknown>> = []
  const asked: string[] = []
  const run = createAssistantNoticeBatchProcessor({
    queue: held.queue,
    email: { send: async (email: Record<string, unknown>) => void sent.push(email) } as never,
    brandAssetUrl: BRAND,
    emailAllowed: async (eventId) => {
      asked.push(`allowed ${eventId}`)
      return true
    },
    emailContact: async (eventId) => {
      asked.push(`contact ${eventId}`)
      return 'bea@example.test'
    },
    emailLocale: async () => 'es',
    ...overrides,
  })
  return { ...held, run, sent, asked }
}

describe('the email of what the assistant left (TECH-354)', () => {
  test('T-WRK-ASSISTANT-01 a proposal and an alert reach the address the database gives, each once', async () => {
    const { run, sent, acked, claimed } = deliver([PROPOSAL, written('assistant_alert')])

    const result = await run()

    expect(result).toEqual({ claimed: 2, delivered: 2, deadOrDelayed: 0, skipped: 0 })
    expect(claimed.sort()).toEqual([NOTICE_WRITTEN, PROPOSAL_WRITTEN])
    expect(sent.map((email) => [email.to, email.subject, email.idempotencyKey])).toEqual([
      [
        'bea@example.test',
        'Spot tiene una propuesta para tu rutina',
        `assistant-notice/${PROPOSAL.id}`,
      ],
      [
        'bea@example.test',
        'Spot tiene un aviso sobre tu entrenamiento',
        'assistant-notice/019fa100-0000-7000-8000-0000000000e2',
      ],
    ])
    expect(acked).toHaveLength(2)
  })

  test('T-WRK-ASSISTANT-02 it is written in the language she chose', async () => {
    const { run, sent } = deliver([PROPOSAL], { emailLocale: async () => 'en' })
    await run()

    expect(sent[0]?.subject).toBe('Spot has a proposal for your routine')
  })

  test('T-WRK-ASSISTANT-03 a note never leaves the app: acknowledged, nothing asked, nothing sent', async () => {
    const { run, sent, acked, asked } = deliver([written('assistant_note')])

    expect(await run()).toEqual({ claimed: 1, delivered: 0, deadOrDelayed: 0, skipped: 1 })
    expect(sent).toHaveLength(0)
    expect(asked).toEqual([])
    expect(acked).toHaveLength(1)
  })

  test('T-WRK-ASSISTANT-04 email off for the assistant, or what it pointed to gone: acknowledged, nothing sent', async () => {
    const { run, sent, acked, asked } = deliver([PROPOSAL], { emailAllowed: async () => false })

    expect(await run()).toEqual({ claimed: 1, delivered: 0, deadOrDelayed: 0, skipped: 1 })
    expect(sent).toHaveLength(0)
    expect(asked).toEqual([])
    expect(acked).toEqual([PROPOSAL.id])
  })

  test('T-WRK-ASSISTANT-05 with no address she verified there is nothing to send, and nothing to retry', async () => {
    const { run, sent, acked, nacked } = deliver([PROPOSAL], { emailContact: async () => null })

    expect(await run()).toEqual({ claimed: 1, delivered: 0, deadOrDelayed: 0, skipped: 1 })
    expect(sent).toHaveLength(0)
    expect(acked).toEqual([PROPOSAL.id])
    expect(nacked).toHaveLength(0)
  })

  test('T-WRK-ASSISTANT-06 the email carries nothing of what was written, and nothing to click', async () => {
    const { run, sent } = deliver([
      {
        ...PROPOSAL,
        payload: { ...(PROPOSAL.payload as object), message: 'Sube la sentadilla a 80 kg' },
      },
    ])
    await run()

    const said = `${String(sent[0]?.subject)} ${String(sent[0]?.text)} ${String(sent[0]?.html)}`
    expect(said).not.toContain('sentadilla')
    expect(said).not.toContain('80 kg')
    expect(`${String(sent[0]?.subject)} ${String(sent[0]?.text)}`).not.toMatch(/\d/)
    expect(said).not.toContain('<a href')
  })

  test('T-WRK-ASSISTANT-07 a kind it cannot read is not retried', async () => {
    for (const kind of ['assistant_everything', '', null, 7]) {
      const { run, sent, nacked } = deliver([written(kind)])

      expect((await run()).deadOrDelayed).toBe(1)
      expect(sent).toHaveLength(0)
      expect(nacked[0]).toMatchObject({ reason: 'invalid_delivery_projection', retryable: false })
    }
  })

  test('T-WRK-ASSISTANT-08 a failure the provider says is temporary is retried, any other of the worker too', async () => {
    const temporary = deliver([PROPOSAL], {
      email: {
        send: async () => {
          throw new NotificationDeliveryError('provider_unavailable', true)
        },
      } as never,
    })
    const database = deliver([PROPOSAL], {
      emailContact: async () => {
        throw new Error('database down')
      },
    })

    expect((await temporary.run()).deadOrDelayed).toBe(1)
    expect(temporary.nacked[0]).toMatchObject({ reason: 'provider_unavailable', retryable: true })
    expect((await database.run()).deadOrDelayed).toBe(1)
    expect(database.nacked[0]).toMatchObject({ reason: 'worker_error', retryable: true })
  })

  test('T-WRK-ASSISTANT-09 delivery turned off claims nothing at all', async () => {
    const { run, claimed, sent, acked } = deliver([PROPOSAL], { deliveryEnabled: false })

    expect(await run()).toEqual({ claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 })
    expect(claimed).toHaveLength(0)
    expect(sent).toHaveLength(0)
    expect(acked).toHaveLength(0)
  })
})
