/**
 * `/studio/v1/organizations/{organizationId}/clients/{personId}/intelligence/…`: what the
 * assistant left ready for a coach about a client, read, dismissed and confirmed by the
 * coach it was written for (`OP-ITL-007`, `OP-ITL-008`, `OP-ITL-009`; HU-STUDIO-093,
 * HU-STUDIO-094; ADR-057), what that coach was told about her and marked seen
 * (`OP-ITL-023`, `OP-ITL-013`; HU-STUDIO-089), what he asked not to be told about her
 * (`OP-ITL-013`) and whether the assistant watches her for him at all (`OP-ITL-025`;
 * HU-STUDIO-090). Under `/studio/v1/organizations/{organizationId}/intelligence/…`, how
 * much the assistant does for a professional in a gym, the most its owner allows and
 * whether it emails them about what waits there (`OP-ITL-014`, `OP-ITL-015`, `OP-ITL-026`;
 * HU-STUDIO-091).
 *
 * Whom the caller attends, whether she shares her training, which proposals are his,
 * whether one still waits and the access record are PostgreSQL's answers. This route
 * checks the shape of the request, carries the coach through and translates the answer:
 * nothing shared names the category it would take, and a client he does not attend, or a
 * proposal written for somebody else, is simply not there.
 *
 * A confirmation is the one command here that changes something of hers, and it decides
 * nothing of that either: whether he may adjust her plan or observe her session, and
 * whether the plan still asks what the proposal was written over, are answered where an
 * adjustment by hand is. A proposal the plan moved under comes back ended as `superseded`
 * with nothing written, and that is a 409 like any other that no longer waits.
 *
 * A level and a mute decide nothing here either: who is of the gym, who its owner is,
 * whether a level goes above the maximum and whom the coach attends are answered by
 * PostgreSQL. A mute names its kind in the path and has no body; muting is a PUT and
 * lifting a DELETE, so the same key never serves both.
 *
 * What he was told is read like her proposals: while she shares her training, recorded
 * before it answers, and only what was written to him. Marking one seen has no body and
 * asks for the same; her own notes and what she answered to them have no route here.
 *
 * Whether it watches her is one word PostgreSQL chose, read under the same conditions.
 * That she has not agreed to the use of AI comes with no date and no history, and there
 * is no route here to ask her for it: that is hers to decide, in her own application.
 *
 * What the assistant advised her during a session is read where the session is and under
 * the same conditions, recorded before it answers (`OP-ITL-032`; HU-STUDIO-096).
 *
 * The client is in the path on purpose. A proposal is never looked up across people: the
 * function is asked about one client, and answers only inside her.
 *
 * The session, origin, command and failure helpers repeat execution's and nutrition's on
 * purpose: one domain does not reach into another's handlers, and the request hash must
 * be computed the same way. CORS is the surface's, declared once in `surfaces.ts`.
 */

import { createHash, randomUUID } from 'node:crypto'

import { Hono, type Context } from 'hono'
import { getCookie } from 'hono/cookie'

import {
  STUDIO_SESSION_COOKIE,
  StudioSessionError,
  studioSessionService,
  trustedStudioWebUrl,
  type StudioSessionService,
} from '../../identity/index.js'
import {
  failScopeRequired,
  problem,
  requiredScope,
  type ApiErrorCode,
} from '../../../platform/http/index.js'
import type { StudioIntelligenceService } from '../application/index.js'
import { studioIntelligenceService } from '../dependencies.js'
import {
  confirmedChanges,
  DISMISSAL_REASONS,
  LEVELS,
  SIGNAL_KINDS,
  type ConfirmedChange,
  type DismissalReason,
  type IntelligenceLevel,
} from '../domain/index.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PROPOSALS = '/organizations/:organizationId/clients/:personId/intelligence/proposals'
const MUTES = '/organizations/:organizationId/clients/:personId/intelligence/mutes'
const NOTICES = '/organizations/:organizationId/clients/:personId/intelligence/notices'
const SESSION_TIPS =
  '/organizations/:organizationId/clients/:personId/intelligence/session-tips/:executionId'
