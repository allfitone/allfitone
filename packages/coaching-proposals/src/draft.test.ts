import { createMemoryModel, type TurnRequest } from '@allfitone/ai-provider'
import { describe, expect, test } from 'bun:test'
import { z } from 'zod'

import { CASES } from '../eval/cases.js'
import { check, type Problem } from './check.js'
import { prepare, shownRows, type Material } from './document.js'
import { draftFor, type Reader } from './draft.js'
import { count, date, figuresFrom, load, nutrient, paint, render } from './figures.js'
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
    expect(paint(nutrient(140, 'g'), 'es')).toBe('140 g')
    expect(paint({ kind: 'date', value: '2026-12-07' }, 'es')).toBe('7 de diciembre')
    const shown = { figures: { q1: load(72.5, 'kg') }, movement: 'Bench press', person: 'Ana' }
    expect(render('{person}: {m1}, {q1}. {q9}', { ...shown, language: 'en' })).toBe(
      'Ana: Bench press, 72.5 kg. {q9}',
    )
  })

  test('T-CPR-UNIT-41 figures read back keep only what is a figure', () => {
    const kept = {
      q1: load(72.5, 'kg'),
      q2: count(3, 'weeks'),
      q3: nutrient(140, 'g'),
      q4: date('2026-12-07'),
      q5: { kind: 'load', value: '75', unit: 'kg' },
      q6: { kind: 'load', value: 75, unit: 'stone' },
      q7: { kind: 'count', value: 3, of: 'kisses' },
      q8: { kind: 'date', value: 'tomorrow' },
      q9: null,
      person: load(1, 'kg'),
    }
    expect(Object.keys(figuresFrom(kept))).toEqual(['q1', 'q2', 'q3', 'q4'])
    expect([figuresFrom(null), figuresFrom('q1'), figuresFrom([load(1, 'kg')])]).toEqual([
      {},
      {},
      {},
    ])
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
      [message('Está estancadx.'), 'gender-marker'],
      [message('Está cansado/a.'), 'gender-marker'],
      [message('Cuando te sientas listo o lista.'), 'gender-marker'],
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

  test('T-CPR-UNIT-21 a figure is called what it is, and set beside its own kind', () => {
    const from = material('nutrition-protein/self')
    const { figures } = prepare(from).ledger
    const the = (value: number, of: string) =>
      Object.entries(figures).find(([, one]) => {
        return one.kind === 'count' && one.value === value && one.of === of
      })?.[0] ?? 'none'
    const [below, logged, planned] = [the(5, 'days'), the(6, 'days'), the(12, 'sessions')]
    const text = (message: string) => problems({ changes: [], message, for_person: null }, from)
    expect(text(`Quedaste por debajo en {${below}} de {${logged}} días.`)).toEqual([])
    expect(text(`Quedaste por debajo en {${below}} de los {${planned}} días.`)).toEqual([
      'figures-crossed',
    ])
    expect(text(`De la semana te quedan {${logged}}.`)).toEqual(['bare-count'])
    expect(text(`Hiciste {${below}} sesiones de la semana.`)).toEqual(['figures-crossed'])
    expect(text('Llevás la semana con la meta de proteína.')).toEqual(['voseo'])
    expect(text('Vuelve a la meta cuando estés listo.')).toEqual(['gender-marker'])
  })

  test('T-CPR-UNIT-23 one date never belongs to another', () => {
    const from = material('missed-some/self')
    const dates = Object.entries(prepare(from).ledger.figures)
      .filter(([, one]) => one.kind === 'date')
      .map(([id]) => id)
    const text = (link: string) =>
      problems(
        {
          changes: [],
          message: `Mira la semana del {${String(dates[0])}} ${link} {${String(dates[1])}}.`,
          for_person: null,
        },
        from,
      )
    expect(text('y la del')).toEqual([])
    expect(text('del')).toEqual(['figures-crossed'])
  })

  test('T-CPR-UNIT-24 a day keeps its own value, and fair sentences are left alone', () => {
    const from = material('nutrition-protein/self')
    const prepared = prepare(from)
    shownRows(
      [19, 20].map((day) => ({
        about: 'one day',
        figures: { day: date(`2026-12-${String(day)}`), protein: nutrient(day * 7, 'g') },
      })),
      prepared.ledger,
    )
    const first = Object.keys(prepared.ledger.figures).length - 3
    const at = (offset: number) => `{q${String(first + offset)}}`
    const text = (message: string) =>
      check({ changes: [], message }, prepared).problems as readonly Problem[]
    expect(text(`Llegaste a la meta el ${at(0)}, con ${at(1)}.`)).toEqual([])
    expect(text(`Llegaste a la meta el ${at(2)}, con ${at(1)}.`)).toEqual(['figures-crossed'])

    const bench = prepare(COACH)
    const fair = (message: string) =>
      check({ changes: [], message }, bench).problems as readonly Problem[]
    expect(fair('El plan pide {q5} series de {q6} en {m1}.')).toEqual([])
    expect(fair('Mira cómo va en {m1} una semana o dos.')).toEqual([])
    expect(fair('Esta semana baja a {q5}; la carga de {m1} sigue.')).toEqual(['bare-count'])
    expect(fair('Quedan pocas sessions en la semana de {m1}.')).toEqual(['language'])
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
    const message = `${GOOD.message} Hizo {q${String(last + 1)}} sesiones.`
    model.willCall(answer({ ...GOOD, message }))
    const reader: Reader = {
      read: () =>
        Promise.resolve([{ about: 'sessions', figures: { done: count(11, 'sessions') } }]),
    }
    const drafted = await draftFor(model, reader, COACH, settings)
    expect(drafted).toMatchObject({ kind: 'draft', draft: { message } })
    expect(drafted.figures[`q${String(last + 1) as `${number}`}`]).toEqual(count(11, 'sessions'))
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
    expect(said(model.turnsSeen[1])).toContain('remove «3»')
    expect(JSON.stringify(drafted.requests)).not.toContain('«')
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

  test('T-CPR-UNIT-22 who trains alone is never offered a second text', async () => {
    const model = createMemoryModel()
    model.willCall(answer({ changes: [], message: 'Mira la carga de {m1} esta semana.' }))
    expect((await draftFor(model, nobody, ALONE, settings)).kind).toBe('draft')
    const asked = (request: TurnRequest<unknown> | undefined) =>
      request && Object.keys(z.toJSONSchema(request.schema).properties ?? {})
    expect(asked(model.turnsSeen[0])).toEqual(['changes', 'message'])
    model.willCall(answer(GOOD))
    await draftFor(model, nobody, COACH, settings)
    expect(asked(model.turnsSeen[1])).toEqual(['changes', 'message', 'for_person'])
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
