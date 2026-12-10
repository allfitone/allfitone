import { expect, test } from 'bun:test'

import { PaymentGatewayError } from '../port.js'
import { createFakeGateway, createMemoryVault } from './fake.js'

const request = {
  subscriptionId: '019c9000-0000-7000-8000-000000000901',
  reason: 'Gimnasio Uno · Mensual',
  payerEmail: 'carla@example.test',
  amountMinor: 12000000,
  currencyCode: 'COP' as const,
  billingPeriod: 'month' as const,
  returnUrl: 'https://space.example.test/es/subscriptions/x/return',
}

test('T-PAY-GW-UNIT-05 an agreement starts pending with a page to pay on', async () => {
  const gateway = createFakeGateway()
  const tokens = await gateway.exchangeCode('code', 'verifier', 'https://studio.example.test/cb')
  const agreement = await gateway.createAgreement(tokens.accessToken, request)
  expect(agreement.status).toBe('pending')
  expect(agreement.subscriptionId).toBe(request.subscriptionId)
  expect(agreement.checkoutUrl).toStartWith('https://')
})

test("T-PAY-GW-UNIT-06 another gym's token cannot read or cancel the agreement", async () => {
  const gateway = createFakeGateway()
  const mine = await gateway.exchangeCode('code-1', 'verifier', 'https://cb')
  const other = await gateway.exchangeCode('code-2', 'verifier', 'https://cb')
  const agreement = await gateway.createAgreement(mine.accessToken, request)
  await expect(gateway.readAgreement(other.accessToken, agreement.ref)).rejects.toMatchObject({
    failure: 'invalid',
  })
  await expect(gateway.cancelAgreement(other.accessToken, agreement.ref)).rejects.toBeInstanceOf(
    PaymentGatewayError,
  )
})

test('T-PAY-GW-UNIT-07 paying the simulated checkout authorizes it and records a charge', async () => {
  const gateway = createFakeGateway()
  const tokens = await gateway.exchangeCode('code', 'verifier', 'https://cb')
  const agreement = await gateway.createAgreement(tokens.accessToken, request)
  const charge = gateway.simulate.pay(agreement.ref, 'succeeded')
  expect((await gateway.readAgreement(tokens.accessToken, agreement.ref)).status).toBe('authorized')
  expect((await gateway.readCharge(tokens.accessToken, charge.ref)).result).toBe('succeeded')
})

test('T-PAY-GW-UNIT-08 a cancelled agreement stays cancelled', async () => {
  const gateway = createFakeGateway()
  const tokens = await gateway.exchangeCode('code', 'verifier', 'https://cb')
  const agreement = await gateway.createAgreement(tokens.accessToken, request)
  expect((await gateway.cancelAgreement(tokens.accessToken, agreement.ref)).status).toBe(
    'cancelled',
  )
  expect(() => gateway.simulate.pay(agreement.ref, 'succeeded')).toThrow()
})

test('T-PAY-GW-UNIT-09 the memory vault opens what it sealed, never for another connection', () => {
  const vault = createMemoryVault()
  const tokens = {
    accessToken: 'a',
    refreshToken: 'r',
    expiresAt: new Date('2027-06-01T00:00:00Z'),
    accountRef: '42',
  }
  const context = { connectionId: 'connection-1', organizationId: 'gym-1' }
  const sealed = vault.seal(tokens, context)
  expect(vault.open(sealed, context)).toEqual(tokens)
  expect(() => vault.open(sealed, { ...context, connectionId: 'connection-2' })).toThrow(
    PaymentGatewayError,
  )
})
