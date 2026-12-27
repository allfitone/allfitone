import { describe, expect, test } from 'bun:test'
import { createMemorySuggester, type DayLogged, type FoodLogged } from '@allfitone/meal-suggestion'

import {
  ConsentRequired,
  MealCeilingReached,
  MealSuggestionDisposed,
  MealSuggestionUnavailable,
  type MealClosing,
  type MealOpening,
  type MealRunOutcome,
  type MealSuggestion,
  type MealSuggestionDatabase,
  type SuggestedMeal,
} from '../domain/index.js'
import { createMealSuggestionService } from './meal-suggestion.js'

const PERSON = '019f1400-0000-7000-8000-000000000001'
const RUN = '019f1400-0000-7000-8000-000000000601'
const SUGGESTION = '019f1400-0000-7000-8000-000000000c01'
const EGGS = '019f1400-0000-7000-8000-000000000c11'
const TUNA = '019f1400-0000-7000-8000-000000000c12'
const RENEWS = '2026-12-27T05:00:00+00:00'
const TEXT = '2026-12-25'
const MODEL = 'bedrock/us.anthropic.claude-test'
const command = {
  idempotencyKey: 'f7111111-1111-4111-8111-111111111601',
  commandId: RUN,
  requestHash: new Uint8Array(32),
}
const asked = {
  personId: PERSON,
  timezone: 'America/Bogota',
  language: 'es' as const,
  mealType: 'dinner' as const,
  ...command,
}

const food = (
  id: { foodId: string | null; productId: string | null },
  name: string,
  lastGrams: number,
  energy: number,
  protein: number,
): FoodLogged => ({
  ...id,
  name,
  kind: id.foodId ? 'ingredient' : 'product',
  times: 6,
  eatenToday: false,
  lastGrams,
  portionGrams: null,
  per100g: { energy, protein, carbohydrates: 1, fat: 5 },
  mealTypes: ['dinner'],
})
const day: DayLogged = {
  localDate: '2026-12-26',
  mealType: 'dinner',
  goal: {
    protein: { toReach: 78, room: null },
    energy: { toReach: 900, room: 900 },
    carbohydrates: { toReach: null, room: null },
    fat: { toReach: null, room: null },
  },
  foods: [
    food({ foodId: EGGS, productId: null }, 'Huevo entero', 150, 143, 12.6),
    food({ foodId: null, productId: TUNA }, 'Atún en agua', 120, 116, 25.5),
  ],
  suggestedToday: [],
}
const reached: DayLogged = {
  ...day,
  goal: { ...day.goal, protein: { toReach: 4, room: null }, energy: { toReach: 40, room: 400 } },
}
const nothingLogged: DayLogged = { ...day, foods: [] }

const PICKED = { title: 'Huevos con atún', foods: ['f1', 'f2'] }
const kept: MealSuggestion = {
  id: SUGGESTION,
  meal_type: 'dinner',
  title: PICKED.title,
  items: [],
  totals: { energy_kcal: 353.7, protein_g: 49.5, carbohydrates_g: 2.7, fat_g: 13.5 },
  aim: 'protein',
  protein_left_g: 78,
  added_at: null,
  model: MODEL,
  generated_at: '2026-12-26T23:10:00+00:00',
}
const meal = { id: RUN, revision_number: 1 } as SuggestedMeal

const opened = (logged: DayLogged): MealOpening => ({
  state: 'opened',
  runId: RUN,
  model: MODEL,
  day: logged,
})
const replayed = (outcome: MealRunOutcome): MealOpening => ({
  state: 'replayed',
  outcome,
  runId: RUN,
  renewsAt: RENEWS,
})

