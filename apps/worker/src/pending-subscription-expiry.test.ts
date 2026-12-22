import { expect, test } from 'bun:test'
import {
  PaymentGatewayError,
  createFakeGateway,
  createMemoryVault,
  type PaymentGateway,
} from '@allfitone/payment-gateway'

import {
  createPendingSubscriptionExpiryProcessor,
  type ExpirablePendingSubscription,
  type PendingSubscriptionExpiryDatabase,
} from './pending-subscription-expiry.js'

const GYM = '019c9600-0000-7000-8000-000000000101'
const CONNECTION = '019c9600-0000-7000-8000-000000000301'
const SUBSCRIPTION = '019c9600-0000-7000-8000-000000000901'

interface Trace {
  expired: string[]
  activated: Array<[string, Date]>
  cancelled: string[]
}

const trace = (): Trace => ({ expired: [], activated: [], cancelled: [] })

function database(
  seen: Trace,
  rows: ExpirablePendingSubscription[],
): PendingSubscriptionExpiryDatabase {
  return {
    list: async () => rows,
    expire: async (subscriptionId) => {
      seen.expired.push(subscriptionId)
      return true
    },
    activate: async (subscriptionId, periodEnd) => {
      seen.activated.push([subscriptionId, periodEnd])
      return true
    },
  }
}

async function setup() {
  const vault = createMemoryVault()
  const sealed = vault.seal(
    {
      accessToken: 'token-uno',
      refreshToken: 'refresh-uno',
      expiresAt: new Date(Date.now() + 86_400_000),
      accountRef: 'mp-account-uno',
    },
    { connectionId: CONNECTION, organizationId: GYM },
  )
  const gateway = createFakeGateway()
  const agreement = await gateway.createAgreement('token-uno', {
    subscriptionId: SUBSCRIPTION,
    reason: 'Mensual',
    payerEmail: 'carla@example.test',
    amountMinor: 12000000,
    currencyCode: 'COP',
    billingPeriod: 'month',
    returnUrl: 'https://space.example.test/return',
  })
  return { vault, sealed, gateway, agreementRef: agreement.ref }
}

function row(agreementRef: string | null, sealed: string | null): ExpirablePendingSubscription {
  return {
    subscriptionId: SUBSCRIPTION,
    organizationId: GYM,
    agreementRef,
    connectionId: sealed ? CONNECTION : null,
    sealedTokens: sealed,
  }
}

function watching(seen: Trace, gateway: PaymentGateway): PaymentGateway {
  return {
    ...gateway,
    cancelAgreement: async (accessToken, ref) => {
      seen.cancelled.push(ref)
      return gateway.cancelAgreement(accessToken, ref)
    },
  }
}

test('cancels the agreement in Mercado Pago and only then expires the subscription', async () => {
  const seen = trace()
  const { vault, sealed, gateway, agreementRef } = await setup()

  const result = await createPendingSubscriptionExpiryProcessor({
    database: database(seen, [row(agreementRef, sealed)]),
    gateway: watching(seen, gateway),
    vault,
  })()

  expect(seen.cancelled).toEqual([agreementRef])
  expect(seen.expired).toEqual([SUBSCRIPTION])
  expect(result).toEqual({ claimed: 1, deadOrDelayed: 0, expired: 1 })
})

test('a subscription whose agreement was never created expires with nothing to cancel', async () => {
  const seen = trace()
  const { vault, gateway } = await setup()

  await createPendingSubscriptionExpiryProcessor({
    database: database(seen, [row(null, null)]),
    gateway: watching(seen, gateway),
    vault,
  })()

  expect(seen.cancelled).toHaveLength(0)
  expect(seen.expired).toEqual([SUBSCRIPTION])
})

test('an agreement she authorized in the meantime activates instead, and is not cancelled', async () => {
  const seen = trace()
  const { vault, sealed, gateway, agreementRef } = await setup()
  gateway.simulate.pay(agreementRef, 'succeeded')

  await createPendingSubscriptionExpiryProcessor({
    database: database(seen, [row(agreementRef, sealed)]),
    gateway: watching(seen, gateway),
    vault,
  })()

  expect(seen.cancelled).toHaveLength(0)
  expect(seen.expired).toHaveLength(0)
  expect(seen.activated.map(([id]) => id)).toEqual([SUBSCRIPTION])
})

test('a cancellation Mercado Pago does not confirm leaves it pending, to try again', async () => {
  const seen = trace()
  const { vault, sealed, gateway, agreementRef } = await setup()
  const down: PaymentGateway = {
    ...gateway,
    cancelAgreement: async () => {
      throw new PaymentGatewayError('unavailable')
    },
  }

  const result = await createPendingSubscriptionExpiryProcessor({
    database: database(seen, [row(agreementRef, sealed)]),
    gateway: down,
    vault,
  })()

  expect(seen.expired).toHaveLength(0)
  expect(result).toEqual({ claimed: 1, deadOrDelayed: 1, expired: 0 })
})

test('a gym that disconnected cannot be asked, so its subscription stays pending', async () => {
  const seen = trace()
  const { vault, gateway, agreementRef } = await setup()

  const result = await createPendingSubscriptionExpiryProcessor({
    database: database(seen, [row(agreementRef, null)]),
    gateway: watching(seen, gateway),
    vault,
  })()

  expect(seen.cancelled).toHaveLength(0)
  expect(seen.expired).toHaveLength(0)
  expect(result.deadOrDelayed).toBe(1)
})

test('tokens that do not open with this key expire nothing', async () => {
  const seen = trace()
  const { gateway, agreementRef, sealed } = await setup()
  const empty = createMemoryVault()

  const result = await createPendingSubscriptionExpiryProcessor({
    database: database(seen, [row(agreementRef, sealed)]),
    gateway: watching(seen, gateway),
    vault: empty,
  })()

  expect(seen.expired).toHaveLength(0)
  expect(result.deadOrDelayed).toBe(1)
})

test('while the gateway is not configured nothing is read or expired', async () => {
  const seen = trace()
  const { vault, sealed, gateway, agreementRef } = await setup()

  const result = await createPendingSubscriptionExpiryProcessor({
    database: database(seen, [row(agreementRef, sealed)]),
    gateway,
    vault,
    enabled: false,
  })()

  expect(result).toEqual({ claimed: 0, deadOrDelayed: 0, expired: 0 })
  expect(seen.expired).toHaveLength(0)
})
