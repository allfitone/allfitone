import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import { ApiError } from './api-error'
import {
  addFailure,
  isSuggestedMeal,
  mealFailure,
  mealFigures,
  mealOffer,
  mealOutcome,
  mealView,
  savedFrom,
  type MealOfferInput,
  type MealSuggestion,
} from './meal-suggestion'
import type { GoalTarget, NutritionMeal } from './nutrition'

const es = textFor('es')
const en = textFor('en')

const none = { minimum: null, maximum: null, exact: null }
const grams = { nutrient_code: 'protein', unit: 'g', ...none } as const
const kcal = { nutrient_code: 'energy', unit: 'kcal', ...none } as const
const PROTEIN_FLOOR: GoalTarget = { ...grams, mode: 'minimum', minimum: 140 }
const PROTEIN_EXACT: GoalTarget = { ...grams, mode: 'exact', exact: 120 }
const PROTEIN_TOP: GoalTarget = { ...grams, mode: 'maximum', maximum: 160 }
const ENERGY_RANGE: GoalTarget = { ...kcal, mode: 'range', minimum: 1900, maximum: 2200 }
const ENERGY_EXACT: GoalTarget = { ...kcal, mode: 'exact', exact: 2000 }
const ENERGY_FLOOR: GoalTarget = { ...kcal, mode: 'minimum', minimum: 1900 }

const day = (overrides: Partial<MealOfferInput> = {}): MealOfferInput => ({
  onToday: true,
  consented: true,
  level: 'proposes',
  protein: PROTEIN_FLOOR,
  energy: ENERGY_RANGE,
  eaten: { protein: 62, energy: 1300 },
  type: 'dinner',
  ...overrides,
})

const suggestion: MealSuggestion = {
  id: '019f1400-0000-7000-8000-000000000c01',
  meal_type: 'dinner',
  title: 'Huevos con atún',
  items: [
    {
      position: 1,
      name: 'Huevo entero',
      food_id: '019f1400-0000-7000-8000-000000000c11',
      product_id: null,
      grams: 150,
      energy_kcal: 214.5,
      protein_g: 18.9,
    },
    {
      position: 2,
      name: 'Atún en agua',
      food_id: null,
      product_id: '019f1400-0000-7000-8000-000000000c12',
      grams: 1120,
      energy_kcal: 1299.2,
      protein_g: 30.6,
    },
  ],
  totals: { energy_kcal: 1513.7, protein_g: 49.5, carbohydrates_g: 1.1, fat_g: null },
  protein_left_g: 78,
  added_at: null,
  model: 'bedrock/us.anthropic.claude-sonnet-4-6',
  generated_at: '2026-12-26T23:10:00.000Z',
}

