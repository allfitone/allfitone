import { expect, test } from 'bun:test'
import {
  PaymentGatewayError,
  createMemoryVault,
  type Agreement,
  type AgreementRequest,
  type CredentialVault,
  type PaymentGateway,
} from '@allfitone/payment-gateway'
import type { Queue } from '@allfitone/queue'

import {
  CHECKOUT_PREPARATION_TOPIC,
  createCheckoutPreparationProcessor,
  type CheckoutPreparationDatabase,
  type CheckoutRequest,
} from './checkout-preparation.js'

const SUBSCRIPTION = '019c9100-0000-7000-8000-000000000901'
const CONNECTION = '019c9100-0000-7000-8000-000000000301'
const GYM = '019c9100-0000-7000-8000-000000000101'
const RETURN_BASE = 'https://space.example.test/es/subscriptions'

interface Trace {
  acknowledged: string[]
  rejected: Array<[string, string, boolean]>
  created: Array<[string, AgreementRequest]>
  recorded: Array<[string, string, string]>
}

const trace = (): Trace => ({ acknowledged: [], rejected: [], created: [], recorded: [] })

function queue(seen: Trace, payload: unknown = { subscription_id: SUBSCRIPTION }): Queue {
  return {
    claim: async (topic) =>
      topic === CHECKOUT_PREPARATION_TOPIC ? [{ id: 'event-1', topic, payload, attempt: 1 }] : [],
    ack: async (id) => {
      seen.acknowledged.push(id)
    },
    nack: async (id, code, retryable) => {
      seen.rejected.push([id, code, retryable])
    },
  }
}

function request(sealed: string, overrides: Partial<CheckoutRequest> = {}): CheckoutRequest {
  return {
    subscriptionId: SUBSCRIPTION,
    organizationId: GYM,
    connectionId: CONNECTION,
    provider: 'mercado_pago',
    sealedTokens: sealed,
    payerEmail: 'carla@example.test',
    planName: 'Mensual',
    amountMinor: 12000000,
    currencyCode: 'COP',
    billingPeriod: 'month',
    ...overrides,
  }
}

function database(
  seen: Trace,
  ready: CheckoutRequest | 'skipped',
  overrides: Partial<CheckoutPreparationDatabase> = {},
): CheckoutPreparationDatabase {
  return {
    readRequest: async () =>
      ready === 'skipped' ? { state: 'skipped' } : { state: 'ready', request: ready },
    record: async (subscriptionId, ref, url) => {
      seen.recorded.push([subscriptionId, ref, url])
      return true
    },
    ...overrides,
  }
}

function agreement(subscriptionId: string): Agreement {
  return {
    ref: 'preapproval-carla',
    subscriptionId,
    status: 'pending',
    checkoutUrl: 'https://checkout.example.test/carla',
    nextChargeAt: null,
  }
}

function gateway(
  seen: Trace,
  create?: (request: AgreementRequest) => Promise<Agreement>,
): PaymentGateway {
  const unused = async (): Promise<never> => {
    throw new Error('not part of preparing a checkout')
  }
  return {
    provider: 'mercado_pago',
    authorizationUrl: () => {
      throw new Error('not part of preparing a checkout')
    },
    exchangeCode: unused,
    refreshTokens: unused,
    createAgreement: async (accessToken, agreementRequest) => {
      seen.created.push([accessToken, agreementRequest])
      return create ? create(agreementRequest) : agreement(agreementRequest.subscriptionId)
    },
    readAgreement: unused,
    cancelAgreement: unused,
    readCharge: unused,
    verifySignature: () => false,
  }
}

async function vaultWithToken(): Promise<{ vault: CredentialVault; sealed: string }> {
  const vault = createMemoryVault()
  const sealed = vault.seal(
    {
      accessToken: 'token-uno',
      refreshToken: 'refresh-uno',
      expiresAt: new Date(Date.now() + 86_400_000),
      accountRef: 'mp_acct_uno',
    },
    { connectionId: CONNECTION, organizationId: GYM },
  )
  return { vault, sealed }
}

function processor(
  seen: Trace,
  options: {
    vault: CredentialVault
    database: CheckoutPreparationDatabase
    gateway?: PaymentGateway
    payload?: unknown
    enabled?: boolean
  },
) {
  return createCheckoutPreparationProcessor({
    queue: queue(seen, options.payload),
    database: options.database,
    gateway: options.gateway ?? gateway(seen),
    vault: options.vault,
    returnUrl: (subscriptionId) => `${RETURN_BASE}/${subscriptionId}/return`,
    ...(options.enabled === undefined ? {} : { enabled: options.enabled }),
  })
}

test('creates the agreement with the gym token and records its page', async () => {
  const seen = trace()
  const { vault, sealed } = await vaultWithToken()

  const result = await processor(seen, { vault, database: database(seen, request(sealed)) })()

  expect(result).toEqual({ claimed: 1, delivered: 1, deadOrDelayed: 0, skipped: 0 })
  expect(seen.created).toHaveLength(1)
  expect(seen.created[0]?.[0]).toBe('token-uno')
  expect(seen.recorded).toEqual([
    [SUBSCRIPTION, 'preapproval-carla', 'https://checkout.example.test/carla'],
  ])
  expect(seen.acknowledged).toEqual(['event-1'])
})

