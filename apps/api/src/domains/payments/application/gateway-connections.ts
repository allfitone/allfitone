/**
 * Connecting a gym's own Mercado Pago account — data in, data out (`OP-PAY-001`, ADR-056).
 *
 * Who may connect, and what reconnecting converges on, is decided in the closed functions.
 * This layer owns only the order: the owner is checked before anybody is sent to the
 * gateway; the vault is resolved before the code is spent, so a missing key does not waste
 * it; and the tokens are sealed for the id the row will carry, because an envelope sealed
 * for another row does not open. Losing the race to a concurrent connect (40001) reseals
 * once for the connection that won, and never loops.
 *
 * Exchanging the code only reads at the gateway, so it may run inside the request.
 */

import type { CredentialVault, PaymentGateway } from '@allfitone/payment-gateway'

import type {
  GatewayConnectionActor,
  GatewayConnectionDatabase,
  GatewayConnectionResult,
  GatewayConnectionState,
} from '../domain/gateway-connections.js'

type Scope = Omit<GatewayConnectionActor, 'personId'>

export interface GatewayConnectionService {
  /** The gateway page the owner authorizes on. Refuses (42501) anybody but the owner. */
  authorize(
    personId: string,
    input: Scope & { state: string; codeChallenge: string; redirectUri: string },
  ): Promise<string>
  complete(
    personId: string,
    input: Scope & { code: string; codeVerifier: string; redirectUri: string },
  ): Promise<GatewayConnectionResult>
  status(personId: string, input: Scope): Promise<GatewayConnectionState>
  /** Revokes the live connection; converges when there is none. Writes nothing at the gateway. */
  disconnect(personId: string, input: Scope): Promise<boolean>
}

export interface GatewayConnectionDependencies {
  readonly database: GatewayConnectionDatabase
  readonly gateway: () => PaymentGateway
  readonly vault: () => CredentialVault
  readonly newConnectionId: () => string
}

export function createGatewayConnectionService(
  dependencies: GatewayConnectionDependencies,
): GatewayConnectionService {
  const { database, gateway, vault, newConnectionId } = dependencies

  return {
    async authorize(personId, input) {
      const { state, codeChallenge, redirectUri, organizationId, requestId } = input
      await database.liveConnection({ personId, organizationId, requestId })
      return gateway().authorizationUrl({ state, codeChallenge, redirectUri })
    },

    async complete(personId, input) {
      const actor = { personId, organizationId: input.organizationId, requestId: input.requestId }
      const live = await database.liveConnection(actor)
      const sealer = vault()
      const tokens = await gateway().exchangeCode(input.code, input.codeVerifier, input.redirectUri)

      const connect = (connectionId: string) =>
        database.connect({
          ...actor,
          connectionId,
          accountRef: tokens.accountRef,
          sealedTokens: sealer.seal(tokens, { connectionId, organizationId: actor.organizationId }),
          expiresAt: tokens.expiresAt,
        })

      try {
        return await connect(live ?? newConnectionId())
      } catch (error) {
        if (sqlState(error) !== '40001') throw error
        const winner = await database.liveConnection(actor)
        if (!winner) throw error
        return connect(winner)
      }
    },

    status(personId, input) {
      return database.status({ personId, ...input })
    },

    disconnect(personId, input) {
      return database.disconnect({ personId, ...input })
    },
  }
}

function sqlState(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}
