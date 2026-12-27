/**
 * The rules of the screen where a coach reads what the assistant left about one
 * client (`HU-STUDIO-089`, `090`, `091`, `093`, `094`), kept apart from the
 * drawing so they can be asserted without a browser.
 *
 * **A text never carries a number of its own.** The model cites figures by
 * reference (`{q1}`) and whoever shows the text paints them, so a figure cannot
 * be invented. `paintAssistantText` is that painter, and it is a deliberate copy
 * of `render` in `packages/coaching-proposals`: that package also holds the
 * model's prompts and port, which a browser bundle must not carry, and the two
 * will diverge when Studio converts units for its reader.
 *
 * **Nothing here says more about her than the operation does.** A proposal that
 * was cancelled because she stopped authorizing AI, or because she hid a
 * session, is told without the detail: the stories keep both out of a coach's
 * sight, so the sentence does too.
 */

import { clientCardPath } from './client-card'
import type {
  AssistantChangeOutcome,
  AssistantClientState,
  AssistantDismissalReason,
  AssistantFigure,
  AssistantNotice,
  AssistantProposal,
  AssistantSignalKind,
} from './studio-api'

export function clientAssistantPath(organizationId: string, personId: string): string {
  return `${clientCardPath(organizationId, personId)}/assistant`
}

type Language = AssistantProposal['language']

const LOCALE: Readonly<Record<Language, string>> = { es: 'es-CO', en: 'en-US' }

function paintFigure(figure: AssistantFigure, language: Language): string {
  if (figure.kind === 'date') return calendarDay(figure.value, language)
  const written = new Intl.NumberFormat(LOCALE[language], { maximumFractionDigits: 2 }).format(
    figure.value,
  )
  return 'unit' in figure ? `${written} ${figure.unit}` : written
}

/** The text as a person reads it. A reference nobody knows is left as it is. */
export function paintAssistantText(
  text: string,
  shown: {
    readonly figures: Readonly<Record<string, AssistantFigure>> | null
    readonly language: Language
    readonly movement: string | null
    readonly person: string
  },
): string {
  return text.replace(/\{([a-z0-9]+)\}/g, (whole, id: string) => {
    if (id === 'm1') return shown.movement ?? whole
    if (id === 'person') return shown.person
    const figure = shown.figures?.[id]
    return figure ? paintFigure(figure, shown.language) : whole
  })
}

/** A calendar day with its month in words, built from its parts so no zone moves it. */
export function calendarDay(value: string, language: Language = 'es'): string {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return value
  return new Intl.DateTimeFormat(LOCALE[language], { day: 'numeric', month: 'long' }).format(
    new Date(year, month - 1, day),
  )
}

/** The day of an instant, where the reader is. */
export function instantDay(value: string): string {
  const instant = new Date(value)
  if (Number.isNaN(instant.getTime())) return value
  return new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long' }).format(instant)
}

const SIGNAL: Readonly<Record<AssistantSignalKind, { label: string; muted: string }>> = {
  'missed-sessions': { label: 'Sesiones perdidas', muted: 'sus sesiones perdidas' },
  'stalled-progress': { label: 'Estancamiento', muted: 'sus estancamientos' },
  'performance-drop': { label: 'Caída de rendimiento', muted: 'sus caídas de rendimiento' },
  progress: { label: 'Progreso', muted: 'su progreso' },
  'nutrition-gap': { label: 'Nutrición', muted: 'su nutrición' },
  'plan-ending': { label: 'Plan por terminar', muted: 'el final de su plan' },
}

export function signalLabel(kind: AssistantSignalKind): string {
  return SIGNAL[kind].label
}

/** What stops being told, as it reads after «Ya no te aviso de». */
export function signalMuted(kind: AssistantSignalKind): string {
  return SIGNAL[kind].muted
}

/** A notice that asks him to act is drawn as an alert; one that only tells is not. */
export function noticeMarkState(kind: AssistantSignalKind): 'alert' | undefined {
  return kind === 'missed-sessions' || kind === 'performance-drop' ? 'alert' : undefined
}

type Change = AssistantProposal['changes'][number]

const CHANGE_LABEL: Readonly<Record<Change['kind'], string>> = {
  target_load: 'Carga',
  target_sets: 'Series',
  target_reps: 'Repeticiones',
}

export function changeLabel(kind: Change['kind']): string {
  return CHANGE_LABEL[kind]
}

function amount(value: number): string {
  return new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 }).format(value)
}

/** One side of a change, with the plan's unit when it is a load. */
export function changeValue(value: number, unit: Change['unit']): string {
  return unit === null ? amount(value) : `${amount(value)} ${unit}`
}

const POUNDS_PER_KILOGRAM = 2.2046226218

/**
 * A session's best load in the unit the plan is written in.
 *
 * The operation answers evidence in kilograms and changes in the plan's unit;
 * set side by side they must read in one, or 80 beside 176 looks like a jump.
 */
