/**
 * From what the service read to what the model is shown (ADR-057, decision 7).
 *
 * A closed list of fields: there is no place for a name, an email or a sentence somebody
 * typed, so none can travel. The one text from outside is a movement's name, shown as data
 * and cited as `{m1}`. The changes the guide admits are offered by handle, already worked
 * out, so the model chooses among them and cannot write another.
 */

import { allowedChanges, silenceOf, type Change, type Silence, type Situation } from './changes.js'
import { count, load, Ledger, type Figure, type FigureId, type Language } from './figures.js'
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
  /** Null when the signal is not about one movement. */
  readonly movement: string | null
  /** Set only when the signal is one a change may answer and the step is known. */
  readonly situation: Situation | null
  readonly evidence: readonly Row[]
  readonly recent: readonly Row[]
  /** What she declared, as the codes of her profile; null when it is not shared. */
  readonly profile: Readonly<Record<string, string | number | readonly string[]>> | null
  readonly discomforts: readonly Discomfort[] | null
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
  /** What travels, as JSON. */
  readonly document: string
}

export function shownRows(rows: readonly Row[], ledger: Ledger): unknown[] {
  return rows.map(({ about, figures }) => ({
    about,
    ...Object.fromEntries(
      Object.entries(figures).map(([name, figure]) => [name, figure && ledger.show(figure)]),
    ),
  }))
}

export function prepare(material: Material): Prepared {
  const ledger = new Ledger()
  const { situation } = material
  const step = situation?.step
  const unit = step?.load?.unit
  const asFigure = (change: Change): Figure =>
    change.kind === 'target_load' && (unit === 'kg' || unit === 'lb')
      ? load(change.to, unit)
      : count(change.to)

  const offered = new Map<string, Offered>()
  const choices = (situation ? allowedChanges(situation) : []).map((change, at) => {
    const id = `c${String(at + 1)}`
    const figure = asFigure(change)
    const reference = ledger.add(figure)
    offered.set(id, { ...change, figure: reference })
    return {
      id,
      kind: change.kind,
      to: `{${reference}} = ${String(change.to)} ${unitOf(figure)}`.trim(),
    }
  })
  const silence = situation ? silenceOf(situation) : null

  const document = {
    signal: material.signal,
    reader: material.recipient === 'self' ? 'the person who trains' : 'their professional',
    write_in: material.language === 'es' ? 'Spanish' : 'English',
    movement: material.movement === null ? null : { reference: '{m1}', name: material.movement },
    plan_step: step
      ? shownRows(
          [
            {
              about: 'what the plan asks now',
              figures: {
                sets: step.sets === null ? null : count(step.sets),
                reps: step.reps === null ? null : count(step.reps),
                load: step.load && asFigure({ kind: 'target_load', to: step.load.value }),
              },
            },
          ],
          ledger,
        )[0]
      : null,
    changes_you_may_choose: choices,
    why_no_change: silence,
    evidence: shownRows(material.evidence, ledger),
    recent_weeks: shownRows(material.recent, ledger),
    profile: material.profile,
    discomforts: material.discomforts,
    already_told: shownRows(material.alreadyTold, ledger),
  }
  return { material, ledger, offered, silence, document: JSON.stringify(document, null, 1) }
}

const unitOf = (figure: Figure): string => (figure.kind === 'load' ? figure.unit : '')
