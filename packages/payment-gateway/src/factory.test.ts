import { expect, test } from 'bun:test'

import { createPaymentGatewayFromEnv } from './factory.js'
import { PaymentGatewayError } from './port.js'

test('T-PAY-GW-UNIT-17 without a Mercado Pago application every call is not configured, never a pass', async () => {
  const gateway = createPaymentGatewayFromEnv({})
  const created = gateway.createAgreement('t', {
    subscriptionId: 's',
    reason: 'r',
    payerEmail: 'p@example.test',
    amountMinor: 100,
    currencyCode: 'COP',
    billingPeriod: 'month',
    returnUrl: 'https://x.test',
  })
  await expect(created).rejects.toBeInstanceOf(PaymentGatewayError)
  await expect(created).rejects.toMatchObject({ failure: 'not-configured' })
  await expect(gateway.exchangeCode('c', 'v', 'r')).rejects.toMatchObject({
    failure: 'not-configured',
  })
  expect(() =>
    gateway.authorizationUrl({ state: 's', codeChallenge: 'c', redirectUri: 'r' }),
  ).toThrow(PaymentGatewayError)
  expect(gateway.verifySignature({ signature: 'ts=1,v1=00', requestId: 'r', dataId: 'd' })).toBe(
    false,
  )
})

test('T-PAY-GW-UNIT-18 a half-configured environment fails at startup and names what is missing', () => {
  expect(() =>
    createPaymentGatewayFromEnv({ MP_CLIENT_ID: 'id', MP_CLIENT_SECRET: 'secret' }),
  ).toThrow('MP_WEBHOOK_SECRET')
  expect(() => createPaymentGatewayFromEnv({ MP_WEBHOOK_SECRET: 'hook' })).toThrow('MP_CLIENT_ID')
})

test('T-PAY-GW-UNIT-19 the fake gateway is for local work and refused in production', () => {
  expect(createPaymentGatewayFromEnv({ PAYMENT_GATEWAY_ADAPTER: 'fake' }).provider).toBe(
    'mercado_pago',
  )
  expect(() =>
    createPaymentGatewayFromEnv({ PAYMENT_GATEWAY_ADAPTER: 'fake', NODE_ENV: 'production' }),
  ).toThrow('production')
  const configured = createPaymentGatewayFromEnv({
    MP_CLIENT_ID: 'id',
    MP_CLIENT_SECRET: 'secret',
    MP_WEBHOOK_SECRET: 'hook',
  })
  expect(
    configured.authorizationUrl({ state: 's', codeChallenge: 'c', redirectUri: 'r' }),
  ).toStartWith('https://auth.mercadopago.com/authorization?')
})
