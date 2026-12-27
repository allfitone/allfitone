/**
 * PostgreSQL access for the meal the assistant puts together (`OP-ITL-028`, `OP-ITL-029`).
 *
 * Asking is two calls, and so two transactions: none is open while a model is asked. The
 * first decides, reads her day and opens the run; the second closes it and keeps what was
 * put together. Adding it as a meal is one call: PostgreSQL records the meal as herself,
 * through nutrition's own function, with the foods and the grams it kept.
 *
 * The day arrives in the database's words and leaves in the package's: the assistant's
 * rules are written against `DayLogged`, not against a row.
 */

import type { DayLogged, GoalToday, MealType, Nutrient } from '@allfitone/meal-suggestion'

import { database } from '../../../platform/db/index.js'
import type {
  MealOpening,
  MealRunOutcome,
  MealSuggestion,
  MealSuggestionDatabase,
  SuggestedMeal,
} from '../domain/index.js'
import { nameConsentRefusal, transact } from './transaction.js'

interface FoodRow {
  food_id: string | null
  product_id: string | null
  name: string
  kind: 'ingredient' | 'dish' | 'product'
  times: number
  eaten_today: boolean
  last_grams: number | null
  portion_grams: number | null
  /** A nutrient the catalogue does not give has no key at all. */
  per_100g: { energy?: number; protein?: number; carbohydrates?: number; fat?: number }
  meal_types: string[] | null
}

interface DayRow {
  local_date: string
  meal_type: MealType
  /** A nutrient her goal says nothing of has no key at all. */
  goal: Partial<Record<Nutrient, { to_reach: number | null; room: number | null }>>
  foods: FoodRow[]
  suggested_today: { food_id: string | null; product_id: string | null }[][]
}

type OpeningRow =
  | { state: 'closed' }
  | { state: 'opened'; run_id: string; model: string; day: DayRow }
  | { state: 'over-ceiling'; renews_at: string }
  | { state: 'replayed'; outcome: MealRunOutcome; run_id: string; renews_at: string }

export function createMealSuggestionDatabase(
  sql: ReturnType<typeof database> = database(),
): MealSuggestionDatabase {
  return {
    beginMealSuggestion: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<{ opening: OpeningRow | null }[]>`
          select intelligence.begin_meal_suggestion(
            ${input.personId}::uuid, ${input.timezone}, ${input.mealType},
            ${input.consentVersion}::text, ${input.contract},
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as opening
        `
        if (!row?.opening) throw new Error('PostgreSQL did not answer the meal request')
        return openingOf(row.opening)
      }).catch(nameConsentRefusal),

    finishMealSuggestion: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const kept = input.suggestion && {
          local_date: input.suggestion.localDate,
          meal_type: input.suggestion.mealType,
          title: input.suggestion.title,
          aim: input.suggestion.aim,
          protein_left_g: input.suggestion.proteinLeftG,
          energy_left_kcal: input.suggestion.energyLeftKcal,
          items: input.suggestion.items.map((item) => ({
            food_id: item.foodId,
            product_id: item.productId,
            grams: item.grams,
          })),
        }
        const [row] = await transaction<{ suggestion: MealSuggestion | null }[]>`
          select intelligence.finish_meal_suggestion(
            ${input.personId}::uuid, ${input.runId}::uuid, ${input.outcome},
            ${input.model}::text,
            ${input.tokens?.input ?? null}::integer, ${input.tokens?.output ?? null}::integer,
            ${kept ? JSON.stringify(kept) : null}::text::jsonb
          ) as suggestion
        `
        return row?.suggestion ?? null
      }),

    readMealSuggestion: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<{ suggestion: MealSuggestion | null }[]>`
          select intelligence.read_meal_suggestion(
            ${input.personId}::uuid, ${input.runId}::uuid
          ) as suggestion
        `
        return row?.suggestion ?? null
      }),

    addSuggestedMeal: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<{ meal: SuggestedMeal | null }[]>`
          select intelligence.add_suggested_meal(
            ${input.personId}::uuid, ${input.suggestionId}::uuid, ${input.timezone},
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as meal
        `
        if (!row?.meal) throw new Error('PostgreSQL did not record the suggested meal')
        return row.meal
      }),
  }
}

function openingOf(row: OpeningRow): MealOpening {
  if (row.state === 'closed') return { state: 'closed' }
  if (row.state === 'over-ceiling') return { state: 'over-ceiling', renewsAt: row.renews_at }
  if (row.state === 'replayed') {
    return {
      state: 'replayed',
      outcome: row.outcome,
      runId: row.run_id,
      renewsAt: row.renews_at,
    }
  }
  return { state: 'opened', runId: row.run_id, model: row.model, day: dayOf(row.day) }
}

function goalOf(row: DayRow, nutrient: Nutrient): GoalToday {
  const said = row.goal[nutrient]
  return { toReach: said?.to_reach ?? null, room: said?.room ?? null }
}

function dayOf(row: DayRow): DayLogged {
  return {
    localDate: row.local_date,
    mealType: row.meal_type,
    goal: {
      protein: goalOf(row, 'protein'),
      energy: goalOf(row, 'energy'),
      carbohydrates: goalOf(row, 'carbohydrates'),
      fat: goalOf(row, 'fat'),
    },
    foods: row.foods.map((food) => ({
      foodId: food.food_id,
      productId: food.product_id,
      name: food.name,
      kind: food.kind,
      times: food.times,
      eatenToday: food.eaten_today,
      lastGrams: food.last_grams,
      portionGrams: food.portion_grams,
      per100g: {
        energy: food.per_100g.energy ?? null,
        protein: food.per_100g.protein ?? null,
        carbohydrates: food.per_100g.carbohydrates ?? null,
        fat: food.per_100g.fat ?? null,
      },
      mealTypes: food.meal_types ?? [],
    })),
    suggestedToday: row.suggested_today.map((meal) =>
      meal.map((food) => ({ foodId: food.food_id, productId: food.product_id })),
    ),
  }
}
