/** A run from its signal to what is left, with a model told what to say (ADR-057). */

import { createMemoryModel, ModelError, type TextGuard } from '@allfitone/ai-provider'
import { describe, expect, test } from 'bun:test'

import { LetGo, type Run, type Runs, type Written } from './runs.js'
import { createWriter } from './writer.js'

const RUN: Run = {
  id: '019f7000-0000-7000-8000-000000000001',
  lease: '019f7000-0000-7000-8000-000000000002',
  attempt: 1,
  askedFor: 'proposal',
  model: 'bedrock/us.anthropic.claude-test',
  withoutModel: null,
}
const week = (n: number) => `2026-11-0${String(n)}`
const SIGNAL = {
  outcome: 'found',
  signal: { kind: 'stalled-progress', about: 'movement', evidence: { best_e1rm_kg: [{}, {}, {}] } },
  recipient: 'professional',
  accompanied: true,
  movement: { name: 'Press de banca', muscles: ['chest'] },
  step: {
    planned_step_id: RUN.id,
    assignment_id: RUN.id,
    sets: 4,
    reps: 8,
    load_value: 80,
    load_unit: 'kg',
    changed_days_ago: null,
  },
  weekly_top_sets: [1, 2, 3].map((n) => ({
    week: week(n),
    load_kg: 80,
    reps: 7,
    rpe: 8,
    e1rm_kg: 98,
  })),
  weeks: [{ week: week(2), planned: 3, done: 3 }],
  longest_break_days: 3,
  program: { weeks_done: 9, sessions_left: 6 },
  language: 'es',
  mass_unit: 'kg',
}
const DRAFT = {
  name: 'answer',
  input: {
    changes: ['c1'],
    message: '{person} no mejora en {m1}. Propongo {q1} esta semana y volver a la carga de antes.',
    for_person: 'Esta semana bajamos la carga en {m1} para que recuperes.',
  },
}

function scene(run: Partial<Run> = {}, answers: Record<string, unknown> = {}) {
  const kept: string[] = []
  const ended: { outcome: string; reason: string | null; written: Written | null }[] = []
  const reviewed: string[][] = []
  const model = createMemoryModel()
  const waiting: Run[] = [{ ...RUN, ...run }]
  const runs: Runs = {
    begin: () => Promise.resolve(waiting.shift() ?? null),
    read: (_, what) => {
      kept.push(what)
      return Promise.resolve(
        answers[what] ?? (what === 'read_signal' ? SIGNAL : { outcome: 'not_available' }),
      )
    },
    keepContext: (_, content) => {
      kept.push(
        `context ${JSON.stringify(content).includes('Press de banca') ? 'with' : 'without'} it`,
      )
      return Promise.resolve()
    },
    keepRequest: (_, request) => {
      kept.push([request.outcome, ...request.problems].join(' '))
      return Promise.resolve()
    },
    finish: (_, outcome, reason, written) => {
      ended.push({ outcome, reason, written })
      return Promise.resolve(
        outcome === 'cancelled' ? 'cancelled' : written?.changes.length ? 'proposal' : 'notice',
      )
    },
  }
  let verdict: () => ReturnType<TextGuard['review']> = () => Promise.resolve('allowed')
  const guard: TextGuard = {
    review: (texts) => {
      reviewed.push([...texts])
      return verdict()
    },
  }
  const guarding = (next: typeof verdict) => {
    verdict = next
  }
  return { runs, model, vendor: { model, guard }, kept, ended, reviewed, guarding }
}

