/**
 * `HU-BO-040` — presentation rules for the five figures Spot is measured with.
 *
 * Every share, every median and what is withheld are the database's: this file says them in
 * words and never works them out again. A share with nothing to divide by and a line that is
 * withheld are both a dash, never a zero, and each says in its note which of the two it is.
 * Only the first figure has a goal, so only that one is ever called good or short.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import { dutyLabel } from './platform-access'
import { figure, ruleLabel, share } from './signal-census'

export type AssistantFigures = AllfitV1Schemas['AssistantFigures']
export type AssistantFiguresLine = AllfitV1Schemas['AssistantFiguresLine']
export type AssistantFiguresRecipient = AllfitV1Schemas['AssistantFiguresRecipient']

const RECIPIENTS: Record<AssistantFiguresRecipient['recipient'], string> = {
  self: 'Personas que entrenan solas',
  professional: 'Profesionales',
}

const decimal = (value: number): string =>
  new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 }).format(value)

/** Hours while they say more than days do: a decision usually takes less than two days. */
export function duration(hours: number | null): string {
  if (hours === null) return '—'
  if (hours < 1) return 'Menos de 1\u00a0h'
  if (hours < 48) return `${decimal(hours)}\u00a0h`
  return `${decimal(hours / 24)}\u00a0días`
}

/** What the figures mean, before any of them. */
export function figuresHeadline(figures: AssistantFigures): {
  variant: 'info' | 'success' | 'warning'
  title: string
  detail: string
} {
  const { total, confirmed_share_goal: goal } = figures
  if (total.availability === 'below_threshold') {
    return {
      variant: 'info',
      title: 'Hay muy pocas personas para publicar cifras',
      detail: `Una cifra se publica cuando hay al menos ${figures.minimum_aggregate} personas detrás de ella. Con menos, no se muestra.`,
    }
  }
  if (total.confirmed_share === null) {
    return {
      variant: 'info',
      title: 'Todavía nadie ha decidido una propuesta',
      detail: `Las cifras cuentan lo que Spot le dijo a alguien en los últimos ${figures.window_days} días y lo que esa persona hizo con ello. Lo que escribe en sombra no cuenta.`,
    }
  }
  if (total.confirmed_share >= goal) {
    return {
      variant: 'success',
      title: `Se confirma el ${share(total.confirmed_share)} de lo que se decide`,
      detail: `La meta para abrir Spot a todos es el ${share(goal)}. Es la única de las cinco cifras con meta.`,
    }
  }
  return {
    variant: 'warning',
    title: `Se confirma el ${share(total.confirmed_share)} de lo que se decide`,
    detail: `Está por debajo de la meta para abrir Spot a todos, que es el ${share(goal)}. Es la única de las cinco cifras con meta.`,
  }
}

export interface FigureTile {
  name: 'confirmed' | 'unadjusted' | 'time' | 'improved' | 'useful'
  label: string
  value: string
  note: string
}

/** The five figures of one line, each with what it is made of. */
export function fiveFigures(line: AssistantFiguresLine, figures: AssistantFigures): FigureTile[] {
  const goal = `Meta: ${share(figures.confirmed_share_goal)}.`
  const expired =
    line.expired === 1
      ? ' Otra venció sin decisión.'
      : line.expired
        ? ` Otras ${figure(line.expired)} vencieron sin decisión.`
        : ''
  const tiles: FigureTile[] = [
    {
      name: 'confirmed',
      label: 'Confirmadas sobre decididas',
      value: share(line.confirmed_share),
      note: line.decided
        ? `${figure(line.confirmed)} de ${figure(line.decided)} decididas. ${goal}${expired}`
        : `De las propuestas que alguien confirma o descarta. ${goal}${expired}`,
    },
    {
      name: 'unadjusted',
      label: 'Confirmadas sin ajustar',
      value: share(line.unadjusted_share),
      note: line.confirmed_with_values
        ? `${figure(line.confirmed_unadjusted)} de ${figure(line.confirmed_with_values)} confirmadas que cambiaban valores.`
        : 'De las confirmadas que cambiaban valores.',
    },
    {
      name: 'time',
      label: 'Tiempo hasta la decisión',
      value: duration(line.hours_to_decision),
      note: 'La mediana entre que aparece una propuesta y alguien la confirma o la descarta.',
    },
    {
      name: 'improved',
      label: 'Confirmadas que mejoraron',
      value: share(line.improved_share),
      note: line.measured
        ? `${figure(line.improved)} de ${figure(line.measured)} con resultado a las tres semanas.`
        : 'El resultado se mide tres semanas después de confirmar.',
    },
    {
      name: 'useful',
      label: 'Notas que sirven',
      value: share(line.useful_share),
      note: line.notes_reacted
        ? `${figure(line.notes_useful)} de ${figure(line.notes_reacted)} notas con reacción.`
        : 'De las notas a las que la persona reaccionó.',
    },
  ]
  if (line.availability === 'available') return tiles
  const withheld = `No se publica: hay menos de ${figures.minimum_aggregate} personas detrás.`
  return tiles.map((tile) => ({ ...tile, note: withheld }))
}

export interface FiguresRow {
  key: string
  level: 'side' | 'signal'
  label: string
  line: AssistantFiguresLine
}

/** Each side, and under it its kinds of signal, in the order they arrive. */
export function figuresRows(figures: AssistantFigures): FiguresRow[] {
  return figures.recipients.flatMap((side) => [
    { key: side.recipient, level: 'side' as const, label: RECIPIENTS[side.recipient], line: side },
    ...side.signals.map((signal) => ({
      key: `${side.recipient}/${signal.signal_kind}`,
      level: 'signal' as const,
      label: ruleLabel(signal.signal_kind),
      line: signal,
    })),
  ])
}

export function figuresMessage(code: string): string {
  const messages: Record<string, string> = {
    forbidden: `Ver las cifras pide el deber «${dutyLabel('view_platform_metrics')}». Los deberes llegan con el rol de administrador: si se negó, tu rol ya no está vigente y otro administrador debe otorgártelo de nuevo.`,
    'network-unavailable': 'No hay conexión con el API.',
    'upstream-unavailable': 'El servicio no respondió. Reintenta en un momento.',
  }
  return messages[code] ?? 'No se pudieron leer las cifras.'
}
