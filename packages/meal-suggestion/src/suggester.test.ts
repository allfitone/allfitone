import { describe, expect, test } from 'bun:test'

import { createMemoryModel, type LanguageModel, type ModelFailure } from '@allfitone/ai-provider'

import { createMemorySuggester } from './adapters/memory.js'
import { CHICKEN, EGG, RICE, YOGURT, day, goal } from './day.fixture.js'
import { readDay } from './document.js'
import { bedrockProfile, createMealSuggesterFromEnv } from './factory.js'
import { SuggestionError, type MealRequest } from './port.js'
import { createMealSuggester } from './suggester.js'

const ROUTED = 'bedrock/us.anthropic.claude-test'

function request(language: 'es' | 'en' = 'es', over = {}): MealRequest {
  const read = readDay(day(over), language)
  if (read.kind !== 'ask') throw new Error('the fixture has a day to ask about')
  return read.request
}

const ANSWER = { title: 'Pollo con arroz', foods: ['f1', 'f2'] }

async function failureOf(work: Promise<unknown>): Promise<SuggestionError> {
  try {
    await work
  } catch (cause) {
    if (cause instanceof SuggestionError) return cause
    throw cause
  }
  throw new Error('it did not fail')
}

const textOf = (model: ReturnType<typeof createMemoryModel>): string => {
  const [part] = model.seen[0]?.parts ?? []
  return part?.kind === 'text' ? part.text : ''
}

