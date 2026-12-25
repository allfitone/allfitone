/**
 * The credential vault that seals a gym's gateway tokens for the database (ADR-056).
 *
 * Decided on 9 December 2026, replacing ADR-048 decision 6: the tokens live in
 * `payments.gateway_credentials.sealed_tokens`, encrypted with AES-256-GCM under
 * `GATEWAY_CREDENTIALS_KEY`, which only the API and the worker hold. A dump or a backup of the
 * database alone carries only ciphertext, so it still cannot charge anybody.
 *
 * - The envelope is `v1.nonce.ciphertext.tag` in base64url, the shape the column's check accepts.
 * - The connection and the gym are the authenticated data: an envelope copied to another row
 *   does not open.
 * - Any failure to open is `invalid`, never the reason: a tampered envelope and a wrong key look
 *   the same from outside, and nothing here logs a token.
 * - The key is separate from `SESSION_ENCRYPTION_KEY`, so the worker never holds session keys.
 */

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

import {
  PaymentGatewayError,
  type CredentialVault,
  type GatewayTokens,
  type SealContext,
} from '../port.js'

const VERSION = 'v1'

export function createSealedVault(key: Buffer): CredentialVault {
  if (key.length !== 32) {
    throw new Error('GATEWAY_CREDENTIALS_KEY must decode to exactly 32 bytes')
  }
  return {
    seal(tokens, context) {
      const nonce = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, nonce)
      cipher.setAAD(aad(context))
      const plaintext = JSON.stringify({
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt.toISOString(),
        accountRef: tokens.accountRef,
      })
      const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
      return [
        VERSION,
        nonce.toString('base64url'),
        body.toString('base64url'),
        cipher.getAuthTag().toString('base64url'),
      ].join('.')
    },
    open(sealed, context) {
      try {
        return tokensFrom(decrypt(sealed, context, key))
      } catch (error) {
        throw new PaymentGatewayError('invalid', { cause: error })
      }
    },
  }
}

/** Without the key this environment cannot reach any gym's account. */
export function createSealedVaultFromEnv(
  env: Readonly<Record<string, string | undefined>>,
): CredentialVault {
  const encoded = env.GATEWAY_CREDENTIALS_KEY
  if (!encoded) throw new PaymentGatewayError('not-configured')
  return createSealedVault(Buffer.from(encoded, 'base64'))
}

function decrypt(sealed: string, context: SealContext, key: Buffer): string {
  const parts = sealed.split('.')
  const [version, nonce, body, tag] = parts
  if (parts.length !== 4 || version !== VERSION || !nonce || !body || !tag) {
    throw new Error('not a sealed envelope')
  }
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(nonce, 'base64url'))
  decipher.setAAD(aad(context))
  decipher.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([
    decipher.update(Buffer.from(body, 'base64url')),
    decipher.final(),
  ]).toString('utf8')
}

function aad(context: SealContext): Buffer {
  return Buffer.from(`${context.connectionId}\u0000${context.organizationId}`, 'utf8')
}

function tokensFrom(plaintext: string): GatewayTokens {
  const value: unknown = JSON.parse(plaintext)
  if (typeof value !== 'object' || value === null) throw new Error('not a token payload')
  const candidate = value as Record<string, unknown>
  const { accessToken, refreshToken, expiresAt, accountRef } = candidate
  if (
    typeof accessToken !== 'string' ||
    typeof refreshToken !== 'string' ||
    typeof expiresAt !== 'string' ||
    typeof accountRef !== 'string'
  ) {
    throw new Error('not a token payload')
  }
  const expiry = new Date(expiresAt)
  if (Number.isNaN(expiry.getTime())) throw new Error('not a token payload')
  return { accessToken, refreshToken, expiresAt: expiry, accountRef }
}
