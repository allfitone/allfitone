import { describe, expect, test } from 'bun:test'
import {
  CONTRACT,
  createMemoryRecognizer,
  RecognitionError,
  type MemoryRecognizer,
} from '@allfitone/food-recognition'
import { createMemoryObjectStore } from '@allfitone/object-store'

import type {
  MealRow,
  NutritionDatabase,
  PhotoSanitizer,
  RecognitionClosing,
} from '../domain/index.js'
import { PhotoRejected, type NutritionFood } from '../domain/index.js'
import {
  ConsentRequired,
  createSpaceNutritionService,
  RecognitionClosed,
  RecognitionQuotaExhausted,
} from './index.js'

const PERSON = '019f1000-0000-7000-8000-000000000001'
const MEAL = '019f1000-0000-7000-8000-000000000101'
const RUN = '019f1000-0000-7000-8000-000000000501'
const ROUTED = 'bedrock/us.anthropic.claude-test'
const command = { idempotencyKey: 'k', commandId: 'c', requestHash: Buffer.alloc(32) }

const row = (overrides: Partial<MealRow> = {}): MealRow => ({
  id: MEAL,
  occurred_at: '2026-09-30T18:10:00.000Z',
  local_date: '2026-09-30',
  timezone: 'America/Bogota',
  meal_type: 'lunch',
  note: null,
  revision_number: 1,
  items: [],
  media_ref: null,
  ...overrides,
})

/** The consent text that names where the harness's recogniser would send a photo. */
const CURRENT_CONSENT_VERSION = '2026-10-04'

function harness(
  database: Partial<NutritionDatabase> = {},
  sanitizer?: PhotoSanitizer,
  recognizer: MemoryRecognizer = createMemoryRecognizer(),
  consent = CURRENT_CONSENT_VERSION,
  assistantHeld = false,
) {
  const store = createMemoryObjectStore()
  const sealed: string[] = []
  const closed: RecognitionClosing[] = []
  const db = {
    reviseMeal: async ({ media }) => ({
      ...row({ media_ref: media && 'set' in media ? media.set : null }),
      disposed_media_ref: 'nutrition/old.jpg',
    }),
    sealDisposal: async ({ mediaRef }) => {
      sealed.push(mediaRef)
    },
    readMeal: async () => row({ media_ref: 'nutrition/p/m/photo.jpg' }),
    requireRecognition: async () => {},
    beginRecognition: async () => ({ state: 'opened', runId: RUN, model: ROUTED }),
    finishRecognition: async (input) => {
      closed.push(input)
    },
    ...database,
  } as NutritionDatabase
  const clean: PhotoSanitizer = sanitizer ?? { sanitize: async () => new Uint8Array([9, 9]) }
  return {
    service: createSpaceNutritionService(
      db,
      store,
      clean,
      { recognizer, consent },
      async () => assistantHeld,
    ),
    store,
    sealed,
    closed,
    recognizer,
  }
}

const photo = {
  content_type: 'image/jpeg' as const,
  content: Buffer.from([1, 2, 3]).toString('base64'),
}

describe('a meal is answered with its photo signed, never its key (ADR-039)', () => {
  test('T-NUT-API-UNIT-01 the key becomes a five-minute read', async () => {
    const meal = await harness().service.readMeal({ personId: PERSON, mealId: MEAL, requestId: '' })

    expect(meal?.photo?.method).toBe('GET')
    expect(meal?.photo?.url).toContain('photo.jpg')
    expect(meal?.photo?.url).toContain('expires=300')
    expect(JSON.stringify(meal)).not.toContain('media_ref')
  })
})

