/**
 * `/space/v1/intelligence`: the person's AI consent and her weekly summaries
 * (`OP-ITL-001..006`; HU-SP-124 to HU-SP-127; ADR-053), and the proposals over her own
 * routine, read, dismissed and applied (`OP-ITL-010` to `OP-ITL-012`; HU-SP-130; ADR-057),
 * how much she asked to be told (`OP-ITL-018`, `OP-ITL-020`; HU-SP-132), and the notes
 * written to her and what the assistant knows about her (`OP-ITL-016`, `OP-ITL-017`,
 * `OP-ITL-019`; HU-SP-129, HU-SP-133), and what her professional confirmed for her, with
 * its explanation and how it went (`OP-ITL-024`; HU-SP-131).
 *
 * The token is verified and resolved to a person; nothing in a request can name whose
 * consent or whose week this is. Structure is checked here and answers 400; a version
 * that is not the text in force, or a week she may not ask about, is 422, from the
 * service or from PostgreSQL alike.
 *
 * The withdrawal and the deletion have no body: their request hash covers the method and
 * the path, as every Space command's does, so two commands never hash the same.
 *
 * **Applying a proposal decides nothing here.** Whether the routine is hers, whether it
 * moved since the proposal was written and what is published are PostgreSQL's answers. One
 * the plan moved under comes back ended as `superseded` with nothing written, and that is
 * a 409 like any other that no longer waits. A routine with changes she has not published
 * is a 409 of its own, because she can publish or discard them and apply it again.
 *
 * **Her level and her mutes are hers alone.** A level is one of three and a mute names one
 * kind of signal, in the path, with no body: muting is a PUT and lifting a DELETE, so the
 * same key never serves both. Neither takes her consent back, and no route of a
 * professional reads either.
 *
 * **A note is answered, deleted and paged by its id, and nothing here decides whose it
 * is.** Which notes are hers, what three «no me sirve» in a row mute and what forgetting a
 * proposal keeps are PostgreSQL's answers; one that still waits is a 409, because she
 * decides it first. Deleting and forgetting answer 204 with nothing to read back.
 *
 * **A summary that cannot be given is 503 and says nothing else.** Which rule a refused
 * answer broke is logged as a closed value for whoever operates this; what the model
 * wrote is never logged and never reaches her.
 *
 * **A meal is asked for and added, and neither names a food** (`OP-ITL-028`, `OP-ITL-029`;
 * HU-SP-135). The request says the zone, the language and which meal of the day; adding
 * names the suggestion in the path and the zone. What was eaten is what PostgreSQL kept.
 *
 * **What is said between two sets is worked out on her device** (`OP-ITL-030`,
 * `OP-ITL-031`; HU-SP-136). It reads here what it cannot know and leaves here what it said;
 * a tip whose load does not go the way its kind says is refused as a malformed request.
 */

import { MEAL_TYPES, type MealType } from '@allfitone/meal-suggestion'
import { LANGUAGES, type Language } from '@allfitone/weekly-summary'
import { Hono, type Context } from 'hono'

import { problem } from '../../../platform/http/index.js'
import {
  exactObject,
  isCalendarDate,
  isJsonRequest,
  onlyQueryKeys,
  pageSize,
  readJson,
  spaceCommand,
  spaceFailure,
  spaceTokenVerifier,
  verifiedSpaceToken,
  type TokenVerifier,
} from '../../../platform/http/space-requests.js'
import {
  SpaceActorError,
  spaceActorResolver,
  type SpaceActorResolver,
} from '../../identity/index.js'
import type { SpaceIntelligenceService } from '../application/index.js'
import { spaceIntelligenceService } from '../dependencies.js'
import {
  confirmedChanges,
  ConsentRequired,
  ConsentTextNotInForce,
  DISMISSAL_REASONS,
  LEVELS,
  MealCeilingReached,
  MealSuggestionDisposed,
  MealSuggestionUnavailable,
  NOTE_REACTIONS,
  RoutineHasUnpublishedChanges,
  SESSION_TIP_KINDS,
  SESSION_TIPS_AT_MOST,
  SIGNAL_KINDS,
  SummaryCeilingReached,
  SummaryDisposed,
  SummaryUnavailable,
  type SessionTip,
} from '../domain/index.js'

