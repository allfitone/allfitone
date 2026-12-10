/**
 * A gym's own Mercado Pago account: OP-PAY-001, HU-STUDIO-073, ADR-048 choice 1, ADR-056.
 *
 * The owner authorizes Allfit One on Mercado Pago and comes back. The API exchanges the code,
 * which only reads there, seals the tokens for one connection id and hands PostgreSQL the
 * envelope. Who may connect, and what reconnecting converges on, is decided in the closed
 * functions; this file only names the shapes that cross into them.
 */

export interface GatewayConnectionActor {
  personId: string
  organizationId: string
  requestId: string
}

export interface GatewayConnectionResult {
  connectionId: string
  created: boolean
}

export type GatewayConnectionStatus = 'none' | 'connected' | 'revoked'

export const GATEWAY_CONNECTION_STATUSES: readonly GatewayConnectionStatus[] = [
  'none',
  'connected',
  'revoked',
]

/** Only the fact: never the gateway account, never a token. */
export interface GatewayConnectionState {
  status: GatewayConnectionStatus
  connectedAt: Date | null
}

export interface GatewayConnectionDatabase {
  /** The active connection's id, or null. Refuses (42501) anybody but the gym's owner. */
  liveConnection(input: GatewayConnectionActor): Promise<string | null>
  /** Refuses (42501) anybody without `manage_billing` in that gym. */
  status(input: GatewayConnectionActor): Promise<GatewayConnectionState>
  /** True when it revoked; false when nothing was live. Owner only (42501). */
  disconnect(input: GatewayConnectionActor): Promise<boolean>
  connect(
    input: GatewayConnectionActor & {
      connectionId: string
      accountRef: string
      sealedTokens: string
      expiresAt: Date
    },
  ): Promise<GatewayConnectionResult>
}
