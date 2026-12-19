/**
 * `POST /space/v1/erasure-requests` — a person erases her account (TECH-398, `OP-PRV-008`).
 *
 * Only the whole account is offered: erasing single categories is designed but not built,
 * so a body asking for one is refused rather than read as the whole account. The answer
 * is the resolution by category, which the app shows before it signs out.
 *
 * The two refusals PostgreSQL makes carry their reason in `detail` under one code, and
 * each becomes its own problem here so the app can say what to do: transfer the gym, or
 * ask another administrator.
 */
import { Hono, type Context } from 'hono'

import { problem } from '../../../platform/http/index.js'
import {
  exactObject,
  isJsonRequest,
  readJson,
  spaceCommand,
  spaceFailure,
  spaceTokenVerifier,
  verifiedSpaceToken,
  type TokenVerifier,
} from '../../../platform/http/space-requests.js'
import type { AccountErasureService } from '../application/erasure.js'
import { SpaceActorError, type SpaceActorResolver } from '../application/space-actor.js'
import { spaceActorResolver, spaceErasureService } from '../dependencies.js'

const OPERATION = 'space-erasure-requests'

export function spaceErasureRoutes(
  injectedService?: AccountErasureService,
  injectedVerifier?: TokenVerifier,
  injectedActors?: SpaceActorResolver,
): Hono {
  const erasures = () => injectedService ?? spaceErasureService()
  const actors = () => injectedActors ?? spaceActorResolver()
  const verify = injectedVerifier ?? spaceTokenVerifier()
  const routes = new Hono()

  routes.use('*', async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
  })

  routes.post('/erasure-requests', async (c) => {
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    if (!isJsonRequest(c)) return problem(c, 'unsupported-media-type')
    const body = await readJson(c)
    const command = spaceCommand(c, body)
    if (exactObject(body, ['scope'])?.scope !== 'account' || !command) {
      return problem(c, 'invalid-request')
    }

    try {
      const personId = await actors().personFor(String(token.subject))
      const result = await erasures().erase({
        personId,
        requestId: c.req.header('x-request-id') ?? '',
        ...command,
      })
      if (result.replayed) c.header('Idempotent-Replay', 'true')
      return c.json(result.erasure)
    } catch (error) {
      return failure(c, error)
    }
  })

  return routes
}

function failure(c: Context, error: unknown) {
  if (error instanceof SpaceActorError) return problem(c, 'registration-incomplete')
  if (isObject(error) && error.code === 'AF412') {
    return error.detail === 'platform_staff'
      ? problem(c, 'account-has-platform-role')
      : problem(c, 'account-owns-organization')
  }
  return spaceFailure(c, error, OPERATION)
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
