/**
 * Gateway notifications: the webhook half of `OP-PAY-016` (ADR-048 choice 7).
 *
 * A notification is a hint, never a fact. The webhook only checks that Mercado Pago signed
 * it and writes down what it points at; the worker later reads that resource back with the
 * gym's token. Which gym it belongs to, whether it was already received and whether one id
 * ever carried two bodies are decided in PostgreSQL.
 */

export type GatewayNotificationTopic =
  'subscription_preapproval' | 'subscription_authorized_payment' | 'payment' | 'mp-connect'

export const GATEWAY_NOTIFICATION_TOPICS: readonly GatewayNotificationTopic[] = [
  'subscription_preapproval',
  'subscription_authorized_payment',
  'payment',
  'mp-connect',
]

/** What `payments.receive_gateway_notification` answers. */
export type GatewayNotificationOutcome = 'received' | 'replayed' | 'ignored'

export interface ReceivedGatewayNotification {
  readonly provider: 'mercado_pago'
  readonly notificationId: string
  readonly topic: GatewayNotificationTopic
  readonly resourceRef: string
  /** The gym's account at the gateway, as the notification names it (`user_id`). */
  readonly accountRef: string
  /** SHA-256 of the raw body: the body itself is never kept. */
  readonly payloadHash: Uint8Array
  readonly requestId: string
}

export interface GatewayNotificationDatabase {
  receive(input: ReceivedGatewayNotification): Promise<GatewayNotificationOutcome>
}