describe('a run', () => {
  test('T-ITL-WRITER-01 a draft that passes becomes a proposal, and each step is kept before the next', async () => {
    const { runs, model, vendor, kept, ended, reviewed } = scene()
    model.willCall(DRAFT)
    const writeNext = createWriter(runs, vendor)
    expect(await writeNext()).toEqual({ left: 'proposal', byModel: true, reason: null })
    expect(kept).toEqual(['read_signal', 'context with it', 'final'])
    expect(model.turnsSeen[0]?.model).toBe('us.anthropic.claude-test')
    expect(ended).toEqual([
      {
        outcome: 'answered',
        reason: null,
        written: {
          language: 'es',
          message: DRAFT.input.message,
          for_person: DRAFT.input.for_person,
          figures: { q1: { kind: 'load', value: 75, unit: 'kg' } },
          changes: [{ kind: 'target_load', to: 75 }],
        },
      },
    ])
    expect(reviewed).toEqual([
      [
        'Tu cliente no mejora en Press de banca. Propongo 75 kg esta semana y volver a la carga de antes.',
        'Esta semana bajamos la carga en Press de banca para que recuperes.',
      ],
    ])
    expect(await writeNext()).toBeNull()
  })

  test('T-ITL-WRITER-02 what the guardrail blocks, or did not read, goes out by rule', async () => {
    for (const verdict of [
      () => Promise.resolve('blocked' as const),
      () => Promise.reject(new ModelError('unavailable')),
    ]) {
      const { runs, model, vendor, ended, guarding } = scene()
      model.willCall(DRAFT)
      guarding(verdict)
      expect(await createWriter(runs, vendor)()).toEqual({
        left: 'notice',
        byModel: false,
        reason: 'guardrail',
      })
      expect(ended[0]?.written?.message).toStartWith('{person} lleva {q1} semanas sin mejorar')
      expect(ended[0]?.written?.changes).toEqual([])
    }
  })

  test('T-ITL-WRITER-03 no model is asked when the database says so, or without a guardrail', async () => {
    const spent = scene({ model: null, withoutModel: 'day-ceiling' })
    expect(await createWriter(spent.runs, spent.vendor)()).toMatchObject({
      reason: 'day-ceiling',
      left: 'notice',
    })
    const unguarded = scene()
    expect(await createWriter(unguarded.runs, null)()).toMatchObject({ reason: 'no-model' })
    expect([spent, unguarded].flatMap(({ model }) => model.turnsSeen)).toEqual([])
  })

  test('T-ITL-WRITER-04 a movement somebody named never reaches a model', async () => {
    const { runs, model, vendor, kept } = scene({}, { read_signal: { ...SIGNAL, movement: null } })
    expect(await createWriter(runs, vendor)()).toMatchObject({
      reason: 'not-for-a-model',
      left: 'notice',
    })
    expect(model.turnsSeen).toEqual([])
    expect(kept).toEqual(['read_signal'])
  })

  test('T-ITL-WRITER-05 when the model does not answer, or not well, a rule does', async () => {
    const down = scene()
    down.model.failNext('unavailable')
    expect(await createWriter(down.runs, down.vendor)()).toMatchObject({
      reason: 'model-unavailable',
    })
    expect(down.kept.at(-1)).toBe('unavailable')
    const wrong = scene()
    for (let turn = 0; turn < 3; turn += 1) {
      wrong.model.willCall({
        ...DRAFT,
        input: { ...DRAFT.input, message: 'Es una tendinitis. {q1}' },
      })
    }
    expect(await createWriter(wrong.runs, wrong.vendor)()).toMatchObject({
      reason: 'answer-refused',
    })
    expect(wrong.kept.at(-1)).toContain('refused medical')
  })

  test('T-ITL-WRITER-06 where only a notice goes out, no change is offered', async () => {
    const { runs, model, vendor } = scene({ askedFor: 'notice' })
    model.failNext('unavailable')
    await createWriter(runs, vendor)()
    expect(JSON.stringify(model.turnsSeen[0]?.turns)).toContain('\\"changes_you_may_choose\\": []')
  })

  test('T-ITL-WRITER-07 a signal that is over, or not shared, ends with nothing told', async () => {
    const over = scene({}, { read_signal: { outcome: 'over' } })
    expect(await createWriter(over.runs, over.vendor)()).toEqual({
      left: 'cancelled',
      byModel: false,
      reason: 'signal-over',
    })
    const hidden = scene({}, { read_signal: { outcome: 'not_available' } })
    expect(await createWriter(hidden.runs, hidden.vendor)()).toMatchObject({
      reason: 'no-longer-allowed',
      left: 'cancelled',
    })
  })

  test('T-ITL-WRITER-08 the model reads through the run, and what it may not read is not available', async () => {
    const { runs, model, vendor, kept } = scene(
      {},
      { read_adherence: { outcome: 'found', weeks: SIGNAL.weeks } },
    )
    model.willCall(
      { name: 'read_adherence', input: { weeks: 4 } },
      { name: 'read_exercise_history', input: { weeks: 4 } },
    )
    model.willCall(DRAFT)
    expect(await createWriter(runs, vendor)()).toMatchObject({ left: 'proposal' })
    expect(kept).toEqual([
      'read_signal',
      'context with it',
      'calls',
      'read_adherence',
      'read_exercise_history',
      'final',
    ])
    const results = JSON.stringify(model.turnsSeen[1]?.turns.at(-1))
    expect(results).toContain('the last weeks together')
    expect(results).toContain('not available')
  })

  test('T-ITL-WRITER-11 what was turned down is not proposed again, and goes out as a notice', async () => {
    const turnedDown = (reason: string, days_ago: number) => ({
      ended: 'dismissed',
      reason,
      by_professional: true,
      days_ago,
      changes: [{ kind: 'target_load', from: 80, to: 75, entered: null, unit: 'kg' }],
      outcome: null,
    })
    const lately = scene(
      {},
      { read_signal: { ...SIGNAL, earlier_proposals: [turnedDown('not_now', 10)] } },
    )
    const notice = '{person} no mejora en {m1} y el plan queda como está. Vale la pena mirarlo.'
    lately.model.willCall({
      name: 'answer',
      input: { changes: [], message: notice, for_person: null },
    })
    expect(await createWriter(lately.runs, lately.vendor)()).toMatchObject({ left: 'notice' })
    const shown = JSON.stringify(lately.model.turnsSeen[0]?.turns)
    expect(shown).toContain('less load, turned down: not now')
    expect(shown).toContain('dismissed-lately')

    // By another week, only the kind somebody disagreed with is left out.
    const disagreed = scene(
      {},
      { read_signal: { ...SIGNAL, earlier_proposals: [turnedDown('disagree', 30)] } },
    )
    disagreed.model.willCall({
      name: 'answer',
      input: {
        changes: ['c1'],
        message: '{person} no mejora en {m1}. Propongo {q1} repeticiones desde esta semana.',
        for_person: 'Sumamos una repetición en {m1} para que vuelvas a avanzar.',
      },
    })
    expect(await createWriter(disagreed.runs, disagreed.vendor)()).toMatchObject({
      left: 'proposal',
    })
    expect(disagreed.ended[0]?.written?.changes).toEqual([{ kind: 'target_reps', to: 9 }])
  })

  test('T-ITL-WRITER-09 a run that is no longer ours, or a service that stops, writes nothing', async () => {
    const lost = scene()
    lost.model.willCall(DRAFT)
    lost.runs.keepRequest = () => Promise.reject(new LetGo())
    expect(await createWriter(lost.runs, lost.vendor)()).toEqual({ left: 'let-go' })
    const stopping = new AbortController()
    const stopped = scene()
    stopped.model.willCall(DRAFT)
    stopped.guarding(() => {
      stopping.abort()
      return Promise.reject(new ModelError('unavailable'))
    })
    expect(await createWriter(stopped.runs, stopped.vendor, stopping.signal)()).toEqual({
      left: 'let-go',
    })
    expect([...lost.ended, ...stopped.ended]).toEqual([])
  })

  test('T-ITL-WRITER-10 an answer of the database it does not know is a failure, not a notice', async () => {
    const { runs, vendor, ended } = scene({}, { read_signal: { outcome: 'found' } })
    expect(createWriter(runs, vendor)()).rejects.toThrow()
    expect(ended).toEqual([])
  })
})
