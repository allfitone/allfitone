/**
 * `/studio/v1/organizations/{organizationId}/relationships/{relationshipId}/scope-requests`:
 * the professional who attends a client reads what could be asked of her and asks for
 * more (TECH-452, `OP-PRV-026`, `OP-PRV-027`).
 *
 * PostgreSQL decides who attends her, what she already shares, whether a request
 * already waits and whether her last no is still too recent. The body carries
 * categories and levels only: the wording she will read is the catalogue's and is
 * frozen there. This route checks shapes, carries the member and maps the answer.
 *
 * Three refusals answer the same `conflict`: a request already waiting, a no less than
 * thirty days old and a relationship that ended. The read says which, so Studio reads
 * again instead of guessing from the error.
 *
 * The command helpers repeat the ones beside them on purpose: one handler does not
 * reach into another's, and the request hash must be computed the same way.
 */

import { createHash } from 'node:crypto'

import { Hono, type Context } from 'hono'
import { getCookie } from 'hono/cookie'

import { problem, type ApiErrorCode } from '../../../platform/http/index.js'
import {
  STUDIO_SESSION_COOKIE,
  StudioSessionError,
  studioSessionService,
  trustedStudioWebUrl,
  type StudioSessionService,
} from '../../identity/index.js'
import type { ScopeRequestService } from '../application/scope-requests.js'
import { scopeRequestService } from '../dependencies.js'
import { SCOPE_CODES } from '../domain/index.js'
import { ACCESS_LEVELS, type ScopeRequestCreate } from '../domain/scope-requests.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PATH = '/organizations/:organizationId/relationships/:relationshipId/scope-requests'

