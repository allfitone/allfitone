/**
 * Telling a person by email that the assistant left her a proposal or an alert
 * (TECH-354; ADR-057, decision 11).
 *
 * The assistant builds no delivery of its own: what it writes for her is announced on the
 * outbox and carried like any other notice. Two events are claimed here, a proposal
 * written and a notice written. The email says that there is one and where to read it,
 * never what it says, so nothing of the proposal or the notice is read.
 *
 * Three things keep an email from going, and each acknowledges the event: a note, which
 * stays in the app and has no words here; the database's gate, which says no when she
 * turned the assistant's email off or when what the event pointed to is gone; and no
 * address she verified. Her bell has the entry either way.
 *
 * The event carries identifiers only, so the address is asked of the database for that
 * one event (`email-contact.ts`). A kind this worker cannot read is a deploy behind the
 * database: it dies loudly instead of being retried forever.
 */

import {
  NotificationDeliveryError,
  renderAssistantNoticeEmail,
  type EmailSender,
} from '@allfitone/notifications'
import type { Queue, QueueMessage } from '@allfitone/queue'

import type { EmailContact } from './email-contact.js'
import type { EmailGate } from './email-gate.js'
import type { EmailLocale } from './email-locale.js'
import { mapWithConcurrency } from './invitations.js'

const PROPOSAL_WRITTEN = 'intelligence.proposal_written.v1'
const NOTICE_WRITTEN = 'intelligence.notice_written.v1'

export interface AssistantNoticeBatchResult {
  claimed: number
  delivered: number
  deadOrDelayed: number
  skipped: number
}

type AnnouncedKind = 'assistant_proposal' | 'assistant_alert' | 'assistant_note'

export function createAssistantNoticeBatchProcessor(dependencies: {
  queue: Queue
  email: EmailSender
  brandAssetUrl: string
  deliveryEnabled?: boolean
  /** Her email preference for the assistant, and whether what the event pointed to is still there. */
  emailAllowed: EmailGate
  /** The address she verified, or none. */
  emailContact: EmailContact
  /** The language she chose for her email; Spanish when she chose none. */
  emailLocale: EmailLocale
}): () => Promise<AssistantNoticeBatchResult> {
  return async function processAssistantNoticeBatch(): Promise<AssistantNoticeBatchResult> {
    if (dependencies.deliveryEnabled === false) {
      return { claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 }
    }
    const messages = [
      ...(await dependencies.queue.claim(PROPOSAL_WRITTEN, 25)),
      ...(await dependencies.queue.claim(NOTICE_WRITTEN, 25)),
    ]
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
      const kind = announcedKind(message)
      if (!kind) {
        await dependencies.queue.nack(message.id, 'invalid_delivery_projection', false)
        return 'failed'
      }
      if (kind === 'assistant_note' || !(await dependencies.emailAllowed(message.id))) {
        await dependencies.queue.ack(message.id)
        return 'skipped'
      }
      const to = await dependencies.emailContact(message.id)
      if (to === null) {
        await dependencies.queue.ack(message.id)
        return 'skipped'
      }
      const rendered = renderAssistantNoticeEmail({
        kind,
        brandAssetUrl: dependencies.brandAssetUrl,
        locale: await dependencies.emailLocale(message.id),
      })
      await dependencies.email.send({
        to,
        ...rendered,
        // At-least-once delivery must not read as two proposals to answer.
        idempotencyKey: `assistant-notice/${message.id}`,
      })
      await dependencies.queue.ack(message.id)
      return 'delivered'
    } catch (error) {
      if (error instanceof NotificationDeliveryError) {
        await dependencies.queue.nack(message.id, error.code, error.retryable)
      } else {
        await dependencies.queue.nack(message.id, 'worker_error', true)
      }
      return 'failed'
    }
  }
}

/** Which kind of news the event announces; nothing else in its payload is read. */
function announcedKind(message: QueueMessage): AnnouncedKind | undefined {
  if (message.topic === PROPOSAL_WRITTEN) return 'assistant_proposal'
  if (typeof message.payload !== 'object' || message.payload === null) return undefined
  const kind: unknown = Reflect.get(message.payload, 'notice_kind')
  return kind === 'assistant_alert' || kind === 'assistant_note' ? kind : undefined
}
