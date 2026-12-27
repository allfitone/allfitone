/**
 * Intelligence module composition: its database, the consent text in force, and the
 * summariser and the meal suggester. Neither has a switch here: whether a capability is open,
 * and which model answers, is the route's to say in PostgreSQL.
 */

import { createMealSuggesterFromEnv } from '@allfitone/meal-suggestion'
import { createWeeklySummarizerFromEnv } from '@allfitone/weekly-summary'

import {
  createSpaceIntelligenceService,
  createStudioIntelligenceService,
  type SpaceIntelligenceService,
  type StudioIntelligenceService,
} from './application/index.js'
import { CURRENT_CONSENT_VERSION } from './domain/index.js'
import { createIntelligenceDatabase } from './infrastructure/index.js'
import { createNotesDatabase } from './infrastructure/notes.js'
import { createProposalDatabase } from './infrastructure/proposals.js'
import { createSessionTipsDatabase } from './infrastructure/session-tips.js'
import { createSettingsDatabase } from './infrastructure/settings.js'

let cached: SpaceIntelligenceService | undefined

export function spaceIntelligenceService(): SpaceIntelligenceService {
  cached ??= createSpaceIntelligenceService(
    createIntelligenceDatabase(),
    CURRENT_CONSENT_VERSION,
    createWeeklySummarizerFromEnv(process.env),
    createMealSuggesterFromEnv(process.env),
  )
  return cached
}

let cachedStudio: StudioIntelligenceService | undefined

/** Studio decides proposals, settings and notices: no consent text and no model sit behind it. */
export function studioIntelligenceService(): StudioIntelligenceService {
  cachedStudio ??= createStudioIntelligenceService({
    ...createProposalDatabase(),
    ...createSettingsDatabase(),
    ...createNotesDatabase(),
    ...createSessionTipsDatabase(),
  })
  return cachedStudio
}
