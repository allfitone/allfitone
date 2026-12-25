import { describe, expect, test } from 'bun:test'

import {
  PaymentGatewayError,
  createMemoryVault,
  type Agreement,
  type AgreementStatus,
  type PaymentGateway,
} from '@allfitone/payment-gateway'

import {
  createSubscriptionReconciliationProcessor,
  type ReconcilableSubscription,
  type SubscriptionReconciliationDatabase,
} from './subscription-reconciliation.js'

const NEXT_CHARGE = new Date('2027-01-09T00:00:00Z')

function subscription(overrides: Partial<ReconcilableSubscription> = {}): ReconcilableSubscription {
  return {
    subscriptionId: '019c9800-0000-7000-8000-000000000901',
    organizationId: '019c9800-0000-7000-8000-000000000101',
    status: 'active',
    agreementRef: 'preapproval-carla',
    connectionId: CONNECTION,
    sealedTokens: SEALED,
    ...overrides,
  }
}

function databaseWith(due: ReconcilableSubscription[]) {
  const calls: string[] = []
  const database: SubscriptionReconciliationDatabase = {
    list: async () => due,
    activate: async (id, periodEnd) => {
      calls.push(`activate ${id} ${periodEnd.toISOString().slice(0, 10)}`)
      return true
    },
    suspend: async (id, cause) => {
      calls.push(`suspend ${id} ${cause}`)
      return true
    },
    mark: async (id) => {
      calls.push(`mark ${id}`)
      return true
    },
  }
  return { database, calls }
}

function gatewayAnswering(
  answer: AgreementStatus | PaymentGatewayError,
  nextChargeAt: Date | null = NEXT_CHARGE,
) {
  const read: string[] = []
  const gateway = {
    provider: 'mercado_pago',
    readAgreement: async (token: string, ref: string): Promise<Agreement> => {
      read.push(`${token} ${ref}`)
      if (answer instanceof PaymentGatewayError) throw answer
      return { ref, subscriptionId: null, status: answer, checkoutUrl: null, nextChargeAt }
    },
  } as unknown as PaymentGateway
  return { gateway, read }
}

const CONNECTION = '019c9800-0000-7000-8000-000000000301'
const GYM = '019c9800-0000-7000-8000-000000000101'
const vault = createMemoryVault()
const SEALED = vault.seal(
  {
    accessToken: 'token-uno',
    refreshToken: 'refresh-uno',
    expiresAt: new Date('2027-06-01T00:00:00Z'),
    accountRef: 'mp-account-uno',
  },
  { connectionId: CONNECTION, organizationId: GYM },
)

const ID = '019c9800-0000-7000-8000-000000000901'

