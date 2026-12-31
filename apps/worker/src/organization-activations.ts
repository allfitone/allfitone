/**
 * Telling the owner that Allfit One activated the organization they created in Studio
 * (OP-ORG-026).
 *
 * The event carries identifiers only, so the worker asks the database where its email
 * goes (`organizations.activation_notice`): the owner, at the address they verified, in
 * their language. No answer is an answer — nobody verified an address, or the
 * organization stopped since — and the event is acknowledged.
 */

import {
  NotificationDeliveryError,
  renderOrganizationActivatedEmail,
  type EmailLanguage,
  type EmailSender,
} from '@allfitone/notifications'
import type { Queue, QueueMessage } from '@allfitone/queue'
import type postgres from 'postgres'

import { mapWithConcurrency, trustedPublicBaseUrl } from './invitations.js'

const ACTIVATED = 'organization.activated.v1'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export interface ActivationNotice {
  contact: string
  locale: EmailLanguage
  organizationId: string
  organizationName: string
  /** Whether activating sent the client invitation that waited. */
  clientInvited: boolean
}

/** Where the email of an activation goes, or null when it goes nowhere. */
export type ActivationNoticeLookup = (eventId: string) => Promise<ActivationNotice | null>

export interface ActivationBatchResult {
  claimed: number
  delivered: number
  deadOrDelayed: number
  skipped: number
}

export function createActivationBatchProcessor(dependencies: {
  queue: Queue
  email: EmailSender
  notice: ActivationNoticeLookup
  /** Studio's public address: the email links to the organization's home under it. */
  publicBaseUrl: string
  brandAssetUrl: string
  deliveryEnabled?: boolean
  environment?: NodeJS.ProcessEnv
}): () => Promise<ActivationBatchResult> {
  const baseUrl = trustedPublicBaseUrl(
    dependencies.publicBaseUrl,
    dependencies.environment ?? process.env,
  )

  return async function processActivationBatch(): Promise<ActivationBatchResult> {
    if (dependencies.deliveryEnabled === false) {
      return { claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 }
    }
    const messages = await dependencies.queue.claim(ACTIVATED, 25)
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
      const notice = await dependencies.notice(message.id)
      if (notice === null) {
        await dependencies.queue.ack(message.id)
        return 'skipped'
      }
      await dependencies.email.send({
        to: notice.contact,
        ...renderOrganizationActivatedEmail({
          organizationName: notice.organizationName,
          clientInvited: notice.clientInvited,
          studioUrl: new URL(`organizations/${notice.organizationId}`, baseUrl).toString(),
          brandAssetUrl: dependencies.brandAssetUrl,
          locale: notice.locale,
        }),
        idempotencyKey: `organization-activated/${message.id}`,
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

export function createActivationNoticeLookup(sql: postgres.Sql): ActivationNoticeLookup {
  return async (eventId) => {
    const answer = await sql.begin(async (transaction) => {
      await transaction`select set_config('app.actor_kind', 'worker', true)`
      const [row] = await transaction<{ notice: unknown }[]>`
        select organizations.activation_notice(${eventId}::uuid) as notice
      `
      if (!row) throw new Error('PostgreSQL did not answer where the activation email goes')
      return { value: row.notice === null ? null : noticeOf(row.notice) }
    })
    return answer.value
  }
}

/** The answer, read field by field: a shape this worker does not know sends nothing. */
function noticeOf(answer: unknown): ActivationNotice {
  if (typeof answer === 'object' && answer !== null) {
    const contact: unknown = Reflect.get(answer, 'contact')
    const locale: unknown = Reflect.get(answer, 'locale')
    const organizationId: unknown = Reflect.get(answer, 'organization_id')
    const organizationName: unknown = Reflect.get(answer, 'organization_name')
    const clientInvited: unknown = Reflect.get(answer, 'client_invited')
    if (
      typeof contact === 'string' &&
      contact !== '' &&
      (locale === 'es' || locale === 'en') &&
      typeof organizationId === 'string' &&
      UUID.test(organizationId) &&
      typeof organizationName === 'string' &&
      organizationName !== '' &&
      typeof clientInvited === 'boolean'
    ) {
      return { contact, locale, organizationId, organizationName, clientInvited }
    }
  }
  throw new Error('PostgreSQL answered an activation this worker cannot read')
}