function harness(
  opening: MealOpening | Error,
  options: {
    stored?: MealSuggestion | null
    closes?: MealSuggestion | null
    keeping?: Error
  } = {},
) {
  const begun: unknown[] = []
  const closed: MealClosing[] = []
  const read: unknown[] = []
  const addedWith: unknown[] = []
  const database: MealSuggestionDatabase = {
    beginMealSuggestion: async (input) => {
      begun.push(input)
      if (opening instanceof Error) throw opening
      return opening
    },
    finishMealSuggestion: async (input) => {
      closed.push(input)
      if (input.outcome !== 'answered') return null
      if (options.keeping) throw options.keeping
      return options.closes === undefined ? kept : options.closes
    },
    readMealSuggestion: async (input) => {
      read.push(input)
      return options.stored === undefined ? kept : options.stored
    },
    addSuggestedMeal: async (input) => {
      addedWith.push(input)
      return meal
    },
  }
  const suggester = createMemorySuggester()
  suggester.answer(PICKED, { input: 700, output: 40 })
  const service = createMealSuggestionService(database, TEXT, suggester)
  return { service, suggester, begun, closed, read, addedWith }
}

async function refusalOf(work: Promise<unknown>): Promise<unknown> {
  try {
    await work
  } catch (cause) {
    return cause
  }
  throw new Error('it was not refused')
}

