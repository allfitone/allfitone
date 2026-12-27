import { describe, expect, test } from 'bun:test'

import type { Locale } from '../i18n'
import { en } from '../i18n/en'
import { es } from '../i18n/es'
import { unitChoices } from './amount'
import {
  canRestore,
  captureTotals,
  consentToAsk,
  creditsOpenFoodFacts,
  fromFood,
  fromMealItem,
  fromRecognition,
  mealFromCapture,
  mealItem,
  mealTypeForHour,
  placeLabels,
  portionText,
  replacedBy,
  isEstimated,
  restoreCalculated,
  shownValues,
  withEdit,
  withAmount,
  withFood,
  withGrams,
  withKnownFood,
  type CaptureItem,
  type Food,
  type Recognition,
} from './capture'
import type { MealItem } from './nutrition'

const avocado: Food = {
  id: '019f1300-0000-7000-8000-000000000301',
  name: 'Aguacate',
  kind: 'ingredient',
  brand: null,
  icon: 'fruit',
  grams_per_ml: null,
  nutrients: [
    { nutrient_code: 'energy', value_per_100g: 160, unit: 'kcal' },
    { nutrient_code: 'protein', value_per_100g: 2, unit: 'g' },
    { nutrient_code: 'fat', value_per_100g: 14.66, unit: 'g' },
  ],
  portions: [
    { label: '1/4 unidad', grams: 50, is_default: true },
    { label: '1/2 unidad', grams: 100, is_default: false },
  ],
}

const recognition: Recognition = {
  dish: null,
  model: 'google/gemini-3.5-flash-lite',
  items: [
    {
      name: 'aguacate',
      units: 1,
      grams: 50,
      confidence: 0.5,
      at: { x: 0.7, y: 0.2 },
      icon: 'vegetable',
      estimated: false,
      needs_review: true,
      food: avocado,
      nutrients: [],
    },
    {
      name: 'piedra',
      units: 1,
      grams: 20,
      confidence: 0.9,
      at: null,
      icon: null,
      estimated: false,
      needs_review: true,
      food: null,
      nutrients: [],
    },
    {
      name: 'cereal de chocolate',
      units: 1,
      grams: 30,
      confidence: 0.8,
      at: null,
      icon: 'grain',
      estimated: true,
      needs_review: true,
      food: null,
      nutrients: [
        { nutrient_code: 'energy', value: 117, unit: 'kcal' },
        { nutrient_code: 'carbohydrates', value: 25.5, unit: 'g' },
      ],
    },
  ],
}

