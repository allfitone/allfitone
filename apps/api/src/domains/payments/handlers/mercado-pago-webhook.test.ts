/**
 * T-PAY-WEBHOOK-API: `POST /webhooks/mercado-pago` (ADR-048 choice 7, OP-PAY-016).
 *
 * The webhook only verifies the signature and writes the notification down; it never
 * changes a subscription. These tests drive the real handler and the real use case over
 * the fake gateway, which checks signatures with the same code as the Mercado Pago one.
 */

import { describe, expect, test } from 'bun:test'
import { createHash, createHmac } from 'node:crypto'
import { allfitV1ContractManifest } from '@allfitone/contracts'
import { createFakeGateway } from '@allfitone/payment-gateway'
import { Hono } from 'hono'

import { createApp } from '../../../application.js'
import { createGatewayNotificationService } from '../application/gateway-notifications.js'
import type {
  GatewayNotificationDatabase,
  GatewayNotificationOutcome,
  ReceivedGatewayNotification,
} from '../domain/gateway-notifications.js'
import { mercadoPagoWebhookRoutes } from './mercado-pago-webhook.js'

const SECRET = 'webhook-secret'
const REQUEST_ID = '2066ca19-c6f1-498a-be75-1923005edd06'

function notification(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id: 12345,
    type: 'subscription_preapproval',
    action: 'updated',
    user_id: 987,
    live_mode: true,
    date_created: '2026-12-09T12:00:00.000-05:00',
    data: { id: 'preapproval-1' },
    ...overrides,
  })
}

function signature(dataId: string, secret = SECRET): string {
  const ts = Math.floor(Date.now() / 1000)
  const v1 = createHmac('sha256', secret)
    .update(`id:${dataId};request-id:${REQUEST_ID};ts:${ts};`)
    .digest('hex')
  return `ts=${ts},v1=${v1}`
}

function harness(outcome: () => Promise<GatewayNotificationOutcome> = async () => 'received') {
  const received: ReceivedGatewayNotification[] = []
  const database: GatewayNotificationDatabase = {
    receive: async (input) => {
      received.push(input)
      return outcome()
    },
  }
  const gateway = createFakeGateway({ webhookSecret: SECRET })
  const app = new Hono()
  app.route(
    '/webhooks',
    mercadoPagoWebhookRoutes(createGatewayNotificationService(database, () => gateway)),
  )
  return { app, received }
}

function deliver(
  app: Hono,
  body: string,
  headers: Record<string, string>,
  dataId = 'preapproval-1',
) {
  return app.request(
    `/webhooks/mercado-pago?data.id=${encodeURIComponent(dataId)}&type=subscription_preapproval`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-request-id': REQUEST_ID, ...headers },
      body,
    },
  )
}

describe('Mercado Pago notifications', () => {
  test('T-PAY-WEBHOOK-API-01 mounts beside the store webhooks and stays out of the client contract', () => {
    // Mounting every surface needs the public origins, as in the application tests.
    process.env.API_PUBLIC_URL = 'https://api.example.test'
    process.env.STUDIO_WEB_URL = 'https://studio.example.test'
    process.env.BACKOFFICE_WEB_URL = 'https://backoffice.example.test'
    const application = createApp().routes.map((route) => `${route.method} ${route.path}`)
    expect(application).toContain('POST /webhooks/mercado-pago')
    const exclusions = allfitV1ContractManifest.exclusions.map(
      (route) => `${route.method} ${route.path}`,
    )
    expect(exclusions).toContain('POST /webhooks/mercado-pago')
  })

  test('T-PAY-WEBHOOK-API-02 a signed notification is written down with what it points at, never its body', async () => {
    const { app, received } = harness()
    const body = notification()
    const response = await deliver(app, body, { 'x-signature': signature('preapproval-1') })

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(received).toHaveLength(1)
    const [written] = received
    expect(written?.provider).toBe('mercado_pago')
    expect(written?.notificationId).toBe('12345')
    expect(written?.topic).toBe('subscription_preapproval')
    expect(written?.resourceRef).toBe('preapproval-1')
    expect(written?.accountRef).toBe('987')
    expect(Buffer.from(written?.payloadHash ?? []).toString('hex')).toBe(
      createHash('sha256').update(body).digest('hex'),
    )
  })

  test('T-PAY-WEBHOOK-API-03 a bad signature, or none, is 400 and nothing is written', async () => {
    const { app, received } = harness()
    const body = notification()
    expect(
      (await deliver(app, body, { 'x-signature': signature('preapproval-1', 'other') })).status,
    ).toBe(400)
    expect((await deliver(app, body, {})).status).toBe(400)
    expect(received).toHaveLength(0)
  })

  test('T-PAY-WEBHOOK-API-04 a body that is not a notification is 400', async () => {
    const { app, received } = harness()
    const signed = { 'x-signature': signature('preapproval-1') }
    expect((await deliver(app, 'not json', signed)).status).toBe(400)
    expect((await deliver(app, notification({ id: undefined }), signed)).status).toBe(400)
    expect((await deliver(app, notification({ user_id: undefined }), signed)).status).toBe(400)
    expect((await deliver(app, notification({ data: {} }), signed)).status).toBe(400)
    expect(received).toHaveLength(0)
  })

  test('T-PAY-WEBHOOK-API-05 the resource signed is the resource written: a body naming another is 400', async () => {
    const { app, received } = harness()
    const body = notification({ data: { id: 'preapproval-other' } })
    expect((await deliver(app, body, { 'x-signature': signature('preapproval-1') })).status).toBe(
      400,
    )
    expect(received).toHaveLength(0)
  })

  test('T-PAY-WEBHOOK-API-06 a notification that could not be written asks Mercado Pago to deliver it again', async () => {
    const { app } = harness(async () => {
      throw new Error('database down')
    })
    const response = await deliver(app, notification(), {
      'x-signature': signature('preapproval-1'),
    })
    expect(response.status).toBe(503)
  })

  test('T-PAY-WEBHOOK-API-07 a repeat or an unknown account is still 200, so it is not delivered forever', async () => {
    for (const outcome of ['replayed', 'ignored'] as const) {
      const { app } = harness(async () => outcome)
      const response = await deliver(app, notification(), {
        'x-signature': signature('preapproval-1'),
      })
      expect(response.status).toBe(200)
    }
  })

  test('T-PAY-WEBHOOK-API-08 a topic Allfit does not follow is taken and not written', async () => {
    const { app, received } = harness()
    const body = notification({ type: 'merchant_order', data: { id: 'order-1' } })
    const response = await deliver(app, body, { 'x-signature': signature('order-1') }, 'order-1')
    expect(response.status).toBe(200)
    expect(received).toHaveLength(0)
  })

  test('T-PAY-WEBHOOK-API-09 a body over 64 KB is refused before it is read', async () => {
    const { app, received } = harness()
    const body = notification({ padding: 'x'.repeat(70 * 1024) })
    const response = await deliver(app, body, { 'x-signature': signature('preapproval-1') })
    expect(response.status).toBe(413)
    expect(received).toHaveLength(0)
  })
})