describe('a photo is sanitised, stored, committed, and the old one removed', () => {
  test('T-NUT-API-UNIT-02 what is stored is the sanitised image under a fresh key of this meal', async () => {
    const { service, store, sealed } = harness()
    await service.reviseMeal({
      ...command,
      personId: PERSON,
      mealId: MEAL,
      revision: 1,
      patch: { photo, remove_photo: false },
    })

    const [key, object] = [...store.objects.entries()][0] ?? []
    expect(key).toMatch(new RegExp(`^nutrition/${PERSON}/${MEAL}/[0-9a-f-]{36}\\.jpg$`))
    expect(object?.bytes).toEqual(new Uint8Array([9, 9]))
    expect(object?.contentType).toBe('image/jpeg')
    expect(sealed).toEqual(['nutrition/old.jpg'])
  })

  test('T-NUT-API-UNIT-03 a photo that cannot be read stores nothing and changes nothing', async () => {
    let revised = false
    const { service, store } = harness(
      {
        reviseMeal: async () => {
          revised = true
          return { ...row(), disposed_media_ref: null }
        },
      },
      {
        sanitize: async () => {
          throw new PhotoRejected(new Error('not an image'))
        },
      },
    )

    await expect(
      service.reviseMeal({
        ...command,
        personId: PERSON,
        mealId: MEAL,
        revision: 1,
        patch: { photo, remove_photo: false },
      }),
    ).rejects.toBeInstanceOf(PhotoRejected)
    expect(store.objects.size).toBe(0)
    expect(revised).toBe(false)
  })

  test('T-NUT-API-UNIT-04 a storage failure changes nothing either', async () => {
    let revised = false
    const { service, store } = harness({
      reviseMeal: async () => {
        revised = true
        return { ...row(), disposed_media_ref: null }
      },
    })
    store.failNext('put')

    await expect(
      service.reviseMeal({
        ...command,
        personId: PERSON,
        mealId: MEAL,
        revision: 1,
        patch: { photo, remove_photo: false },
      }),
    ).rejects.toBeDefined()
    expect(revised).toBe(false)
  })

  test('T-NUT-API-UNIT-05 a commit that fails takes the stored photo back out', async () => {
    const { service, store } = harness({
      reviseMeal: async () => {
        throw Object.assign(new Error('stale-meal'), { code: '40001' })
      },
    })

    await expect(
      service.reviseMeal({
        ...command,
        personId: PERSON,
        mealId: MEAL,
        revision: 1,
        patch: { photo, remove_photo: false },
      }),
    ).rejects.toMatchObject({ code: '40001' })
    expect(store.objects.size).toBe(0)
  })

  test('T-NUT-API-UNIT-06 removing the photo needs no storage until after the commit', async () => {
    let media: unknown
    const { service, sealed } = harness({
      reviseMeal: async (input) => {
        media = input.media
        return { ...row(), disposed_media_ref: 'nutrition/old.jpg' }
      },
    })
    await service.reviseMeal({
      ...command,
      personId: PERSON,
      mealId: MEAL,
      revision: 1,
      patch: { remove_photo: true },
    })

    expect(media).toEqual({ remove: true })
    expect(sealed).toEqual(['nutrition/old.jpg'])
  })

  test("T-NUT-API-UNIT-07 deleting removes the meal's photo from storage after the commit", async () => {
    const { service, store, sealed } = harness({
      deleteMeal: async () => ({
        deleted: true,
        disposed_media_ref: 'nutrition/gone.jpg',
        hold: null,
      }),
    })
    await store.put('nutrition/gone.jpg', new Uint8Array([1]), 'image/jpeg')
    await expect(
      service.deleteMeal({ ...command, personId: PERSON, mealId: MEAL }),
    ).resolves.toBeNull()

    expect(store.objects.has('nutrition/gone.jpg')).toBe(false)
    expect(sealed).toEqual(['nutrition/gone.jpg'])
  })

  test('T-NUT-API-UNIT-08 a removal storage refuses stays queued, and the answer is still yes', async () => {
    const { service, store, sealed } = harness({
      deleteMeal: async () => ({
        deleted: true,
        disposed_media_ref: 'nutrition/gone.jpg',
        hold: null,
      }),
    })
    store.failNext('remove')

    await expect(
      service.deleteMeal({ ...command, personId: PERSON, mealId: MEAL }),
    ).resolves.toBeNull()
    expect(sealed).toEqual([])
  })

  test('T-NUT-API-UNIT-09 a meal a legal hold keeps loses nothing in storage, and says why', async () => {
    const hold = { reason_code: 'judicial_order' as const, valid_to: '2027-02-01T00:00:00.000Z' }
    const { service, store, sealed } = harness({
      deleteMeal: async () => ({ deleted: false, disposed_media_ref: null, hold }),
    })
    await store.put('nutrition/kept.jpg', new Uint8Array([1]), 'image/jpeg')

    await expect(
      service.deleteMeal({ ...command, personId: PERSON, mealId: MEAL }),
    ).resolves.toEqual({ status: 'suspended', hold })
    expect(store.objects.has('nutrition/kept.jpg')).toBe(true)
    expect(sealed).toEqual([])
  })

  test('T-NUT-API-UNIT-10 a meal whose hold just ended says its deletion is on its way', async () => {
    const { service } = harness({
      deleteMeal: async () => ({ deleted: false, disposed_media_ref: null, hold: null }),
    })

    await expect(
      service.deleteMeal({ ...command, personId: PERSON, mealId: MEAL }),
    ).resolves.toEqual({ status: 'pending', hold: null })
  })
})

