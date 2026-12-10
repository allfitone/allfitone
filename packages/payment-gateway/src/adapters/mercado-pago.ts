/**
 * Mercado Pago adapter, over plain `fetch` (no SDK). Every endpoint and field below was
 * checked against Mercado Pago's developer reference and the official Node SDK types:
 *
 * - OAuth: `https://auth.mercadopago.com/authorization` (PKCE S256) and `POST /oauth/token`.
 * - Agreements: `POST /preapproval`, `GET /preapproval/{id}`, `PUT /preapproval/{id}`.
 * - Charges: `GET /authorized_payments/{id}`.
 *
 * **Unverified, to confirm in the TECH-307 sandbox checks:**
 * - Cancelling sends `status: "canceled"` (the subscription-management guide, in Spanish and
 *   English); the SDK comments say `cancelled`. Reading accepts both spellings.
 * - The full set of `authorized_payments` statuses is not published; only `scheduled`,
 *   `processed`, `recycling` and payment `approved`/`rejected`/`pending` are documented.
 * - Amounts: `amountMinor` is in cents, and Mercado Pago takes COP in whole units with decimals.
 *
 * Vendor errors never leave this file: they become a `PaymentGatewayError`.
 */

import {
  PaymentGatewayError,
  type Agreement,
  type AgreementStatus,
  type Charge,
  type ChargeResult,
  type GatewayTokens,
  type PaymentGateway,
} from '../port.js'
import { verifyMercadoPagoSignature, type SignedNotice } from '../signature.js'

export type Fetch = (url: string, init: RequestInit) => Promise<Response>

export interface MercadoPagoConfig {
  readonly clientId: string
  readonly clientSecret: string
  readonly webhookSecret: string
  readonly fetch?: Fetch
  readonly now?: () => number
}

const API = 'https://api.mercadopago.com'
const AUTHORIZE = 'https://auth.mercadopago.com/authorization'
// Requests stay well under the 1 s budget in practice; this only bounds a hung call.
const TIMEOUT_MS = 5000

type Json = Record<string, unknown>

const text = (value: unknown): string | null =>
  typeof value === 'string' && value !== ''
    ? value
    : typeof value === 'number'
      ? String(value)
      : null