test('asks for her verified email, the price, the period and the page she returns to', async () => {
  const seen = trace()
  const { vault, sealed } = await vaultWithToken()

  await processor(seen, { vault, database: database(seen, request(sealed)) })()

  expect(seen.created[0]?.[1]).toEqual({
    subscriptionId: SUBSCRIPTION,
    reason: 'Mensual',
    payerEmail: 'carla@example.test',
    amountMinor: 12000000,
    currencyCode: 'COP',
    billingPeriod: 'month',
    returnUrl: `${RETURN_BASE}/${SUBSCRIPTION}/return`,
  })
})

test('a subscription the database will not prepare is acknowledged and nothing is created', async () => {
  const seen = trace()
  const { vault } = await vaultWithToken()

  const result = await processor(seen, { vault, database: database(seen, 'skipped') })()

  expect(result.skipped).toBe(1)
  expect(seen.created).toHaveLength(0)
  expect(seen.acknowledged).toEqual(['event-1'])
})

test('a gateway that cannot be reached is retried and nothing is recorded', async () => {
  const seen = trace()
  const { vault, sealed } = await vaultWithToken()
  const down = gateway(seen, async () => {
    throw new PaymentGatewayError('unavailable')
  })

  const result = await processor(seen, {
    vault,
    gateway: down,
    database: database(seen, request(sealed)),
  })()

  expect(result.deadOrDelayed).toBe(1)
  expect(seen.recorded).toHaveLength(0)
  expect(seen.rejected).toEqual([['event-1', 'gateway_unavailable', true]])
})

test('a gym that revoked our access is not retried', async () => {
  const seen = trace()
  const { vault, sealed } = await vaultWithToken()
  const revoked = gateway(seen, async () => {
    throw new PaymentGatewayError('revoked')
  })

  await processor(seen, { vault, gateway: revoked, database: database(seen, request(sealed)) })()

  expect(seen.rejected).toEqual([['event-1', 'gateway_revoked', false]])
})

test('an agreement the gateway refused is not retried', async () => {
  const seen = trace()
  const { vault, sealed } = await vaultWithToken()
  const refused = gateway(seen, async () => {
    throw new PaymentGatewayError('invalid')
  })

  await processor(seen, { vault, gateway: refused, database: database(seen, request(sealed)) })()

  expect(seen.rejected).toEqual([['event-1', 'gateway_rejected', false]])
})

test('an agreement with no page to pay on is retried, not recorded', async () => {
  const seen = trace()
  const { vault, sealed } = await vaultWithToken()
  const pageless = gateway(seen, async (agreementRequest) => ({
    ...agreement(agreementRequest.subscriptionId),
    checkoutUrl: null,
  }))

  await processor(seen, { vault, gateway: pageless, database: database(seen, request(sealed)) })()

  expect(seen.recorded).toHaveLength(0)
  expect(seen.rejected).toEqual([['event-1', 'gateway_incomplete', true]])
})

test('a currency the gateway cannot charge is refused before asking it', async () => {
  const seen = trace()
  const { vault, sealed } = await vaultWithToken()

  await processor(seen, {
    vault,
    database: database(seen, request(sealed, { currencyCode: 'USD' })),
  })()

  expect(seen.created).toHaveLength(0)
  expect(seen.rejected).toEqual([['event-1', 'unsupported_currency', false]])
})

test('a malformed notice is not retried', async () => {
  const seen = trace()
  const { vault, sealed } = await vaultWithToken()

  await processor(seen, {
    vault,
    payload: { subscription_id: 42 },
    database: database(seen, request(sealed)),
  })()

  expect(seen.created).toHaveLength(0)
  expect(seen.rejected).toEqual([['event-1', 'invalid_delivery_projection', false]])
})

test('a second agreement the database refuses is not retried', async () => {
  const seen = trace()
  const { vault, sealed } = await vaultWithToken()
  const conflicting = database(seen, request(sealed), {
    record: async () => {
      throw Object.assign(new Error('conflict'), { code: 'P0004' })
    },
  })

  await processor(seen, { vault, database: conflicting })()

  expect(seen.rejected).toEqual([['event-1', 'checkout_conflict', false]])
})

test('while the gateway is not configured nothing is claimed, so nothing is lost', async () => {
  const seen = trace()
  const { vault, sealed } = await vaultWithToken()

  const result = await processor(seen, {
    vault,
    enabled: false,
    database: database(seen, request(sealed)),
  })()

  expect(result).toEqual({ claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 })
  expect(seen.acknowledged).toHaveLength(0)
  expect(seen.rejected).toHaveLength(0)
})

test('tokens that do not open with this key are refused, never retried', async () => {
  const seen = trace()
  const { sealed } = await vaultWithToken()
  const { vault: other } = await vaultWithToken()

  await processor(seen, { vault: other, database: database(seen, request(sealed)) })()

  expect(seen.created).toHaveLength(0)
  expect(seen.rejected).toEqual([['event-1', 'gateway_rejected', false]])
})
