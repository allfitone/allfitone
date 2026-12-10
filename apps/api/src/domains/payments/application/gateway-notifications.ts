/**
 * Mercado Pago notifications, as the webhook takes them (ADR-048 choice 7, `OP-PAY-016`).
 *
 * Three steps and nothing else: read the body, check that Mercado Pago signed the resource
 * it names, and write it down. The signature covers `data.id`, so the resource taken is
 * always the body's own one, and a query string naming another is refused. A topic Allfit
 * does not follow is acknowledged and not written, so Mercado Pago stops sending it.
 *
 * Nothing here changes a subscription: the worker reads the resource back first.
 */

import { createHash } from 'node:crypto'

import type { PaymentGateway } from '@allfitone/payment-gateway'

import {
  GATEWAY_NOTIFICATION_TOPICS,
  type GatewayNotificationDatabase,
  type GatewayNotificationOutcome,
  type GatewayNotificationTopic,
} from '../domain/gateway-notifications.js'

export interface MercadoPagoDelivery {
  readonly body: string
  readonly signature: string | undefined
  readonly signedRequestId: string | undefined
  /** `data.id` of the query string, when Mercado Pago sent one. */
  readonly queryDataId: string | undefined
  readonly requestId: string
}

export type GatewayNotificationTaken = GatewayNotificationOutcome | 'not_followed'

/** Why a delivery was refused: unreadable, or not signed by Mercado Pago. */
export class GatewayNotificationRefused extends Error {
  constructor(readonly reason: 'malformed' | 'unverified') {
    super(`gateway notification ${reason}`)
    this.name = 'GatewayNotificationRefused'
  }
}

export interface GatewayNotificationService {
  mercadoPago(delivery: MercadoPagoDelivery): Promise<GatewayNotificationTaken>
}

type Json = Record<string, unknown>

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== ''
    ? value.trim()
    : typeof value === 'number' && Number.isFinite(value)
      ? String(value)
      : null

function parse(body: string) {
  let value: unknown
  try {
    value = JSON.parse(body)
  } catch {
    return null
  }
  if (!isRecord(value)) return null
  const data = isRecord(value.data) ? value.data : {}
  const notificationId = text(value.id)
  const topic = text(value.type)
  const resourceRef = text(data.id)
  const accountRef = text(value.user_id)
  if (!notificationId || !topic || !resourceRef || !accountRef) return null
  return { notificationId, topic, resourceRef, accountRef }
}

const followed = (topic: string): topic is GatewayNotificationTopic =>
  (GATEWAY_NOTIFICATION_TOPICS as readonly string[]).includes(topic)

export function createGatewayNotificationService(
  database: GatewayNotificationDatabase,
  gateway: () => PaymentGateway,
): GatewayNotificationService {
  return {
    async mercadoPago(delivery) {
      const notice = parse(delivery.body)
      if (!notice) throw new GatewayNotificationRefused('malformed')
      if (
        delivery.queryDataId !== undefined &&
        delivery.queryDataId.trim() !== notice.resourceRef
      ) {
        throw new GatewayNotificationRefused('malformed')
      }
      const signed = gateway().verifySignature({
        signature: delivery.signature,
        requestId: delivery.signedRequestId,
        dataId: notice.resourceRef,
      })
      if (!signed) throw new GatewayNotificationRefused('unverified')
      if (!followed(notice.topic)) return 'not_followed'

      return database.receive({
        provider: 'mercado_pago',
        notificationId: notice.notificationId,
        topic: notice.topic,
        resourceRef: notice.resourceRef,
        accountRef: notice.accountRef,
        payloadHash: createHash('sha256').update(delivery.body).digest(),
        requestId: delivery.requestId,
      })
    },
  }
}
