/**
 * `/space/v1/scope-requests`: what her gyms ask her to share and her answer to each
 * category (TECH-452, TECH-454, `OP-PRV-028`, `OP-PRV-029`).
 *
 * Both act as the caller and nobody else. Which requests are hers, whether one is still
 * open, whether a no may still become a yes and what a yes does to the grant she
 * already has are PostgreSQL's answers; this route checks the shape of the request,
 * carries the person through and translates the refusal. Somebody else's request reads
 * as one that does not exist.
 *
 * The answer is hashed with the request it answers: one key cannot replay across two.
 */

import { createHash } from 'node:crypto'

import type { VerifiedToken } from '@allfitone/auth-provider'
import { Hono, type Context } from 'hono'

import { authProvider } from '../../../platform/auth/index.js'
import { fail } from '../../../platform/http/index.js'
import {
  SpaceActorError,
  spaceActorResolver,
  type SpaceActorResolver,
} from '../../identity/index.js'
import type { ScopeRequestService } from '../application/scope-requests.js'
import { scopeRequestService } from '../dependencies.js'
import { SCOPE_CODES } from '../domain/index.js'
import type { ScopeDecision } from '../domain/scope-requests.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export type TokenVerifier = (token: string) => Promise<VerifiedToken>

export function spaceScopeRequestRoutes(
  injectedService?: ScopeRequestService,
  injectedVerifier?: TokenVerifier,
  injectedActors?: SpaceActorResolver,
): Hono {
  const requests = () => injectedService ?? scopeRequestService()
  const actors = () => injectedActors ?? spaceActorResolver()
  const verify: TokenVerifier =
    injectedVerifier ?? ((token) => authProvider().verifyAccessToken(token, 'space'))
  const routes = new Hono()

  // `OP-PRV-028`. Hers only: to answer, or answered with a no she may still change.
  routes.get('/scope-requests', async (c) => {
    c.header('Cache-Control', 'private, no-store')

    const token = await verified(c, verify)
    if (!token) return fail(c, 'unauthenticated')

    try {
      const personId = await actors().personFor(token.subject)
      return c.json({ data: await requests().listMine(personId) })
    } catch (cause) {
      return failure(c, cause)
    }
  })

  // `OP-PRV-029`. A first answer names every category; a later one turns a no into a yes.
  routes.post('/scope-requests/:scopeRequestId/decision', async (c) => {
    c.header('Cache-Control', 'no-store')

    const scopeRequestId = c.req.param('scopeRequestId')
    if (!UUID.test(scopeRequestId)) return fail(c, 'invalid-request')
    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      return fail(c, 'invalid-request')
    }
    const scopeDecisions = decisionsOf(body)
    if (!scopeDecisions) return fail(c, 'validation-failed', 'scope_decisions is required')
    const command = commandContext(c, scopeRequestId, scopeDecisions)
    if (!command) return fail(c, 'invalid-request', 'valid command headers are required')

    const token = await verified(c, verify)
    if (!token) return fail(c, 'unauthenticated')

    try {
      const personId = await actors().personFor(token.subject)
      const result = await requests().decide({
        personId,
        scopeRequestId,
        scopeDecisions,
        ...command,
      })
      if (result.replayed) c.header('Idempotent-Replay', 'true')
      return c.json(result.resource)
    } catch (cause) {
      return failure(c, cause)
    }
  })

  return routes
}

// `{ scope_decisions: { <scope code>: accepted | rejected } }` and nothing else.
function decisionsOf(body: unknown): Record<string, ScopeDecision> | undefined {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return undefined
  const entries = Object.entries(body)
  if (entries.length !== 1) return undefined
  const [key, value] = entries[0] ?? []
  if (key !== 'scope_decisions') return undefined
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const decisions: Record<string, ScopeDecision> = {}
  for (const [scopeCode, decision] of Object.entries(value)) {
    if (!SCOPE_CODES.some((code) => code === scopeCode)) return undefined
    if (decision !== 'accepted' && decision !== 'rejected') return undefined
    decisions[scopeCode] = decision
  }
  return decisions
}

function commandContext(
  c: Context,
  scopeRequestId: string,
  scopeDecisions: Readonly<Record<string, ScopeDecision>>,
) {
  const idempotencyKey = c.req.header('idempotency-key') ?? ''
  const commandId = c.req.header('command-id') ?? ''
  if (!UUID_V4.test(idempotencyKey) || !UUID_V7.test(commandId)) return undefined
  const canonical = Object.entries(scopeDecisions)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${JSON.stringify(key)}:${JSON.stringify(value)}`)
    .join(',')
  return {
    idempotencyKey,
    commandId,
    requestHash: createHash('sha256')
      .update(`${JSON.stringify(scopeRequestId)}:{${canonical}}`)
      .digest(),
  }
}

async function verified(c: Context, verify: TokenVerifier): Promise<VerifiedToken | undefined> {
  const [scheme, value] = (c.req.header('authorization') ?? '').split(' ')
  if (scheme?.toLowerCase() !== 'bearer' || !value) return undefined
  try {
    return await verify(value)
  } catch {
    return undefined
  }
}

function failure(c: Parameters<typeof fail>[0], error: unknown): Response {
  if (error instanceof SpaceActorError) return fail(c, error.code)
  const sqlState =
    typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
      ? error.code
      : undefined
  if (sqlState === '42501') return fail(c, 'forbidden')
  // Somebody else's request answers «not found»: whether it exists is not hers to learn.
  if (sqlState === 'P0002') return fail(c, 'not-found')
  // Nothing left to change, lapsed, of a relationship that ended, or a key reused.
  if (
    sqlState === '23514' ||
    sqlState === '55000' ||
    sqlState === '40001' ||
    sqlState === '23505'
  ) {
    return fail(c, 'conflict')
  }
  if (sqlState === '22023' || sqlState === '22P02') return fail(c, 'validation-failed')
  console.error('[space-scope-requests] operation failed')
  return fail(c, 'upstream-unavailable')
}
