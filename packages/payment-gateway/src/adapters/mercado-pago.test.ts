import { expect, test } from 'bun:test'

import { createMercadoPagoGateway, type Fetch } from './mercado-pago.js'

interface Sent {
  url: string
  method: string
  headers: Record<string, string>
  body: unknown
}

function recorder(status: number, reply: unknown) {
  const sent: Sent[] = []
  const fetch: Fetch = async (url, init) => {
    sent.push({
      url,
      method: String(init.method),
      headers: init.headers as Record<string, string>,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    })
    return new Response(JSON.stringify(reply), { status })
  }
  return { sent, fetch }
}

const NOW = Date.parse('2026-12-09T12:00:00Z')
const gatewayWith = (fetch: Fetch) =>
  createMercadoPagoGateway({
    clientId: 'client-1',
    clientSecret: 'secret-1',
    webhookSecret: 'hook-1',
    fetch,
    now: () => NOW,
  })

const request = {
  subscriptionId: '019c9000-0000-7000-8000-000000000901',
  reason: 'Gimnasio Uno · Mensual',
  payerEmail: 'carla@example.test',
  amountMinor: 12000000,
  currencyCode: 'COP' as const,
  billingPeriod: 'month' as const,
  returnUrl: 'https://space.example.test/es/subscriptions/x/return',
}

const preapproval = {
  id: 'pre-1',
  external_reference: request.subscriptionId,
  status: 'pending',
  init_point: 'https://www.mercadopago.com.co/subscriptions/checkout?preapproval_id=pre-1',
  next_payment_date: '2027-01-09T12:00:00.000-05:00',
}

test('T-PAY-GW-UNIT-10 an agreement is created with the documented body, once per subscription', async () => {
  const { sent, fetch } = recorder(201, preapproval)
  const agreement = await gatewayWith(fetch).createAgreement('token-gym', request)
  expect(sent[0]?.url).toBe('https://api.mercadopago.com/preapproval')
  expect(sent[0]?.method).toBe('POST')
  expect(sent[0]?.headers.Authorization).toBe('Bearer token-gym')
  expect(sent[0]?.headers['X-Idempotency-Key']).toBe(request.subscriptionId)
  expect(sent[0]?.body).toEqual({
    reason: request.reason,
    external_reference: request.subscriptionId,
    payer_email: request.payerEmail,
    back_url: request.returnUrl,
    status: 'pending',
    auto_recurring: {
      frequency: 1,
      frequency_type: 'months',
      transaction_amount: 120000,
      currency_id: 'COP',
    },
  })
  expect(agreement).toEqual({
    ref: 'pre-1',
    subscriptionId: request.subscriptionId,
    status: 'pending',
    checkoutUrl: preapproval.init_point,
    nextChargeAt: new Date('2027-01-09T17:00:00Z'),
  })
})

test('T-PAY-GW-UNIT-11 a yearly plan charges every twelve months', async () => {
  const { sent, fetch } = recorder(201, preapproval)
  await gatewayWith(fetch).createAgreement('t', { ...request, billingPeriod: 'year' })
  expect(sent[0]?.body).toMatchObject({
    auto_recurring: { frequency: 12, frequency_type: 'months' },
  })
})

test('T-PAY-GW-UNIT-12 cancelling sends canceled, and either spelling reads as cancelled', async () => {
  const one = recorder(200, { ...preapproval, status: 'canceled' })
  const cancelled = await gatewayWith(one.fetch).cancelAgreement('t', 'pre-1')
  expect(one.sent[0]?.method).toBe('PUT')
  expect(one.sent[0]?.url).toBe('https://api.mercadopago.com/preapproval/pre-1')
  expect(one.sent[0]?.body).toEqual({ status: 'canceled' })
  expect(cancelled.status).toBe('cancelled')
  const two = recorder(200, { ...preapproval, status: 'cancelled' })
  expect((await gatewayWith(two.fetch).readAgreement('t', 'pre-1')).status).toBe('cancelled')
  const three = recorder(200, { ...preapproval, status: 'something_new' })
  await expect(gatewayWith(three.fetch).readAgreement('t', 'pre-1')).rejects.toMatchObject({
    failure: 'invalid',
  })
})