const OPERATION = 'space-intelligence'
const CONSENT_VERSION = /^\d{4}-\d{2}-\d{2}$/
const IANA_TIME_ZONE = /^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+)$/
const MAX_TIME_ZONE = 100
const SUMMARY_PAGE = { default: 20, maximum: 50 }
const SUMMARY_QUERY = new Set(['limit', 'cursor'])
const NOTE_PAGE = { default: 20, maximum: 50 }
const NO_QUERY: ReadonlySet<string> = new Set()
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function spaceIntelligenceRoutes(
  injectedService?: SpaceIntelligenceService,
  injectedVerifier?: TokenVerifier,
  injectedActors?: SpaceActorResolver,
): Hono {
  const intelligence = () => injectedService ?? spaceIntelligenceService()
  const actors = () => injectedActors ?? spaceActorResolver()
  const verify = injectedVerifier ?? spaceTokenVerifier()
  const routes = new Hono()

  // `OP-ITL-003`.
  routes.get('/intelligence/consent', async (c) => {
    c.header('Cache-Control', 'private, no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')

    try {
      const personId = await actors().personFor(token.subject)
      return c.json(
        await intelligence().readConsent({
          personId,
          requestId: c.req.header('x-request-id') ?? '',
        }),
      )
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-001`.
  routes.put('/intelligence/consent', async (c) => {
    c.header('Cache-Control', 'no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    if (!isJsonRequest(c)) return problem(c, 'unsupported-media-type')

    const body = await readJson(c)
    const version = exactObject(body, ['version'])?.version
    const command = spaceCommand(c, body)
    if (typeof version !== 'string' || !CONSENT_VERSION.test(version) || !command) {
      return problem(c, 'invalid-request')
    }

    try {
      const personId = await actors().personFor(token.subject)
      return c.json(await intelligence().giveConsent({ personId, version, ...command }))
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-002`.
  routes.post('/intelligence/consent/withdrawal', async (c) => {
    c.header('Cache-Control', 'no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')

    const command = spaceCommand(c, {})
    if (!command) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      return c.json(await intelligence().withdrawConsent({ personId, ...command }))
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-005`.
  routes.get('/intelligence/weekly-summaries', async (c) => {
    c.header('Cache-Control', 'private, no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')

    const limit = pageSize(c.req.query('limit'), SUMMARY_PAGE.maximum, SUMMARY_PAGE.default)
    const before = cursorValue(c.req.query('cursor'), isCalendarDate)
    if (!onlyQueryKeys(c, SUMMARY_QUERY) || limit === undefined || before === undefined) {
      return problem(c, 'invalid-request')
    }

    try {
      const personId = await actors().personFor(token.subject)
      const page = await intelligence().listWeeklySummaries({
        personId,
        before,
        limit,
        requestId: c.req.header('x-request-id') ?? '',
      })
      return c.json({
        data: page.data,
        page: { next_cursor: cursorBefore(page.nextBefore), has_more: page.nextBefore !== null },
      })
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-004`.
  routes.post('/intelligence/weekly-summaries', async (c) => {
    c.header('Cache-Control', 'no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    if (!isJsonRequest(c)) return problem(c, 'unsupported-media-type')

    const body = await readJson(c)
    const asked = summaryRequest(body)
    const command = spaceCommand(c, body)
    if (!asked || !command) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      return c.json(await intelligence().requestWeeklySummary({ personId, ...asked, ...command }))
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-006`.
  routes.delete('/intelligence/weekly-summaries/:weekStartsOn', async (c) => {
    c.header('Cache-Control', 'no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')

    const weekStartsOn = c.req.param('weekStartsOn')
    const command = spaceCommand(c, {})
    if (!isCalendarDate(weekStartsOn) || !command) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      await intelligence().deleteWeeklySummary({ personId, weekStartsOn, ...command })
      return c.body(null, 204)
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-028`.
  routes.post('/intelligence/meal-suggestions', async (c) => {
    c.header('Cache-Control', 'no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    if (!isJsonRequest(c)) return problem(c, 'unsupported-media-type')

    const body = await readJson(c)
    const asked = mealRequest(body)
    const command = spaceCommand(c, body)
    if (!asked || !command) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      return c.json(await intelligence().requestMealSuggestion({ personId, ...asked, ...command }))
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-029`.
  routes.post('/intelligence/meal-suggestions/:suggestionId/meal', async (c) => {
    c.header('Cache-Control', 'no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    if (!isJsonRequest(c)) return problem(c, 'unsupported-media-type')

    const suggestionId = c.req.param('suggestionId')
    const body = await readJson(c)
    const timezone = timeZone(exactObject(body, ['timezone'])?.timezone)
    const command = spaceCommand(c, body)
    if (!UUID.test(suggestionId) || !timezone || !command) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      const meal = await intelligence().addSuggestedMeal({
        personId,
        suggestionId,
        timezone,
        ...command,
      })
      // The same validator nutrition answers, so she can correct the meal straight away.
      c.header('ETag', `"nutrition-meal:${meal.id}:r${String(meal.revision_number)}"`)
      c.header('Location', `/space/v1/nutrition/meals/${meal.id}`)
      return c.json(meal, 201)
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-011`.
  routes.get('/intelligence/proposals', async (c) => {
    c.header('Cache-Control', 'private, no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    if (!onlyQueryKeys(c, NO_QUERY)) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      return c.json({ data: await intelligence().listMyProposals({ personId }) })
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-024`.
  routes.get('/intelligence/changes', async (c) => {
    c.header('Cache-Control', 'private, no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    if (!onlyQueryKeys(c, NO_QUERY)) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      return c.json({ data: await intelligence().listMyConfirmedChanges({ personId }) })
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-012`.
  routes.post('/intelligence/proposals/:proposalId/dismissal', async (c) => {
    c.header('Cache-Control', 'no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    if (!isJsonRequest(c)) return problem(c, 'unsupported-media-type')

    const proposalId = c.req.param('proposalId')
    const body = await readJson(c)
    const given = exactObject(body, ['reason'])?.reason
    const reason = DISMISSAL_REASONS.find((one) => one === given)
    const command = spaceCommand(c, body)
    if (!UUID.test(proposalId) || !reason || !command) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      const dismissed = await intelligence().dismissMyProposal({
        personId,
        proposalId,
        reason,
        ...command,
      })
      if (dismissed.replayed) c.header('Idempotent-Replay', 'true')
      return c.json(dismissed.state)
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-010`.
  routes.post('/intelligence/proposals/:proposalId/confirmation', async (c) => {
    c.header('Cache-Control', 'no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    if (!isJsonRequest(c)) return problem(c, 'unsupported-media-type')

    const proposalId = c.req.param('proposalId')
    const fields = exactObject(await readJson(c), [], ['changes'])
    const changes = fields && 'changes' in fields ? confirmedChanges(fields.changes) : null
    // The same values in another order are the same request.
    const sorted = changes && [...changes].sort((a, b) => a.kind.localeCompare(b.kind))
    const command = spaceCommand(c, { changes: sorted ?? null })
    if (!UUID.test(proposalId) || !fields || changes === undefined || !command) {
      return problem(c, 'invalid-request')
    }

    try {
      const personId = await actors().personFor(token.subject)
      const confirmed = await intelligence().confirmMyProposal({
        personId,
        proposalId,
        changes,
        ...command,
      })
      // Her routine moved since it was written: it ended as superseded and nothing entered.
      if (confirmed.state.status !== 'confirmed') return problem(c, 'conflict')
      if (confirmed.replayed) c.header('Idempotent-Replay', 'true')
      return c.json(confirmed.state)
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-020`.
  routes.get('/intelligence/level', async (c) => {
    c.header('Cache-Control', 'private, no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    if (!onlyQueryKeys(c, NO_QUERY)) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      return c.json({ level: await intelligence().readMyLevel({ personId }) })
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-020`.
  routes.put('/intelligence/level', async (c) => {
    c.header('Cache-Control', 'no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    if (!isJsonRequest(c)) return problem(c, 'unsupported-media-type')

    const body = await readJson(c)
    const given = exactObject(body, ['level'])?.level
    const level = LEVELS.find((one) => one === given)
    const command = spaceCommand(c, body)
    if (!level || !command) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      const set = await intelligence().setMyLevel({ personId, level, ...command })
      if (set.replayed) c.header('Idempotent-Replay', 'true')
      return c.json({ level: set.value })
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-018`.
  routes.get('/intelligence/mutes', async (c) => {
    c.header('Cache-Control', 'private, no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    if (!onlyQueryKeys(c, NO_QUERY)) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      return c.json({ data: await intelligence().listMyMutes({ personId }) })
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-018`. Muting is the PUT and lifting the DELETE: the path names the kind.
  const mute = (muted: boolean) => async (c: Context) => {
    c.header('Cache-Control', 'no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')

    const given = c.req.param('signalKind')
    const signalKind = SIGNAL_KINDS.find((one) => one === given)
    const command = spaceCommand(c, {})
    if (!signalKind || !command) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      const kept = await intelligence().setMyMute({ personId, signalKind, muted, ...command })
      if (kept.replayed) c.header('Idempotent-Replay', 'true')
      return c.json({ data: kept.value })
    } catch (error) {
      return failure(c, error)
    }
  }
  routes.put('/intelligence/mutes/:signalKind', mute(true))
  routes.delete('/intelligence/mutes/:signalKind', mute(false))

  // `OP-ITL-016`.
  routes.get('/intelligence/notes', async (c) => {
    c.header('Cache-Control', 'private, no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')

    const limit = pageSize(c.req.query('limit'), NOTE_PAGE.maximum, NOTE_PAGE.default)
    const before = cursorValue(c.req.query('cursor'), (value) => UUID.test(value))
    if (!onlyQueryKeys(c, SUMMARY_QUERY) || limit === undefined || before === undefined) {
      return problem(c, 'invalid-request')
    }

    try {
      const personId = await actors().personFor(token.subject)
      const page = await intelligence().listMyNotes({ personId, before, limit })
      return c.json({
        data: page.data,
        page: { next_cursor: cursorBefore(page.nextBefore), has_more: page.nextBefore !== null },
      })
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-016`.
  routes.delete('/intelligence/notes/:noteId', async (c) => {
    c.header('Cache-Control', 'no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')

    const noteId = c.req.param('noteId')
    const command = spaceCommand(c, {})
    if (!UUID.test(noteId) || !command) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      const deleted = await intelligence().deleteMyNote({ personId, noteId, ...command })
      if (deleted.replayed) c.header('Idempotent-Replay', 'true')
      return c.body(null, 204)
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-017`.
  routes.put('/intelligence/notes/:noteId/reaction', async (c) => {
    c.header('Cache-Control', 'no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    if (!isJsonRequest(c)) return problem(c, 'unsupported-media-type')

    const noteId = c.req.param('noteId')
    const body = await readJson(c)
    const given = exactObject(body, ['reaction'])?.reaction
    const reaction = NOTE_REACTIONS.find((one) => one === given)
    const command = spaceCommand(c, body)
    if (!UUID.test(noteId) || !reaction || !command) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      const answer = await intelligence().reactToMyNote({ personId, noteId, reaction, ...command })
      if (answer.replayed) c.header('Idempotent-Replay', 'true')
      return c.json(answer.value)
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-019`.
  routes.get('/intelligence/memory', async (c) => {
    c.header('Cache-Control', 'private, no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    if (!onlyQueryKeys(c, NO_QUERY)) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      return c.json(await intelligence().readMyMemory({ personId }))
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-019`. One that still waits is a 409: she says yes or no to it first.
  routes.delete('/intelligence/proposals/:proposalId', async (c) => {
    c.header('Cache-Control', 'no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')

    const proposalId = c.req.param('proposalId')
    const command = spaceCommand(c, {})
    if (!UUID.test(proposalId) || !command) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      const forgotten = await intelligence().forgetMyProposal({ personId, proposalId, ...command })
      if (forgotten.replayed) c.header('Idempotent-Replay', 'true')
      return c.body(null, 204)
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-030`.
  routes.get('/intelligence/session-tips/:executionId', async (c) => {
    c.header('Cache-Control', 'private, no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    const executionId = c.req.param('executionId')
    if (!UUID.test(executionId) || !onlyQueryKeys(c, NO_QUERY)) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      return c.json(await intelligence().readSessionTips({ personId, executionId }))
    } catch (error) {
      return failure(c, error)
    }
  })

  // `OP-ITL-031`.
  routes.put('/intelligence/session-tips/:executionId', async (c) => {
    c.header('Cache-Control', 'no-store')
    const token = await verifiedSpaceToken(c, verify)
    if (!token) return problem(c, 'unauthenticated')
    if (!isJsonRequest(c)) return problem(c, 'unsupported-media-type')

    const executionId = c.req.param('executionId')
    const body = await readJson(c)
    const tips = sessionTips(exactObject(body, ['tips'])?.tips)
    const command = spaceCommand(c, body)
    if (!UUID.test(executionId) || !tips || !command) return problem(c, 'invalid-request')

    try {
      const personId = await actors().personFor(token.subject)
      const kept = await intelligence().keepSessionTips({
        personId,
        executionId,
        tips,
        ...command,
      })
      if (kept.replayed) c.header('Idempotent-Replay', 'true')
      return c.body(null, 204)
    } catch (error) {
      return failure(c, error)
    }
  })

  return routes
}

/** The whole list, or nothing when one of them is not a tip. */
function sessionTips(given: unknown): SessionTip[] | undefined {
  if (!Array.isArray(given) || given.length > SESSION_TIPS_AT_MOST) return undefined
  const tips = given.flatMap((one: unknown) => sessionTip(one) ?? [])
  return tips.length === given.length ? tips : undefined
}

function sessionTip(given: unknown): SessionTip | undefined {
  const tip = exactObject(given, [
    'movement_id',
    'kind',
    'after_set',
    'load_value',
    'suggested_load_value',
    'load_unit_code',
    'target_reps',
    'achieved_reps',
    'answer',
  ])
  const kind = SESSION_TIP_KINDS.find((one) => one === tip?.kind)
  if (!tip || !kind) return undefined
  const { movement_id, after_set, load_value, load_unit_code, answer } = tip
  const suggested = tip.suggested_load_value
  if (typeof movement_id !== 'string' || !UUID.test(movement_id)) return undefined
  if (!isWhole(after_set, 0, 100) || !isLoad(load_value)) return undefined
  if (load_unit_code !== 'kg' && load_unit_code !== 'lb') return undefined
  if (suggested !== null && !isLoad(suggested)) return undefined
  if (!goesItsWay(kind, load_value, suggested)) return undefined
  if (tip.target_reps !== null && !isWhole(tip.target_reps, 1, 9999)) return undefined
  if (tip.achieved_reps !== null && !isWhole(tip.achieved_reps, 0, 9999)) return undefined
  if (answer !== null && answer !== 'used' && answer !== 'kept') return undefined
  if (answer !== null && suggested === null) return undefined
  return {
    movement_id,
    kind,
    after_set,
    load_value,
    suggested_load_value: suggested,
    load_unit_code,
    target_reps: tip.target_reps,
    achieved_reps: tip.achieved_reps,
    answer,
  }
}

function goesItsWay(kind: SessionTip['kind'], load: number, suggested: number | null): boolean {
  if (kind === 'start' || kind === 'raise') return suggested !== null && suggested > load
  if (kind === 'lower') return suggested !== null && suggested < load
  return suggested === null
}

function isWhole(value: unknown, least: number, most: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= least && value <= most
}

/** Two decimals, as it is kept: a finer one could be rounded onto the load it moves from. */
function isLoad(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    value > 0 &&
    value <= 99999 &&
    Math.abs(value * 100 - Math.round(value * 100)) < 1e-6
  )
}

/** The body of a request for a summary, or undefined when it is not one. */
function summaryRequest(
  body: unknown,
): { weekStartsOn: string; timezone: string; language: Language } | undefined {
  const fields = exactObject(body, ['week_starts_on', 'timezone', 'language'])
  if (!fields) return undefined
  const { week_starts_on: weekStartsOn, language } = fields
  if (typeof weekStartsOn !== 'string' || !isCalendarDate(weekStartsOn)) return undefined
  const timezone = timeZone(fields.timezone)
  const known = LANGUAGES.find((one) => one === language)
  return timezone && known ? { weekStartsOn, timezone, language: known } : undefined
}

/** A zone by its IANA name; whether it exists is PostgreSQL's to say, and answers 422. */
function timeZone(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > MAX_TIME_ZONE) return undefined
  return IANA_TIME_ZONE.test(value) ? value : undefined
}

function mealRequest(
  body: unknown,
): { timezone: string; language: Language; mealType: MealType } | undefined {
  const fields = exactObject(body, ['timezone', 'language', 'meal_type'])
  if (!fields) return undefined
  const timezone = timeZone(fields.timezone)
  const language = LANGUAGES.find((one) => one === fields.language)
  const mealType = MEAL_TYPES.find((one) => one === fields.meal_type)
  return timezone && language && mealType ? { timezone, language, mealType } : undefined
}

/** The cursor is opaque to the device: the week, or the note, the next page starts before. */
function cursorBefore(last: string | null): string | null {
  return last === null
    ? null
    : Buffer.from(JSON.stringify({ before: last }), 'utf8').toString('base64url')
}

/** Null without a cursor; undefined when the cursor is not one of ours for this list. */
function cursorValue(
  cursor: string | undefined,
  ours: (value: string) => boolean,
): string | null | undefined {
  if (cursor === undefined) return null
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
    const before = exactObject(parsed, ['before'])?.before
    return typeof before === 'string' && ours(before) ? before : undefined
  } catch {
    return undefined
  }
}

function failure(c: Context, error: unknown): Response {
  if (error instanceof SpaceActorError) return problem(c, error.code)
  if (error instanceof ConsentTextNotInForce) {
    return problem(c, 'validation-failed', 'This consent text is not the one in force')
  }
  if (error instanceof ConsentRequired) return problem(c, 'consent-required')
  if (error instanceof RoutineHasUnpublishedChanges) return problem(c, 'unpublished-changes')
  if (error instanceof SummaryCeilingReached) {
    return problem(c, 'rate-limited', undefined, { renews_at: error.renewsAt })
  }
  if (error instanceof SummaryDisposed) return problem(c, 'command-effect-disposed')
  if (error instanceof SummaryUnavailable) {
    console.warn('[space-intelligence] weekly summary unavailable', { reason: error.reason })
    return problem(c, 'upstream-unavailable')
  }
  if (error instanceof MealCeilingReached) {
    return problem(c, 'rate-limited', undefined, { renews_at: error.renewsAt })
  }
  if (error instanceof MealSuggestionDisposed) return problem(c, 'command-effect-disposed')
  if (error instanceof MealSuggestionUnavailable) {
    console.warn('[space-intelligence] meal suggestion unavailable', { reason: error.reason })
    return problem(c, 'upstream-unavailable')
  }
  return spaceFailure(c, error, OPERATION)
}