const STATE = '/organizations/:organizationId/clients/:personId/intelligence/state'
const GYM = '/organizations/:organizationId/intelligence'
// What PostgreSQL may refuse of what he sent in a command, and where it is in the body.
const REFUSED_PARTS: Readonly<Record<string, { path: string; message: string }>> = {
  changes: {
    path: '/changes',
    message: 'A confirmation adjusts only the values the proposal brings, once each.',
  },
  value: {
    path: '/changes',
    message: 'The value must have the type and range its kind requires.',
  },
  observation: { path: '/observation', message: 'Only an observation takes other words.' },
  level: { path: '/level', message: 'A level is off, flags or proposes.' },
}

interface ConfirmationRequest {
  changes: ConfirmedChange[] | null
  observation: string | null
}

export function studioIntelligenceRoutes(
  injectedIntelligence?: StudioIntelligenceService,
  injectedSessions?: StudioSessionService,
): Hono {
  const studioOrigin = new URL(trustedStudioWebUrl()).origin
  const intelligence = () => injectedIntelligence ?? studioIntelligenceService()
  const sessions = () => injectedSessions ?? studioSessionService()
  const routes = new Hono()

  for (const scope of [
    `${GYM}/*`,
    '/organizations/:organizationId/clients/:personId/intelligence/*',
  ]) {
    routes.use(scope, async (c, next) => {
      await next()
      c.header('Vary', 'Origin')
      if (c.res.status >= 400) c.header('Cache-Control', 'no-store')
    })
  }

  // `OP-ITL-032`.
  routes.get(SESSION_TIPS, async (c) => {
    const ids = clientPath(c, studioOrigin)
    if (ids instanceof Response) return ids
    const executionId = c.req.param('executionId')
    if (!UUID.test(executionId)) return problem(c, 'invalid-request')
    try {
      const actor = await studioActor(c, sessions)
      if (actor instanceof Response) return actor
      const read = await intelligence().clientSessionTips({
        personId: actor.personId,
        ...ids,
        executionId,
        requestId: randomUUID(),
      })
      if (read.outcome === 'scope_required') return failScopeRequired(c, read.requiredScope)
      c.header('Cache-Control', 'private, no-store')
      return c.json({ data: read.tips })
    } catch (error) {
      return operationFailure(c, error)
    }
  })

  // `OP-ITL-007`.
  routes.get(PROPOSALS, async (c) => {
    const ids = clientPath(c, studioOrigin)
    if (ids instanceof Response) return ids
    try {
      const actor = await studioActor(c, sessions)
      if (actor instanceof Response) return actor
      const read = await intelligence().clientProposals({
        personId: actor.personId,
        ...ids,
        requestId: randomUUID(),
      })
      if (read.outcome === 'scope_required') return failScopeRequired(c, read.requiredScope)
      c.header('Cache-Control', 'private, no-store')
      return c.json({ data: read.proposals })
    } catch (error) {
      return operationFailure(c, error)
    }
  })

  // `OP-ITL-008`.
  routes.post(`${PROPOSALS}/:proposalId/dismissal`, async (c) => {
    const ids = clientPath(c, studioOrigin)
    if (ids instanceof Response) return ids
    const proposalId = c.req.param('proposalId')
    if (!UUID.test(proposalId)) return problem(c, 'invalid-request')
    const payload = await jsonPayload(c)
    if (payload instanceof Response) return payload
    const reason = dismissalReason(payload.value)
    if (!reason) return problem(c, 'validation-failed')
    const command = commandContext(c, { reason })
    if (!command) return problem(c, 'invalid-request')
    try {
      const actor = await studioActor(c, sessions)
      if (actor instanceof Response) return actor
      const dismissed = await intelligence().dismissClientProposal({
        personId: actor.personId,
        ...ids,
        proposalId,
        reason,
        ...command,
      })
      c.header('Cache-Control', 'no-store')
      if (dismissed.replayed) c.header('Idempotent-Replay', 'true')
      return c.json(dismissed.state)
    } catch (error) {
      return operationFailure(c, error)
    }
  })

  // `OP-ITL-009`.
  routes.post(`${PROPOSALS}/:proposalId/confirmation`, async (c) => {
    const ids = clientPath(c, studioOrigin)
    if (ids instanceof Response) return ids
    const proposalId = c.req.param('proposalId')
    if (!UUID.test(proposalId)) return problem(c, 'invalid-request')
    const payload = await jsonPayload(c)
    if (payload instanceof Response) return payload
    const sent = confirmationRequest(payload.value)
    if (!sent) return problem(c, 'validation-failed')
    // The same values in another order are the same request.
    const command = commandContext(c, {
      changes: sent.changes && [...sent.changes].sort((a, b) => a.kind.localeCompare(b.kind)),
      observation: sent.observation,
    })
    if (!command) return problem(c, 'invalid-request')
    try {
      const actor = await studioActor(c, sessions)
      if (actor instanceof Response) return actor
      const confirmed = await intelligence().confirmClientProposal({
        personId: actor.personId,
        ...ids,
        proposalId,
        ...sent,
        ...command,
      })
      // The plan moved since it was written: it ended as superseded and nothing entered.
      if (confirmed.state.status !== 'confirmed') return problem(c, 'conflict')
      c.header('Cache-Control', 'no-store')
      if (confirmed.replayed) c.header('Idempotent-Replay', 'true')
      return c.json(confirmed.state)
    } catch (error) {
      return operationFailure(c, error)
    }
  })

  // `OP-ITL-013`.
  routes.get(MUTES, async (c) => {
    const ids = clientPath(c, studioOrigin)
    if (ids instanceof Response) return ids
    try {
      const actor = await studioActor(c, sessions)
      if (actor instanceof Response) return actor
      const mutes = await intelligence().clientMutes({ personId: actor.personId, ...ids })
      c.header('Cache-Control', 'private, no-store')
      return c.json({ data: mutes })
    } catch (error) {
      return operationFailure(c, error)
    }
  })

  // `OP-ITL-013`. Muting is the PUT and lifting the DELETE: the path names the kind.
  const mute = (muted: boolean) => async (c: Context) => {
    const ids = clientPath(c, studioOrigin)
    if (ids instanceof Response) return ids
    const given = c.req.param('signalKind')
    const signalKind = SIGNAL_KINDS.find((one) => one === given)
    const command = commandContext(c, {})
    if (!signalKind || !command) return problem(c, 'invalid-request')
    try {
      const actor = await studioActor(c, sessions)
      if (actor instanceof Response) return actor
      const kept = await intelligence().setClientMute({
        personId: actor.personId,
        ...ids,
        signalKind,
        muted,
        ...command,
      })
      c.header('Cache-Control', 'no-store')
      if (kept.replayed) c.header('Idempotent-Replay', 'true')
      return c.json({ data: kept.value })
    } catch (error) {
      return operationFailure(c, error)
    }
  }
  routes.put(`${MUTES}/:signalKind`, mute(true))
  routes.delete(`${MUTES}/:signalKind`, mute(false))

  // `OP-ITL-023`.
  routes.get(NOTICES, async (c) => {
    const ids = clientPath(c, studioOrigin)
    if (ids instanceof Response) return ids
    try {
      const actor = await studioActor(c, sessions)
      if (actor instanceof Response) return actor
      const read = await intelligence().clientNotices({
        personId: actor.personId,
        ...ids,
        requestId: randomUUID(),
      })
      if (read.outcome === 'scope_required') return failScopeRequired(c, read.requiredScope)
      c.header('Cache-Control', 'private, no-store')
      return c.json({ data: read.notices })
    } catch (error) {
      return operationFailure(c, error)
    }
  })

  // `OP-ITL-025`.
  routes.get(STATE, async (c) => {
    const ids = clientPath(c, studioOrigin)
    if (ids instanceof Response) return ids
    try {
      const actor = await studioActor(c, sessions)
      if (actor instanceof Response) return actor
      const read = await intelligence().clientState({
        personId: actor.personId,
        ...ids,
        requestId: randomUUID(),
      })
      if (read.outcome === 'scope_required') return failScopeRequired(c, read.requiredScope)
      c.header('Cache-Control', 'private, no-store')
      return c.json({ state: read.state })
    } catch (error) {
      return operationFailure(c, error)
    }
  })

  // `OP-ITL-013`. It has no body: the path names the notice.
  routes.post(`${NOTICES}/:noticeId/acknowledgement`, async (c) => {
    const ids = clientPath(c, studioOrigin)
    if (ids instanceof Response) return ids
    const noticeId = c.req.param('noticeId')
    const command = commandContext(c, {})
    if (!UUID.test(noticeId) || !command) return problem(c, 'invalid-request')
    try {
      const actor = await studioActor(c, sessions)
      if (actor instanceof Response) return actor
      const seen = await intelligence().acknowledgeClientNotice({
        personId: actor.personId,
        ...ids,
        noticeId,
        ...command,
      })
      c.header('Cache-Control', 'no-store')
      if (seen.replayed) c.header('Idempotent-Replay', 'true')
      return c.json(seen.value)
    } catch (error) {
      return operationFailure(c, error)
    }
  })

  // `OP-ITL-014`.
  routes.get(`${GYM}/level`, async (c) => {
    const ids = organizationPath(c, studioOrigin)
    if (ids instanceof Response) return ids
    try {
      const actor = await studioActor(c, sessions)
      if (actor instanceof Response) return actor
      const theirs = await intelligence().professionalLevel({ personId: actor.personId, ...ids })
      c.header('Cache-Control', 'private, no-store')
      return c.json(theirs)
    } catch (error) {
      return operationFailure(c, error)
    }
  })

  // `OP-ITL-014`.
  routes.put(`${GYM}/level`, async (c) => {
    const sent = await levelCommand(c, studioOrigin)
    if (sent instanceof Response) return sent
    try {
      const actor = await studioActor(c, sessions)
      if (actor instanceof Response) return actor
      const set = await intelligence().setProfessionalLevel({ personId: actor.personId, ...sent })
      c.header('Cache-Control', 'no-store')
      if (set.replayed) c.header('Idempotent-Replay', 'true')
      return c.json(set.value)
    } catch (error) {
      return operationFailure(c, error)
    }
  })

  // `OP-ITL-026`.
  routes.get(`${GYM}/daily-email`, async (c) => {
    const ids = organizationPath(c, studioOrigin)
    if (ids instanceof Response) return ids
    try {
      const actor = await studioActor(c, sessions)
      if (actor instanceof Response) return actor
      const theirs = await intelligence().professionalDailyEmail({
        personId: actor.personId,
        ...ids,
      })
      c.header('Cache-Control', 'private, no-store')
      return c.json(theirs)
    } catch (error) {
      return operationFailure(c, error)
    }
  })

  // `OP-ITL-026`.
  routes.put(`${GYM}/daily-email`, async (c) => {
    const sent = await dailyEmailCommand(c, studioOrigin)
    if (sent instanceof Response) return sent
    try {
      const actor = await studioActor(c, sessions)
      if (actor instanceof Response) return actor
      const set = await intelligence().setProfessionalDailyEmail({
        personId: actor.personId,
        ...sent,
      })
      c.header('Cache-Control', 'no-store')
      if (set.replayed) c.header('Idempotent-Replay', 'true')
      return c.json(set.value)
    } catch (error) {
      return operationFailure(c, error)
    }
  })

  // `OP-ITL-015`.
  routes.get(`${GYM}/maximum-level`, async (c) => {
    const ids = organizationPath(c, studioOrigin)
    if (ids instanceof Response) return ids
    try {
      const actor = await studioActor(c, sessions)
      if (actor instanceof Response) return actor
      const level = await intelligence().organizationLevel({ personId: actor.personId, ...ids })
      c.header('Cache-Control', 'private, no-store')
      return c.json({ level })
    } catch (error) {
      return operationFailure(c, error)
    }
  })

  // `OP-ITL-015`.
  routes.put(`${GYM}/maximum-level`, async (c) => {
    const sent = await levelCommand(c, studioOrigin)
    if (sent instanceof Response) return sent
    try {
      const actor = await studioActor(c, sessions)
      if (actor instanceof Response) return actor
      const set = await intelligence().setOrganizationLevel({ personId: actor.personId, ...sent })
      c.header('Cache-Control', 'no-store')
      if (set.replayed) c.header('Idempotent-Replay', 'true')
      return c.json({ level: set.value })
    } catch (error) {
      return operationFailure(c, error)
    }
  })

  return routes
}