test('T-PAY-GW-UNIT-13 vendor errors become our failures and never leak', async () => {
  const read = (status: number) => gatewayWith(recorder(status, {}).fetch).readAgreement('t', 'x')
  await expect(read(401)).rejects.toMatchObject({ failure: 'revoked' })
  await expect(read(404)).rejects.toMatchObject({ failure: 'invalid' })
  await expect(read(429)).rejects.toMatchObject({ failure: 'unavailable' })
  await expect(read(503)).rejects.toMatchObject({ failure: 'unavailable' })
  const down: Fetch = async () => {
    throw new TypeError('fetch failed')
  }
  await expect(gatewayWith(down).readAgreement('t', 'x')).rejects.toMatchObject({
    failure: 'unavailable',
  })
})

test('T-PAY-GW-UNIT-14 the authorization code is exchanged with PKCE and the tokens are kept', async () => {
  const { sent, fetch } = recorder(200, {
    access_token: 'APP_USR-a',
    refresh_token: 'TG-r',
    expires_in: 15552000,
    user_id: 42,
    scope: 'offline_access read write',
  })
  const tokens = await gatewayWith(fetch).exchangeCode('code-1', 'verifier-1', 'https://cb.test')
  expect(sent[0]?.url).toBe('https://api.mercadopago.com/oauth/token')
  expect(sent[0]?.headers.Authorization).toBeUndefined()
  expect(sent[0]?.body).toEqual({
    client_id: 'client-1',
    client_secret: 'secret-1',
    grant_type: 'authorization_code',
    code: 'code-1',
    redirect_uri: 'https://cb.test',
    code_verifier: 'verifier-1',
  })
  expect(tokens).toEqual({
    accessToken: 'APP_USR-a',
    refreshToken: 'TG-r',
    accountRef: '42',
    expiresAt: new Date(NOW + 15552000 * 1000),
  })
  const bad = recorder(400, { error: 'invalid_grant' })
  await expect(gatewayWith(bad.fetch).exchangeCode('c', 'v', 'r')).rejects.toMatchObject({
    failure: 'invalid',
  })
})

test('T-PAY-GW-UNIT-15 a charge reads as succeeded, retrying or failed', async () => {
  const invoice = {
    id: 7001,
    preapproval_id: 'pre-1',
    currency_id: 'COP',
    transaction_amount: '120000.50',
    debit_date: '2027-01-09T12:00:00.000-05:00',
    status: 'processed',
    payment: { id: 1995, status: 'approved', status_detail: 'accredited' },
  }
  const read = (body: unknown) => gatewayWith(recorder(200, body).fetch).readCharge('t', '7001')
  expect(await read(invoice)).toEqual({
    ref: '7001',
    agreementRef: 'pre-1',
    result: 'succeeded',
    amountMinor: 12000050,
    currencyCode: 'COP',
    occurredAt: new Date('2027-01-09T17:00:00Z'),
    failureCode: null,
  })
  const recycling = {
    ...invoice,
    status: 'recycling',
    payment: { id: 1, status: 'rejected', status_detail: 'cc_rejected_insufficient_amount' },
  }
  expect((await read(recycling)).result).toBe('retrying')
  const rejected = { ...recycling, status: 'processed' }
  expect(await read(rejected)).toMatchObject({
    result: 'failed',
    failureCode: 'cc_rejected_insufficient_amount',
  })
})

test('T-PAY-GW-UNIT-16 the owner is sent to authorize with PKCE S256', () => {
  const url = new URL(
    gatewayWith(recorder(200, {}).fetch).authorizationUrl({
      state: 'state-1',
      codeChallenge: 'challenge-1',
      redirectUri: 'https://studio.example.test/cb',
    }),
  )
  expect(url.origin + url.pathname).toBe('https://auth.mercadopago.com/authorization')
  expect(Object.fromEntries(url.searchParams)).toEqual({
    client_id: 'client-1',
    response_type: 'code',
    platform_id: 'mp',
    state: 'state-1',
    redirect_uri: 'https://studio.example.test/cb',
    code_challenge: 'challenge-1',
    code_challenge_method: 'S256',
  })
})