export function studioScopeRequestRoutes(
  injectedService?: ScopeRequestService,
  injectedSessions?: StudioSessionService,
): Hono {
  const studioOrigin = new URL(trustedStudioWebUrl()).origin
  const requests = () => injectedService ?? scopeRequestService()
  const sessions = () => injectedSessions ?? studioSessionService()
  const routes = new Hono()

  routes.use(PATH, async (c, next) => {
    await next()
    c.header('Vary', 'Origin')
    if (c.res.status >= 400) c.header('Cache-Control', 'no-store')
  })

  // `OP-PRV-027`. The state of each permission, and nothing a permission covers.
  routes.get(PATH, async (c) => {
    const target = targetPath(c, studioOrigin)
    if (target instanceof Response) return target
    try {
      const actorPersonId = await studioPerson(c, sessions)
      if (actorPersonId instanceof Response) return actorPersonId
      const state = await requests().read(actorPersonId, target)
      c.header('Cache-Control', 'private, no-store')
      return c.json(state)
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-PRV-026`. Nothing she shares changes until she answers in Space.
  routes.post(PATH, async (c) => {
    const target = targetPath(c, studioOrigin)
    if (target instanceof Response) return target
    const payload = await jsonPayload(c)
    if (payload instanceof Response) return payload
    if (!isCreateBody(payload.value)) return problem(c, 'validation-failed')
    const body = payload.value
    const command = commandContext(c, body)
    if (!command) return problem(c, 'invalid-request', 'valid command headers are required')
    try {
      const actorPersonId = await studioPerson(c, sessions)
      if (actorPersonId instanceof Response) return actorPersonId
      const result = await requests().request(actorPersonId, {
        ...target,
        scopes: body.scopes,
        ...command,
      })
      c.header('Cache-Control', 'no-store')
      if (result.replayed) c.header('Idempotent-Replay', 'true')
      return c.json(result.resource, 201)
    } catch (error) {
      return failure(c, error)
    }
  })

  return routes
}

function targetPath(
  c: Context,
  origin: string,
): { organizationId: string; relationshipId: string } | Response {
  if (c.req.header('origin') !== origin) return problem(c, 'forbidden')
  const organizationId = c.req.param('organizationId')
  const relationshipId = c.req.param('relationshipId')
  if (
    !organizationId ||
    !UUID.test(organizationId) ||
    !relationshipId ||
    !UUID.test(relationshipId)
  ) {
    return problem(c, 'invalid-request')
  }
  return { organizationId, relationshipId }
}

async function studioPerson(
  c: Context,
  sessions: () => StudioSessionService,
): Promise<string | Response> {
  const token = getCookie(c, STUDIO_SESSION_COOKIE)
  if (!token) return problem(c, 'unauthenticated', 'missing session cookie')
  try {
    const actor = await sessions().resolveActor(token)
    return actor.personId ?? problem(c, 'registration-incomplete')
  } catch (error) {
    if (error instanceof StudioSessionError) return problem(c, error.code)
    throw error
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Each category once, as the contract says: a repeated one is refused here, not later.
function isCreateBody(value: unknown): value is ScopeRequestCreate {
  if (!isObject(value) || Object.keys(value).join() !== 'scopes') return false
  const { scopes } = value
  if (!Array.isArray(scopes) || scopes.length === 0 || scopes.length > SCOPE_CODES.length) {
    return false
  }
  const seen = new Set<unknown>()
  return scopes.every((scope: unknown) => {
    if (!isObject(scope) || Object.keys(scope).sort().join() !== 'access_level,scope_code') {
      return false
    }
    if (seen.has(scope.scope_code)) return false
    seen.add(scope.scope_code)
    return (
      SCOPE_CODES.some((code) => code === scope.scope_code) &&
      ACCESS_LEVELS.some((level) => level === scope.access_level)
    )
  })
}

/** Commands that declare a request body: the canonical media type is mandatory. */
async function jsonPayload(c: Context): Promise<{ value: unknown } | Response> {
  if (c.req.header('content-type')?.trim().toLowerCase() !== 'application/json') {
    return problem(c, 'unsupported-media-type')
  }
  try {
    return { value: await c.req.json<unknown>() }
  } catch {
    return { value: undefined }
  }
}

function commandContext(c: Context, request: unknown) {
  const idempotencyKey = c.req.header('idempotency-key')
  const commandId = c.req.header('command-id')
  if (!idempotencyKey || !UUID_V4.test(idempotencyKey) || !commandId || !UUID_V7.test(commandId)) {
    return undefined
  }
  return {
    idempotencyKey,
    commandId,
    // Only the inputs the command consumes feed the hash, so one command keeps one receipt.
    requestHash: createHash('sha256')
      .update(
        JSON.stringify(
          canonicalJson({
            method: c.req.method.toUpperCase(),
            path: c.req.path,
            resource: request,
          }),
        ),
      )
      .digest(),
  }
}

function canonicalJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalJson)
  if (!isObject(value)) return value
  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => [key, canonicalJson(child)]),
  )
}

function failure(c: Context, error: unknown) {
  if (error instanceof StudioSessionError) return problem(c, error.code)
  const code = databaseErrorCode(error)
  if (code === 'idempotency-in-progress') c.header('Retry-After', '1')
  if (code) return problem(c, code)
  console.error('[studio-scope-requests] operation failed')
  return problem(c, 'upstream-unavailable')
}

function databaseErrorCode(error: unknown): ApiErrorCode | undefined {
  if (!isObject(error)) return undefined
  const sqlState = typeof error.code === 'string' ? error.code : undefined
  // Not a member, or a member without `invite_clients`.
  if (sqlState === '42501') return 'forbidden'
  // A client the caller does not attend reads as one who does not exist.
  if (sqlState === 'P0002') return 'not-found'
  // A request already waits, her no is under thirty days old, or the relationship ended.
  if (
    sqlState === 'AF409' ||
    sqlState === 'AF429' ||
    sqlState === '55000' ||
    sqlState === '23505'
  ) {
    return 'conflict'
  }
  // Already shared at that level, a level the version does not admit, or no such category.
  if (sqlState === '22023' || sqlState === '22P02' || sqlState === '23514') {
    return 'validation-failed'
  }
  if (sqlState === '40001') return 'idempotency-in-progress'
  return undefined
}
