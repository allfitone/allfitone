import { afterEach, describe, expect, test } from 'bun:test'

import { createMemoryModel, type ModelFailure } from '@allfitone/ai-provider'
import { bedrockProfile, createBedrockModel } from '@allfitone/ai-provider/bedrock'

import { RecognitionError } from './port.js'
import { RECOGNITION_PROMPT } from './prompt.js'
import { createFoodRecognizer } from './recognizer.js'

const JPEG = new Uint8Array([255, 216, 255, 224])
const MODEL = 'us.anthropic.claude-sonnet-4-6'
const ROUTED = `bedrock/${MODEL}`
const named = bedrockProfile

const ANSWER = {
  dish: 'ajiaco',
  items: [
    {
      name: 'papa',
      units: 2,
      grams: 120,
      confidence: 0.9,
      at: { x: 250, y: 500 },
      icon: 'vegetable',
      estimate: {
        energy: 90,
        protein: 2,
        carbohydrates: 20,
        fat: 0,
        detail: [
          { code: 'fiber', amount: 2 },
          { code: 'potassium', amount: 400 },
        ],
      },
    },
  ],
}

let server: ReturnType<typeof Bun.serve> | undefined
afterEach(async () => {
  await server?.stop(true)
  server = undefined
})

describe('the recogniser over the model port (ADR-041, ADR-045)', () => {
  test('T-REC-UNIT-12 sends the photo then the prompt to the exact model, and answers in fractions of the photo', async () => {
    const model = createMemoryModel()
    model.willAnswer(ANSWER, { inputTokens: 3356, outputTokens: 795 })
    const recognizer = createFoodRecognizer(model, { named })

    expect(await recognizer.recognize(JPEG, ROUTED)).toEqual({
      dish: 'ajiaco',
      items: [
        {
          name: 'papa',
          units: 2,
          grams: 120,
          confidence: 0.9,
          at: { x: 0.25, y: 0.5 },
          icon: 'vegetable',
          estimate: {
            energy: 90,
            protein: 2,
            carbohydrates: 20,
            fat: 0,
            fiber: 2,
            potassium: 400,
          },
        },
      ],
      model: ROUTED,
      tokens: { input: 3356, output: 795 },
    })
    const [request] = model.seen
    expect(request?.model).toBe(MODEL)
    expect(request?.timeoutMs).toBe(15_000)
    expect(request?.parts).toEqual([
      { kind: 'image', media: 'image/jpeg', bytes: JPEG },
      { kind: 'text', text: RECOGNITION_PROMPT },
    ])
  })

  test('T-REC-UNIT-16 the route names the model photo by photo, and one the adapter cannot ask is not asked', async () => {
    const model = createMemoryModel()
    model.willAnswer(ANSWER)
    const recognizer = createFoodRecognizer(model, { named, timeoutMs: 20_000 })

    const other = 'bedrock/us.anthropic.claude-another-1'
    expect((await recognizer.recognize(JPEG, ROUTED)).model).toBe(ROUTED)
    expect((await recognizer.recognize(JPEG, other)).model).toBe(other)
    expect(model.seen.map((request) => request.model)).toEqual([
      MODEL,
      'us.anthropic.claude-another-1',
    ])
    expect(model.seen[0]?.timeoutMs).toBe(20_000)

    await expect(recognizer.recognize(JPEG, 'google/gemini-3.5-flash-lite')).rejects.toThrow(
      new RecognitionError('unavailable'),
    )
    expect(model.seen).toHaveLength(2)
  })

  test('T-REC-UNIT-13 a model failure is a recognition failure, and an empty plate is nothing recognised', async () => {
    const model = createMemoryModel()
    const recognizer = createFoodRecognizer(model, { named, timeoutMs: 60_000 })
    const cases: [ModelFailure, 'invalid-answer' | 'unavailable'][] = [
      ['invalid-answer', 'invalid-answer'],
      ['unavailable', 'unavailable'],
      ['rejected', 'unavailable'],
    ]
    for (const [failure, expected] of cases) {
      model.failNext(failure)
      await expect(recognizer.recognize(JPEG, ROUTED)).rejects.toThrow(
        new RecognitionError(expected),
      )
    }
    expect(model.seen.map((request) => request.timeoutMs)).toEqual([60_000, 60_000, 60_000])

    model.willAnswer({ dish: null, items: [] })
    await expect(recognizer.recognize(JPEG, ROUTED)).rejects.toThrow(
      new RecognitionError('nothing-recognised'),
    )
  })

  test('T-REC-UNIT-17 a photo with no food in it, or answered out of shape, still says what it cost', async () => {
    const model = createMemoryModel()
    const recognizer = createFoodRecognizer(model, { named })
    for (const [answer, failure] of [
      [{ dish: null, items: [] }, 'nothing-recognised'],
      [{ dish: null }, 'invalid-answer'],
    ] as const) {
      model.willAnswer(answer, { inputTokens: 3356, outputTokens: 9 })
      const thrown = await recognizer.recognize(JPEG, ROUTED).then(
        () => null,
        (cause: unknown) => cause,
      )
      expect(thrown).toBeInstanceOf(RecognitionError)
      expect(thrown).toMatchObject({ failure, tokens: { input: 3356, output: 9 } })
    }
  })

  test('T-REC-UNIT-14 the answer is asked in a shape Bedrock takes too', async () => {
    let asked = 0
    server = Bun.serve({
      port: 0,
      fetch() {
        asked += 1
        return Response.json({
          output: { message: { role: 'assistant', content: [{ text: JSON.stringify(ANSWER) }] } },
          stopReason: 'end_turn',
          usage: { inputTokens: 900, outputTokens: 200, totalTokens: 1100 },
        })
      },
    })
    const bedrock = createBedrockModel({
      region: 'us-east-1',
      endpoint: `http://127.0.0.1:${String(server.port)}`,
      credentials: { accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'secret' },
    })
    const recognizer = createFoodRecognizer(bedrock, { named })

    const seen = await recognizer.recognize(JPEG, ROUTED)
    expect(seen.items[0]?.estimate).toMatchObject({ energy: 90, fiber: 2, potassium: 400 })
    expect(asked).toBe(1)
  })
})
