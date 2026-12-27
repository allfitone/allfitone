/**
 * Public interface of the intelligence domain: the assistant, for Space and Studio
 * (ADR-053, ADR-057). In Space, the AI consent, the weekly summary, the proposals over a
 * person's own routine, how much she asked to be told, the notes written to her and what
 * the assistant knows about her; in Studio, the proposals left for a coach about a client,
 * what he was told and what he muted about her, his level and his gym's maximum.
 */

export { spaceIntelligenceRoutes } from './handlers/space.js'
export { studioIntelligenceRoutes } from './handlers/studio.js'
export { spaceIntelligenceService, studioIntelligenceService } from './dependencies.js'
export type { SpaceIntelligenceService, StudioIntelligenceService } from './application/index.js'
export { coversMealPhotos } from './domain/index.js'
export type { IntelligenceConsent } from './domain/index.js'