export function evidenceLoad(kilograms: number, unit: 'kg' | 'lb'): string {
  const value = unit === 'lb' ? kilograms * POUNDS_PER_KILOGRAM : kilograms
  return `${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 }).format(value)} ${unit}`
}

/** The unit the plan writes its loads in, or kilograms when no load changes. */
export function planUnit(changes: readonly Change[]): 'kg' | 'lb' {
  return changes.find((change) => change.kind === 'target_load')?.unit ?? 'kg'
}

/** One session of the evidence: its day, its sets and the best of them. */
export function sessionLine(
  session: AssistantProposal['sessions'][number],
  unit: 'kg' | 'lb',
): string {
  const parts = [session.sets === 1 ? '1 serie' : `${String(session.sets)} series`]
  if (session.best_load_kg !== null && session.best_reps !== null) {
    parts.push(`mejor ${evidenceLoad(session.best_load_kg, unit)} × ${String(session.best_reps)}`)
  } else if (session.best_reps !== null) {
    parts.push(`mejor ${String(session.best_reps)} repeticiones`)
  }
  return parts.join(' · ')
}

export function waitingProposals(list: readonly AssistantProposal[]): readonly AssistantProposal[] {
  return list.filter((proposal) => proposal.status === 'pending')
}

/** What was decided or ended by itself, in the order the operation answers: newest first. */
export function settledProposals(list: readonly AssistantProposal[]): readonly AssistantProposal[] {
  return list.filter((proposal) => proposal.status !== 'pending')
}

export function unseenNotices(list: readonly AssistantNotice[]): readonly AssistantNotice[] {
  return list.filter((notice) => notice.seen_at === null)
}

export function seenNotices(list: readonly AssistantNotice[]): readonly AssistantNotice[] {
  return list.filter((notice) => notice.seen_at !== null)
}

export const DISMISSAL_REASONS: readonly { value: AssistantDismissalReason; label: string }[] = [
  { value: 'not_now', label: 'Ahora no' },
  { value: 'disagree', label: 'No estoy de acuerdo' },
  { value: 'already_handled', label: 'Ya lo resolví' },
  { value: 'wrong_data', label: 'Los datos están mal' },
  { value: 'other', label: 'Otro motivo' },
]

const STATUS: Readonly<Record<AssistantProposal['status'], string>> = {
  pending: 'Espera tu decisión',
  confirmed: 'Confirmada',
  dismissed: 'Descartada',
  expired: 'Vencida',
  superseded: 'Dejó de aplicar',
  cancelled: 'Cancelada',
}

export function proposalStatusLabel(status: AssistantProposal['status']): string {
  return STATUS[status]
}

/**
 * How a proposal ended, in one sentence. The day is left out when it would say
 * when she made a choice that is hers alone.
 */
export function settledSentence(proposal: AssistantProposal): string {
  const day = proposal.settled_at ? ` el ${instantDay(proposal.settled_at)}` : ''
  if (proposal.status === 'confirmed') {
    return proposal.change === 'observation'
      ? `Le enviaste la observación${day}.`
      : `La confirmaste${day}.`
  }
  if (proposal.status === 'dismissed') {
    const reason = DISMISSAL_REASONS.find((option) => option.value === proposal.reason)
    return `La descartaste${day}${reason ? `: ${reason.label.toLocaleLowerCase('es-CO')}` : ''}.`
  }
  if (proposal.status === 'expired') return 'Venció a los 14 días sin decisión.'
  if (proposal.status === 'superseded') {
    return proposal.reason === 'plan_changed'
      ? `Dejó de aplicar${day}: el plan cambió después de que se escribió.`
      : `Dejó de aplicar${day}: lo que la motivó ya no pasa.`
  }
  if (proposal.reason === 'relationship_ended') {
    return `Se canceló${day}: su vínculo con la organización terminó.`
  }
  if (proposal.reason === 'assignment_ended') {
    return `Se canceló${day}: dejaste de ser quien la atiende.`
  }
  if (proposal.reason === 'session_annulled' || proposal.reason === 'session_hidden') {
    return 'Se canceló: las sesiones en que se apoyaba cambiaron.'
  }
  return 'Se canceló: Spot ya no puede proponer esto.'
}

const OUTCOME: Readonly<Record<AssistantChangeOutcome['result'], string>> = {
  improved: 'Mejoró',
  flat: 'Siguió igual',
  declined: 'Bajó',
  unknown: 'Sin medición',
}

export function outcomeLabel(result: AssistantChangeOutcome['result']): string {
  return OUTCOME[result]
}

/** What the result rests on: her best set before and after, in the plan's unit. */
export function outcomeSentence(outcome: AssistantChangeOutcome, unit: 'kg' | 'lb'): string {
  if (outcome.before === null || outcome.after === null) {
    return outcome.result === 'unknown'
      ? 'No volvió a entrenar este ejercicio en las tres semanas siguientes.'
      : 'Medido a las tres semanas.'
  }
  const set = (side: NonNullable<AssistantChangeOutcome['before']>) =>
    `${evidenceLoad(side.load_kg, unit)} × ${String(side.reps)}`
  return `Su mejor serie pasó de ${set(outcome.before)} a ${set(outcome.after)} en tres semanas.`
}

