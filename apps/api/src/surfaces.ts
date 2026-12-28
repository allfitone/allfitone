/**
 * Mounts the REST surfaces.
 *
 * A surface is a view of the domain, not a domain. Each domain's handlers are
 * grouped by surface and mounted under its prefix; the logic lives in
 * `application/` and is never duplicated across surfaces.
 *
 * Each surface validates that the token's `client_id` belongs to it: a token
 * issued for Space does not operate on /backoffice/v1 even if the person exists.
 * That rejection is `wrong-surface` 403. `/site/v1` is the exception: www.allfit.one has
 * no accounts, so its one route takes no token (`domains/contact`).
 */

import { cors } from 'hono/cors'
import type { Hono } from 'hono'

import {
  backofficeCatalogReadRoutes,
  backofficeCatalogRoutes,
  backofficeGlobalCatalogueRoutes,
  catalogMovementRoutes,
  studioCatalogReadRoutes,
  studioCatalogRoutes,
  studioMovementRoutes,
} from './domains/catalog/index.js'
import { siteContactRoutes, siteWebOrigin } from './domains/contact/index.js'
import {
  spaceExecutionRoutes,
  spaceHistoryImportRoutes,
  studioExecutionRoutes,
} from './domains/execution/index.js'
import { spaceIntelligenceRoutes, studioIntelligenceRoutes } from './domains/intelligence/index.js'
import { spaceNutritionRoutes, studioNutritionRoutes } from './domains/nutrition/index.js'
import {
  backofficeAccountRecoveryRoutes,
  backofficeCredentialVerificationRoutes,
  backofficeIdentityRoutes,
  backofficeClientInvitationRoutes,
  backofficeTeamInvitationRoutes,
  spaceBodyProgressRoutes,
  spaceBodyPhotoRoutes,
  spaceErasureRoutes,
  spaceHealthContextRoutes,
  spaceOwnProfileRoutes,
  spacePasswordRoutes,
  spacePreferencesRoutes,
  spaceNoticeRoutes,
  spaceIdentityRoutes,
  spaceOnboardingRoutes,
  studioClientDataRoutes,
  studioIdentityRoutes,
  studioInvitationRoutes,
  studioOnboardingRoutes,
  studioOwnershipInvitationRoutes,
  studioClientInvitationRoutes,
  spaceClientInvitationRoutes,
  studioPreferencesRoutes,
  studioProfessionalRoutes,
  trustedStudioWebUrl,
} from './domains/identity/index.js'
import {
  backofficeOrganizationRoutes,
  studioOrganizationRoutes,
} from './domains/organizations/index.js'
import {
  backofficePlatformPlanRoutes,
  spacePaymentRoutes,
  spaceProRoutes,
  studioPaymentRoutes,
} from './domains/payments/index.js'
import { spacePlanningRoutes, studioPlanningRoutes } from './domains/planning/index.js'
import {
  backofficePrivacyRoutes,
  spacePrivacyRoutes,
  spaceScopeRequestRoutes,
  studioHistoricalAccessRoutes,
  studioPrivacyRoutes,
  studioScopeRequestRoutes,
} from './domains/privacy/index.js'
import { spaceRelationshipRoutes, studioRelationshipRoutes } from './domains/relationships/index.js'
import {
  backofficeBreakGlassRoutes,
  backofficePlatformAccessRoutes,
  backofficeSupportMetadataRoutes,
} from './domains/support/index.js'
import { backofficeWaitlistRoutes, spaceWaitlistRoutes } from './domains/waitlist/index.js'
import { clientTelemetryConfigRoutes } from './platform/telemetry/client-config.js'

