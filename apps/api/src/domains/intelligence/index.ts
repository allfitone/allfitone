/**
 * Public interface of the intelligence domain: the assistant, for Space and Studio
 * (ADR-053, ADR-057). In Space, the AI consent, the weekly summary and the proposals over
 * a person's own routine; in Studio, the proposals left for a coach about a client.
 */

export { spaceIntelligenceRoutes } from './handlers/space.js'
export { studioIntelligenceRoutes } from './handlers/studio.js'
export { spaceIntelligenceService, studioIntelligenceService } from './dependencies.js'
export type { SpaceIntelligenceService, StudioIntelligenceService } from './application/index.js'
export type { IntelligenceConsent } from './domain/index.js'