describe('a meal captured by photo or search (R-F, R-A, ADR-041)', () => {
  test('T-SPC-UNIT-223 what was recognised becomes items computed from the catalogue', () => {
    const [first, second] = fromRecognition(recognition)
    expect(first).toMatchObject({
      name: 'Aguacate',
      grams: 50,
      origin: 'photo',
      food: avocado,
      review: true,
      at: { x: 0.7, y: 0.2 },
    })
    expect(shownValues(first as CaptureItem)).toEqual({ energy: 80, protein: 1, fat: 7.3 })
    expect(second).toMatchObject({ name: 'Piedra', food: null, review: true })
    expect(shownValues(second as CaptureItem)).toEqual({})
  })

  test('T-SPC-UNIT-224 changing the amount recalculates everything but what the person edited', () => {
    const item = fromFood(avocado, 50)
    const edited = withEdit(item, 'energy', 150)
    const doubled = withGrams(edited, 100)
    expect(shownValues(doubled)).toEqual({ energy: 150, protein: 2, fat: 14.7 })
    expect(doubled.edited).toEqual({ energy: 150 })
    expect(canRestore(doubled)).toBe(true)
    expect(shownValues(restoreCalculated(doubled))).toEqual({ energy: 160, protein: 2, fat: 14.7 })
  })

  test('T-SPC-UNIT-225 the total of the meal is what every item shows, and missing stays missing', () => {
    const items = [fromFood(avocado, 100), withEdit(fromFood(avocado, 50), 'energy', 100)]
    expect(captureTotals(items)).toEqual({ energy: 260, protein: 3, fat: 22 })
    expect(captureTotals([])).toEqual({})
  })

  test('T-SPC-UNIT-226 an amount reads as the person would say it: in its measure, else in grams', () => {
    expect(portionText(fromFood(avocado, 50), 'es')).toBe('¼ unidad')
    expect(portionText(fromFood(avocado, 400), 'es')).toBe('2 unidades')
    expect(portionText(fromFood(avocado, 75), 'es')).toBe('75 g')
  })

  test('T-SPC-UNIT-240 an amount typed in a unit sets the grams, and a new food keeps them', () => {
    const cup = unitChoices(avocado).find((one) => one.label === 'unidad')
    if (!cup) throw new Error('an avocado comes by the unit')
    const item = withAmount(fromFood(avocado), 1.5, cup, 'fraction')
    expect(item).toMatchObject({ grams: 300, amount: 1.5 })
    expect(portionText(item, 'es')).toBe('1 ½ unidades')
    expect(portionText(withAmount(item, 1.5, cup, 'number'), 'es')).toBe('1,5 unidades')
    expect(portionText(withAmount(item, 1.5, cup, 'number'), 'en')).toBe('1.5 unidades')
    expect(withFood(item, { ...avocado, id: 'other', portions: [] })).toMatchObject({
      grams: 300,
      amount: 300,
      unit: { label: 'g' },
    })
  })

  test('T-SPC-UNIT-673 the serving sent is the same in every language; only the screen reads it', () => {
    const cup = unitChoices(avocado).find((one) => one.label === 'unidad')
    if (!cup) throw new Error('an avocado comes by the unit')
    const item = withAmount(fromFood(avocado), 1.5, cup, 'number')
    const sent = (locale: Locale) => {
      expect(portionText(item, locale)).toBe(locale === 'es' ? '1,5 unidades' : '1.5 unidades')
      return mealFromCapture({
        items: [item],
        mealType: 'lunch',
        occurredAt: '2026-10-04T12:30:00-05:00',
        timezone: 'America/Bogota',
        recognizedBy: null,
      }).items[0]?.serving
    }
    expect(sent('es')).toBe('1,5 unidades')
    expect(sent('en')).toBe(sent('es'))
  })

  test('T-SPC-UNIT-227 the meal sent says where each item came from, its grams and what it shows', () => {
    const items = [fromRecognition(recognition)[0] as CaptureItem, fromFood(avocado, 100)]
    expect(
      mealFromCapture({
        items,
        mealType: 'dinner',
        occurredAt: '2026-10-04T20:30:00-05:00',
        timezone: 'America/Bogota',
        recognizedBy: 'google/gemini-3.5-flash-lite',
      }),
    ).toEqual({
      occurred_at: '2026-10-04T20:30:00-05:00',
      timezone: 'America/Bogota',
      meal_type: 'dinner',
      recognized_by: 'google/gemini-3.5-flash-lite',
      items: [
        {
          position: 1,
          name: 'Aguacate',
          quantity: 50,
          quantity_unit: 'g',
          serving: '¼ unidad',
          origin: 'photo',
          food_id: avocado.id,
          product_id: null,
          nutrients: [
            { nutrient_code: 'energy', value: 80, unit: 'kcal' },
            { nutrient_code: 'fat', value: 7.3, unit: 'g' },
            { nutrient_code: 'protein', value: 1, unit: 'g' },
          ],
        },
        {
          position: 2,
          name: 'Aguacate',
          quantity: 100,
          quantity_unit: 'g',
          serving: '½ unidad',
          origin: 'catalog',
          food_id: avocado.id,
          product_id: null,
          nutrients: [
            { nutrient_code: 'energy', value: 160, unit: 'kcal' },
            { nutrient_code: 'fat', value: 14.7, unit: 'g' },
            { nutrient_code: 'protein', value: 2, unit: 'g' },
          ],
        },
      ],
    })
  })

  test('T-SPC-UNIT-229 with no catalogue food the AI estimate stands in, scales and is said', () => {
    const estimated = fromRecognition(recognition)[2] as CaptureItem
    expect(estimated).toMatchObject({ name: 'Cereal de chocolate', food: null, icon: 'grain' })
    expect(isEstimated(estimated)).toBe(true)
    expect(shownValues(estimated)).toEqual({ energy: 117, carbohydrates: 25.5 })
    expect(shownValues(withGrams(estimated, 60))).toEqual({ energy: 234, carbohydrates: 51 })
    const chosen = withFood(estimated, avocado)
    expect(isEstimated(chosen)).toBe(false)
    expect(chosen).toMatchObject({ icon: 'fruit', per100g: null })
  })

  test('T-SPC-UNIT-230 each item wears its food icon, else the one seen, else the generic one', () => {
    const [matched, unknown] = fromRecognition(recognition)
    expect(matched?.icon).toBe('fruit')
    expect(unknown?.icon).toBe('nutrition')
    expect(isEstimated(unknown as CaptureItem)).toBe(false)
    expect(fromFood(avocado).icon).toBe('fruit')
  })

  test('T-SPC-UNIT-231 a packaged product is sent as a product, and its source is credited', () => {
    const milk: Food = {
      ...avocado,
      id: '019f1400-0000-7000-8000-000000000201',
      name: 'Leche entera',
      kind: 'product',
      brand: 'Alquería',
      icon: 'dairy',
    }
    const meal = mealFromCapture({
      items: [fromFood(milk, 250), fromFood(avocado, 50)],
      mealType: 'breakfast',
      occurredAt: '2026-10-05T07:00:00-05:00',
      timezone: 'America/Bogota',
      recognizedBy: null,
    })
    expect(meal.items.map(({ food_id, product_id }) => ({ food_id, product_id }))).toEqual([
      { food_id: null, product_id: milk.id },
      { food_id: avocado.id, product_id: null },
    ])
    expect(creditsOpenFoodFacts([milk, avocado])).toBe(true)
    expect(creditsOpenFoodFacts([avocado])).toBe(false)
  })

  test('T-SPC-UNIT-232 labels on the photo never sit on each other, and stay inside it', () => {
    const area = { width: 400, height: 380 }
    const size = { width: 170, height: 52 }
    // Two foods seen almost at the same spot: the lower one steps down by a label and a gap.
    expect(
      placeLabels(
        [
          { x: 0.5, y: 0.3 },
          { x: 0.52, y: 0.32 },
        ],
        area,
        size,
        8,
      ),
    ).toEqual([
      { left: 200, top: 114 },
      { left: 208, top: 174 },
    ])
    // Side by side they do not touch, so neither moves; near an edge it is pulled inside.
    expect(
      placeLabels(
        [
          { x: 0, y: 0.3 },
          { x: 0.9, y: 0.99 },
        ],
        area,
        size,
        8,
      ),
    ).toEqual([
      { left: 0, top: 114 },
      { left: 230, top: 328 },
    ])
  })

  test('T-SPC-UNIT-340 the consent asked is the text of the current version, and none is asked without its text', () => {
    const texts = { '2026-10-04': 'la primera', '2026-11-15': 'la segunda' }
    const state = (accepted: string | null, current: string) => ({
      current_version: current,
      accepted_version: accepted,
      accepted_at: accepted ? '2026-11-15T12:00:00Z' : null,
      covered_by_assistant: false,
    })

    expect(consentToAsk(state('2026-11-15', '2026-11-15'), texts)).toBe('accepted')
    expect(consentToAsk(state(null, '2026-10-04'), texts)).toEqual({
      version: '2026-10-04',
      text: 'la primera',
    })
    // Accepted under the text that named another vendor: asked again, with the new text.
    expect(consentToAsk(state('2026-10-04', '2026-11-15'), texts)).toEqual({
      version: '2026-11-15',
      text: 'la segunda',
    })
    // A build older than the text cannot show it, so it cannot ask for it either.
    expect(consentToAsk(state('2026-11-15', '2027-01-01'), texts)).toBe('unknown')
    expect(consentToAsk(state(null, 'toString'), texts)).toBe('unknown')
  })

  test('T-SPC-UNIT-1011 whoever authorized the assistant is not asked for the photo as well', () => {
    const covered = {
      current_version: '2026-12-26',
      accepted_version: null,
      accepted_at: null,
      covered_by_assistant: true,
    }
    expect(consentToAsk(covered, { '2026-12-26': 'el aviso' })).toBe('accepted')
    // Even in a build that does not hold the photo's text: there is nothing to show her.
    expect(consentToAsk(covered, {})).toBe('accepted')
  })

  test('T-SPC-UNIT-1012 the notice in force names no vendor and no country, in both languages', () => {
    for (const words of [es, en]) {
      const texts = words.nutrition.consent.texts
      const newest = Object.keys(texts).sort().pop() ?? ''
      expect(newest).toBe('2026-12-26')
      expect(texts[newest]).not.toMatch(
        /Claude|Anthropic|Amazon|Google|Estados Unidos|United States/,
      )
      // Apple 5.1.2(i): that it is somebody else's AI is said before the photo is shared.
      expect(texts[newest]).toMatch(
        /inteligencia artificial externa|external artificial intelligence/,
      )
    }
  })

  // What a photo recorded of an avocado, with more nutrients than the four on screen.
  const recorded: MealItem = {
    position: 2,
    name: 'Aguacate',
    quantity: 50,
    quantity_unit: 'g',
    serving: '¼ unidad',
    origin: 'photo',
    food_id: avocado.id,
    product_id: null,
    nutrients: [
      { nutrient_code: 'energy', value: 80, unit: 'kcal' },
      { nutrient_code: 'fat', value: 7.3, unit: 'g' },
      { nutrient_code: 'potassium', value: 242.5, unit: 'mg' },
      { nutrient_code: 'protein', value: 1, unit: 'g' },
    ],
  }

  test('T-SPC-UNIT-851 an item of a saved meal goes back word for word until it changes (TECH-425)', () => {
    const item = fromMealItem(recorded)
    expect(mealItem(item, 2)).toEqual(recorded)
    expect(mealItem(withKnownFood(item, [avocado]), 2)).toEqual(recorded)
    expect(portionText(item, 'es')).toBe('¼ unidad')
    expect(shownValues(item)).toEqual({ energy: 80, fat: 7.3, potassium: 242.5, protein: 1 })
  })

  test('T-SPC-UNIT-852 twice the grams doubles every nutrient, and the item keeps its food', () => {
    const doubled = mealItem(withGrams(fromMealItem(recorded), 100), 1)
    expect(doubled).toMatchObject({ quantity: 100, food_id: avocado.id, origin: 'photo' })
    expect(doubled.nutrients.map((one) => one.value)).toEqual([160, 14.6, 485, 2])
    // With its food read, a value the meal had rounded is as exact as when it was recorded.
    const known = withGrams(withKnownFood(fromMealItem(recorded), [avocado]), 100)
    expect(shownValues(known)).toEqual({ energy: 160, fat: 14.7, potassium: 485, protein: 2 })
  })

  test('T-SPC-UNIT-853 its food brings the measures and the portion reads as it was said', () => {
    const third = { ...recorded, quantity: 66.7, serving: '⅓ unidad' }
    const item = withKnownFood(fromMealItem(third), [avocado])
    expect(item).toMatchObject({ grams: 66.7, unit: { label: 'unidad' }, mode: 'fraction' })
    expect(item.icon).toBe('fruit')
    expect(withKnownFood(fromMealItem(third), [{ ...avocado, id: 'other' }]).food).toBeNull()
  })

  test('T-SPC-UNIT-854 an item saved with no weight keeps its values, and invents no portion', () => {
    const typed: MealItem = {
      ...recorded,
      name: 'Tinto',
      quantity: null,
      quantity_unit: null,
      serving: null,
      origin: 'typed',
      food_id: null,
    }
    const item = fromMealItem(typed)
    expect(portionText(item, 'es')).toBe('')
    expect(isEstimated(item)).toBe(false)
    expect(isEstimated(fromMealItem({ ...recorded, origin: 'typed', food_id: null }))).toBe(false)
    const edited = mealItem(withEdit(item, 'energy', 5), 1)
    expect(edited).toMatchObject({ quantity: null, quantity_unit: null, serving: null })
    expect(edited.nutrients.map((one) => one.value)).toEqual([5, 7.3, 242.5, 1])
    expect(shownValues(withGrams(item, 200))).toEqual(shownValues(item))
    // Nothing was calculated, so «Volver a lo calculado» would only erase what was written.
    expect(canRestore(item)).toBe(false)
    // Knowing its food does not fill in what nobody wrote.
    const alone = { ...typed, food_id: avocado.id, nutrients: recorded.nutrients.slice(0, 1) }
    const known = withKnownFood(fromMealItem(alone), [avocado])
    expect(shownValues(withEdit(known, 'energy', 90))).toEqual({ energy: 90 })
  })

  test('T-SPC-UNIT-855 a food chosen for another takes its place, its amount and its source', () => {
    const milk: Food = { ...avocado, id: 'milk', name: 'Leche', kind: 'product', icon: 'dairy' }
    const [seen] = fromRecognition(recognition)
    if (!seen) throw new Error('an avocado was recognised')
    const chosen = replacedBy(seen, fromFood(milk, 100))
    expect(chosen).toMatchObject({ key: seen.key, at: seen.at, name: 'Leche', grams: 100 })
    // A photo is never matched to a packaged product, so the API refuses the two together.
    expect(mealItem(chosen, 1)).toMatchObject({ origin: 'catalog', product_id: 'milk' })
    expect(mealItem(replacedBy(seen, fromFood(avocado, 200)), 1)).toMatchObject({
      origin: 'photo',
      food_id: avocado.id,
    })
  })

  test('T-SPC-UNIT-228 the meal is guessed by the hour, as the pill says', () => {
    expect(mealTypeForHour(7)).toBe('breakfast')
    expect(mealTypeForHour(13)).toBe('lunch')
    expect(mealTypeForHour(17)).toBe('snack')
    expect(mealTypeForHour(21)).toBe('dinner')
  })
})
