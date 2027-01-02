import { describe, expect, test } from 'bun:test'

import { textFor } from '../i18n'
import type { WorkingExercise, WorkingSet } from './session-form'
import {
  adviceAfterSet,
  adviceAtStart,
  createTipsSender,
  tipWords,
  withAnswer,
  withoutMoment,
  withSuggestedLoad,
  withTip,
  type Advice,
  type Reading,
  type SessionTip,
  type SessionTipContext,
} from './session-tips'

const PRESS = '019e4000-0000-7000-8000-000000000601'
const NOW = Date.parse('2026-12-26T15:00:00Z')

const context: SessionTipContext = {
  enabled: true,
  managed: false,
  hold_everything: false,
  held_muscles: [],
  movements: [],
}
const reading = (over: Partial<Reading> = {}, about: Partial<SessionTipContext> = {}): Reading => ({
  unit: 'kg',
  context: { ...context, ...about },
  movements: [{ id: PRESS, muscles: ['chest', 'triceps'] }],
  said: [],
  ...over,
})

const row = (order: number, over: Partial<WorkingSet> = {}): WorkingSet => ({
  order,
  load: '60',
  reps: '8',
  done: false,
  previous: '—',
  kind: 'normal',
  targetReps: 8,
  ...over,
})
/** Three sets of 60 × 8 with the first one done as `done` says. */
const press = (
  done: Partial<WorkingSet> = {},
  next: Partial<WorkingSet> = {},
): WorkingExercise => ({
  key: 'listed-1',
  position: 1,
  movementId: PRESS,
  movement: 'Press de banca',
  sets: [row(1, { done: true, ...done }), row(2, next), row(3, next)],
})
const fresh = (over: Partial<WorkingSet> = {}): WorkingExercise => ({
  ...press(),
  sets: [row(1, over), row(2, over)],
})
const after = (
  exercise: WorkingExercise,
  read = reading(),
  rest?: { planned: number; taken: number },
) => adviceAfterSet(exercise, 1, rest, read)
const said = (advised: Advice | undefined) =>
  advised ? tipWords(advised, textFor('es'), 'es').title : null
const last = (loads: readonly [number, number][], over = {}): Partial<SessionTipContext> => ({
  movements: [
    {
      movement_id: PRESS,
      last_trained_at: '2026-12-20T15:00:00Z',
      last_sets: loads.map(([load_value, reps]) => ({ load_value, load_unit_code: 'kg', reps })),
      best_sets: [],
      ...over,
    },
  ],
})
/** What the partner who reported it had done: 20 kg × 10, 8 and 7 (2027-01-02). */
const lifted: SessionTipContext['movements'][number] = {
  movement_id: PRESS,
  last_trained_at: '2026-12-20T15:00:00Z',
  last_sets: [10, 8, 7].map((reps) => ({ load_value: 20, load_unit_code: 'kg', reps })),
  best_sets: [],
}
const light: Partial<SessionTipContext> = { movements: [lifted] }
/** Sets that ask nothing, with that last time beside each. */
const free = (order: number, over: Partial<WorkingSet> = {}): WorkingSet =>
  row(order, {
    load: '',
    reps: '',
    targetReps: undefined,
    previousLoad: '20',
    previousReps: [10, 8, 7][order - 1],
    ...over,
  })
const opening = (over: Partial<WorkingSet> = {}): WorkingExercise => ({
  ...press(),
  sets: [free(1, over), free(2, over), free(3, over)],
})
const beside = (over: Partial<WorkingSet> = {}): WorkingExercise => ({
  ...press(),
  sets: [free(1, { load: '20', done: true, ...over }), free(2), free(3)],
})
const answered = (kind: SessionTip['kind'], answer: SessionTip['answer']): SessionTip => ({
  movement_id: PRESS,
  kind,
  after_set: 1,
  load_value: 60,
  suggested_load_value: kind === 'lower' ? 55 : kind === 'raise' || kind === 'start' ? 62.5 : null,
  load_unit_code: 'kg',
  target_reps: 8,
  achieved_reps: 8,
  answer,
})