/** The day a confirmed change is measured: three weeks after it entered her plan. */
export function measuredOn(settledAt: string): string {
  const instant = new Date(settledAt)
  if (Number.isNaN(instant.getTime())) return ''
  instant.setDate(instant.getDate() + 21)
  return new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long' }).format(instant)
}

export interface AssistantStateNote {
  readonly title: string
  readonly description: string
  /** Where he can change it himself, when the reason is his own choice. */
  readonly account: boolean
}

/** Why nothing of the assistant reaches him about her, or null when it watches. */
export function clientStateNote(state: AssistantClientState): AssistantStateNote | null {
  switch (state) {
    case 'active':
      return null
    case 'no_consent':
      return {
        title: 'No tiene autorizado a Spot',
        description:
          'Spot no mira sus datos, así que no te avisa ni te propone nada de ella. Es una decisión suya y la toma en su aplicación.',
        account: false,
      }
    case 'not_in_plan':
      return {
        title: 'Su plan no incluye a Spot',
        description: 'Spot no te avisa ni te propone nada de ella mientras su plan no lo traiga.',
        account: false,
      }
    case 'used_up':
      return {
        title: 'Ya usó lo que su plan trae este mes',
        description:
          'Spot vuelve a mirar su entrenamiento el mes que viene. Lo que ya te dejó sigue acá.',
        account: false,
      }
    case 'off_for_you':
      return {
        title: 'Tienes a Spot apagado',
        description:
          'No te avisa ni te propone nada de tus clientes en esta organización. Lo enciendes en «Mi cuenta».',
        account: true,
      }
    case 'off_for_organization':
      return {
        title: 'La organización tiene a Spot apagado',
        description:
          'Quien la administra lo apagó para todo el equipo. Mientras siga así, Spot no te avisa ni te propone nada.',
        account: false,
      }
    case 'told_to_substitute':
      return {
        title: 'Spot le está avisando a quien te cubre',
        description:
          'Mientras dure la suplencia, lo nuevo de ella le llega a esa persona. Lo que ya te dejó sigue acá.',
        account: false,
      }
    case 'not_available':
      return {
        title: 'Spot no está encendido en esta organización',
        description: 'No te avisa ni te propone nada de ella.',
        account: false,
      }
  }
}

export type AdjustProblem = 'empty' | 'not-a-number' | 'not-whole' | 'out-of-range'

/** What a value written for one change cannot be sent as, before anybody presses anything. */
export function adjustProblem(kind: Change['kind'], written: string): AdjustProblem | null {
  const trimmed = written.trim()
  if (trimmed.length === 0) return 'empty'
  const value = Number(trimmed.replace(',', '.'))
  if (!Number.isFinite(value)) return 'not-a-number'
  if (kind !== 'target_load' && !Number.isInteger(value)) return 'not-whole'
  return value > 0 ? null : 'out-of-range'
}

export const ADJUST_PROBLEM: Readonly<Record<AdjustProblem, string>> = {
  empty: 'Escribe un valor.',
  'not-a-number': 'Escribe un número.',
  'not-whole': 'Escribe un número entero.',
  'out-of-range': 'Tiene que ser mayor que cero.',
}

/**
 * The values to confirm with, or null when a field cannot be sent. A change left
 * as proposed is not named: the operation then enters it as it was written.
 */
export function adjustedChanges(
  changes: readonly Change[],
  written: Readonly<Partial<Record<Change['kind'], string>>>,
): readonly { kind: Change['kind']; value: number }[] | null {
  const adjusted: { kind: Change['kind']; value: number }[] = []
  for (const change of changes) {
    const text = written[change.kind] ?? ''
    if (adjustProblem(change.kind, text)) return null
    const value = Number(text.trim().replace(',', '.'))
    if (value !== change.to) adjusted.push({ kind: change.kind, value })
  }
  return adjusted
}

/** What a refused decision means, in the coach's words. */
export function decisionFailure(status: number, code: string | undefined): string {
  if (status === 409 && code === 'service-paused') {
    return 'El servicio con ella está en pausa. Mientras siga así no se puede cambiar su plan.'
  }
  if (status === 409) {
    return 'Esta propuesta ya no se puede decidir: el plan cambió, alguien ya la decidió o venció. Abajo queda cómo terminó.'
  }
  if (status === 403) {
    return 'Ya no tienes permiso para cambiar su plan. Lo que te autorizó está en su ficha.'
  }
  if (status === 404) return 'Esta propuesta ya no está a tu alcance.'
  if (status === 422)
    return 'El valor no cumple las reglas del plan. Revísalo y vuelve a confirmar.'
  return 'La conexión falló de forma temporal. No se cambió nada; puedes intentarlo otra vez.'
}