describe('reconciling the live agreements once a day', () => {
  test('a pending one Mercado Pago authorized is activated, though the webhook was lost', async () => {
    const { database, calls } = databaseWith([subscription({ status: 'pending' })])
    const { gateway, read } = gatewayAnswering('authorized')
    const result = await createSubscriptionReconciliationProcessor({ database, gateway, vault })()

    expect(read).toEqual(['token-uno preapproval-carla'])
    expect(calls).toEqual([`activate ${ID} 2027-01-09`, `mark ${ID}`])
    expect(result).toEqual({ claimed: 1, deadOrDelayed: 0, reconciled: 1 })
  })

  test('an active one still authorized moves its period end forward and nothing else', async () => {
    const { database, calls } = databaseWith([subscription()])
    const { gateway } = gatewayAnswering('authorized')
    await createSubscriptionReconciliationProcessor({ database, gateway, vault })()
    expect(calls).toEqual([`activate ${ID} 2027-01-09`, `mark ${ID}`])
  })

  test('a suspended one is never lifted by an authorized agreement: only a payment lifts it', async () => {
    const { database, calls } = databaseWith([subscription({ status: 'suspended' })])
    const { gateway } = gatewayAnswering('authorized')
    await createSubscriptionReconciliationProcessor({ database, gateway, vault })()
    expect(calls).toEqual([`mark ${ID}`])
  })

  test('an agreement cancelled in Mercado Pago suspends a paying one, and ends nothing', async () => {
    const { database, calls } = databaseWith([subscription()])
    const { gateway } = gatewayAnswering('cancelled')
    await createSubscriptionReconciliationProcessor({ database, gateway, vault })()
    expect(calls).toEqual([`suspend ${ID} gateway_cancelled`, `mark ${ID}`])
  })

  test('a cancelled agreement on a pending one is left to the expiry job', async () => {
    const { database, calls } = databaseWith([subscription({ status: 'pending' })])
    const { gateway } = gatewayAnswering('cancelled')
    await createSubscriptionReconciliationProcessor({ database, gateway, vault })()
    expect(calls).toEqual([`mark ${ID}`])
  })

  test('a pending or paused agreement changes nothing', async () => {
    for (const status of ['pending', 'paused'] as const) {
      const { database, calls } = databaseWith([subscription()])
      const { gateway } = gatewayAnswering(status)
      await createSubscriptionReconciliationProcessor({ database, gateway, vault })()
      expect(calls).toEqual([`mark ${ID}`])
    }
  })

  test('an authorized agreement with no next charge is read again tomorrow, not guessed', async () => {
    const { database, calls } = databaseWith([subscription({ status: 'pending' })])
    const { gateway } = gatewayAnswering('authorized', null)
    const result = await createSubscriptionReconciliationProcessor({ database, gateway, vault })()
    expect(calls).toEqual([])
    expect(result).toEqual({ claimed: 1, deadOrDelayed: 1, reconciled: 0 })
  })

  test('an unreachable gateway leaves it unmarked, so the next run asks again', async () => {
    const { database, calls } = databaseWith([subscription()])
    const { gateway } = gatewayAnswering(new PaymentGatewayError('unavailable'))
    const result = await createSubscriptionReconciliationProcessor({ database, gateway, vault })()
    expect(calls).toEqual([])
    expect(result).toEqual({ claimed: 1, deadOrDelayed: 1, reconciled: 0 })
  })

  test('a refused or revoked answer is marked, so it is not asked again every minute', async () => {
    for (const failure of ['invalid', 'revoked'] as const) {
      const { database, calls } = databaseWith([subscription()])
      const { gateway } = gatewayAnswering(new PaymentGatewayError(failure))
      const result = await createSubscriptionReconciliationProcessor({ database, gateway, vault })()
      expect(calls).toEqual([`mark ${ID}`])
      expect(result).toEqual({ claimed: 1, deadOrDelayed: 0, reconciled: 1 })
    }
  })

  test('a state the change no longer applies to is marked and left alone', async () => {
    const { database, calls } = databaseWith([subscription()])
    database.suspend = async () => {
      throw Object.assign(new Error('not active'), { code: 'P0004' })
    }
    const { gateway } = gatewayAnswering('cancelled')
    const result = await createSubscriptionReconciliationProcessor({ database, gateway, vault })()
    expect(calls).toEqual([`mark ${ID}`])
    expect(result.reconciled).toBe(1)
  })

  test('one failure does not stop the rest of the batch', async () => {
    const other = '019c9800-0000-7000-8000-000000000902'
    const { database, calls } = databaseWith([
      subscription(),
      subscription({ subscriptionId: other, agreementRef: 'preapproval-dora' }),
    ])
    let first = true
    const gateway = {
      provider: 'mercado_pago',
      readAgreement: async (_token: string, ref: string): Promise<Agreement> => {
        if (first) {
          first = false
          throw new Error('socket closed')
        }
        return {
          ref,
          subscriptionId: null,
          status: 'pending',
          checkoutUrl: null,
          nextChargeAt: null,
        }
      },
    } as unknown as PaymentGateway
    const result = await createSubscriptionReconciliationProcessor({ database, gateway, vault })()
    expect(calls).toEqual([`mark ${other}`])
    expect(result).toEqual({ claimed: 2, deadOrDelayed: 1, reconciled: 1 })
  })

  test('turned off, it reads nothing at all', async () => {
    const { database } = databaseWith([subscription()])
    let listed = false
    database.list = async () => {
      listed = true
      return []
    }
    const { gateway, read } = gatewayAnswering('authorized')
    const result = await createSubscriptionReconciliationProcessor({
      database,
      gateway,
      vault,
      enabled: false,
    })()
    expect(listed).toBeFalse()
    expect(read).toEqual([])
    expect(result).toEqual({ claimed: 0, deadOrDelayed: 0, reconciled: 0 })
  })
})