describe('what is said between two sets', () => {
  test('T-SPC-UNIT-1018 with repetitions to spare, one jump up', () => {
    const advised = after(press({ reps: '10' }))
    expect(said(advised)).toBe('Te sobraron 2. Sube a 62,5 kg en la próxima.')
    expect(advised?.tip).toEqual({
      ...answered('raise', null),
      achieved_reps: 10,
    })
    expect(after(press({ reps: '9' }))).toBeUndefined()
  })

  test('T-SPC-UNIT-1019 just made it, and hard: stay, once', () => {
    expect(said(after(press({ rpe: 9 })))).toBe('Vas en tu punto. Quédate en 60 kg.')
    expect(said(after(press({ rpe: 9, reps: '10' })))).toBe('Vas en tu punto. Quédate en 60 kg.')
    expect(after(press({ rpe: 8 }))).toBeUndefined()
    expect(after(press({ rpe: 9 }), reading({ said: [answered('hold', null)] }))).toBeUndefined()
  })

  test('T-SPC-UNIT-1020 short of what was asked, down between 5 and 10 %', () => {
    expect(said(after(press({ reps: '6' })))).toBe('Baja a 55 kg y cierra las 8.')
    expect(after(press({ reps: '7' }))).toBeUndefined()
    const to = (load: string, reps: string) =>
      after(press({ load, reps }, { load }))?.tip.suggested_load_value
    expect(to('100', '6')).toBe(95)
    expect(to('100', '4')).toBe(90)
    expect(to('40', '6')).toBe(37.5)
    // No multiple of 2.5 between 18 and 19.
    expect(to('20', '6')).toBeUndefined()
  })

  test('T-SPC-UNIT-1021 short after a short rest: rest what was asked and repeat', () => {
    const short = press({ reps: '6' })
    expect(said(after(short, reading(), { planned: 120, taken: 45 }))).toBe(
      'Descansaste poco. Toma los 2 minutos y repite con 60 kg.',
    )
    expect(said(after(short, reading(), { planned: 90, taken: 30 }))).toContain('los 90 segundos')
    expect(after(short, reading(), { planned: 120, taken: 80 })?.tip.kind).toBe('lower')
    expect(after(short, reading(), { planned: 45, taken: 5 })?.tip.kind).toBe('lower')
    const again = reading({ said: [answered('rest', null)] })
    expect(after(short, again, { planned: 120, taken: 45 })?.tip.kind).toBe('lower')
    expect(after(press(), reading(), { planned: 120, taken: 45 })).toBeUndefined()
  })

  test('T-SPC-UNIT-1022 more than the last time beside it is said, and less or the same is not', () => {
    // Last time: 20 kg × 10, 8 and 7, a load with no jump to suggest.
    const did = (reps: string, load = '20', over: Partial<WorkingSet> = {}) =>
      after(beside({ reps, load, ...over }), reading({}, light))
    expect(said(did('11'))).toBe('¡Mejoraste! Una repetición más que la última vez.')
    expect(said(did('12'))).toBe('¡Mejoraste! 2 repeticiones más que la última vez.')
    expect(said(did('10', '22.5'))).toBe('¡Mejoraste! 2,5 kg más que la última vez.')
    expect(did('11')?.tip).toEqual({
      ...answered('improved', null),
      load_value: 20,
      target_reps: null,
      achieved_reps: 11,
    })
    for (const same of [did('10'), did('9'), did('8'), did('9', '22.5'), did('12', '17.5')]) {
      expect(same).toBeUndefined()
    }
    // Hard or not, and on the last set too, which has no other after it.
    expect(did('11', '20', { rpe: 10 })?.tip.kind).toBe('improved')
    const only = beside({ reps: '11' })
    const alone = { ...only, sets: only.sets.slice(0, 1) }
    expect(after(alone, reading({}, light))?.tip.kind).toBe('improved')
  })

  test('T-SPC-UNIT-1115 how close a best set was is no longer said after the set', () => {
    const near = { ...light, movements: [{ ...lifted, best_sets: [{ load_kg: 20, reps: 10 }] }] }
    for (const reps of ['9', '10']) {
      expect(after(beside({ reps }), reading({}, near))).toBeUndefined()
    }
  })

  test('T-SPC-UNIT-1116 a load to change comes before the good news', () => {
    const heavy = last([
      [60, 8],
      [60, 8],
    ])
    const was = { previousLoad: '60', previousReps: 8 }
    expect(after(press({ reps: '10', ...was }), reading({}, heavy))?.tip.kind).toBe('raise')
    expect(after(press({ reps: '9', ...was }), reading({}, heavy))?.tip.kind).toBe('improved')
    expect(after(press({ reps: '9', rpe: 9, ...was }), reading({}, heavy))?.tip.kind).toBe('hold')
    // Short of the routine and over last time: the routine's set comes first.
    const short = { reps: '6', previousLoad: '60', previousReps: 5 }
    expect(after(press(short), reading({}, last([[60, 5]])))?.tip.kind).toBe('lower')
  })

  test('T-SPC-UNIT-1117 as an exercise starts with no jump to suggest, one repetition more', () => {
    const start = (over: Partial<WorkingSet> = {}, about = light, more = {}) =>
      adviceAtStart(opening(over), NOW, reading(more, about))
    expect(said(start())).toBe('La última vez hiciste 20 kg × 10. Hoy busca 11.')
    expect(start()?.tip).toEqual({
      ...answered('aim', null),
      after_set: 0,
      load_value: 20,
      target_reps: null,
      achieved_reps: null,
    })
    expect(start({ load: '20' })?.tip.kind).toBe('aim')
    // Another load today, a long time without it, or already said.
    expect(start({ load: '25' })).toBeUndefined()
    const old = { movements: [{ ...lifted, last_trained_at: '2026-12-01T15:00:00Z' }] }
    expect(start({}, old)).toBeUndefined()
    expect(start({}, light, { said: [answered('aim', null)] })).toBeUndefined()
    // Where a jump is suggested, only the jump.
    const made = last([
      [60, 8],
      [60, 8],
    ])
    const was = { previousLoad: '60', previousReps: 8, load: '', targetReps: 8 }
    expect(start(was, made)?.tip.kind).toBe('start')
  })

  test('T-SPC-UNIT-1118 it aims only where the routine lets it', () => {
    const start = (targetReps: number, managed = false) =>
      adviceAtStart(opening({ targetReps }), NOW, reading({}, { ...light, managed }))?.reps
    // Two short of the routine would be told to lower the load: there it says nothing.
    expect([start(13), start(12), start(11), start(10)]).toEqual([undefined, 10, 10, 10])
    expect([start(11, true), start(10, true)]).toEqual([10, undefined])
  })

  test('T-SPC-UNIT-1119 it compares with a set she can see and that was work', () => {
    const at = (over: Partial<WorkingSet>, more = {}) => [
      adviceAtStart(opening(over), NOW, reading(more, light)),
      after(beside({ reps: '20', ...over }), reading(more, light)),
    ]
    // No last time yet, a warmup beside it, and a last time in the other unit.
    expect(at({ previousLoad: undefined, previousReps: undefined })).toEqual([undefined, undefined])
    expect(at({ previousLoad: '10', previousReps: 15 })).toEqual([undefined, undefined])
    expect(at({}, { unit: 'lb' })).toEqual([undefined, undefined])
  })

  test('T-SPC-UNIT-1023 as an exercise starts, one jump over what was made in every set', () => {
    const start = (context_: Partial<SessionTipContext>, exercise = fresh(), over = {}) =>
      adviceAtStart(exercise, NOW, reading(over, context_))
    const made = last([
      [60, 8],
      [60, 9],
      [60, 8],
    ])
    expect(said(start(made))).toBe('La última vez hiciste 60 kg × 8 en todas. Hoy prueba 62,5 kg.')
    expect(start(made)?.tip).toMatchObject({ kind: 'start', after_set: 0, achieved_reps: null })
    expect(start(made, fresh({ load: '' }))?.tip.kind).toBe('start')
    expect(start(last([[60, 8]]))).toBeUndefined()
    expect(
      start(
        last([
          [60, 8],
          [60, 7],
        ]),
      ),
    ).toBeUndefined()
    expect(
      start(
        last([
          [60, 8],
          [55, 8],
        ]),
      ),
    ).toBeUndefined()
    expect(
      start(
        last(
          [
            [60, 8],
            [60, 8],
          ],
          { last_trained_at: '2026-12-01T15:00:00Z' },
        ),
      ),
    ).toBeUndefined()
    // The routine already asks for more, or she typed another.
    expect(start(made, fresh({ load: '65' }))).toBeUndefined()
    expect(start(made, press())).toBeUndefined()
    expect(start(made, fresh(), { said: [answered('start', null)] })).toBeUndefined()
    expect(start(made, fresh(), { unit: 'lb' })).toBeUndefined()
  })
})