function organizationPath(c: Context, origin: string) {
  if (c.req.header('origin') !== origin) return problem(c, 'forbidden')
  const organizationId = c.req.param('organizationId')
  return organizationId && UUID.test(organizationId)
    ? { organizationId }
    : problem(c, 'invalid-request')
}

/** A command that sets a level, theirs or the gym's: the gym, the level and its receipt. */
async function levelCommand(c: Context, origin: string) {
  const ids = organizationPath(c, origin)
  if (ids instanceof Response) return ids
  const payload = await jsonPayload(c)
  if (payload instanceof Response) return payload
  const level = levelOf(payload.value)
  if (!level) return problem(c, 'validation-failed')
  const command = commandContext(c, { level })
  return command ? { ...ids, level, ...command } : problem(c, 'invalid-request')
}

/** The one level a body names, or undefined when the body is anything else. */
function levelOf(body: unknown): IntelligenceLevel | undefined {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return undefined
  if (Object.keys(body).some((key) => key !== 'level') || !('level' in body)) return undefined
  return LEVELS.find((level) => level === body.level)
}

/** A command that turns the daily email of a gym: the gym, on or off, and its receipt. */
async function dailyEmailCommand(c: Context, origin: string) {
  const ids = organizationPath(c, origin)
  if (ids instanceof Response) return ids
  const payload = await jsonPayload(c)
  if (payload instanceof Response) return payload
  const enabled = enabledOf(payload.value)
  if (enabled === undefined) return problem(c, 'validation-failed')
  const command = commandContext(c, { enabled })
  return command ? { ...ids, enabled, ...command } : problem(c, 'invalid-request')
}

