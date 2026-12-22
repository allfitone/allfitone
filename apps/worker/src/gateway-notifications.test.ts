import { expect, test } from 'bun:test'
import {
  PaymentGatewayError,
  createFakeGateway,
  createMemoryVault,
  type Charge,
  type FakeGateway,
  type PaymentGateway,
} from '@allfitone/payment-gateway'
import type { Queue } from '@allfitone/queue'

import {
  GATEWAY_NOTIFICATION_TOPIC,
  createGatewayNotificationProcessor,
  type GatewayNotice,
  type GatewayNotificationProcessingDatabase,
} from './gateway-notifications.js'

const NOTIFICATION = '019c9500-0000-7000-8000-000000000601'
const GYM = '019c9500-0000-7000-8000-000000000101'
const CONNECTION = '019c9500-0000-7000-8000-000000000301'
const SUBSCRIPTION = '019c9500-0000-7000-8000-000000000901'

interface Trace {
  acknowledged: string[]
  rejected: Array<[string, string, boolean]>
  activated: Array<[string, Date]>
  suspended: Array<[string, string]>
  reactivated: string[]
  charges: Array<[string, Charge]>
  settled: Array<[string, string, string | null]>
}

const trace = (): Trace => ({
  acknowledged: [],
  rejected: [],
  activated: [],
  suspended: [],
  reactivated: [],
  charges: [],
  settled: [],
})

function queue(seen: Trace, payload: unknown = { gateway_notification_id: NOTIFICATION }): Queue {
  return {
    claim: async (topic) =>
      topic === GATEWAY_NOTIFICATION_TOPIC ? [{ id: 'event-1', topic, payload, attempt: 1 }] : [],
    ack: async (id) => {
      seen.acknowledged.push(id)
    },
    nack: async (id, code, retryable) => {
      seen.rejected.push([id, code, retryable])
    },
  }
}