const rice: NutritionFood = {
  id: '019f1300-0000-7000-8000-000000000201',
  name: 'Arroz blanco',
  kind: 'ingredient',
  brand: null,
  grams_per_ml: null,
  icon: 'grain',
  nutrients: [
    { nutrient_code: 'energy', value_per_100g: 130, unit: 'kcal' },
    { nutrient_code: 'protein', value_per_100g: 2.69, unit: 'g' },
  ],
  portions: [{ label: '1 taza', grams: 160, is_default: true }],
}
const ajiaco: NutritionFood = {
  ...rice,
  id: '019f1300-0000-7000-8000-000000000202',
  name: 'Ajiaco',
  kind: 'dish',
  brand: null,
  grams_per_ml: null,
}
const consented = {
  readConsent: async () => ({
    accepted_version: CURRENT_CONSENT_VERSION,
    accepted_at: '2026-10-04T12:00:00Z',
  }),
}

describe('recognising a photo (ADR-041, OP-NUT-016)', () => {
  test('T-NUT-API-UNIT-33 past the daily quota the photo never reaches the model (TECH-405)', async () => {
    const { service, recognizer, closed } = harness({
      ...consented,
      beginRecognition: async () => ({ state: 'over-ceiling', waitSeconds: 3600 }),
    })
    const refusal = await service.recognize({ personId: PERSON, photo, requestId: '' }).then(
      () => undefined,
      (cause: unknown) => cause,
    )
    expect(refusal).toBeInstanceOf(RecognitionQuotaExhausted)
    expect((refusal as RecognitionQuotaExhausted).retryAfterSeconds).toBe(3600)
    expect(recognizer.seen).toHaveLength(0)
    expect(closed).toEqual([])
  })

  test('T-NUT-API-UNIT-36 with no route nobody reads the photo, and there is nothing to close', async () => {
    const { service, recognizer, closed } = harness({
      ...consented,
      beginRecognition: async () => ({ state: 'closed' }),
    })
    const refusal = await service.recognize({ personId: PERSON, photo, requestId: '' }).then(
      () => undefined,
      (cause: unknown) => cause,
    )
    expect(refusal).toBeInstanceOf(RecognitionClosed)
    expect(recognizer.seen).toHaveLength(0)
    expect(closed).toEqual([])
  })

  test('T-NUT-API-UNIT-37 the photo is asked of the model of the route, for the contract in use, and closed with its tokens', async () => {
    const contracts: string[] = []
    const { service, recognizer, closed } = harness({
      ...consented,
      beginRecognition: async ({ contract }) => {
        contracts.push(contract)
        return { state: 'opened', runId: RUN, model: ROUTED }
      },
      matchFoods: async () => [null],
    })
    recognizer.answer(
      { dish: null, items: [{ name: 'arroz', units: 1, grams: 150, confidence: 0.9 }] },
      { input: 3356, output: 795 },
    )
    const seen = await service.recognize({ personId: PERSON, photo, requestId: '' })

    expect(contracts).toEqual([CONTRACT])
    expect(recognizer.seen.map((one) => one.model)).toEqual([ROUTED])
    expect(seen.model).toBe(ROUTED)
    expect(closed).toEqual([
      {
        personId: PERSON,
        runId: RUN,
        outcome: 'answered',
        model: ROUTED,
        tokens: { input: 3356, output: 795 },
      },
    ])
  })

  test('T-NUT-API-UNIT-38 whatever goes wrong, the photo is closed with what it cost', async () => {
    const consentedNow = harness({ ...consented, matchFoods: async () => [] })
    const { service, recognizer, closed } = consentedNow
    const ask = () => service.recognize({ personId: PERSON, photo, requestId: '' })

    recognizer.answer({ dish: null, items: [] }, { input: 3356, output: 9 })
    await expect(ask()).rejects.toThrow(new RecognitionError('nothing-recognised'))
    recognizer.failNext('invalid-answer')
    await expect(ask()).rejects.toThrow(new RecognitionError('invalid-answer'))
    recognizer.failNext('unavailable')
    await expect(ask()).rejects.toThrow(new RecognitionError('unavailable'))
    expect(closed.map(({ outcome, tokens }) => [outcome, tokens])).toEqual([
      ['nothing-recognised', { input: 3356, output: 9 }],
      ['refused', null],
      ['unavailable', null],
    ])

    // A defect of ours is not the model's, and it does not leave the photo open either.
    const defect = new TypeError('broken')
    recognizer.recognize = () => Promise.reject(defect)
    await expect(ask()).rejects.toBe(defect)
    expect(closed.at(-1)).toMatchObject({ outcome: 'unavailable', model: ROUTED, tokens: null })
  })

  test('T-NUT-API-UNIT-31 a plan without recognition stops the photo before anything else', async () => {
    const refusal = Object.assign(new Error('this function comes with Pro'), {
      code: 'AF402',
      detail: 'meal_photo_recognition',
    })
    let consentRead = false
    const { service, recognizer } = harness({
      requireRecognition: async () => {
        throw refusal
      },
      readConsent: async () => {
        consentRead = true
        return { accepted_version: CURRENT_CONSENT_VERSION, accepted_at: '2026-10-04T00:00:00Z' }
      },
    })
    expect(service.recognize({ personId: PERSON, photo, requestId: '' })).rejects.toBe(refusal)
    await Promise.resolve()
    expect(consentRead).toBe(false)
    expect(recognizer.seen).toHaveLength(0)
  })

  test('T-NUT-API-UNIT-14 without consent the photo never leaves Allfit', async () => {
    const { service, recognizer } = harness({
      readConsent: async () => ({ accepted_version: null, accepted_at: null }),
    })
    expect(service.recognize({ personId: PERSON, photo, requestId: '' })).rejects.toBeInstanceOf(
      ConsentRequired,
    )
    const old = harness({
      readConsent: async () => ({
        accepted_version: '2025-01-01',
        accepted_at: '2025-01-01T00:00:00Z',
      }),
    })
    expect(
      old.service.recognize({ personId: PERSON, photo, requestId: '' }),
    ).rejects.toBeInstanceOf(ConsentRequired)
    await Promise.resolve()
    expect(recognizer.seen).toHaveLength(0)
    expect(old.recognizer.seen).toHaveLength(0)
  })

  test('T-NUT-API-UNIT-15 the photo is sanitised to 1024 px first, and nutrients come from the catalogue, never the model', async () => {
    const sizes: (number | undefined)[] = []
    const { service, recognizer } = harness(
      {
        ...consented,
        matchFoods: async ({ names }) => names.map((name) => (name === 'arroz' ? rice : null)),
      },
      { sanitize: async (_bytes, longest) => (sizes.push(longest), new Uint8Array([7])) },
    )
    recognizer.answer({
      dish: null,
      items: [{ name: 'arroz', units: 1, grams: 150, confidence: 0.9 }],
    })
    const recognition = await service.recognize({ personId: PERSON, photo, requestId: '' })

    expect(sizes).toEqual([1024])
    expect(recognizer.seen).toEqual([{ jpeg: new Uint8Array([7]), model: ROUTED }])
    expect(recognition).toEqual({
      dish: null,
      model: ROUTED,
      items: [
        {
          name: 'arroz',
          units: 1,
          grams: 150,
          confidence: 0.9,
          at: null,
          icon: null,
          estimated: false,
          needs_review: false,
          food: rice,
          nutrients: [
            { nutrient_code: 'energy', value: 195, unit: 'kcal' },
            { nutrient_code: 'protein', value: 4, unit: 'g' },
          ],
        },
      ],
    })
  })

  test('T-NUT-API-UNIT-16 an item asks for review when unsure, unmatched, or a whole dish beside its parts', async () => {
    const { service, recognizer } = harness({
      ...consented,
      matchFoods: async ({ names }) =>
        names.map((name) => (name === 'ajiaco' ? ajiaco : name === 'arroz' ? rice : null)),
    })
    recognizer.answer({
      dish: 'ajiaco',
      items: [
        { name: 'ajiaco', units: 1, grams: 300, confidence: 0.9 },
        { name: 'arroz', units: 1, grams: 50, confidence: 0.4 },
        { name: 'alcaparra', units: 8, grams: 10, confidence: 0.9 },
      ],
    })
    const recognition = await service.recognize({ personId: PERSON, photo, requestId: '' })
    expect(
      recognition.items.map((item) => [item.name, item.needs_review, item.nutrients.length]),
    ).toEqual([
      ['ajiaco', true, 2],
      ['arroz', true, 2],
      ['alcaparra', true, 0],
    ])
  })

  test('T-NUT-API-UNIT-17 a recogniser that fails fails the request, with nothing made up', async () => {
    const { service, recognizer } = harness({ ...consented, matchFoods: async () => [] })
    recognizer.failNext('unavailable')
    expect(service.recognize({ personId: PERSON, photo, requestId: '' })).rejects.toBeInstanceOf(
      RecognitionError,
    )
  })

  test('T-NUT-API-UNIT-18 the consent answers which version is current', async () => {
    const { service } = harness({
      readConsent: async () => ({ accepted_version: null, accepted_at: null }),
    })
    expect(await service.readConsent({ personId: PERSON, requestId: '' })).toEqual({
      current_version: CURRENT_CONSENT_VERSION,
      accepted_version: null,
      accepted_at: null,
      covered_by_assistant: false,
    })
  })

  test('T-NUT-API-UNIT-34 whoever authorized the assistant is not asked again for the photo', async () => {
    const never = { readConsent: async () => ({ accepted_version: null, accepted_at: null }) }
    const { service, recognizer } = harness(
      { ...never, matchFoods: async () => [null] },
      undefined,
      undefined,
      undefined,
      true,
    )
    // What she accepted is said as it is: the photo's own text was never accepted.
    expect(await service.readConsent({ personId: PERSON, requestId: '' })).toEqual({
      current_version: CURRENT_CONSENT_VERSION,
      accepted_version: null,
      accepted_at: null,
      covered_by_assistant: true,
    })
    recognizer.answer({
      dish: null,
      items: [{ name: 'arroz', units: 1, grams: 160, confidence: 0.9 }],
    })
    await service.recognize({ personId: PERSON, photo, requestId: '' })
    expect(recognizer.seen).toHaveLength(1)
  })

  test('T-NUT-API-UNIT-35 without it the photo asks for its own', async () => {
    const never = { readConsent: async () => ({ accepted_version: null, accepted_at: null }) }
    const { service, recognizer } = harness(never)
    expect(await service.readConsent({ personId: PERSON, requestId: '' })).toMatchObject({
      covered_by_assistant: false,
    })
    const refusal = await service.recognize({ personId: PERSON, photo, requestId: '' }).then(
      () => undefined,
      (cause: unknown) => cause,
    )
    expect(refusal).toBeInstanceOf(ConsentRequired)
    expect(recognizer.seen).toHaveLength(0)
  })

  test('T-NUT-API-UNIT-32 a recogniser that sends the photo elsewhere asks for its own consent', async () => {
    // Accepted: the text that names the first vendor. Configured: a recogniser under another.
    const { service, recognizer } = harness(consented, undefined, undefined, '2026-11-15')
    expect(await service.readConsent({ personId: PERSON, requestId: '' })).toMatchObject({
      current_version: '2026-11-15',
      accepted_version: CURRENT_CONSENT_VERSION,
    })
    expect(service.recognize({ personId: PERSON, photo, requestId: '' })).rejects.toBeInstanceOf(
      ConsentRequired,
    )
    await Promise.resolve()
    expect(recognizer.seen).toHaveLength(0)
  })

  test("T-NUT-API-UNIT-19 the model's estimate is used only where the catalogue has no food, and says so", async () => {
    const { service, recognizer } = harness({
      ...consented,
      matchFoods: async ({ names }) => names.map((name) => (name === 'arroz' ? rice : null)),
    })
    const guess = { energy: 114, protein: 2.2, carbohydrates: 25, fat: 1 }
    recognizer.answer({
      dish: null,
      items: [
        {
          name: 'arroz',
          units: 1,
          grams: 100,
          confidence: 0.9,
          icon: 'grain',
          estimate: { ...guess, energy: 999 },
        },
        { name: 'cereal', units: 1, grams: 30, confidence: 0.8, icon: 'grain', estimate: guess },
        { name: 'cosa', units: 1, grams: 30, confidence: 0.8, icon: 'rocket' },
      ],
    })
    const [rice100, cereal, thing] = (
      await service.recognize({ personId: PERSON, photo, requestId: '' })
    ).items
    expect(rice100).toMatchObject({ estimated: false, icon: 'grain' })
    expect(rice100?.nutrients[0]).toEqual({ nutrient_code: 'energy', value: 130, unit: 'kcal' })
    expect(cereal).toMatchObject({ estimated: true, needs_review: true, food: null, icon: 'grain' })
    expect(cereal?.nutrients).toEqual([
      { nutrient_code: 'energy', value: 114, unit: 'kcal' },
      { nutrient_code: 'protein', value: 2.2, unit: 'g' },
      { nutrient_code: 'carbohydrates', value: 25, unit: 'g' },
      { nutrient_code: 'fat', value: 1, unit: 'g' },
    ])
    expect(thing).toMatchObject({ estimated: false, icon: null, nutrients: [] })
    expect(JSON.stringify(cereal)).not.toContain('estimate"')
  })

  test('T-NUT-API-UNIT-20 an estimate brings its detail, each nutrient in its own unit', async () => {
    const { service, recognizer } = harness({
      ...consented,
      matchFoods: async ({ names }) => names.map(() => null),
    })
    recognizer.answer({
      dish: null,
      items: [
        {
          name: 'cereal de chocolate',
          units: 1,
          grams: 30,
          confidence: 0.8,
          icon: 'grain',
          estimate: {
            energy: 117,
            protein: 2,
            carbohydrates: 25,
            fat: 1,
            sodium: 150.04,
            folate: 60,
          },
        },
      ],
    })
    const [cereal] = (await service.recognize({ personId: PERSON, photo, requestId: '' })).items
    expect(cereal?.nutrients).toEqual([
      { nutrient_code: 'energy', value: 117, unit: 'kcal' },
      { nutrient_code: 'protein', value: 2, unit: 'g' },
      { nutrient_code: 'carbohydrates', value: 25, unit: 'g' },
      { nutrient_code: 'fat', value: 1, unit: 'g' },
      { nutrient_code: 'sodium', value: 150, unit: 'mg' },
      { nutrient_code: 'folate', value: 60, unit: 'mcg' },
    ])
  })
})
