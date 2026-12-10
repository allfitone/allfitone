/**
 * The payment gateway the environment describes.
 *
 * - All three `MP_*` values set: the Mercado Pago adapter.
 * - None set: every call fails as `not-configured` and no signature verifies. This is the
 *   state until Allfit has its Mercado Pago application (TECH-307), and it is never a pass.
 * - Only some set: startup fails and names the missing one, so a half-configured
 *   environment cannot look configured.
 *
 * `PAYMENT_GATEWAY_ADAPTER=fake` selects the in-memory gateway for local work; it is
 * refused when `NODE_ENV` is `production`.
 */

import { createFakeGateway } from './adapters/fake.js'
import { createMercadoPagoGateway } from './adapters/mercado-pago.js'
import { PaymentGatewayError, type PaymentGateway } from './port.js'

type Env = Record<string, string | undefined>

const REQUIRED = ['MP_CLIENT_ID', 'MP_CLIENT_SECRET', 'MP_WEBHOOK_SECRET'] as const

const value = (env: Env, name: string) => env[name]?.trim() || undefined

function notConfigured(): PaymentGateway {
  const refuse = () => Promise.reject(new PaymentGatewayError('not-configured'))
  return {
    provider: 'mercado_pago',
    authorizationUrl: () => {
      throw new PaymentGatewayError('not-configured')
    },
    exchangeCode: refuse,
    refreshTokens: refuse,
    createAgreement: refuse,
    readAgreement: refuse,
    cancelAgreement: refuse,
    readCharge: refuse,
    verifySignature: () => false,
  }
}

export function createPaymentGatewayFromEnv(env: Env): PaymentGateway {
  if (value(env, 'PAYMENT_GATEWAY_ADAPTER') === 'fake') {
    if (env.NODE_ENV === 'production')
      throw new Error('the fake payment gateway is not for production')
    return createFakeGateway({ webhookSecret: value(env, 'MP_WEBHOOK_SECRET') })
  }
  const present = REQUIRED.filter((name) => value(env, name))
  if (present.length === 0) return notConfigured()
  const missing = REQUIRED.find((name) => !value(env, name))
  if (missing) throw new Error(`${missing} is not set`)
  return createMercadoPagoGateway({
    clientId: value(env, 'MP_CLIENT_ID') ?? '',
    clientSecret: value(env, 'MP_CLIENT_SECRET') ?? '',
    webhookSecret: value(env, 'MP_WEBHOOK_SECRET') ?? '',
  })
}