/** On or off, as a body says it, or undefined when the body is anything else. */
function enabledOf(body: unknown): boolean | undefined {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return undefined
  if (Object.keys(body).some((key) => key !== 'enabled') || !('enabled' in body)) return undefined
  return typeof body.enabled === 'boolean' ? body.enabled : undefined
}

function clientPath(c: Context, origin: string) {
  if (c.req.header('origin') !== origin) return problem(c, 'forbidden')
  const organizationId = c.req.param('organizationId')
  const subjectPersonId = c.req.param('personId')
  return organizationId &&
    UUID.test(organizationId) &&
    subjectPersonId &&
    UUID.test(subjectPersonId)
    ? { organizationId, subjectPersonId }
    : problem(c, 'invalid-request')
}

async function studioActor(c: Context, sessions: () => StudioSessionService) {
  const token = getCookie(c, STUDIO_SESSION_COOKIE)
  if (!token) return problem(c, 'unauthenticated', 'missing session cookie')
  try {
    const actor = await sessions().resolveActor(token)
    return actor.personId ? { personId: actor.personId } : problem(c, 'registration-incomplete')
  } catch (error) {
    if (error instanceof StudioSessionError) return problem(c, error.code)
    throw error
  }
}

/** The one reason a dismissal names, or undefined when the body is anything else. */
function dismissalReason(body: unknown): DismissalReason | undefined {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return undefined
  if (Object.keys(body).some((key) => key !== 'reason') || !('reason' in body)) return undefined
  return DISMISSAL_REASONS.find((reason) => reason === body.reason)
}

