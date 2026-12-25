/**
 * Mercado Pago notifications: `POST /webhooks/mercado-pago` (ADR-048 choice 7, `OP-PAY-016`).
 *
 * Mercado Pago signs each delivery with `x-signature`; it carries no token of ours. The
 * status code is all it reads: 200 when the notification was taken (written, a repeat, from
 * an account no gym connected, or a topic Allfit does not follow), 400 when it is unreadable
 * or unsigned, and 503 when it should be delivered again.
 */

import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'

import {
  GatewayNotificationRefused,
  type GatewayNotificationService,
} from '../application/gateway-notifications.js'
import { gatewayNotificationService } from '../dependencies.js'

const MAX_NOTIFICATION_BYTES = 64 * 1024

export function mercadoPagoWebhookRoutes(injectedService?: GatewayNotificationService): Hono {
  const notifications = () => injectedService ?? gatewayNotificationService()
  const routes = new Hono()
  const limit = bodyLimit({ maxSize: MAX_NOTIFICATION_BYTES, onError: (c) => c.body(null, 413) })

  routes.use('/mercado-pago', async (c, next) => {
    c.header('Cache-Control', 'no-store')
    await next()
  })

  routes.post('/mercado-pago', limit, async (c) => {
    // Not caught: an oversized body must reach the limit's own 413.
    const body = await c.req.text()
    try {
      await notifications().mercadoPago({
        body,
        signature: c.req.header('x-signature'),
        signedRequestId: c.req.header('x-request-id'),
        queryDataId: c.req.query('data.id'),
        requestId: crypto.randomUUID(),
      })
      return c.body(null, 200)
    } catch (error) {
      if (error instanceof GatewayNotificationRefused) return c.body(null, 400)
      console.error('[mercado-pago-webhook] notification not written')
      return c.body(null, 503)
    }
  })

  return routes
}
