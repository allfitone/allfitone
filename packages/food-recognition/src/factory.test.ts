import { describe, expect, test } from 'bun:test'

import { createMemoryRecognizer } from './adapters/memory.js'
import { consentedProfile, createFoodRecognitionFromEnv } from './factory.js'
import { RecognitionError } from './port.js'

describe('the recogniser (ADR-041)', () => {
  test('T-REC-UNIT-06 it needs no model in the environment, and refuses a region outside the country', () => {
    expect(typeof createFoodRecognitionFromEnv({}).recognizer.recognize).toBe('function')
    expect(() => createFoodRecognitionFromEnv({ FOOD_RECOGNITION_REGION: 'eu-west-1' })).toThrow(
      'FOOD_RECOGNITION_REGION must be a us- region',
    )
  })

  test('T-REC-UNIT-15 only the vendor its consent speaks of may read a photo, whatever a route names', () => {
    expect(createFoodRecognitionFromEnv({}).consent).toBe('2026-12-26')
    expect(consentedProfile('bedrock/us.anthropic.claude-sonnet-4-6')).toBe(
      'us.anthropic.claude-sonnet-4-6',
    )
    // The privacy policy names Anthropic, in the United States.
    for (const routed of [
      'google/gemini-3.5-flash-lite',
      'bedrock/moonshotai.kimi-k2.5',
      'bedrock/us.amazon.nova-pro-v1',
      'bedrock/global.anthropic.claude-sonnet-4-6',
    ]) {
      expect(consentedProfile(routed)).toBeNull()
    }
  })

  test('T-REC-UNIT-07 the memory recogniser answers through the same checks, fails when told, and keeps what it saw', async () => {
    const recognizer = createMemoryRecognizer()
    recognizer.answer(
      {
        dish: 'ajiaco',
        items: [
          { name: 'papa', units: 1, grams: 60, confidence: 0.8 },
          { name: '<b>', units: 1, grams: 5, confidence: 1 },
        ],
      },
      { input: 9, output: 3 },
    )
    const jpeg = new Uint8Array([1, 2, 3])
    expect(await recognizer.recognize(jpeg, 'test/model')).toEqual({
      dish: 'ajiaco',
      items: [
        {
          name: 'papa',
          units: 1,
          grams: 60,
          confidence: 0.8,
          at: null,
          icon: null,
          estimate: null,
        },
      ],
      model: 'test/model',
      tokens: { input: 9, output: 3 },
    })
    expect(recognizer.seen).toEqual([{ jpeg, model: 'test/model' }])
    recognizer.failNext('unavailable')
    await expect(recognizer.recognize(jpeg, 'test/model')).rejects.toThrow(
      new RecognitionError('unavailable'),
    )
  })
})
