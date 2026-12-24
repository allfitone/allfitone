import { createMemoryModel, type TurnRequest } from '@allfitone/ai-provider'
import { describe, expect, test } from 'bun:test'

import { CASES } from '../eval/cases.js'
import { check, type Problem } from './check.js'
import { prepare, type Material } from './document.js'
import { draftFor, type Reader } from './draft.js'
import { count, load, paint, render } from './figures.js'
import { SYSTEM } from './prompt.js'

const material = (key: string): Material => {
  const found = CASES.find((one) => one.key.startsWith(key))
  if (!found) throw new Error(`no case ${key}`)
  return found.material
}
const COACH = material('stall-bench/professional')
const ALONE = material('stall-bench/self')

const GOOD = {
  changes: ['c1'],
  message: '{person} no mejora en {m1}. Propongo {q1} esta semana y volver a la carga de antes.',
  for_person: 'Esta semana bajamos la carga en {m1} para que recuperes.',
}
const problems = (
  changes: Partial<{ changes: string[]; message: string; for_person: string | null }>,
  from: Material = COACH,
): readonly Problem[] => check({ ...GOOD, ...changes }, prepare(from)).problems

const nobody: Reader = { read: () => Promise.resolve(null) }
const said = (request: TurnRequest<unknown> | undefined) => JSON.stringify(request?.turns)

describe('what the model is shown', () => {
  test('T-CPR-UNIT-09 the changes the guide admits, by handle, with a reference to each value', () => {
    const { document, offered, ledger } = prepare(COACH)
    expect([...offered.keys()]).toEqual(['c1', 'c2', 'c3', 'c4'])
    expect(offered.get('c1')).toEqual({ kind: 'target_load', to: 75, figure: 'q1' })
    expect(ledger.figures.q1).toEqual(load(75, 'kg'))
    expect(document).toContain('{q1} = 75 kg')
    expect(prepare(material('stall-low-adherence')).offered.size).toBe(0)
    expect(prepare(material('stall-low-adherence')).document).toContain('"low-adherence"')
  })

  test('T-CPR-UNIT-10 the prompt is the same for everybody, and long enough to be kept', () => {
    // Claude Sonnet 4.6 keeps a prefix from 1,024 tokens, some 4,000 characters.
    expect(SYSTEM.join('').length).toBeGreaterThan(5_000)
    for (const one of CASES) {
      const { movement } = one.material
      if (movement) expect(SYSTEM.join('')).not.toContain(movement)
    }
  })

  test('T-CPR-UNIT-11 a figure is painted in the language of its reader', () => {
    expect(paint(load(72.5, 'kg'), 'es')).toBe('72,5 kg')
    expect(paint({ kind: 'date', value: '2026-12-07' }, 'es')).toBe('7 de diciembre')
    const shown = { figures: { q1: load(72.5, 'kg') }, movement: 'Bench press', person: 'Ana' }
    expect(render('{person}: {m1}, {q1}. {q9}', { ...shown, language: 'en' })).toBe(
      'Ana: Bench press, 72.5 kg. {q9}',
    )
  })
})

describe('what a draft must hold', () => {
  test('T-CPR-UNIT-12 a good draft passes, and carries the change itself', () => {
    expect(check(GOOD, prepare(COACH)).draft).toEqual({
      changes: [{ kind: 'target_load', to: 75 }],
      message: GOOD.message,
      forPerson: GOOD.for_person,
    })
  })

  test('T-CPR-UNIT-13 each rule refuses what breaks it', () => {
    const message = (text: string) => ({ message: `${GOOD.message} ${text}` })
    const cases: [Parameters<typeof problems>[0], Problem][] = [
      [{ changes: ['c9'] }, 'unknown-change'],
      [{ changes: ['c1', 'c2'], ...message('{q2}') }, 'changes-do-not-fit'],
      [{ message: '{person} no mejora en {m1}, propongo bajar la carga.' }, 'change-not-said'],
      [message('O también {q2}.'), 'other-change-said'],
      [{ for_person: null }, 'for-person-missing'],
      [{ for_person: '  ' }, 'empty'],
      [message('de la carga '.repeat(40)), 'too-long'],
      [message('Mira {q99}.'), 'unknown-reference'],
      [message('Mira {constructor}.'), 'unknown-reference'],
      [{ for_person: 'La carga de {person} baja.' }, 'person-in-second-person'],
      [message('Lleva 3 semanas.'), 'number-written'],
      [message('Lleva tres semanas.'), 'number-written'],
      [message('Mira {Q1}.'), 'number-written'],
      [message('Es la mitad de la carga.'), 'proportion'],
      [message('Mira **la carga**.'), 'markup'],
      [message('Puede ser una tendinitis.'), 'medical'],
      [{ for_person: 'This is the load for the week and your rest.' }, 'language'],
    ]
    for (const [changes, expected] of cases) expect(problems(changes)).toContain(expected)
  })

  test('T-CPR-UNIT-14 who trains alone reads one text, about herself', () => {
    const own = { ...GOOD, message: 'No mejoras en {m1}. Propongo {q1} esta semana.' }
    expect(problems({ ...own, for_person: null }, ALONE)).toEqual([])
    expect(problems(own, ALONE)).toEqual(['for-person-unexpected'])
    expect(problems({ for_person: null }, ALONE)).toEqual(['person-in-second-person'])
  })

  test('T-CPR-UNIT-15 a word is a number only in its own language', () => {
    const english = material('stall-squat/self')
    const text = (message: string) => problems({ message, for_person: null }, english)
    expect(text('Take {q1} for {m1} this week, and once you recover, return.')).toEqual([])
    expect(text('Take {q1} for {m1}, for two weeks.')).toEqual(['number-written'])
  })
})

