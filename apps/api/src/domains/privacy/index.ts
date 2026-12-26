/**
 * Public interface of the privacy domain.
 *
 * Consent management is a domain and lives here. Privacy *enforcement* — checking
 * grants and writing the access record inside a read transaction — is invoked by
 * every domain and lives in `platform/privacy`, not here.
 */

export { backofficePrivacyRoutes } from './handlers/backoffice.js'
export { spacePrivacyRoutes } from './handlers/space.js'
export { studioPrivacyRoutes } from './handlers/studio.js'
export { studioHistoricalAccessRoutes } from './handlers/studio-historical-access.js'
export { spaceScopeRequestRoutes } from './handlers/space-scope-requests.js'
export { studioScopeRequestRoutes } from './handlers/studio-scope-requests.js'
export {
  accessLogService,
  erasureRequestService,
  legalHoldService,
  myConsentService,
  offerableScopeService,
  scopeDefinitionService,
} from './dependencies.js'
export type {
  AccessLogService,
  ErasureRequestService,
  LegalHoldService,
  MyConsentService,
  OfferableScopeService,
  ScopeDefinitionService,
} from './application/index.js'
export type {
  AccessEvent,
  AccessEventPage,
  ErasureRequest,
  ErasureRequestPage,
  LegalHold,
  LegalHoldPage,
  GrantRevocation,
  MyConsent,
  OfferableScope,
  ScopeDefinition,
  ScopeDefinitionPublication,
} from './domain/index.js'