/** What a confirmation brings: nothing, his values or his words. Undefined for anything else. */
function confirmationRequest(body: unknown): ConfirmationRequest | undefined {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return undefined
  if (Object.keys(body).some((key) => key !== 'changes' && key !== 'observation')) return undefined
  const changes = 'changes' in body ? confirmedChanges(body.changes) : null
  const observation = 'observation' in body ? confirmedWords(body.observation) : null
  if (changes === undefined || observation === undefined) return undefined
  // An adjustment takes values and an observation takes words: no proposal takes both.
  return changes && observation ? undefined : { changes, observation }
}

/** His words for an observation, trimmed: as long as one written by hand may be. */
function confirmedWords(sent: unknown): string | undefined {
  if (typeof sent !== 'string') return undefined
  const words = sent.trim()
  const length = [...words].length
  return length >= 1 && length <= 2000 ? words : undefined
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

function commandContext(c: Context, request: object) {
  const idempotencyKey = c.req.header('idempotency-key')
  const commandId = c.req.header('command-id')
  if (!idempotencyKey || !UUID_V4.test(idempotencyKey) || !commandId || !UUID_V7.test(commandId)) {
    return undefined
  }
  return {
    idempotencyKey,
    commandId,
    // Method, path and body feed the hash: the same key for another request is refused.
    requestHash: createHash('sha256')
      .update(
        JSON.stringify({ method: c.req.method.toUpperCase(), path: c.req.path, resource: request }),
      )
      .digest(),
  }
}

function operationFailure(c: Context, error: unknown) {
  if (error instanceof StudioSessionError) return problem(c, error.code)
  const scope = requiredScope(error)
  if (scope) return failScopeRequired(c, scope)
  const code = databaseErrorCode(error)
  if (code === 'idempotency-in-progress') c.header('Retry-After', '1')
  const issues = code === 'validation-failed' ? refusedParts(error) : undefined
  if (issues) {
    return c.json(
      {
        type: 'https://errors.allfit.invalid/validation-failed',
        title: 'The request does not satisfy the contract',
        status: 422,
        request_id: randomUUID(),
        errors: issues,
      },
      422,
      { 'Content-Type': 'application/problem+json' },
    )
  }
  if (code) return problem(c, code)
  console.error('[studio-intelligence] operation failed')
  return problem(c, 'upstream-unavailable')
}

/** The parts of the request PostgreSQL named in its refusal; anything else is not repeated. */
function refusedParts(error: unknown) {
  if (typeof error !== 'object' || error === null || !('detail' in error)) return undefined
  if (typeof error.detail !== 'string') return undefined
  let named: unknown
  try {
    named = JSON.parse(error.detail)
  } catch {
    return undefined
  }
  if (!Array.isArray(named)) return undefined
  const codes: unknown[] = named
  const issues = codes.flatMap((code) => {
    if (typeof code !== 'string' || !Object.hasOwn(REFUSED_PARTS, code)) return []
    const part = REFUSED_PARTS[code]
    return part ? [{ code, ...part }] : []
  })
  return issues.length > 0 ? issues : undefined
}

function databaseErrorCode(error: unknown): ApiErrorCode | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  const sqlState = typeof error.code === 'string' ? error.code : undefined
  // Not attending her, and a proposal written for somebody else, read the same.
  if (sqlState === 'P0002') return 'not-found'
  if (sqlState === '42501') return 'forbidden'
  if (sqlState === '22023' || sqlState === '22P02' || sqlState === '23514') {
    return 'validation-failed'
  }
  // It no longer waits, there is no session to write it on, the level is above the
  // maximum of the gym, or the key was used for another request.
  if (sqlState === '55000' || sqlState === '23505') return 'conflict'
  if (sqlState === '40001') return 'idempotency-in-progress'
  if (sqlState === 'AF424') return 'service-paused'
  return undefined
}