export function mountSurfaces(app: Hono): void {
  /*
   * One CORS answer for the whole Studio surface, declared before anything is
   * mounted under it.
   *
   * Eleven sub-applications mount at `/studio/v1`, and each used to register its
   * own `cors()` on `*`. For a real request that is merely repetitive — they all
   * agree on origin and credentials. For a **preflight** it is not: Hono's cors
   * middleware answers an OPTIONS request and stops, so whichever ran first
   * decided the answer for every path on the surface, and the other ten were
   * configuration that looked live and was not.
   *
   * It broke retiring a site in production. `organizations/handlers/studio.ts`
   * carefully lists `PATCH` and `If-Match`; the browser never saw them, because
   * a handler that serves neither answered the preflight with
   * `GET, POST, PUT, OPTIONS`.
   *
   * So the methods and headers here are the union of what the surface serves.
   * Widening them is safe: a preflight tells the browser what it may send, not
   * what it may reach. A path that does not accept PATCH still refuses it.
   */
  app.use(
    '/studio/v1/*',
    cors({
      origin: new URL(trustedStudioWebUrl()).origin,
      credentials: true,
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: [
        'Content-Type',
        'Idempotency-Key',
        'Command-Id',
        'If-Match',
        'If-None-Match',
        'X-Historical-Access-Case',
      ],
      exposeHeaders: ['ETag', 'Server-Timing', 'Retry-After', 'Idempotent-Replay'],
      maxAge: 600,
    }),
  )

  app.route(
    '/studio/v1',
    clientTelemetryConfigRoutes('studio', new URL(trustedStudioWebUrl()).origin),
  )
  app.route('/space/v1', clientTelemetryConfigRoutes('space'))
  app.route('/studio/v1', studioIdentityRoutes())
  app.route('/studio/v1', studioOnboardingRoutes())
  app.route('/studio/v1', studioProfessionalRoutes())
  app.route('/studio/v1', studioPreferencesRoutes())
  app.route('/studio/v1', studioInvitationRoutes())
  app.route('/studio/v1', studioOwnershipInvitationRoutes())
  app.route('/studio/v1', studioClientInvitationRoutes())
  app.route('/studio/v1', studioPrivacyRoutes())
  app.route('/studio/v1', studioHistoricalAccessRoutes())
  app.route('/studio/v1', studioScopeRequestRoutes())
  app.route('/studio/v1', studioOrganizationRoutes())
  app.route('/studio/v1', studioRelationshipRoutes())
  app.route('/studio/v1', studioCatalogRoutes())
  app.route('/studio/v1/catalog', studioCatalogReadRoutes())
  app.route('/studio/v1', studioMovementRoutes())
  app.route('/studio/v1', studioPlanningRoutes())
  app.route('/studio/v1', studioExecutionRoutes())
  app.route('/studio/v1', studioClientDataRoutes())
  app.route('/studio/v1', studioNutritionRoutes())
  app.route('/studio/v1', studioIntelligenceRoutes())
  app.route('/studio/v1', studioPaymentRoutes())
  app.route('/space/v1', spaceIdentityRoutes())
  app.route('/space/v1', spaceOnboardingRoutes())
  app.route('/space/v1', spaceBodyProgressRoutes())
  app.route('/space/v1', spaceBodyPhotoRoutes())
  app.route('/space/v1', spaceErasureRoutes())
  app.route('/space/v1', spaceHealthContextRoutes())
  app.route('/space/v1', spaceOwnProfileRoutes())
  app.route('/space/v1', spacePasswordRoutes())
  app.route('/space/v1', spacePreferencesRoutes())
  app.route('/space/v1', spaceNoticeRoutes())
  app.route('/space/v1', spaceClientInvitationRoutes())
  app.route('/space/v1', spacePlanningRoutes())
  app.route('/space/v1', spaceExecutionRoutes())
  app.route('/space/v1', spaceHistoryImportRoutes())
  app.route('/space/v1', spaceNutritionRoutes())
  app.route('/space/v1', spaceIntelligenceRoutes())
  app.route('/space/v1', spaceProRoutes())
  app.route('/space/v1', spacePaymentRoutes())
  app.route('/space/v1', spaceRelationshipRoutes())
  app.route('/space/v1', spacePrivacyRoutes())
  app.route('/space/v1', spaceScopeRequestRoutes())
  app.route('/space/v1', spaceWaitlistRoutes())
  app.route('/backoffice/v1', backofficeIdentityRoutes())
  app.route('/backoffice/v1', backofficeCredentialVerificationRoutes())
  app.route('/backoffice/v1', backofficeTeamInvitationRoutes())
  app.route('/backoffice/v1', backofficeClientInvitationRoutes())
  app.route('/backoffice/v1', backofficeAccountRecoveryRoutes())
  app.route('/backoffice/v1', backofficePlatformAccessRoutes())
  app.route('/backoffice/v1', backofficeSupportMetadataRoutes())
  app.route('/backoffice/v1', backofficeBreakGlassRoutes())
  app.route('/backoffice/v1', backofficePrivacyRoutes())
  app.route('/backoffice/v1', backofficeCatalogRoutes())
  app.route('/backoffice/v1', backofficeGlobalCatalogueRoutes())
  app.route('/backoffice/v1/catalog', backofficeCatalogReadRoutes())
  app.route('/backoffice/v1', backofficeOrganizationRoutes())
  app.route('/backoffice/v1', backofficePlatformPlanRoutes())
  app.route('/backoffice/v1', backofficeWaitlistRoutes())

  // www.allfit.one: anonymous, so no credentials and nothing else to send.
  app.use(
    '/site/v1/*',
    cors({
      origin: siteWebOrigin(),
      allowMethods: ['POST', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
      exposeHeaders: ['Retry-After'],
      maxAge: 600,
    }),
  )
  app.route('/site/v1', siteContactRoutes())

  // Space reads the global catalogue here with a bearer token. A web product reads
  // it on its own surface, because its session cookie never travels to this path.
  app.route('/catalog/v1', catalogMovementRoutes())
}
