import { describe, expect, test } from 'bun:test'

import { CHICKEN, RICE, day } from './day.fixture.js'
import { readDay } from './document.js'
import { SuggestionError, type MealDocument, type RefusalReason } from './port.js'
import { checkAnswer, problemsIn } from './validate.js'

function documentOf(over = {}): MealDocument {
  const read = readDay(day(over), 'es')
  if (read.kind !== 'ask') throw new Error('the fixture has a day to ask about')
  return read.request.document
}

const reasons = (raw: unknown, document = documentOf()): RefusalReason[] =>
  problemsIn(raw, document).map((problem) => problem.reason)

describe('what an answer must hold before a person reads it', () => {
  test('T-MSG-UNIT-11: her foods by their reference and a plain title pass, with the title tidied', () => {
    expect(
      checkAnswer({ title: '  Pollo con\n arroz ', foods: ['f1', 'f2'] }, documentOf()),
    ).toEqual({
      title: 'Pollo con arroz',
      foods: ['f1', 'f2'],
    })
  })

  test('T-MSG-UNIT-12: an answer of another shape is refused as such', () => {
    expect(reasons({ title: 'Pollo con arroz' })).toEqual(['shape'])
    expect(reasons({ title: 'Pollo con arroz', foods: [{ ref: 'f1' }] })).toEqual(['shape'])
    expect(reasons(null)).toEqual(['shape'])
  })

  test('T-MSG-UNIT-13: a meal has between one and four foods', () => {
    expect(reasons({ title: 'Nada de nada', foods: [] })).toEqual(['no-food'])
    const five = {
      ...documentOf(),
      foods: [...documentOf().foods, { ...documentOf().foods[0], ref: 'f5' }],
    }
    expect(
      reasons(
        { title: 'De todo un poco', foods: ['f1', 'f2', 'f3', 'f4', 'f5'] },
        five as MealDocument,
      ),
    ).toEqual(['too-many'])
  })

  test('T-MSG-UNIT-14: a reference the day does not have is a food nobody logged', () => {
    expect(reasons({ title: 'Pollo con aguacate', foods: ['f1', 'f9'] })).toEqual(['unknown-food'])
    expect(reasons({ title: 'Pollo con aguacate', foods: ['f1', 'Aguacate'] })).toEqual([
      'unknown-food',
    ])
  })

  test('T-MSG-UNIT-15: each food once', () => {
    expect(reasons({ title: 'Doble pollo', foods: ['f1', 'f1'] })).toEqual(['repeated-food'])
  })

  test('T-MSG-UNIT-16: the foods she was already offered today are not another option, in any order', () => {
    const offered = documentOf({
      suggestedToday: [
        [
          { foodId: CHICKEN, productId: null },
          { foodId: RICE, productId: null },
        ],
      ],
    })
    expect(reasons({ title: 'Arroz con pollo', foods: ['f2', 'f1'] }, offered)).toEqual([
      'repeated-suggestion',
    ])
    expect(
      reasons({ title: 'Pollo con arroz y huevo', foods: ['f1', 'f2', 'f3'] }, offered),
    ).toEqual([])
    expect(reasons({ title: 'Pollo solo', foods: ['f1'] }, offered)).toEqual([])
  })

  test('T-MSG-UNIT-17: a title is between three and sixty characters', () => {
    expect(reasons({ title: 'Ok', foods: ['f1'] })).toEqual(['title-length'])
    expect(reasons({ title: 'Pollo '.repeat(11), foods: ['f1'] })).toEqual(['title-length'])
  })

  test("T-MSG-UNIT-18: a title carries no figure: no number is the model's to write", () => {
    expect(reasons({ title: 'Pollo con 40 g de proteína', foods: ['f1'] })).toEqual(['figure'])
    expect(reasons({ title: 'Arroz x2', foods: ['f2'] })).toEqual(['figure'])
  })

  test('T-MSG-UNIT-19: a title is plain text: no link and no markup', () => {
    expect(reasons({ title: 'Pollo en www.receta.test', foods: ['f1'] })).toEqual(['link'])
    expect(reasons({ title: '**Pollo** con arroz', foods: ['f1', 'f2'] })).toEqual(['markup'])
    expect(reasons({ title: '- Pollo con arroz', foods: ['f1', 'f2'] })).toEqual(['markup'])
  })

  test('T-MSG-UNIT-20: a title promises and judges nothing, in either language', () => {
    for (const title of [
      'Cena saludable de pollo',
      'Pollo fit con arroz',
      'Healthy chicken bowl',
      'La mejor cena',
      'Pollo ideal para tu meta',
      'Plato sano de pollo',
    ]) {
      expect(reasons({ title, foods: ['f1'] })).toEqual(['claim'])
    }
    // «Artesano» is not «sano», and a plate is not judged for being grilled.
    expect(reasons({ title: 'Pollo artesano a la plancha', foods: ['f1'] })).toEqual([])
  })

  test("T-MSG-UNIT-21: a word that is part of a food's own name is its name, not a claim", () => {
    expect(reasons({ title: 'Yogur griego light con huevo', foods: ['f4', 'f3'] })).toEqual([])
    expect(reasons({ title: 'Merienda light de yogur', foods: ['f4'] })).toEqual(['claim'])
  })

  test('T-MSG-UNIT-22: a refusal says which rule was broken and never what the answer said', () => {
    let thrown: unknown
    try {
      checkAnswer({ title: 'Pollo con 40 g de proteína secreta', foods: ['f1'] }, documentOf())
    } catch (cause) {
      thrown = cause
    }
    expect(thrown).toBeInstanceOf(SuggestionError)
    const error = thrown as SuggestionError
    expect([error.failure, error.reason]).toEqual(['refused', 'figure'])
    expect(error.message).toBe('meal suggestion failed: refused: figure')
  })
})
