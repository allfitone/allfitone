/** `T-WRK-CT-01` — a contact message reaches the team's inbox once (`OP-CT-001`). */

import { expect, test } from 'bun:test'
import { NotificationDeliveryError, type EmailMessage } from '@allfitone/notifications'
import type { Queue } from '@allfitone/queue'

import {
  createContactMessageBatchProcessor,
  type ContactMessageDelivery,
} from './contact-messages.js'

const DELIVERY: ContactMessageDelivery = {
  name: 'Ana Ruiz',
  email: 'ana@example.com',
  body: 'Hola:\nTengo un gimnasio.',
  language: 'es',
}

/** What happened, in order, because the order is what keeps a message from being lost. */
function setup(
  options: {
    delivery?: ContactMessageDelivery | undefined
    failure?: Error
    enabled?: boolean
  } = {},
) {
  const steps: string[] = []
  const sent: EmailMessage[] = []
  const queue: Queue = {
    claim: async (topic) => {
      steps.push(`claim ${topic}`)
      return [{ id: 'event-1', topic, payload: {}, attempt: 1 }]
    },
    ack: async (id) => void steps.push(`ack ${id}`),
    nack: async (id, code, retryable) => void steps.push(`nack ${id} ${code} ${retryable}`),
  }
  const run = createContactMessageBatchProcessor({
    queue,
    database: {
      prepare: async () => ('delivery' in options ? options.delivery : DELIVERY),
      forget: async (id) => void steps.push(`forget ${id}`),
    },
    email: {
      send: async (message) => {
        if (options.failure) throw options.failure
        steps.push('send')
        sent.push(message)
      },
    },
    deliveryEnabled: options.enabled ?? true,
  })
  return { run, sent, steps }
}

const CLAIM = 'claim contact.message_received.v1'

test('emails the message to the team, who reply to whoever wrote, and then forgets it', async () => {
  const { run, sent, steps } = setup()

  expect(await run()).toEqual({ claimed: 1, delivered: 1, deadOrDelayed: 0, skipped: 0 })
  expect(steps).toEqual([CLAIM, 'send', 'forget event-1', 'ack event-1'])
  expect(sent[0]).toMatchObject({
    to: 'hello@allfit.one',
    replyTo: 'ana@example.com',
    subject: 'Contacto: Ana Ruiz',
    idempotencyKey: 'contact-message/event-1',
  })
})

test('a message already emailed is acknowledged and not sent again', async () => {
  const { run, steps } = setup({ delivery: undefined })

  expect(await run()).toEqual({ claimed: 1, delivered: 0, deadOrDelayed: 0, skipped: 1 })
  expect(steps).toEqual([CLAIM, 'ack event-1'])
})

test('a message whose email did not go out is kept', async () => {
  const throttled = setup({ failure: new NotificationDeliveryError('provider_throttled', true) })
  expect(await throttled.run()).toMatchObject({ delivered: 0, deadOrDelayed: 1 })
  expect(throttled.steps).toEqual([CLAIM, 'nack event-1 provider_throttled true'])

  const broken = setup({ failure: new Error('unexpected') })
  await broken.run()
  expect(broken.steps).toEqual([CLAIM, 'nack event-1 worker_error true'])
})

test('with email delivery off the message waits, unclaimed', async () => {
  const { run, steps } = setup({ enabled: false })

  expect(await run()).toMatchObject({ claimed: 0 })
  expect(steps).toEqual([])
})