describe('mealOffer', () => {
  test('T-SPC-UNIT-997 with protein still to reach it says how much and offers the meal of the hour', () => {
    expect(mealOffer(day(), es)).toEqual({
      type: 'dinner',
      leftG: 78,
      line: 'Te faltan 78 g de proteína. ¿Te armo una cena con lo que sueles comer?',
    })
    expect(mealOffer(day({ type: 'breakfast' }), en)?.line).toBe(
      'You have 78 g of protein to go. Want a breakfast from what you usually eat?',
    )
    // An exact goal is reached at its figure, exactly as a minimum is.
    expect(mealOffer(day({ protein: PROTEIN_EXACT }), es)?.leftG).toBe(58)
  })

  test('T-SPC-UNIT-998 it is silent on another day, without her consent, and when she turned the assistant off', () => {
    expect(mealOffer(day({ onToday: false }), es)).toBeNull()
    expect(mealOffer(day({ consented: false }), es)).toBeNull()
    expect(mealOffer(day({ level: 'off' }), es)).toBeNull()
    // Her level has not answered yet: nothing is said until it has.
    expect(mealOffer(day({ level: undefined }), es)).toBeNull()
    expect(mealOffer(day({ level: 'flags' }), es)).not.toBeNull()
  })

  test('T-SPC-UNIT-999 it is silent when the goal has no protein to reach, or less than a meal is left', () => {
    expect(mealOffer(day({ protein: undefined }), es)).toBeNull()
    // A ceiling of protein is nothing to reach.
    expect(mealOffer(day({ protein: PROTEIN_TOP }), es)).toBeNull()
    expect(mealOffer(day({ eaten: { protein: 131, energy: 1300 } }), es)).toBeNull()
    expect(mealOffer(day({ eaten: { protein: 130, energy: 1300 } }), es)?.leftG).toBe(10)
    expect(mealOffer(day({ eaten: { protein: 150, energy: 1300 } }), es)).toBeNull()
    // The floor is read before rounding, as the server reads it: 9.6 g is not ten.
    expect(mealOffer(day({ eaten: { protein: 130.4, energy: 1300 } }), es)).toBeNull()
    expect(mealOffer(day({ eaten: { protein: 129.6, energy: 1300 } }), es)?.leftG).toBe(10)
  })

  test('T-SPC-UNIT-1000 it is silent when her day has no energy left for a meal, and speaks when the goal sets no top', () => {
    expect(mealOffer(day({ eaten: { protein: 62, energy: 2101 } }), es)).toBeNull()
    expect(mealOffer(day({ eaten: { protein: 62, energy: 2100 } }), es)).not.toBeNull()
    expect(
      mealOffer(
        day({
          energy: ENERGY_EXACT,
          eaten: { protein: 62, energy: 1950 },
        }),
        es,
      ),
    ).toBeNull()
    // Only a minimum of energy, or no energy goal at all: nothing to stay under.
    expect(
      mealOffer(day({ energy: ENERGY_FLOOR, eaten: { protein: 62, energy: 5000 } }), es),
    ).not.toBe(null)
    expect(mealOffer(day({ energy: undefined }), es)).not.toBeNull()
  })

  test('T-SPC-UNIT-1001 a meal that is not one of the four of a day is offered as a snack', () => {
    expect(mealOffer(day({ type: 'other' }), es)?.type).toBe('snack')
    expect(isSuggestedMeal('dinner')).toBe(true)
    expect(isSuggestedMeal('other')).toBe(false)
    expect(isSuggestedMeal(undefined)).toBe(false)
  })
})

describe('asking for a meal', () => {
  test('T-SPC-UNIT-1002 an answer is the meal, or which of the two reasons there is none', () => {
    expect(mealOutcome({ outcome: 'suggested', suggestion })).toEqual({
      kind: 'suggested',
      suggestion,
    })
    expect(mealOutcome({ outcome: 'nothing-left', suggestion: null })).toEqual({
      kind: 'nothing-left',
    })
    expect(mealOutcome({ outcome: 'nothing-logged', suggestion: null })).toEqual({
      kind: 'nothing-logged',
    })
    // «suggested» without a meal is not an answer anybody can read.
    expect(mealOutcome({ outcome: 'suggested', suggestion: null })).toEqual({ kind: 'failed' })
  })

  test('T-SPC-UNIT-1003 a refusal says what to do about it, and anything else is a try that did not count', () => {
    expect(mealFailure(new ApiError('consent-required'))).toEqual({ kind: 'needs-consent' })
    expect(mealFailure(new ApiError('plan-limit', 'meal_suggestions'))).toEqual({
      kind: 'needs-plan',
    })
    expect(mealFailure(new ApiError('rate-limited', undefined, '2026-12-27T05:00:00Z'))).toEqual({
      kind: 'ceiling',
    })
    for (const failure of ['unavailable', 'no-answer', 'in-progress', 'conflict'] as const) {
      expect(mealFailure(new ApiError(failure))).toEqual({ kind: 'failed' })
    }
    expect(mealFailure(new Error('offline'))).toEqual({ kind: 'failed' })
  })
})