describe('the meal suggestion over the model port (ADR-045, ADR-053, ADR-057)', () => {
  test("T-MSG-UNIT-31: it asks the model the route names, by the adapter's own id, with one text", async () => {
    const model = createMemoryModel()
    model.willAnswer(ANSWER)
    const suggester = createMealSuggester(model, { named: bedrockProfile, timeoutMs: 9_000 })

    const suggested = await suggester.suggest(request(), ROUTED)

    expect(suggested).toEqual({
      suggestion: {
        title: 'Pollo con arroz',
        // She lacks 117 g: the plate grows to the size nearest what one meal carries.
        items: [
          { foodId: CHICKEN, productId: null, grams: 190 },
          { foodId: RICE, productId: null, grams: 200 },
        ],
      },
      model: ROUTED,
      tokens: null,
    })
    expect(model.seen).toHaveLength(1)
    expect(model.seen[0]?.model).toBe('us.anthropic.claude-test')
    expect(model.seen[0]?.timeoutMs).toBe(9_000)
    expect(model.seen[0]?.parts).toHaveLength(1)
  })

  test('T-MSG-UNIT-32: her day travels as its document after the instructions, and nothing that identifies her or a food', async () => {
    const model = createMemoryModel()
    model.willAnswer(ANSWER)
    await createMealSuggester(model, { named: bedrockProfile }).suggest(request(), ROUTED)

    const text = textOf(model)
    expect(text.indexOf('What to answer')).toBeLessThan(text.lastIndexOf('<day>'))
    // The instructions name the tag too: her day is the last one.
    const sent: unknown = JSON.parse(
      text.slice(text.lastIndexOf('<day>') + 5, text.lastIndexOf('</day>')),
    )
    expect(sent).toEqual(request().document)
    for (const hidden of [CHICKEN, RICE, EGG, YOGURT, '2026-12-26'])
      expect(text).not.toContain(hidden)
  })

  test("T-MSG-UNIT-33: the meal and the language asked are the document's", async () => {
    const model = createMemoryModel()
    model.willAnswer({ title: 'Yogurt with egg', foods: ['f4', 'f3'] })
    await createMealSuggester(model, { named: bedrockProfile }).suggest(
      request('en', { mealType: 'snack', goal: goal({ protein: [14, null] }) }),
      ROUTED,
    )

    const text = textOf(model)
    expect(text).toContain('the name of the meal in English')
    expect(text).toContain('an idea for her snack between meals')
    expect(text).not.toContain('{meal}')
    expect(text).not.toContain('{language}')
  })

  test('T-MSG-UNIT-44: the prompt speaks of what the meal is for, and leaves no blank', async () => {
    for (const [said, named] of [
      [{ protein: [80, null] }, 'still has protein to reach'],
      [{ energy: [900, 900] }, 'still has energy (kilocalories) to reach'],
      [{ carbohydrates: [90, null] }, 'still has carbohydrates to reach'],
      [{ fat: [20, null] }, 'still has fat to reach'],
    ] as const) {
      const model = createMemoryModel()
      model.failNext('unavailable')
      const asking = createMealSuggester(model, { named: bedrockProfile })
      await failureOf(asking.suggest(request('es', { goal: goal(said) }), ROUTED))
      expect(textOf(model)).toContain(named)
      expect(textOf(model)).not.toMatch(/\{(aim|start|meal|language)\}/)
    }
  })

  test('T-MSG-UNIT-34: a route this adapter cannot ask is a model that does not answer, and nobody is asked', async () => {
    const model = createMemoryModel()
    model.willAnswer(ANSWER)
    const suggester = createMealSuggester(model, { named: bedrockProfile })
    for (const routed of [
      'openai/gpt-test',
      'bedrock/eu.anthropic.claude-test',
      'us.anthropic.claude-test',
    ]) {
      const thrown = await failureOf(suggester.suggest(request(), routed))
      expect([thrown.failure, thrown.reason]).toEqual(['unavailable', null])
    }
    expect(model.seen).toHaveLength(0)
  })

  test('T-MSG-UNIT-35: a model that does not answer is unavailable, whatever the reason', async () => {
    for (const failure of ['unavailable', 'rejected'] satisfies ModelFailure[]) {
      const model = createMemoryModel()
      model.failNext(failure)
      const thrown = await failureOf(
        createMealSuggester(model, { named: bedrockProfile }).suggest(request(), ROUTED),
      )
      expect([thrown.failure, thrown.reason, thrown.tokens]).toEqual(['unavailable', null, null])
    }
  })

  test('T-MSG-UNIT-36: an answer of another shape is refused by the port, and never read', async () => {
    const model = createMemoryModel()
    model.willAnswer({ title: 'Pollo con arroz', foods: 'f1' })
    const thrown = await failureOf(
      createMealSuggester(model, { named: bedrockProfile }).suggest(request(), ROUTED),
    )
    expect([thrown.failure, thrown.reason]).toEqual(['refused', 'shape'])
  })

  test('T-MSG-UNIT-37: an answer the checks or the amounts refuse still says what it cost', async () => {
    const counted = (value: unknown): LanguageModel => ({
      answer: (asked) =>
        Promise.resolve({
          value: asked.schema.parse(value),
          usage: { inputTokens: 1210, outputTokens: 24 },
        }),
    })
    const invented = await failureOf(
      createMealSuggester(counted({ title: 'Pollo con aguacate', foods: ['f1', 'f9'] }), {
        named: bedrockProfile,
      }).suggest(request(), ROUTED),
    )
    expect([invented.failure, invented.reason, invented.tokens]).toEqual([
      'refused',
      'unknown-food',
      { input: 1210, output: 24 },
    ])
    const heavy = await failureOf(
      createMealSuggester(counted(ANSWER), { named: bedrockProfile }).suggest(
        request('es', { goal: goal({ protein: [117, null], energy: [200, 200] }) }),
        ROUTED,
      ),
    )
    expect([heavy.reason, heavy.tokens]).toEqual(['over-goal', { input: 1210, output: 24 }])

    const shown = await createMealSuggester(counted(ANSWER), { named: bedrockProfile }).suggest(
      request(),
      ROUTED,
    )
    expect(shown.tokens).toEqual({ input: 1210, output: 24 })
  })

  test('T-MSG-UNIT-38: production asks Amazon Bedrock in the United States and nowhere else', () => {
    expect(bedrockProfile('bedrock/us.anthropic.claude-sonnet-4-6')).toBe(
      'us.anthropic.claude-sonnet-4-6',
    )
    expect(bedrockProfile('bedrock/anthropic.claude-sonnet-4-6')).toBeNull()
    expect(bedrockProfile('bedrock/eu.anthropic.claude-sonnet-4-6')).toBeNull()
    expect(() => createMealSuggesterFromEnv({ MEAL_SUGGESTION_REGION: 'eu-west-1' })).toThrow(
      'us- region',
    )
    expect(typeof createMealSuggesterFromEnv({}).suggest).toBe('function')
  })

  test('T-MSG-UNIT-39: the suggester of the tests holds an answer to the same checks and amounts', async () => {
    const memory = createMemorySuggester()
    memory.answer(ANSWER, { input: 900, output: 20 })
    expect(await memory.suggest(request(), ROUTED)).toEqual({
      suggestion: {
        title: 'Pollo con arroz',
        items: [
          { foodId: CHICKEN, productId: null, grams: 190 },
          { foodId: RICE, productId: null, grams: 200 },
        ],
      },
      model: ROUTED,
      tokens: { input: 900, output: 20 },
    })
    expect(memory.seen.map((seen) => seen.model)).toEqual([ROUTED])

    memory.answer({ title: 'Pollo con 40 g', foods: ['f1'] }, { input: 900, output: 20 })
    const refused = await failureOf(memory.suggest(request(), ROUTED))
    expect([refused.failure, refused.reason, refused.tokens]).toEqual([
      'refused',
      'figure',
      { input: 900, output: 20 },
    ])

    memory.failNext('unavailable')
    expect((await failureOf(memory.suggest(request(), ROUTED))).failure).toBe('unavailable')
  })
})