describe('the meal the assistant puts together, as the person asks for it (HU-SP-135)', () => {
  test('T-ITL-API-UNIT-29 her day is shown to the model the route names, and the meal is kept with her day and its cost', async () => {
    const { service, suggester, begun, closed } = harness(opened(day))

    expect(await service.requestMealSuggestion(asked)).toEqual({
      outcome: 'suggested',
      suggestion: kept,
    })
    expect(begun).toEqual([
      {
        personId: PERSON,
        timezone: 'America/Bogota',
        mealType: 'dinner',
        consentVersion: TEXT,
        contract: 'meal-suggestion/2',
        ...command,
      },
    ])
    // The route's model is the one asked, and no identifier of hers is in what it reads.
    expect(suggester.seen).toHaveLength(1)
    expect(suggester.seen[0]?.model).toBe(MODEL)
    const shown = JSON.stringify(suggester.seen[0]?.request.document)
    for (const secret of [PERSON, EGGS, TUNA, '2026-12-26']) expect(shown).not.toContain(secret)

    expect(closed).toHaveLength(1)
    expect(closed[0]).toMatchObject({
      personId: PERSON,
      runId: RUN,
      outcome: 'answered',
      model: MODEL,
      tokens: { input: 700, output: 40 },
      suggestion: {
        localDate: '2026-12-26',
        mealType: 'dinner',
        title: 'Huevos con atún',
        aim: 'protein',
        proteinLeftG: 78,
        energyLeftKcal: 900,
      },
    })
    // The amounts are worked out here, never written by the model: each a multiple of five.
    const items = closed[0]?.suggestion?.items ?? []
    expect(items.map(({ foodId, productId }) => ({ foodId, productId }))).toEqual([
      { foodId: EGGS, productId: null },
      { foodId: null, productId: TUNA },
    ])
    for (const item of items) expect(item.grams % 5).toBe(0)
  })

  test('T-ITL-API-UNIT-30 a day with nothing for a meal to add asks no model, and its run says which', async () => {
    for (const [logged, outcome] of [
      [reached, 'nothing-left'],
      [nothingLogged, 'nothing-logged'],
    ] as const) {
      const { service, suggester, closed } = harness(opened(logged))
      expect(await service.requestMealSuggestion(asked)).toEqual({ outcome, suggestion: null })
      expect(suggester.seen).toHaveLength(0)
      expect(closed).toEqual([
        { personId: PERSON, runId: RUN, outcome, model: null, tokens: null, suggestion: null },
      ])
    }
  })

  test('T-ITL-API-UNIT-31 a model that does not answer closes the run as a failure, and no meal is made up', async () => {
    const { service, suggester, closed } = harness(opened(day))
    suggester.failNext('unavailable')

    const refusal = await refusalOf(service.requestMealSuggestion(asked))
    expect(refusal).toBeInstanceOf(MealSuggestionUnavailable)
    expect((refusal as MealSuggestionUnavailable).reason).toBe('unavailable')
    expect(closed).toEqual([
      {
        personId: PERSON,
        runId: RUN,
        outcome: 'unavailable',
        model: MODEL,
        tokens: null,
        suggestion: null,
      },
    ])
  })

  test('T-ITL-API-UNIT-32 an answer that may not be shown is refused: the run keeps what it cost, never what it said', async () => {
    const { service, suggester, closed } = harness(opened(day))
    suggester.answer(
      { title: 'Cena de 49 g de proteína', foods: ['f1', 'f2'] },
      {
        input: 700,
        output: 44,
      },
    )

    const refusal = await refusalOf(service.requestMealSuggestion(asked))
    expect(refusal).toBeInstanceOf(MealSuggestionUnavailable)
    expect((refusal as MealSuggestionUnavailable).reason).toBe('figure')
    expect(closed).toEqual([
      {
        personId: PERSON,
        runId: RUN,
        outcome: 'refused',
        model: MODEL,
        tokens: { input: 700, output: 44 },
        suggestion: null,
      },
    ])
    expect(JSON.stringify(closed)).not.toContain('Cena de')
  })

  test('T-ITL-API-UNIT-41 when her foods give no other option she is told so, and not to try again', async () => {
    const rice = food({ foodId: EGGS, productId: null }, 'Arroz blanco', 150, 130, 2.7)
    const poor: DayLogged = { ...day, foods: [rice] }
    const offered: DayLogged = {
      ...day,
      suggestedToday: [
        [
          { foodId: EGGS, productId: null },
          { foodId: null, productId: TUNA },
        ],
      ],
    }
    const little: DayLogged = { ...day, goal: { ...day.goal, energy: { toReach: 100, room: 100 } } }
    for (const [logged, foods] of [
      [poor, ['f1']],
      [offered, ['f1', 'f2']],
      [little, ['f1', 'f2']],
    ] as const) {
      const { service, suggester, closed } = harness(opened(logged))
      suggester.answer({ title: 'Otra opción', foods: [...foods] }, { input: 700, output: 44 })
      expect(await service.requestMealSuggestion(asked)).toEqual({
        outcome: 'nothing-new',
        suggestion: null,
      })
      // Refused, so it takes no place under her ceiling, and with what it cost.
      expect(closed).toMatchObject([
        { outcome: 'refused', tokens: { input: 700, output: 44 }, suggestion: null },
      ])
    }
  })

  test('T-ITL-API-UNIT-33 while nobody answers for it the capability is closed: nothing is read and nobody is asked', async () => {
    const { service, suggester, closed, read } = harness({ state: 'closed' })

    const refusal = await refusalOf(service.requestMealSuggestion(asked))
    expect(refusal).toBeInstanceOf(MealSuggestionUnavailable)
    expect((refusal as MealSuggestionUnavailable).reason).toBe('closed')
    expect(suggester.seen).toHaveLength(0)
    expect(closed).toHaveLength(0)
    expect(read).toHaveLength(0)
  })

  test('T-ITL-API-UNIT-34 over the ceiling no model is asked, and she is told when it renews', async () => {
    const { service, suggester, closed } = harness({ state: 'over-ceiling', renewsAt: RENEWS })

    const refusal = await refusalOf(service.requestMealSuggestion(asked))
    expect(refusal).toBeInstanceOf(MealCeilingReached)
    expect((refusal as MealCeilingReached).renewsAt).toBe(RENEWS)
    expect(suggester.seen).toHaveLength(0)
    expect(closed).toHaveLength(0)
  })

  test('T-ITL-API-UNIT-35 what the database refuses is refused as it said, before any model', async () => {
    const outside = Object.assign(new Error('x'), { code: 'AF402', detail: 'meal_suggestions' })
    for (const cause of [new ConsentRequired(), outside]) {
      const { service, suggester, closed } = harness(cause)
      expect(await refusalOf(service.requestMealSuggestion(asked))).toBe(cause)
      expect(suggester.seen).toHaveLength(0)
      expect(closed).toHaveLength(0)
    }
  })

  test('T-ITL-API-UNIT-36 a request sent again answers what its run became, and asks no model twice', async () => {
    const again = harness(replayed('answered'))
    expect(await again.service.requestMealSuggestion(asked)).toEqual({
      outcome: 'suggested',
      suggestion: kept,
    })
    expect(again.read).toEqual([{ personId: PERSON, runId: RUN }])
    expect(again.suggester.seen).toHaveLength(0)
    expect(again.closed).toHaveLength(0)

    for (const outcome of ['nothing-left', 'nothing-logged'] as const) {
      const empty = harness(replayed(outcome))
      expect(await empty.service.requestMealSuggestion(asked)).toEqual({
        outcome,
        suggestion: null,
      })
      expect(empty.read).toHaveLength(0)
    }

    const over = await refusalOf(
      harness(replayed('over-ceiling')).service.requestMealSuggestion(asked),
    )
    expect(over).toBeInstanceOf(MealCeilingReached)
    expect((over as MealCeilingReached).renewsAt).toBe(RENEWS)

    for (const outcome of ['unavailable', 'refused'] as const) {
      const failed = await refusalOf(
        harness(replayed(outcome)).service.requestMealSuggestion(asked),
      )
      expect(failed).toBeInstanceOf(MealSuggestionUnavailable)
      expect((failed as MealSuggestionUnavailable).reason).toBe(outcome)
    }

    // Kept thirty days, or until she takes her consent back: after that it is gone.
    const gone = harness(replayed('answered'), { stored: null })
    expect(await refusalOf(gone.service.requestMealSuggestion(asked))).toBeInstanceOf(
      MealSuggestionDisposed,
    )
  })

  test('T-ITL-API-UNIT-37 a meal PostgreSQL will not keep closes its run as refused, with what it cost', async () => {
    for (const state of ['23514', '22023']) {
      const { service, closed } = harness(opened(day), {
        keeping: Object.assign(new Error('x'), { code: state }),
      })

      const refusal = await refusalOf(service.requestMealSuggestion(asked))
      expect(refusal).toBeInstanceOf(MealSuggestionUnavailable)
      expect((refusal as MealSuggestionUnavailable).reason).toBe('refused-by-database')
      expect(closed.map((ending) => ending.outcome)).toEqual(['answered', 'refused'])
      expect(closed[1]).toEqual({
        personId: PERSON,
        runId: RUN,
        outcome: 'refused',
        model: MODEL,
        tokens: { input: 700, output: 40 },
        suggestion: null,
      })
    }
  })

  test('T-ITL-API-UNIT-38 an answer that arrives after its run was closed is not kept, and she is not shown it', async () => {
    const { service } = harness(opened(day), { closes: null })

    const refusal = await refusalOf(service.requestMealSuggestion(asked))
    expect(refusal).toBeInstanceOf(MealSuggestionUnavailable)
    expect((refusal as MealSuggestionUnavailable).reason).toBe('run-closed')
  })

  test('T-ITL-API-UNIT-39 a failure that is not the model’s is not hidden, and closes the run when it can', async () => {
    const broken = new Error('the connection dropped')
    const keeping = harness(opened(day), { keeping: broken })
    expect(await refusalOf(keeping.service.requestMealSuggestion(asked))).toBe(broken)
    expect(keeping.closed.map((ending) => ending.outcome)).toEqual(['answered'])

    const asking = harness(opened(day))
    asking.suggester.suggest = () => Promise.reject(broken)
    expect(await refusalOf(asking.service.requestMealSuggestion(asked))).toBe(broken)
    expect(asking.closed.map((ending) => ending.outcome)).toEqual(['unavailable'])
  })

  test('T-ITL-API-UNIT-40 adding names the suggestion and the zone, and nothing of what was eaten', async () => {
    const { service, addedWith, suggester } = harness({ state: 'closed' })
    const adding = { personId: PERSON, suggestionId: SUGGESTION, timezone: 'America/Bogota' }

    expect(await service.addSuggestedMeal({ ...adding, ...command })).toBe(meal)
    expect(addedWith).toEqual([{ ...adding, ...command }])
    expect(suggester.seen).toHaveLength(0)
  })
})
