import { describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'

import { PaymentGatewayError, type GatewayTokens } from '../port.js'
import { createSealedVault, createSealedVaultFromEnv } from './sealed.js'

const tokens: GatewayTokens = {
  accessToken: 'APP_USR-access-secret',
  refreshToken: 'TG-refresh-secret',
  expiresAt: new Date('2027-06-01T00:00:00.000Z'),
  accountRef: 'mp-account-uno',
}
const context = {
  connectionId: '019c9a00-0000-7000-8000-000000000301',
  organizationId: '019c9a00-0000-7000-8000-000000000101',
}

function failure(run: () => unknown): string | null {
  try {
    run()
    return null
  } catch (error) {
    return error instanceof PaymentGatewayError ? error.failure : 'other'
  }
}

describe('sealed credential vault', () => {
  test('seals into the envelope the database accepts, with no token in clear', () => {
    const vault = createSealedVault(randomBytes(32))
    const sealed = vault.seal(tokens, context)
    expect(sealed).toMatch(/^v1(\.[A-Za-z0-9_-]+){3}$/)
    expect(sealed).not.toContain('access-secret')
    expect(sealed).not.toContain('refresh-secret')
    expect(sealed).not.toContain('mp-account-uno')
  })

  test('opens what it sealed for the same connection and gym', () => {
    const vault = createSealedVault(randomBytes(32))
    expect(vault.open(vault.seal(tokens, context), context)).toEqual(tokens)
  })

  test('two seals of the same tokens differ', () => {
    const vault = createSealedVault(randomBytes(32))
    expect(vault.seal(tokens, context)).not.toBe(vault.seal(tokens, context))
  })

  test('an envelope copied to another gym or connection does not open', () => {
    const vault = createSealedVault(randomBytes(32))
    const sealed = vault.seal(tokens, context)
    expect(failure(() => vault.open(sealed, { ...context, organizationId: 'other-gym' }))).toBe(
      'invalid',
    )
    expect(
      failure(() => vault.open(sealed, { ...context, connectionId: 'other-connection' })),
    ).toBe('invalid')
  })

  test('a tampered envelope, another key or a foreign format does not open', () => {
    const vault = createSealedVault(randomBytes(32))
    const sealed = vault.seal(tokens, context)
    const [version, nonce, body, tag] = sealed.split('.')
    const flipped = `${version}.${nonce}.${body?.startsWith('A') ? 'B' : 'A'}${body?.slice(1)}.${tag}`
    expect(failure(() => vault.open(flipped, context))).toBe('invalid')
    expect(failure(() => createSealedVault(randomBytes(32)).open(sealed, context))).toBe('invalid')
    expect(failure(() => vault.open('vault://gateway/uno', context))).toBe('invalid')
  })

  test('a key that is not exactly 32 bytes is refused', () => {
    expect(() => createSealedVault(randomBytes(16))).toThrow(/32 bytes/)
  })

  test('without GATEWAY_CREDENTIALS_KEY the environment is not configured', () => {
    expect(failure(() => createSealedVaultFromEnv({}))).toBe('not-configured')
    const vault = createSealedVaultFromEnv({
      GATEWAY_CREDENTIALS_KEY: randomBytes(32).toString('base64'),
    })
    expect(vault.open(vault.seal(tokens, context), context)).toEqual(tokens)
  })
})
