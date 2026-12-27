/** Nutrition module composition: its database, the private store, the sanitiser and the recogniser. */

import { createFoodRecognitionFromEnv } from '@allfitone/food-recognition'
import { createObjectStoreFromEnv } from '@allfitone/object-store'

import { createSpaceNutritionService, type SpaceNutritionService } from './application/index.js'
import { createStudioNutritionService, type StudioNutritionService } from './application/studio.js'
import { createNutritionDatabase } from './infrastructure/index.js'
import { createStudioNutritionDatabase } from './infrastructure/studio.js'
import { createSharpSanitizer } from '../../platform/media/photo.js'
import { coversMealPhotos, spaceIntelligenceService } from '../intelligence/index.js'

let cached: SpaceNutritionService | undefined
let cachedStudio: StudioNutritionService | undefined

export function spaceNutritionService(): SpaceNutritionService {
  cached ??= createSpaceNutritionService(
    createNutritionDatabase(),
    createObjectStoreFromEnv(process.env),
    createSharpSanitizer(),
    createFoodRecognitionFromEnv(process.env),
    async (input) => coversMealPhotos(await spaceIntelligenceService().readConsent(input)),
  )
  return cached
}

/** Test seam. Undefined restores environment-backed construction. */
export function setSpaceNutritionService(service: SpaceNutritionService | undefined): void {
  cached = service
}

/** The coach's side: the same store, read only through the API (HU-STUDIO-072). */
export function studioNutritionService(): StudioNutritionService {
  cachedStudio ??= createStudioNutritionService(
    createStudioNutritionDatabase(),
    createObjectStoreFromEnv(process.env),
  )
  return cachedStudio
}