function database(
  seen: Trace,
  notice: GatewayNotice | 'skipped',
  agreements: Record<string, string> = {},
): GatewayNotificationProcessingDatabase {
  return {
    read: async () => (notice === 'skipped' ? { state: 'skipped' } : { state: 'ready', notice }),
    resolveAgreement: async (organizationId, ref) =>
      organizationId === GYM ? (agreements[ref] ?? null) : null,
    activate: async (subscriptionId, periodEnd) => {
      seen.activated.push([subscriptionId, periodEnd])
      return true
    },
    suspend: async (subscriptionId, cause) => {
      seen.suspended.push([subscriptionId, cause])
      return true
    },
    reactivate: async (subscriptionId) => {
      seen.reactivated.push(subscriptionId)
      return true
    },
    recordCharge: async (subscriptionId, charge) => {
      seen.charges.push([subscriptionId, charge])
      return true
    },
    settle: async (id, outcome, code) => {
      seen.settled.push([id, outcome, code])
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

function notice(sealed: string, topic: GatewayNotice['topic'], resourceRef: string): GatewayNotice {
  return {
    id: NOTIFICATION,
    organizationId: GYM,
    connectionId: CONNECTION,
    provider: 'mercado_pago',
    topic,
    resourceRef,
    sealedTokens: sealed,
  }
}

function run(
  seen: Trace,
  options: {
    gateway: PaymentGateway
    database: GatewayNotificationProcessingDatabase
    vault: ReturnType<typeof createMemoryVault>
    payload?: unknown
    enabled?: boolean
  },
) {
  return createGatewayNotificationProcessor({
    queue: queue(seen, options.payload),
    database: options.database,
    gateway: options.gateway,
    vault: options.vault,
    ...(options.enabled === undefined ? {} : { enabled: options.enabled }),
  })()
}

function cancelled(gateway: FakeGateway, ref: string) {
  return gateway.cancelAgreement('token-uno', ref)
}

test('an authorized agreement activates her subscription until its next charge', async () => {
  const seen = trace()
  const { vault, sealed, gateway, agreementRef } = await setup()
  gateway.simulate.pay(agreementRef, 'succeeded')
  const db = database(seen, notice(sealed, 'subscription_preapproval', agreementRef), {
    [agreementRef]: SUBSCRIPTION,
  })

  const result = await run(seen, { gateway, vault, database: db })

  expect(result).toEqual({ claimed: 1, delivered: 1, deadOrDelayed: 0, skipped: 0 })
  expect(seen.activated).toHaveLength(1)
  expect(seen.activated[0]?.[0]).toBe(SUBSCRIPTION)
  expect(seen.settled).toEqual([[NOTIFICATION, 'processed', null]])
  expect(seen.acknowledged).toEqual(['event-1'])
})

test('an agreement still pending changes nothing and is settled', async () => {
  const seen = trace()
  const { vault, sealed, gateway, agreementRef } = await setup()
  const db = database(seen, notice(sealed, 'subscription_preapproval', agreementRef), {
    [agreementRef]: SUBSCRIPTION,
  })

  await run(seen, { gateway, vault, database: db })

  expect(seen.activated).toHaveLength(0)
  expect(seen.suspended).toHaveLength(0)
  expect(seen.settled).toEqual([[NOTIFICATION, 'processed', null]])
})

test('an agreement cancelled in Mercado Pago suspends, and ends nothing', async () => {
  const seen = trace()
  const { vault, sealed, gateway, agreementRef } = await setup()
  await cancelled(gateway, agreementRef)
  const db = database(seen, notice(sealed, 'subscription_preapproval', agreementRef), {
    [agreementRef]: SUBSCRIPTION,
  })

  await run(seen, { gateway, vault, database: db })

  expect(seen.suspended).toEqual([[SUBSCRIPTION, 'gateway_cancelled']])
  expect(seen.settled).toEqual([[NOTIFICATION, 'processed', null]])
})

test('an approved charge is written down and lifts a suspension for a failed one', async () => {
  const seen = trace()
  const { vault, sealed, gateway, agreementRef } = await setup()
  const charge = gateway.simulate.pay(agreementRef, 'succeeded')
  const db = database(seen, notice(sealed, 'subscription_authorized_payment', charge.ref), {
    [agreementRef]: SUBSCRIPTION,
  })

  await run(seen, { gateway, vault, database: db })

  expect(seen.charges).toEqual([[SUBSCRIPTION, charge]])
  expect(seen.reactivated).toEqual([SUBSCRIPTION])
  expect(seen.suspended).toHaveLength(0)
  expect(seen.settled).toEqual([[NOTIFICATION, 'processed', null]])
})

test('a charge that exhausted its retries is written down and suspends her', async () => {
  const seen = trace()
  const { vault, sealed, gateway, agreementRef } = await setup()
  const charge = gateway.simulate.pay(agreementRef, 'failed')
  const db = database(seen, notice(sealed, 'subscription_authorized_payment', charge.ref), {
    [agreementRef]: SUBSCRIPTION,
  })

  await run(seen, { gateway, vault, database: db })

  expect(seen.charges).toEqual([[SUBSCRIPTION, charge]])
  expect(seen.suspended).toEqual([[SUBSCRIPTION, 'charge_failed']])
  expect(seen.reactivated).toHaveLength(0)
})

test('a charge Mercado Pago is still retrying leaves her active and writes nothing', async () => {
  const seen = trace()
  const { vault, sealed, gateway, agreementRef } = await setup()
  const charge = gateway.simulate.pay(agreementRef, 'retrying')
  const db = database(seen, notice(sealed, 'subscription_authorized_payment', charge.ref), {
    [agreementRef]: SUBSCRIPTION,
  })

  await run(seen, { gateway, vault, database: db })

  expect(seen.charges).toHaveLength(0)
  expect(seen.suspended).toHaveLength(0)
  expect(seen.settled).toEqual([[NOTIFICATION, 'processed', null]])
})

test('an agreement no subscription of that gym carries is settled unconfirmed', async () => {
  const seen = trace()
  const { vault, sealed, gateway, agreementRef } = await setup()
  gateway.simulate.pay(agreementRef, 'succeeded')
  const db = database(seen, notice(sealed, 'subscription_preapproval', agreementRef))

  await run(seen, { gateway, vault, database: db })

  expect(seen.activated).toHaveLength(0)
  expect(seen.settled).toEqual([[NOTIFICATION, 'unconfirmed', 'unknown_agreement']])
  expect(seen.acknowledged).toEqual(['event-1'])
})

test('a resource the gym token does not confirm changes nothing', async () => {
  const seen = trace()
  const { vault, sealed, gateway } = await setup()
  const db = database(seen, notice(sealed, 'subscription_preapproval', 'preapproval-forged'))

  await run(seen, { gateway, vault, database: db })

  expect(seen.activated).toHaveLength(0)
  expect(seen.settled).toEqual([[NOTIFICATION, 'unconfirmed', 'gateway_rejected']])
  expect(seen.acknowledged).toEqual(['event-1'])
})

test('a gateway that cannot be reached is retried and nothing is settled', async () => {
  const seen = trace()
  const { vault, sealed, gateway, agreementRef } = await setup()
  const down: PaymentGateway = {
    ...gateway,
    readAgreement: async () => {
      throw new PaymentGatewayError('unavailable')
    },
  }
  const db = database(seen, notice(sealed, 'subscription_preapproval', agreementRef), {
    [agreementRef]: SUBSCRIPTION,
  })

  const result = await run(seen, { gateway: down, vault, database: db })

  expect(result.deadOrDelayed).toBe(1)
  expect(seen.settled).toHaveLength(0)
  expect(seen.rejected).toEqual([['event-1', 'gateway_unavailable', true]])
})

test('a topic not handled yet is settled unconfirmed, without asking the gateway', async () => {
  const seen = trace()
  const { vault, sealed, gateway } = await setup()
  const db = database(seen, notice(sealed, 'payment', 'pay-1'))

  await run(seen, { gateway, vault, database: db })

  expect(seen.settled).toEqual([[NOTIFICATION, 'unconfirmed', 'topic_not_handled']])
})

test('a notification the database will not hand over is acknowledged', async () => {
  const seen = trace()
  const { vault, gateway } = await setup()

  const result = await run(seen, { gateway, vault, database: database(seen, 'skipped') })

  expect(result.skipped).toBe(1)
  expect(seen.settled).toHaveLength(0)
  expect(seen.acknowledged).toEqual(['event-1'])
})

test('a malformed event is not retried', async () => {
  const seen = trace()
  const { vault, sealed, gateway } = await setup()

  await run(seen, {
    gateway,
    vault,
    payload: { gateway_notification_id: 7 },
    database: database(seen, notice(sealed, 'payment', 'pay-1')),
  })

  expect(seen.rejected).toEqual([['event-1', 'invalid_delivery_projection', false]])
})

test('while the gateway is not configured nothing is claimed, so nothing is lost', async () => {
  const seen = trace()
  const { vault, sealed, gateway } = await setup()

  const result = await run(seen, {
    gateway,
    vault,
    enabled: false,
    database: database(seen, notice(sealed, 'payment', 'pay-1')),
  })

  expect(result).toEqual({ claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 })
  expect(seen.acknowledged).toHaveLength(0)
})
