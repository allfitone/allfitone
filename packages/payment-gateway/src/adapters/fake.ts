/**
 * A gateway that lives in memory, for tests and local work without a Mercado Pago
 * application. It keeps the rules that matter to Allfit One: an agreement belongs to the
 * token that created it, starts pending, and a cancelled one never charges again.
 *
 * `simulate` stands in for what happens on Mercado Pago's side (she pays, a charge
 * fails). It is never reachable from the factory in production.
 */

import { randomBytes, randomUUID } from 'node:crypto'

import {
  PaymentGatewayError,
  type Agreement,
  type Charge,
  type ChargeResult,
  type CredentialVault,
  type GatewayTokens,
  type PaymentGateway,
} from '../port.js'
import { verifyMercadoPagoSignature, type SignedNotice } from '../signature.js'
import { createSealedVault } from './sealed.js'

interface StoredAgreement {
  agreement: Agreement
  accessToken: string
  amountMinor: number
  currencyCode: string
}

export interface FakeGateway extends PaymentGateway {
  readonly simulate: {
    pay(agreementRef: string, result: ChargeResult): Charge
  }
}

const DAY = 24 * 60 * 60 * 1000

export function createFakeGateway(
  options: { webhookSecret?: string | undefined } = {},
): FakeGateway {
  const agreements = new Map<string, StoredAgreement>()
  const charges = new Map<string, { charge: Charge; accessToken: string }>()
  const tokens = (account: string): GatewayTokens => ({
    accessToken: `fake-access-${randomUUID()}`,
    refreshToken: `fake-refresh-${randomUUID()}`,
    expiresAt: new Date(Date.now() + 180 * DAY),
    accountRef: account,
  })
  const owned = (accessToken: string, ref: string) => {
    const found = agreements.get(ref)
    if (!found || found.accessToken !== accessToken) throw new PaymentGatewayError('invalid')
    return found
  }

  return {
    provider: 'mercado_pago',
    authorizationUrl: ({ state, codeChallenge, redirectUri }) =>
      `https://fake-gateway.invalid/authorization?${new URLSearchParams({
        state,
        code_challenge: codeChallenge,
        redirect_uri: redirectUri,
      })}`,
    exchangeCode: async (code) => tokens(`fake-account-${code}`),
    refreshTokens: async (refreshToken) => tokens(`fake-account-${refreshToken}`),
    async createAgreement(accessToken, request) {
      const ref = `fake-preapproval-${randomUUID()}`
      const agreement: Agreement = {
        ref,
        subscriptionId: request.subscriptionId,
        status: 'pending',
        checkoutUrl: `https://fake-gateway.invalid/checkout?preapproval_id=${ref}`,
        nextChargeAt: null,
      }
      agreements.set(ref, {
        agreement,
        accessToken,
        amountMinor: request.amountMinor,
        currencyCode: request.currencyCode,
      })
      return agreement
    },
    readAgreement: async (accessToken, ref) => owned(accessToken, ref).agreement,
    async cancelAgreement(accessToken, ref) {
      const found = owned(accessToken, ref)
      found.agreement = { ...found.agreement, status: 'cancelled', nextChargeAt: null }
      return found.agreement
    },
    async readCharge(accessToken, ref) {
      const found = charges.get(ref)
      if (!found || found.accessToken !== accessToken) throw new PaymentGatewayError('invalid')
      return found.charge
    },
    verifySignature: (notice: SignedNotice) =>
      verifyMercadoPagoSignature(notice, options.webhookSecret ?? ''),
    simulate: {
      pay(agreementRef, result) {
        const found = agreements.get(agreementRef)
        if (!found) throw new Error('unknown agreement')
        if (found.agreement.status === 'cancelled')
          throw new Error('a cancelled agreement does not charge')
        const charge: Charge = {
          ref: `fake-payment-${randomUUID()}`,
          agreementRef,
          result,
          amountMinor: found.amountMinor,
          currencyCode: found.currencyCode,
          occurredAt: new Date(),
          failureCode: result === 'succeeded' ? null : 'cc_rejected_other_reason',
        }
        charges.set(charge.ref, { charge, accessToken: found.accessToken })
        if (result === 'succeeded') {
          found.agreement = {
            ...found.agreement,
            status: 'authorized',
            nextChargeAt: new Date(Date.now() + 30 * DAY),
          }
        }
        return charge
      },
    },
  }
}

/** The vault for tests and local work: the real sealing under a throwaway key. */
export function createMemoryVault(): CredentialVault {
  return createSealedVault(randomBytes(32))
}
