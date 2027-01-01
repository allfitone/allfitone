/**
 * From what the service read to what the model is shown (ADR-057, decision 7).
 *
 * A closed list of fields: there is no place for a name, an email or a sentence somebody
 * typed, so none can travel. The one text from outside is a movement's name, shown as data
 * and cited as `{m1}`. The changes the guide admits are offered by handle, already worked
 * out, so the model chooses among them and cannot write another.
 */

import { allowedChanges, silenceOf, type Change, type Silence, type Situation } from './changes.js'
import { count, load, Ledger, shown, type Figure, type FigureId, type Language } from './figures.js'
import type { BodyArea } from './guide.js'

export const SIGNALS = [
  'missed-sessions',
  'stalled-progress',
  'performance-drop',
  'progress',
  'nutrition-gap',
  'plan-ending',
] as const
export type Signal = (typeof SIGNALS)[number]

/** What one read gives back: rows of figures under a closed label. */
export interface Row {
  readonly about: string
  readonly figures: Readonly<Record<string, Figure | null>>
}

export interface Discomfort {
  readonly type: 'pain' | 'limitation' | 'recovery'
  readonly area: BodyArea | null
}

export interface Material {
  readonly signal: Signal
  /** Who reads it, and so who decides. */
  readonly recipient: 'professional' | 'self'
  readonly language: Language
  /** Whether a professional attends her: who trains alone is never sent to one. */
  readonly accompanied: boolean
  /** Null when the signal is not about one movement. */
  readonly movement: string | null
  /** Set only when the signal is one a change may answer and the step is known. */
  readonly situation: Situation | null
  readonly evidence: readonly Row[]
  readonly recent: readonly Row[]
  /** What she declared, as the codes of her profile; null when it is not shared. */
  readonly profile: Readonly<Record<string, string | number | readonly string[]>> | null
  readonly discomforts: readonly Discomfort[] | null
  /** What this same reader was proposed about the same matter, newest first. */
  readonly earlierProposals: readonly Row[]
  readonly alreadyTold: readonly Row[]
}

/** A change the model may choose, and the reference that shows its new value. */
export interface Offered extends Change {
  readonly figure: FigureId
}

export interface Prepared {
  readonly material: Material
  readonly ledger: Ledger
  readonly offered: ReadonlyMap<string, Offered>
  readonly silence: Silence | null
  /** The figures of what was decided before. Between whoever decides and the assistant. */
  readonly decided: readonly FigureId[]
  /** What travels, as JSON. */
  readonly document: string
}

/** Whether the person needs a text of her own beside the professional's. */
export function wantsForPerson(
  { recipient, signal }: Pick<Material, 'recipient' | 'signal'>,
  withChange: boolean,
): boolean {
  return recipient === 'professional' && (withChange || signal === 'missed-sessions')
}

function forPersonRule(material: Material): string {
  if (wantsForPerson(material, false)) return 'write it'
  return wantsForPerson(material, true)
    ? 'write it if you choose a change; if not, null'
    : 'not wanted: write only message'
}

export function shownRows(rows: readonly Row[], ledger: Ledger): unknown[] {
  return rows.map(({ about, figures }) => {
    const row: Record<string, string | null> = { about }
    const ids: FigureId[] = []
    let day: FigureId | undefined
    for (const [name, figure] of Object.entries(figures)) {
      if (figure === null) {
        row[name] = null
        continue
      }
      const id = ledger.add(figure)
      row[name] = shown(id, figure)
      if (figure.kind === 'date') day ??= id
      else ids.push(id)
    }
    if (day) ledger.bind(day, ids)
    return row
  })
}

/** What the model would be shown first: what a run keeps of its context. */
export const documentOf = (material: Material): Readonly<Record<string, unknown>> =>
  JSON.parse(prepare(material).document) as Record<string, unknown>

export function prepare(material: Material): Prepared {
  const ledger = new Ledger()
  const { situation } = material
  const step = situation?.step
  const unit = step?.load?.unit
  const asFigure = (change: Change): Figure =>
    change.kind === 'target_load' && (unit === 'kg' || unit === 'lb')
      ? load(change.to, unit)
      : count(change.to, change.kind === 'target_sets' ? 'sets' : 'reps')

  const offered = new Map<string, Offered>()
  const choices = (situation ? allowedChanges(situation) : []).map((change, at) => {
    const id = `c${String(at + 1)}`
    const figure = asFigure(change)
    const reference = ledger.add(figure)
    offered.set(id, { ...change, figure: reference })
    return {
      id,
      kind: change.kind,
      to: shown(reference, figure),
      last_time: situation?.tried[change.kind] ?? null,
    }
  })
  const silence = situation ? silenceOf(situation) : null

  const planStep = step
    ? shownRows(
        [
          {
            about: 'what the plan asks now',
            figures: {
              sets: step.sets === null ? null : count(step.sets, 'sets'),
              reps: step.reps === null ? null : count(step.reps, 'reps'),
              load: step.load && asFigure({ kind: 'target_load', to: step.load.value }),
            },
          },
        ],
        ledger,
      )[0]
    : null
  const evidence = shownRows(material.evidence, ledger)
  const recent = shownRows(material.recent, ledger)
  const before = new Set(Object.keys(ledger.figures))
  const earlier = shownRows(material.earlierProposals, ledger)
  const decided = (Object.keys(ledger.figures) as FigureId[]).filter((id) => !before.has(id))

  const document = {
    signal: material.signal,
    reader: material.recipient === 'self' ? 'the person who trains' : 'their professional',
    write_in: material.language === 'es' ? 'Spanish' : 'English',
    has_a_professional: material.accompanied,
    for_person: forPersonRule(material),
    movement: material.movement === null ? null : { reference: '{m1}', name: material.movement },
    plan_step: planStep,
    changes_you_may_choose: choices,
    why_no_change: silence,
    evidence,
    recent_weeks: recent,
    profile: material.profile,
    discomforts: material.discomforts,
    earlier_proposals: earlier,
    already_told: shownRows(material.alreadyTold, ledger),
  }
  return {
    material,
    ledger,
    offered,
    silence,
    decided,
    document: JSON.stringify(document, null, 1),
  }
}
