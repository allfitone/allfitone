/**
 * Payment gateway port: what Allfit One asks of a gym's own Mercado Pago account
 * (ADR-048, ADR-056).
 *
 * It speaks our language: a gym connects an account, a subscription has an agreement
 * with a page to pay on, and the agreement reports charges. Allfit One never holds a card
 * or a card token, and never receives the money; it only reads what the gateway says.
 *
 * Every call that acts for a gym takes that gym's access token. The tokens live sealed in the
 * database (`CredentialVault`, ADR-056), under a key the database never holds, and never in a log.
 *
 * **A notification is a hint.** `verifySignature` only says the gateway sent it; the
 * worker reads the resource back with the gym's token before changing anything.
 */

import type { SignedNotice } from './signature.js'

export type GatewayProvider = 'mercado_pago'

/** The tokens of one connection, as stored in its secret. */
export interface GatewayTokens {
  readonly accessToken: string
  readonly refreshToken: string
  readonly expiresAt: Date
  /** The gym's own account id at the gateway (`external_account_ref`). */
  readonly accountRef: string
}

/** Where the owner is sent to authorize Allfit One, with PKCE. */
export interface AuthorizationRequest {
  readonly state: string
  readonly codeChallenge: string
  readonly redirectUri: string
}

export interface AgreementRequest {
  /** The Allfit One subscription id; the gateway echoes it as `external_reference`. */
  readonly subscriptionId: string
  readonly reason: string
  readonly payerEmail: string
  readonly amountMinor: number
  readonly currencyCode: 'COP'
  readonly billingPeriod: 'month' | 'year'
  /** The web page she comes back to; it reads state, it decides nothing. */
  readonly returnUrl: string
}

export type AgreementStatus = 'pending' | 'authorized' | 'paused' | 'cancelled'

export interface Agreement {
  readonly ref: string
  readonly subscriptionId: string | null
  readonly status: AgreementStatus
  readonly checkoutUrl: string | null
  readonly nextChargeAt: Date | null
}

export type ChargeResult = 'succeeded' | 'failed' | 'retrying'

/** One charge of an agreement, read back from the gateway. */
export interface Charge {
  readonly ref: string
  readonly agreementRef: string
  readonly result: ChargeResult
  readonly amountMinor: number
  readonly currencyCode: string
  readonly occurredAt: Date
  readonly failureCode: string | null
}

export interface PaymentGateway {
  readonly provider: GatewayProvider
  authorizationUrl(request: AuthorizationRequest): string
  exchangeCode(code: string, codeVerifier: string, redirectUri: string): Promise<GatewayTokens>
  refreshTokens(refreshToken: string): Promise<GatewayTokens>
  createAgreement(accessToken: string, request: AgreementRequest): Promise<Agreement>
  readAgreement(accessToken: string, agreementRef: string): Promise<Agreement>
  cancelAgreement(accessToken: string, agreementRef: string): Promise<Agreement>
  readCharge(accessToken: string, chargeRef: string): Promise<Charge>
  verifySignature(notice: SignedNotice): boolean
}

/** The row an envelope belongs to; an envelope copied to another row does not open. */
export interface SealContext {
  readonly connectionId: string
  readonly organizationId: string
}

/** Seals a connection's tokens for the database and opens them again (ADR-056). */
export interface CredentialVault {
  seal(tokens: GatewayTokens, context: SealContext): string
  /** Fails with `invalid` when the envelope does not open for that row. */
  open(sealed: string, context: SealContext): GatewayTokens
}

/**
 * - `invalid`: the gateway refused it, or it does not exist for that token.
 * - `unavailable`: the gateway could not be asked now; trying later may succeed.
 * - `not-configured`: this environment has no Mercado Pago application.
 * - `revoked`: the gym took Allfit One's access away.
 */
export type PaymentGatewayFailure = 'invalid' | 'unavailable' | 'not-configured' | 'revoked'

export class PaymentGatewayError extends Error {
  constructor(
    readonly failure: PaymentGatewayFailure,
    options?: { cause?: unknown },
  ) {
    super(`payment gateway: ${failure}`, options)
    this.name = 'PaymentGatewayError'
  }
}
