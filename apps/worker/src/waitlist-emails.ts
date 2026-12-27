/**
 * Delivery of the Allfit Space waitlist emails (`OP-WL-001` to `OP-WL-003`, ADR-050).
 *
 * `waitlist.email_requested.v1` asks for one of two emails: the confirmation, while the
 * address is unconfirmed, or «ya estás en la lista» once it is. The database decides which
 * is still worth sending. A confirmation whose link a newer one voided, or whose address
 * confirmed meanwhile, comes back `skipped` and is acknowledged without an email.
 *
 * **The tokens are written here and nowhere else.** The outbox carries the identifiers of
 * the token rows, never the tokens: this derives each one again with the versioned key,
 * exactly as the API did when it stored its hash.
 *
 * **Three links, on space-web.** The confirmation link, the link to the person's place
 * on the list and the link to leave are bearer credentials, so their token travels in
 * the fragment, which browsers never send to a server and no access log records. The
 * page reads it and posts it.
 *
 * **No referrals.** The list had them until the owner dropped them in December 2026.
 * The database still answers with each sign-up's code and counts; nothing here reads
 * them, so no email depends on them or says them.
 */

import {
  NotificationDeliveryError,
  createWaitlistToken,
  invitationTokenKey,
  renderWaitlistConfirmationEmail,
  renderWaitlistListedEmail,
  type EmailLanguage,
  type EmailSender,
} from '@allfitone/notifications'
import type { Queue, QueueMessage } from '@allfitone/queue'
import type postgres from 'postgres'

import { mapWithConcurrency, trustedPublicBaseUrl } from './invitations.js'

export const WAITLIST_EMAIL_EVENT = 'waitlist.email_requested.v1'

export interface WaitlistEmailDelivery {
  state: 'ready' | 'skipped'
  kind?: 'confirmation' | 'link'
  name?: string
  email?: string
  language?: EmailLanguage
  confirmationTokenId?: string
  privateTokenId?: string
  tokenKeyVersion?: number
  confirmationExpiresAt?: Date
}

export interface WaitlistEmailDeliveryDatabase {
  prepare(eventId: string): Promise<WaitlistEmailDelivery>
}

export interface WaitlistEmailBatchResult {
  claimed: number
  delivered: number
  deadOrDelayed: number
  skipped: number
}

export function createWaitlistEmailDeliveryDatabase(
  sql: postgres.Sql,
): WaitlistEmailDeliveryDatabase {
  return {
    async prepare(eventId) {
      return sql.begin(async (transaction) => {
        await transaction`select set_config('app.actor_kind', 'worker', true)`
        const [row] = await transaction<
          Array<{
            delivery_state: WaitlistEmailDelivery['state']
            email_kind: 'confirmation' | 'link' | null
            recipient_name: string | null
            recipient_email: string | null
            language: EmailLanguage | null
            confirmation_token_id: string | null
            private_token_id: string | null
            token_key_version: number | null
            confirmation_expires_at: Date | null
          }>
        >`select * from waitlist.prepare_email_delivery(${eventId}::uuid)`
        if (!row) throw new Error('PostgreSQL did not prepare the waitlist email delivery')
        return {
          state: row.delivery_state,
          ...(row.email_kind ? { kind: row.email_kind } : {}),
          ...(row.recipient_name ? { name: row.recipient_name } : {}),
          ...(row.recipient_email ? { email: row.recipient_email } : {}),
          ...(row.language ? { language: row.language } : {}),
          ...(row.confirmation_token_id ? { confirmationTokenId: row.confirmation_token_id } : {}),
          ...(row.private_token_id ? { privateTokenId: row.private_token_id } : {}),
          ...(row.token_key_version ? { tokenKeyVersion: row.token_key_version } : {}),
          ...(row.confirmation_expires_at
            ? { confirmationExpiresAt: new Date(row.confirmation_expires_at) }
            : {}),
        }
      })
    },
  }
}

/** A waitlist page on space-web. A bearer token travels in the fragment, never the query. */
export function waitlistPageUrl(
  baseUrl: URL,
  language: EmailLanguage,
  path: string,
  token?: string,
): string {
  const url = new URL(`${language}/${path}`, baseUrl)
  if (token) url.hash = `token=${encodeURIComponent(token)}`
  return url.toString()
}

/** What every waitlist email carries: who it greets and the person's two private pages. */
export function waitlistRecipient(parts: {
  baseUrl: URL
  brandAssetUrl: string
  language: EmailLanguage
  name: string
  privateToken: string
}) {
  return {
    language: parts.language,
    name: parts.name,
    brandAssetUrl: parts.brandAssetUrl,
    // The page is `waitlist/place`, but this service is deployed before space-web: until a
    // release that serves it is live, the new address would be a 404. The old one opens on
    // both, because space-web redirects it. Write `waitlist/place` in a later release.
    placePageUrl: waitlistPageUrl(
      parts.baseUrl,
      parts.language,
      'waitlist/referrals',
      parts.privateToken,
    ),
    leaveUrl: waitlistPageUrl(parts.baseUrl, parts.language, 'waitlist/leave', parts.privateToken),
  }
}

export function createWaitlistEmailBatchProcessor(dependencies: {
  queue: Queue
  database: WaitlistEmailDeliveryDatabase
  email: EmailSender
  /** Where space-web is served: the waitlist pages live there. */
  publicBaseUrl: string
  brandAssetUrl: string
  environment?: NodeJS.ProcessEnv
  deliveryEnabled?: boolean
}) {
  const environment = dependencies.environment ?? process.env
  const baseUrl = trustedPublicBaseUrl(dependencies.publicBaseUrl, environment)

  return async function processWaitlistEmailBatch(): Promise<WaitlistEmailBatchResult> {
    if (dependencies.deliveryEnabled === false) {
      return { claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 }
    }
    const messages = await dependencies.queue.claim(WAITLIST_EMAIL_EVENT, 25)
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
      const delivery = await dependencies.database.prepare(message.id)
      if (delivery.state !== 'ready') {
        await dependencies.queue.ack(message.id)
        return 'skipped'
      }
      const { kind, name, email, language, privateTokenId, tokenKeyVersion } = delivery
      if (
        !kind ||
        !name ||
        !email ||
        !language ||
        !privateTokenId ||
        !tokenKeyVersion ||
        (kind === 'confirmation' &&
          (!delivery.confirmationTokenId || !delivery.confirmationExpiresAt))
      ) {
        await dependencies.queue.nack(message.id, 'invalid_delivery_projection', false)
        return 'failed'
      }

      const key = invitationTokenKey(tokenKeyVersion, environment)
      const recipient = waitlistRecipient({
        baseUrl,
        brandAssetUrl: dependencies.brandAssetUrl,
        language,
        name,
        privateToken: createWaitlistToken(privateTokenId, key),
      })
      const rendered =
        kind === 'confirmation' && delivery.confirmationTokenId && delivery.confirmationExpiresAt
          ? renderWaitlistConfirmationEmail({
              ...recipient,
              confirmationUrl: waitlistPageUrl(
                baseUrl,
                language,
                'waitlist/confirm',
                createWaitlistToken(delivery.confirmationTokenId, key),
              ),
              expiresAt: delivery.confirmationExpiresAt,
            })
          : renderWaitlistListedEmail(recipient)

      await dependencies.email.send({
        to: email,
        ...rendered,
        idempotencyKey: `waitlist-email/${message.id}`,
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