describe('when it does not raise, and when it says nothing', () => {
  const spare = press({ reps: '10' })

  test('T-SPC-UNIT-1024 nothing goes up where it hurts, and what comes down still does', () => {
    expect(after(spare, reading({}, { held_muscles: ['triceps'] }))).toBeUndefined()
    expect(after(spare, reading({}, { held_muscles: ['calves'] }))?.tip.kind).toBe('raise')
    expect(after(spare, reading({}, { hold_everything: true }))).toBeUndefined()
    const uncurated = reading({ movements: [] }, { held_muscles: ['calves'] })
    expect(after(spare, uncurated)).toBeUndefined()
    const sore = reading({}, { ...light, held_muscles: ['triceps'] })
    expect(adviceAtStart(opening(), NOW, sore)).toBeUndefined()
    expect(after(beside({ reps: '11' }), sore)).toBeUndefined()
    const lower = after(press({ reps: '6' }), reading({}, { hold_everything: true }))
    expect(lower?.tip.kind).toBe('lower')
  })

  test('T-SPC-UNIT-1025 with a professional, never above the load the routine asks', () => {
    const managed = reading({}, { managed: true })
    const asking = (targetLoad: string, load = '60') =>
      after(press({ reps: '10', load, targetLoad }, { load, targetLoad }), managed)
    expect(asking('60')).toBeUndefined()
    expect(asking('65')?.tip.suggested_load_value).toBe(62.5)
    expect(after(spare, managed)?.tip.kind).toBe('raise')
    const own = press({ reps: '10', targetLoad: '60' }, { targetLoad: '60' })
    expect(after(own)?.tip.kind).toBe('raise')
  })

  test('T-SPC-UNIT-1026 one jump over 5 % is no advice, and pounds jump by five', () => {
    const at = (load: string, unit: 'kg' | 'lb') =>
      after(press({ reps: '10', load }, { load }), reading({ unit }))?.tip.suggested_load_value
    expect(at('40', 'kg')).toBeUndefined()
    expect(at('50', 'kg')).toBe(52.5)
    expect(at('61', 'kg')).toBe(62.5)
    expect(at('135', 'lb')).toBe(140)
    expect(at('95', 'lb')).toBeUndefined()
    expect(at('9999', 'kg')).toBeUndefined()
  })

  test('T-SPC-UNIT-1027 a set that asks something else is her plan, and it is left alone', () => {
    expect(after(press({ reps: '10' }, { load: '70' }))).toBeUndefined()
    expect(after(press({ reps: '10' }, { targetReps: 6 }))).toBeUndefined()
    expect(after(press({ reps: '10' }, { kind: 'drop' }))).toBeUndefined()
    expect(after(press({ reps: '10', kind: 'warmup' }))).toBeUndefined()
    expect(after(press({ reps: '10', load: '' }))).toBeUndefined()
    expect(after(press({ reps: '' }))).toBeUndefined()
    expect(after({ ...spare, movementId: null })).toBeUndefined()
    expect(after({ ...spare, sets: [row(1, { done: true, reps: '10' })] })).toBeUndefined()
    expect(after(spare, reading({}, { enabled: false }))).toBeUndefined()
  })

  test('T-SPC-UNIT-1028 what she declined is not asked again in the session', () => {
    expect(after(spare, reading({ said: [answered('raise', 'kept')] }))).toBeUndefined()
    expect(after(spare, reading({ said: [answered('start', 'kept')] }))).toBeUndefined()
    expect(after(spare, reading({ said: [answered('raise', 'used')] }))?.tip.kind).toBe('raise')
    const short = press({ reps: '6' })
    expect(after(short, reading({ said: [answered('lower', 'kept')] }))).toBeUndefined()
    expect(after(short, reading({ said: [answered('raise', 'kept')] }))?.tip.kind).toBe('lower')
  })
})