const date = (value: unknown): Date | null => {
  const raw = text(value)
  if (!raw) return null
  const parsed = new Date(raw)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

const toMinor = (value: unknown): number => {
  const amount = typeof value === 'number' ? value : Number(text(value))
  if (!Number.isFinite(amount)) throw new PaymentGatewayError('invalid')
  return Math.round(amount * 100)
}

function agreementStatus(raw: unknown): AgreementStatus {
  if (raw === 'pending' || raw === 'authorized' || raw === 'paused') return raw
  if (raw === 'cancelled' || raw === 'canceled') return 'cancelled'
  throw new PaymentGatewayError('invalid', { cause: new Error(`unknown preapproval status`) })
}

function chargeResult(body: Json): ChargeResult {
  const payment = (body.payment ?? {}) as Json
  if (payment.status === 'approved') return 'succeeded'
  if (body.status === 'recycling') return 'retrying'
  if (payment.status === 'rejected') return 'failed'
  return 'retrying'
}

export function createMercadoPagoGateway(config: MercadoPagoConfig): PaymentGateway {
  const send = config.fetch ?? ((url, init) => fetch(url, init))
  const now = config.now ?? Date.now

  async function call(
    path: string,
    init: { method: string; accessToken?: string; body?: Json; idempotencyKey?: string },
  ): Promise<Json> {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (init.body) headers['Content-Type'] = 'application/json'
    if (init.accessToken) headers.Authorization = `Bearer ${init.accessToken}`
    if (init.idempotencyKey) headers['X-Idempotency-Key'] = init.idempotencyKey
    let response: Response
    try {
      response = await send(`${API}${path}`, {
        method: init.method,
        headers,
        body: init.body ? JSON.stringify(init.body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch (cause) {
      throw new PaymentGatewayError('unavailable', { cause })
    }
    if (response.status === 401 && init.accessToken) throw new PaymentGatewayError('revoked')
    if (response.status === 429 || response.status >= 500)
      throw new PaymentGatewayError('unavailable')
    if (!response.ok) throw new PaymentGatewayError('invalid')
    try {
      return (await response.json()) as Json
    } catch (cause) {
      throw new PaymentGatewayError('unavailable', { cause })
    }
  }

  function tokens(body: Json): GatewayTokens {
    const accessToken = text(body.access_token)
    const refreshToken = text(body.refresh_token)
    const accountRef = text(body.user_id)
    const expiresIn = Number(body.expires_in)
    if (!accessToken || !refreshToken || !accountRef || !Number.isFinite(expiresIn))
      throw new PaymentGatewayError('invalid')
    return { accessToken, refreshToken, accountRef, expiresAt: new Date(now() + expiresIn * 1000) }
  }

  function agreement(body: Json): Agreement {
    const ref = text(body.id)
    if (!ref) throw new PaymentGatewayError('invalid')
    return {
      ref,
      subscriptionId: text(body.external_reference),
      status: agreementStatus(body.status),
      checkoutUrl: text(body.init_point),
      nextChargeAt: date(body.next_payment_date),
    }
  }

  return {
    provider: 'mercado_pago',
    authorizationUrl: ({ state, codeChallenge, redirectUri }) =>
      `${AUTHORIZE}?${new URLSearchParams({
        client_id: config.clientId,
        response_type: 'code',
        platform_id: 'mp',
        state,
        redirect_uri: redirectUri,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      })}`,
    async exchangeCode(code, codeVerifier, redirectUri) {
      const body = await call('/oauth/token', {
        method: 'POST',
        body: {
          client_id: config.clientId,
          client_secret: config.clientSecret,
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
          code_verifier: codeVerifier,
        },
      })
      return tokens(body)
    },
    async refreshTokens(refreshToken) {
      const body = await call('/oauth/token', {
        method: 'POST',
        body: {
          client_id: config.clientId,
          client_secret: config.clientSecret,
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
        },
      })
      return tokens(body)
    },
    async createAgreement(accessToken, request) {
      const body = await call('/preapproval', {
        method: 'POST',
        accessToken,
        // A retry of the same subscription never opens a second agreement.
        idempotencyKey: request.subscriptionId,
        body: {
          reason: request.reason,
          external_reference: request.subscriptionId,
          payer_email: request.payerEmail,
          back_url: request.returnUrl,
          status: 'pending',
          auto_recurring: {
            frequency: request.billingPeriod === 'year' ? 12 : 1,
            frequency_type: 'months',
            transaction_amount: request.amountMinor / 100,
            currency_id: request.currencyCode,
          },
        },
      })
      return agreement(body)
    },
    async readAgreement(accessToken, ref) {
      return agreement(
        await call(`/preapproval/${encodeURIComponent(ref)}`, { method: 'GET', accessToken }),
      )
    },
    async cancelAgreement(accessToken, ref) {
      return agreement(
        await call(`/preapproval/${encodeURIComponent(ref)}`, {
          method: 'PUT',
          accessToken,
          body: { status: 'canceled' },
        }),
      )
    },
    async readCharge(accessToken, ref) {
      const body = await call(`/authorized_payments/${encodeURIComponent(ref)}`, {
        method: 'GET',
        accessToken,
      })
      const id = text(body.id)
      const agreementRef = text(body.preapproval_id)
      const currencyCode = text(body.currency_id)
      const occurredAt = date(body.debit_date) ?? date(body.date_created)
      if (!id || !agreementRef || !currencyCode || !occurredAt)
        throw new PaymentGatewayError('invalid')
      const result = chargeResult(body)
      const payment = (body.payment ?? {}) as Json
      const charge: Charge = {
        ref: id,
        agreementRef,
        result,
        amountMinor: toMinor(body.transaction_amount),
        currencyCode,
        occurredAt,
        failureCode: result === 'succeeded' ? null : text(payment.status_detail),
      }
      return charge
    },
    verifySignature: (notice: SignedNotice) =>
      verifyMercadoPagoSignature(notice, config.webhookSecret, now()),
  }
}
