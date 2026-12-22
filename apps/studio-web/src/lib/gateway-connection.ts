/**
 * Connecting the gym's own Mercado Pago account from Cobros: `HU-STUDIO-073`, `OP-PAY-001`.
 *
 * The start is a form POST straight to the API, which checks the exact `Origin` and answers
 * with a 303 to Mercado Pago; the callback comes back to Cobros by navigation with a
 * `gateway` flag. Whether the gym is connected is read from the API (`none`, `connected`,
 * `revoked`), never the account or a token; disconnecting only revokes, and is the owner's.
 *
 * **Connecting is the owner's alone.** `manage_billing` opens Cobros to owner and admin, but
 * PostgreSQL connects only for `connect_billing_account`, which the owner alone carries. The
 * grant is read from the published role catalogue, never from a role code.
 */

import type { OrganizationRole } from './studio-api'

const CONNECT_BILLING_ACCOUNT = 'connect_billing_account'

export const GATEWAY_QUERY = 'gateway'

export type GatewayOutcome =
  'connected' | 'cancelled' | 'forbidden' | 'conflict' | 'failed' | 'unavailable'

const OUTCOMES: readonly GatewayOutcome[] = [
  'connected',
  'cancelled',
  'forbidden',
  'conflict',
  'failed',
  'unavailable',
]

export type GatewayNoticeVariant = 'info' | 'success' | 'warning' | 'danger'

export interface GatewayNotice {
  variant: GatewayNoticeVariant
  title: string
  description: string
}

export function canConnectGateway(
  roles: readonly string[],
  catalog: readonly OrganizationRole[] | undefined,
): boolean {
  if (!catalog?.length) return false
  return roles.some((role) =>
    catalog
      .find((entry) => entry.code === role)
      ?.capabilities.some((capability) => capability.code === CONNECT_BILLING_ACCOUNT),
  )
}

/** Only the outcomes the callback sends; anything else in the address is ignored. */
export function gatewayOutcomeFromQuery(
  value: string | null | undefined,
): GatewayOutcome | undefined {
  return OUTCOMES.find((outcome) => outcome === value)
}

export function gatewayDisconnectFailure(status: number): string {
  if (status === 403) {
    return 'Desconectar la cuenta de Mercado Pago corresponde al propietario, y tu rol no lo permite.'
  }
  return 'No pudimos desconectar la cuenta. No cambió nada, así que puedes intentarlo otra vez.'
}

export function gatewayStartUrl(apiUrl: string, organizationId: string): string {
  return `${apiUrl.replace(/\/$/, '')}/studio/v1/organizations/${encodeURIComponent(organizationId)}/payment-gateway`
}

export function gatewayNotice(outcome: GatewayOutcome, organizationName: string): GatewayNotice {
  if (outcome === 'connected') {
    return {
      variant: 'success',
      title: 'Mercado Pago quedó conectado',
      description: `Los pagos de los planes de ${organizationName} llegan a esa cuenta, sin pasar por Allfit.`,
    }
  }
  if (outcome === 'cancelled') {
    return {
      variant: 'info',
      title: 'No se conectó Mercado Pago',
      description:
        'Cancelaste la autorización en Mercado Pago, así que no cambió nada. Puedes conectar la cuenta cuando quieras.',
    }
  }
  if (outcome === 'forbidden') {
    return {
      variant: 'warning',
      title: 'Tu rol no conecta la cuenta de cobro',
      description: `Solo el propietario de ${organizationName} puede conectar la cuenta de Mercado Pago.`,
    }
  }
  if (outcome === 'conflict') {
    return {
      variant: 'warning',
      title: 'Ya hay otra cuenta conectada',
      description: `${organizationName} ya tiene otra cuenta de Mercado Pago conectada, o alguien la conectó al mismo tiempo. No se cambió nada.`,
    }
  }
  if (outcome === 'failed') {
    return {
      variant: 'danger',
      title: 'Mercado Pago no aceptó la autorización',
      description:
        'La autorización venció o fue revocada antes de terminar. No se guardó nada: vuelve a conectar la cuenta.',
    }
  }
  return {
    variant: 'danger',
    title: 'No pudimos conectar Mercado Pago',
    description:
      'La conexión falló de forma temporal. No se guardó nada, así que puedes intentarlo otra vez.',
  }
}
