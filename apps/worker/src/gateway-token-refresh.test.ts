import { describe, expect, test } from 'bun:test'

import {
  PaymentGatewayError,
  createMemoryVault,
  type GatewayTokens,
  type PaymentGateway,
} from '@allfitone/payment-gateway'

import {
  createGatewayTokenRefreshProcessor,
  type GatewayTokenRefreshDatabase,
  type RefreshableCredential,
} from './gateway-token-refresh.js'

const CONNECTION = '019c9800-0000-7000-8000-000000000301'
const GYM = '019c9800-0000-7000-8000-000000000101'
const NEW_EXPIRY = new Date('2027-06-07T00:00:00Z')

const current: GatewayTokens = {
  accessToken: 'token-old',
  refreshToken: 'refresh-old',
  expiresAt: new Date('2026-12-20T00:00:00Z'),
  accountRef: 'mp-account-uno',
}

const renewed: GatewayTokens = {
  accessToken: 'token-new',
  refreshToken: 'refresh-new',
  expiresAt: NEW_EXPIRY,
  accountRef: 'mp-account-uno',
}

const vault = createMemoryVault()

function credential(overrides: Partial<RefreshableCredential> = {}): RefreshableCredential {
  const connectionId = overrides.connectionId ?? CONNECTION
  const organizationId = overrides.organizationId ?? GYM
  return {
    connectionId,
    organizationId,
    sealedTokens: vault.seal(current, { connectionId, organizationId }),
    ...overrides,
  }
}

function databaseWith(due: RefreshableCredential[]) {
  const calls: string[] = []
  const recorded: Array<{ connectionId: string; sealedTokens: string }> = []
  const database: GatewayTokenRefreshDatabase = {
    list: async () => due,
    record: async (connectionId, sealedTokens, expiresAt) => {
      calls.push(`record ${connectionId} ${expiresAt.toISOString()}`)
      recorded.push({ connectionId, sealedTokens })
      return true
    },
    revoke: async (connectionId) => {
      calls.push(`revoke ${connectionId}`)
      return true
    },
  }
  return { database, calls, recorded }
}

function gatewayAnswering(answer: GatewayTokens | Error) {
  const asked: string[] = []
  const gateway = {
    provider: 'mercado_pago',
    refreshTokens: async (refreshToken: string): Promise<GatewayTokens> => {
      asked.push(refreshToken)
      if (answer instanceof Error) throw answer
      return answer
    },
  } as unknown as PaymentGateway
  return { gateway, asked }
}

describe('renewing the gateway tokens before they expire', () => {
  test('renews with the stored refresh token and records the new tokens sealed, with their expiry', async () => {
    const { database, calls, recorded } = databaseWith([credential()])
    const { gateway, asked } = gatewayAnswering(renewed)
    const result = await createGatewayTokenRefreshProcessor({ database, gateway, vault })()

    expect(asked).toEqual(['refresh-old'])
    expect(calls).toEqual([`record ${CONNECTION} ${NEW_EXPIRY.toISOString()}`])
    const sealed = recorded[0]?.sealedTokens ?? ''
    expect(sealed).not.toContain('token-new')
    expect(sealed).not.toContain('refresh-new')
    expect(vault.open(sealed, { connectionId: CONNECTION, organizationId: GYM })).toEqual(renewed)
    expect(result).toEqual({ claimed: 1, deadOrDelayed: 0, refreshed: 1, revoked: 0 })
  })

  test('tokens that do not open are left due: never renewed and never revoked', async () => {
    const { database, calls } = databaseWith([credential()])
    const { gateway, asked } = gatewayAnswering(renewed)
    const result = await createGatewayTokenRefreshProcessor({
      database,
      gateway,
      vault: createMemoryVault(),
    })()
    expect(asked).toEqual([])
    expect(calls).toEqual([])
    expect(result).toEqual({ claimed: 1, deadOrDelayed: 1, refreshed: 0, revoked: 0 })
  })

  test('a renewal that cannot be written leaves it due for the next run', async () => {
    const { database } = databaseWith([credential()])
    database.record = async () => {
      throw new Error('database down')
    }
    const { gateway } = gatewayAnswering(renewed)
    const result = await createGatewayTokenRefreshProcessor({ database, gateway, vault })()
    expect(result).toEqual({ claimed: 1, deadOrDelayed: 1, refreshed: 0, revoked: 0 })
  })

  test('an unreachable gateway leaves it due, so the next run tries again', async () => {
    const { database, calls } = databaseWith([credential()])
    const { gateway } = gatewayAnswering(new PaymentGatewayError('unavailable'))
    const result = await createGatewayTokenRefreshProcessor({ database, gateway, vault })()
    expect(calls).toEqual([])
    expect(result).toEqual({ claimed: 1, deadOrDelayed: 1, refreshed: 0, revoked: 0 })
  })

  test('a renewal Mercado Pago refuses revokes the connection and records no tokens', async () => {
    for (const failure of ['revoked', 'invalid'] as const) {
      const { database, calls, recorded } = databaseWith([credential()])
      const { gateway } = gatewayAnswering(new PaymentGatewayError(failure))
      const result = await createGatewayTokenRefreshProcessor({ database, gateway, vault })()
      expect(recorded).toEqual([])
      expect(calls).toEqual([`revoke ${CONNECTION}`])
      expect(result).toEqual({ claimed: 1, deadOrDelayed: 0, refreshed: 0, revoked: 1 })
    }
  })

  test('a revocation that cannot be written leaves it due for the next run', async () => {
    const { database } = databaseWith([credential()])
    database.revoke = async () => {
      throw new Error('database down')
    }
    const { gateway } = gatewayAnswering(new PaymentGatewayError('revoked'))
    const result = await createGatewayTokenRefreshProcessor({ database, gateway, vault })()
    expect(result).toEqual({ claimed: 1, deadOrDelayed: 1, refreshed: 0, revoked: 0 })
  })

  test('one failure does not stop the rest of the batch', async () => {
    const other = '019c9800-0000-7000-8000-000000000303'
    const { database, calls, recorded } = databaseWith([
      credential(),
      credential({ connectionId: other }),
    ])
    let first = true
    const gateway = {
      provider: 'mercado_pago',
      refreshTokens: async (): Promise<GatewayTokens> => {
        if (first) {
          first = false
          throw new Error('socket closed')
        }
        return renewed
      },
    } as unknown as PaymentGateway
    const result = await createGatewayTokenRefreshProcessor({ database, gateway, vault })()
    expect(calls).toEqual([`record ${other} ${NEW_EXPIRY.toISOString()}`])
    expect(recorded.map((entry) => entry.connectionId)).toEqual([other])
    expect(result).toEqual({ claimed: 2, deadOrDelayed: 1, refreshed: 1, revoked: 0 })
  })

  test('turned off, it reads nothing at all', async () => {
    const { database } = databaseWith([credential()])
    let listed = false
    database.list = async () => {
      listed = true
      return []
    }
    const { gateway, asked } = gatewayAnswering(renewed)
    const result = await createGatewayTokenRefreshProcessor({
      database,
      gateway,
      vault,
      enabled: false,
    })()
    expect(listed).toBeFalse()
    expect(asked).toEqual([])
    expect(result).toEqual({ claimed: 0, deadOrDelayed: 0, refreshed: 0, revoked: 0 })
  })
})
