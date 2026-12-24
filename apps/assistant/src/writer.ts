/**
 * One run, from its signal to what is left for its recipient (ADR-057, decisions 5 and 9).
 *
 * The database says what may be written, for whom and with which model. Here the context is
 * read, a draft is asked for and checked, and Bedrock's guardrail reads it last. Anything
 * that does not get through ends in the notice a rule writes, never in silence.
 *
 * A run that is no longer ours, or a service that is stopping, is left as it is: its lease
 * ends and another copy takes it.
 */

import type { ConversingModel, TextGuard } from '@allfitone/ai-provider'
import {
  CONTRACT,
  ContextSchema,
  documentOf,
  draftFor,
  materialFrom,
  noticeByRule,
  render,
  rowsOf,
  type Context,
  type Drafted,
  type Figures,
  type Material,
  type Reader,
} from '@allfitone/coaching-proposals'

import { LetGo, type Left, type Reason, type Run, type Runs, type Written } from './runs.js'

/** The models the service can reach. Without a guard nothing a model writes may go out. */
export interface Vendor {
  readonly model: ConversingModel
  readonly guard: TextGuard
}

export type Outcome =
  | { readonly left: Left; readonly byModel: boolean; readonly reason: Reason | null }
  | { readonly left: 'let-go' }

const BEDROCK = 'bedrock/'

/** Takes up the next run and ends it; null when there is none. */
export function createWriter(runs: Runs, vendor: Vendor | null, signal?: AbortSignal) {
  return async (): Promise<Outcome | null> => {
    const run = await runs.begin(CONTRACT)
    if (!run) return null
    try {
      return await write(run)
    } catch (cause) {
      if (cause instanceof LetGo) return { left: 'let-go' }
      throw cause
    }
  }

  async function write(run: Run): Promise<Outcome> {
    const started = performance.now()
    const read = (await runs.read(run, 'read_signal')) as { outcome?: string } | null
    if (read?.outcome === 'over') return end(run, 'cancelled', 'signal-over', null)
    if (read?.outcome !== 'found') return end(run, 'cancelled', 'no-longer-allowed', null)
    const context = ContextSchema.parse(read)

    const material = materialFor(run, context)
    if (!material) return byRule(run, context, 'not-for-a-model')
    await runs.keepContext(run, documentOf(material), Math.round(performance.now() - started))
    if (run.withoutModel) return byRule(run, context, run.withoutModel)
    if (!vendor || !run.model?.startsWith(BEDROCK)) return byRule(run, context, 'no-model')

    const drafted = await draftFor(vendor.model, readerFor(run, context), material, {
      model: run.model.slice(BEDROCK.length),
      signal,
      onRequest: (request) => runs.keepRequest(run, request),
    })
    if (signal?.aborted) throw new LetGo()
    if (drafted.kind === 'fallback') return byRule(run, context, drafted.reason)

    const written = writtenFrom(drafted, material)
    if (!(await passes(written, material))) return byRule(run, context, 'guardrail')
    return end(run, 'answered', null, written)
  }

  /** It reads the words as a person would, with their figures and with nobody's name. */
  async function passes(written: Written, material: Material): Promise<boolean> {
    if (!vendor) return false
    const shown = {
      figures: written.figures as Figures,
      language: material.language,
      movement: material.movement,
      person: material.language === 'es' ? 'Tu cliente' : 'Your client',
    }
    const texts = [written.message, written.for_person].flatMap((text) =>
      text === null ? [] : [render(text, shown)],
    )
    try {
      return (await vendor.guard.review(texts, signal ? { signal } : {})) === 'allowed'
    } catch {
      // Nobody read it: it does not go out.
      if (signal?.aborted) throw new LetGo()
      return false
    }
  }

  function readerFor(run: Run, context: Context): Reader {
    return {
      async read(name, input) {
        // Nobody decides a proposal yet, so there is no decision to tell.
        if (name === 'read_past_proposals') return []
        if (name === 'read_exercise_history' && context.signal.about !== 'movement') return null
        return rowsOf(name, await runs.read(run, name, input), context)
      },
    }
  }

  function byRule(run: Run, context: Context, reason: Reason): Promise<Outcome> {
    return end(run, 'fallback', reason, { ...noticeByRule(context), for_person: null, changes: [] })
  }

  async function end(
    run: Run,
    outcome: 'answered' | 'fallback' | 'cancelled',
    reason: Reason | null,
    written: Written | null,
  ): Promise<Outcome> {
    const left = await runs.finish(run, outcome, reason, written)
    return { left, byModel: outcome === 'answered', reason }
  }
}

/** Where only a notice may go out, no change is offered. */
function materialFor(run: Run, context: Context): Material | null {
  const material = materialFrom(context)
  return material && run.askedFor === 'notice' ? { ...material, situation: null } : material
}

/** It travels with the figures its words cite and no others. */
function writtenFrom(
  { draft, figures }: Extract<Drafted, { kind: 'draft' }>,
  material: Material,
): Written {
  const words = `${draft.message} ${draft.forPerson ?? ''}`
  return {
    language: material.language,
    message: draft.message,
    for_person: draft.forPerson,
    figures: Object.fromEntries(
      Object.entries(figures).filter(([id]) => words.includes(`{${id}}`)),
    ),
    changes: draft.changes,
  }
}