describe('what is kept of it', () => {
  test('T-SPC-UNIT-1029 using it fills what is left, but not a set she gave another load', () => {
    const advised = after(press({ reps: '10' }))
    if (!advised) throw new Error('a tip was expected')
    const exercise = press({ reps: '10' })
    const list = [
      { ...exercise, sets: [...exercise.sets, row(4, { load: '70' }), row(5, { load: '' })] },
    ]
    const loads = withSuggestedLoad(list, advised)[0]?.sets.map((set) => set.load)
    expect(loads).toEqual(['60', '62.5', '62.5', '70', '62.5'])
    expect(tipWords(advised, textFor('es'), 'es')).toMatchObject({
      use: 'Usar 62,5 kg',
      keep: 'Seguir con 60 kg',
    })
    expect(tipWords(advised, textFor('en'), 'en').use).toBe('Use 62.5 kg')
  })

  test('T-SPC-UNIT-1030 a set corrected changes what was said of it, and an answer stays', () => {
    const raise = answered('raise', null)
    const lower = answered('lower', null)
    expect(withTip([raise], lower)).toEqual([lower])
    const used = withAnswer([raise], raise, 'used')
    expect(used).toEqual([{ ...raise, answer: 'used' }])
    expect(withTip(used, lower)).toEqual([...used, lower])
    expect(withoutMoment([raise, ...used], PRESS, 1)).toEqual(used)
    expect(
      withTip(
        Array.from({ length: 100 }, () => answered('raise', 'used')),
        lower,
      ),
    ).toHaveLength(100)
  })

  test('T-SPC-UNIT-1031 the list is sent when it changed, in order, and again after a failure', async () => {
    const sent: number[] = []
    let failing = true
    const send = createTipsSender(async (tips) => {
      sent.push(tips.length)
      if (failing) throw new Error('no signal')
    })
    await send([])
    expect(sent).toEqual([])
    const list = [answered('raise', null)]
    await send(list)
    failing = false
    await send(list)
    await send(list)
    await send([])
    expect(sent).toEqual([1, 1, 0])
  })
})
