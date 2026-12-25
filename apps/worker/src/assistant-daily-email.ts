/**
 * Telling a professional by email, at most once a day, that the assistant left something
 * for them in Studio (TECH-416; ADR-057, decision 11; HU-STUDIO-091, criterion 5).
 *
 * The assistant announces what it writes for a professional on the outbox, with
 * identifiers only. For each event the worker asks the database whether its email goes
 * (`intelligence.take_daily_email`). The database answers where it goes, in which
 * language, for which gym and how many things wait, and with that answer the
 * professional's day is taken. It answers nothing when the day is already taken, when
 * they turned this email or the assistant off, when they may no longer see that client,
 * or when no address of theirs was verified. Nothing is an answer: the event is
 * acknowledged and what was left keeps waiting in Studio.
 *
 * **One email, never two.** The provider takes no idempotency key, so the day is what
 * keeps a retry from sending again: the same event asked a second time finds the day
 * taken and is answered nothing. The cost is that a send nobody answered is not repeated;
 * the price of repeating it would be a second email whenever the first did arrive.
 *
 * **A refusal spends no day.** When the provider answers that it did not take the email,
 * or nothing was handed to it at all, the worker gives the day back
 * (`intelligence.return_daily_email`) and the next event, or this one retried, may take
 * it. After a send nobody answered, or a failure once the email went, the day stays.
 *
 * The email says nothing of what was written: the worker never reads a proposal or a
 * notice, and the event's own identifiers do not reach the page.
 */

import {
  NotificationDeliveryError,
  renderAssistantDailyEmail,
  type EmailLanguage,
  type EmailSender,
} from '@allfitone/notifications'
import type { Queue, QueueMessage } from '@allfitone/queue'
import type postgres from 'postgres'

import { mapWithConcurrency, trustedPublicBaseUrl } from './invitations.js'

const LEFT_FOR_PROFESSIONAL = 'intelligence.left_for_professional.v1'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** What the database answers when the email of an event goes. */
export interface DailyEmailTaken {
  contact: string
  locale: EmailLanguage
  organizationId: string
  organizationName: string
  /** What opened the email. */
  first: 'proposal' | 'alert'
  /** Everything that waits for the professional in that gym. */
  waiting: number
}

export interface DailyEmailDay {
  /** Whether the email of this event goes. An answer takes the professional's day. */
  take(eventId: string): Promise<DailyEmailTaken | null>
  /** Gives back the day this event took. Any other event's day is left alone. */
  giveBack(eventId: string): Promise<void>
}

export interface AssistantDailyEmailBatchResult {
  claimed: number
  delivered: number
  deadOrDelayed: number
  skipped: number
}

export function createAssistantDailyEmailBatchProcessor(dependencies: {
  queue: Queue
  email: EmailSender
  day: DailyEmailDay
  /** Studio's public address: the email links to the gym's home under it. */
  publicBaseUrl: string
  brandAssetUrl: string
  deliveryEnabled?: boolean
  environment?: NodeJS.ProcessEnv
}): () => Promise<AssistantDailyEmailBatchResult> {
  const baseUrl = trustedPublicBaseUrl(
    dependencies.publicBaseUrl,
    dependencies.environment ?? process.env,
  )

  return async function processAssistantDailyEmailBatch(): Promise<AssistantDailyEmailBatchResult> {
    if (dependencies.deliveryEnabled === false) {
      return { claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 }
    }
    const messages = await dependencies.queue.claim(LEFT_FOR_PROFESSIONAL, 25)
    const results = await mapWithConcurrency(messages, 5, deliver)
    return {
      claimed: messages.length,
      delivered: results.filter((outcome) => outcome === 'delivered').length,
      deadOrDelayed: results.filter((outcome) => outcome === 'failed').length,
      skipped: results.filter((outcome) => outcome === 'skipped').length,
    }
  }

  async function deliver(message: QueueMessage): Promise<'delivered' | 'failed' | 'skipped'> {
    let dayTaken = false
    let handedOver = false
    try {
      const taken = await dependencies.day.take(message.id)
      if (taken === null) {
        await dependencies.queue.ack(message.id)
        return 'skipped'
      }
      dayTaken = true
      const rendered = renderAssistantDailyEmail({
        first: taken.first,
        waiting: taken.waiting,
        organizationName: taken.organizationName,
        studioUrl: new URL(`organizations/${taken.organizationId}`, baseUrl).toString(),
        brandAssetUrl: dependencies.brandAssetUrl,
        locale: taken.locale,
      })
      handedOver = true
      await dependencies.email.send({
        to: taken.contact,
        ...rendered,
        idempotencyKey: `assistant-daily-email/${message.id}`,
      })
      await dependencies.queue.ack(message.id)
      return 'delivered'
    } catch (error) {
      // The day goes back only when it is certain that no email went.
      if (dayTaken && (!handedOver || refusedByProvider(error))) {
        await dependencies.day.giveBack(message.id)
      }
      if (error instanceof NotificationDeliveryError) {
        await dependencies.queue.nack(message.id, error.code, error.retryable)
      } else {
        await dependencies.queue.nack(message.id, 'worker_error', true)
      }
      return 'failed'
    }
  }
}

/** The provider answered, and its answer was no. A send nobody answered may have arrived. */
function refusedByProvider(error: unknown): boolean {
  return error instanceof NotificationDeliveryError && error.code !== 'network_error'
}

/**
 * The professional's day, kept by PostgreSQL. Both questions are asked as the worker and
 * about one event; the worker learns an address for that event, never anybody's record.
 */
export function createDailyEmailDay(sql: postgres.Sql): DailyEmailDay {
  return {
    take: async (eventId) => {
      const answer = await sql.begin(async (transaction) => {
        await transaction`select set_config('app.actor_kind', 'worker', true)`
        const [row] = await transaction<{ taken: unknown }[]>`
          select intelligence.take_daily_email(${eventId}::uuid) as taken
        `
        if (!row) throw new Error('PostgreSQL did not answer whether the daily email goes')
        return { value: row.taken === null ? null : takenOf(row.taken) }
      })
      return answer.value
    },
    giveBack: async (eventId) => {
      await sql.begin(async (transaction) => {
        await transaction`select set_config('app.actor_kind', 'worker', true)`
        await transaction`select intelligence.return_daily_email(${eventId}::uuid)`
      })
    },
  }
}

/** The answer, read field by field: a shape this worker does not know sends nothing. */
function takenOf(answer: unknown): DailyEmailTaken {
  if (typeof answer === 'object' && answer !== null) {
    const contact: unknown = Reflect.get(answer, 'contact')
    const locale: unknown = Reflect.get(answer, 'locale')
    const organizationId: unknown = Reflect.get(answer, 'organization_id')
    const organizationName: unknown = Reflect.get(answer, 'organization_name')
    const first: unknown = Reflect.get(answer, 'first')
    const waiting: unknown = Reflect.get(answer, 'waiting')
    if (
      typeof contact === 'string' &&
      contact !== '' &&
      (locale === 'es' || locale === 'en') &&
      typeof organizationId === 'string' &&
      UUID.test(organizationId) &&
      typeof organizationName === 'string' &&
      organizationName !== '' &&
      (first === 'proposal' || first === 'alert') &&
      typeof waiting === 'number' &&
      Number.isInteger(waiting) &&
      waiting >= 1
    ) {
      return { contact, locale, organizationId, organizationName, first, waiting }
    }
  }
  throw new Error('PostgreSQL answered a daily email this worker cannot read')
}