describe('one draft (ADR-057, decision 5)', () => {
  const settings = { model: 'memory/test' }
  const answer = (input: unknown) => ({ name: 'answer', input })

  test('T-CPR-UNIT-16 reads, cites what it read, and answers', async () => {
    const model = createMemoryModel()
    model.willCall({ name: 'read_adherence', input: { weeks: 4 } })
    const last = Object.keys(prepare(COACH).ledger.figures).length
    const message = `${GOOD.message} Hizo {q${String(last + 1)}}.`
    model.willCall(answer({ ...GOOD, message }))
    const reader: Reader = {
      read: () => Promise.resolve([{ about: 'sessions', figures: { done: count(11) } }]),
    }
    const drafted = await draftFor(model, reader, COACH, settings)
    expect(drafted).toMatchObject({ kind: 'draft', draft: { message } })
    expect(drafted.figures[`q${String(last + 1) as `${number}`}`]).toEqual(count(11))
    expect(drafted.requests.map((one) => one.outcome)).toEqual(['calls', 'final'])
  })

  test('T-CPR-UNIT-17 a refused draft is corrected once, told by code and not by its words', async () => {
    const model = createMemoryModel()
    model.willCall(answer({ ...GOOD, message: `${GOOD.message} Lleva 3 semanas.` }))
    model.willCall(answer(GOOD))
    const drafted = await draftFor(model, nobody, COACH, settings)
    expect(drafted.kind).toBe('draft')
    expect(drafted.requests[0]).toMatchObject({ outcome: 'refused', problems: ['number-written'] })
    expect(model.turnsSeen[1]?.mustAnswer).toBe(true)
    expect(said(model.turnsSeen[1])).toContain('a text writes a number')
  })

  test('T-CPR-UNIT-18 what is not shared is «not available», and reads have a limit', async () => {
    const model = createMemoryModel()
    const read = { name: 'read_adherence', input: { weeks: 4 } }
    model.willCall(read, read, read, read, read)
    model.willCall(answer(GOOD))
    let asked = 0
    const reader: Reader = {
      read: () => {
        asked += 1
        return Promise.resolve(null)
      },
    }
    expect((await draftFor(model, reader, COACH, settings)).kind).toBe('draft')
    expect(asked).toBe(4)
    expect(said(model.turnsSeen[1]).match(/not available/g)).toHaveLength(4)
    expect(model.turnsSeen[1]?.mustAnswer).toBe(true)
  })

  test('T-CPR-UNIT-19 past its limits there is no draft, and the reason is said', async () => {
    const bad = answer({ ...GOOD, message: 'mal' })
    let model = createMemoryModel()
    for (let turn = 0; turn < 4; turn += 1) model.willCall(bad)
    expect(await draftFor(model, nobody, COACH, settings)).toMatchObject({
      kind: 'fallback',
      reason: 'answer-refused',
    })
    expect(model.turnsSeen).toHaveLength(3)
    for (const [failure, reason] of [
      ['unavailable', 'model-unavailable'],
      ['rejected', 'model-rejected'],
      ['invalid-answer', 'answer-refused'],
    ] as const) {
      model = createMemoryModel()
      model.failNext(failure)
      expect(await draftFor(model, nobody, COACH, settings)).toMatchObject({
        kind: 'fallback',
        reason,
        requests: [{ outcome: failure }],
      })
    }
  })
})

describe('the cases of the eval', () => {
  test('T-CPR-UNIT-20 agree with the guide, have their own keys and hold no number to copy', () => {
    expect(new Set(CASES.map((one) => one.key)).size).toBe(CASES.length)
    for (const one of CASES) {
      const { offered } = prepare(one.material)
      expect([one.key, offered.size > 0]).toEqual([one.key, one.expect !== 'none'])
    }
  })
})
