/**
 * What a visitor writes on the contact page of www.allfit.one reaches the team's inbox
 * (`OP-CT-001`).
 *
 * `contact.message_received.v1` names a message and says nothing about it: this reads who
 * wrote and what when it sends the email, and deletes the message once it is out. A message
 * whose event comes back after that is gone, so it is acknowledged and never sent twice.
 *
 * Nothing here logs a name, an address or a word of a message.
 */

import {
  NotificationDeliveryError,
  renderContactMessageEmail,
  type EmailLanguage,
  type EmailSender,
} from '@allfitone/notifications'
import type { Queue, QueueMessage } from '@allfitone/queue'
import type postgres from 'postgres'

import { mapWithConcurrency } from './invitations.js'

export const CONTACT_MESSAGE_EVENT = 'contact.message_received.v1'

/** The team's inbox, the one address every page gives. */
export const CONTACT_INBOX = 'hello@allfit.one'

export interface ContactMessageDelivery {
  name: string
  email: string
  body: string
  language: EmailLanguage
}

export interface ContactMessageDatabase {
  /** Undefined once the message was emailed and deleted. */
  prepare(eventId: string): Promise<ContactMessageDelivery | undefined>
  forget(eventId: string): Promise<void>
}

export interface ContactMessageBatchResult {
  claimed: number
  delivered: number
  deadOrDelayed: number
  skipped: number
}

export function createContactMessageDatabase(sql: postgres.Sql): ContactMessageDatabase {
  return {
    async prepare(eventId) {
      return sql.begin(async (transaction) => {
        await transaction`select set_config('app.actor_kind', 'worker', true)`
        const [row] = await transaction<
          Array<{
            delivery_state: 'ready' | 'skipped'
            sender_name: string
            sender_email: string
            body: string
            language: EmailLanguage
          }>
        >`select * from contact.prepare_message_delivery(${eventId}::uuid)`
        if (!row) throw new Error('PostgreSQL did not prepare the contact message')
        if (row.delivery_state !== 'ready') return undefined
        return {
          name: row.sender_name,
          email: row.sender_email,
          body: row.body,
          language: row.language,
        }
      })
    },
    async forget(eventId) {
      await sql.begin(async (transaction) => {
        await transaction`select set_config('app.actor_kind', 'worker', true)`
        await transaction`select contact.forget_delivered_message(${eventId}::uuid)`
      })
    },
  }
}

export function createContactMessageBatchProcessor(dependencies: {
  queue: Queue
  database: ContactMessageDatabase
  email: EmailSender
  deliveryEnabled: boolean
}) {
  const { queue, database, email, deliveryEnabled } = dependencies

  return async function processContactMessageBatch(): Promise<ContactMessageBatchResult> {
    if (!deliveryEnabled) return { claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 }
    const messages = await queue.claim(CONTACT_MESSAGE_EVENT, 25)
    const results = await mapWithConcurrency(messages, 5, deliver)
    return {
      claimed: messages.length,
      delivered: results.filter((outcome) => outcome === 'delivered').length,
      deadOrDelayed: results.filter((outcome) => outcome === 'failed').length,
      skipped: results.filter((outcome) => outcome === 'skipped').length,
    }
  }

  async function deliver(message: QueueMessage): Promise<'delivered' | 'failed' | 'skipped'> {
    try {
      const delivery = await database.prepare(message.id)
      if (delivery) {
        await email.send({
          to: CONTACT_INBOX,
          ...renderContactMessageEmail(delivery),
          idempotencyKey: `contact-message/${message.id}`,
        })
        await database.forget(message.id)
      }
      await queue.ack(message.id)
      return delivery ? 'delivered' : 'skipped'
    } catch (error) {
      if (error instanceof NotificationDeliveryError) {
        await queue.nack(message.id, error.code, error.retryable)
      } else {
        await queue.nack(message.id, 'worker_error', true)
      }
      return 'failed'
    }
  }
}