describe('mealView', () => {
  test('T-SPC-UNIT-1004 while it is asked the mark thinks and there is nothing to press', () => {
    expect(mealView({ asking: true, outcome: undefined, type: 'dinner' }, es)).toEqual({
      mark: 'thinking',
      label: 'Spot · Cena',
      title: 'Estoy armando tu comida',
      body: 'Elijo entre los alimentos que ya registraste.',
      actions: [],
    })
  })

  test('T-SPC-UNIT-1005 a meal is read by its name, and is added or asked for again', () => {
    const view = mealView(
      { asking: false, outcome: { kind: 'suggested', suggestion }, type: 'dinner' },
      es,
    )
    expect(view).toEqual({
      mark: undefined,
      label: 'Spot · Cena',
      title: 'Huevos con atún',
      body: null,
      actions: ['add', 'another'],
    })
    // Already a meal of hers: adding it twice is not offered.
    const added = { ...suggestion, added_at: '2026-12-26T23:12:00.000Z' }
    expect(
      mealView(
        { asking: false, outcome: { kind: 'suggested', suggestion: added }, type: 'dinner' },
        es,
      ).actions,
    ).toEqual(['another'])
  })

  test('T-SPC-UNIT-1006 every other answer says one thing and offers the one way out it has', () => {
    const of = (kind: 'nothing-left' | 'nothing-logged' | 'needs-consent' | 'ceiling' | 'failed') =>
      mealView({ asking: false, outcome: { kind }, type: 'lunch' }, es)
    expect(of('nothing-left')).toMatchObject({
      title: 'Hoy no hace falta otra comida',
      actions: [],
    })
    expect(of('nothing-logged')).toMatchObject({
      title: 'No tengo con qué armarla',
      actions: ['log'],
    })
    expect(of('needs-consent')).toMatchObject({ actions: ['authorize'] })
    expect(of('ceiling')).toMatchObject({ title: 'Ya te armé varias hoy', actions: [] })
    expect(of('failed')).toMatchObject({ mark: 'alert', actions: ['retry'] })
    expect(
      mealView({ asking: false, outcome: { kind: 'needs-plan' }, type: 'lunch' }, es),
    ).toMatchObject({ actions: ['upgrade'] })
    // Nothing asked yet and nothing answered: the screen is about to ask.
    expect(mealView({ asking: false, outcome: undefined, type: 'lunch' }, es).mark).toBe('thinking')
  })

  test('T-SPC-UNIT-1011 out of options is no alert: it says what to log, and never to try again', () => {
    const outcome = mealOutcome({ outcome: 'nothing-new', suggestion: null })
    for (const text of [es, en]) {
      const view = mealView({ asking: false, outcome, type: 'snack' }, text)
      expect(view).toMatchObject({ mark: undefined, actions: ['log'] })
      expect(view.body).toBe(text.assistant.meal.nothingNew.body)
    }
    expect(es.assistant.meal.nothingNew.title).toBe('No tengo otra opción para hoy')
  })
})

describe('mealFigures', () => {
  test('T-SPC-UNIT-1007 the protein is said in round grams with its energy, and each food with its amount', () => {
    expect(mealFigures(suggestion, es, 'es')).toEqual({
      summary: 'Unos 50 g de proteína · 1.514 kcal',
      rows: [
        { key: '1', name: 'Huevo entero', amount: '150 g' },
        { key: '2', name: 'Atún en agua', amount: '1.120 g' },
      ],
    })
    expect(mealFigures(suggestion, en, 'en').summary).toBe('About 50 g of protein · 1,514 kcal')
  })

  test('T-SPC-UNIT-1008 energy the catalogue does not give is left out, never shown as zero', () => {
    const unknown = { ...suggestion, totals: { ...suggestion.totals, energy_kcal: null } }
    expect(mealFigures(unknown, es, 'es').summary).toBe('Unos 50 g de proteína')
  })
})

describe('adding a suggested meal', () => {
  const meal = {
    id: '019f1400-0000-7000-8000-000000000401',
    meal_type: 'dinner',
    items: [
      { nutrients: [{ nutrient_code: 'energy', value: 214.5, unit: 'kcal' }] },
      { nutrients: [{ nutrient_code: 'energy', value: 139.2, unit: 'kcal' }] },
    ],
  } as unknown as NutritionMeal

  test('T-SPC-UNIT-1009 the meal it became is handed to Comida with its kind and its energy', () => {
    expect(savedFrom(meal)).toEqual({ id: meal.id, type: 'dinner', kcal: 353.7 })
    const bare = { ...meal, items: [{ nutrients: [] }] } as unknown as NutritionMeal
    expect(savedFrom(bare).kcal).toBeNull()
  })

  test('T-SPC-UNIT-1010 a suggestion that can no longer be added says so, and any other failure invites another try', () => {
    expect(addFailure(new ApiError('conflict'), es)).toBe(es.assistant.meal.addGone)
    expect(addFailure(new ApiError('not-found'), es)).toBe(es.assistant.meal.addGone)
    expect(addFailure(new ApiError('unavailable'), es)).toBe(es.assistant.meal.addFailed)
    expect(addFailure(new Error('offline'), es)).toBe(es.assistant.meal.addFailed)
  })
})
