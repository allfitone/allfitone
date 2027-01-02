/**
 * `HU-BO-039` — presentation rules for what Spot did and wrote in shadow.
 *
 * The verdict and every share are the database's: this file says them in words and never
 * works them out again. A share with nothing to divide by is a dash and not a zero, and no
 * stored value reaches the screen as it is kept: each reason, kind and change has its name.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import { dutyLabel } from './platform-access'
import { figure, share } from './signal-census'

export type AssistantRuns = AllfitV1Schemas['AssistantRuns']
export type AssistantRunsReason = AllfitV1Schemas['AssistantRunsReason']
export type AssistantShadowText = AllfitV1Schemas['AssistantShadowText']
export type AssistantShadowChange = AllfitV1Schemas['AssistantShadowChange']

const REASONS: Record<AssistantRunsReason['reason'], string> = {
  'model-unavailable': 'El modelo no respondió',
  'model-rejected': 'El modelo rechazó la solicitud',
  'answer-refused': 'La revisión rechazó sus borradores',
  'out-of-turns': 'Se acabaron los turnos',
  'out-of-time': 'Se acabó el tiempo',
  'out-of-tokens': 'Se pasó del tamaño permitido',
  guardrail: 'El filtro de Amazon bloqueó el texto',
  'no-model': 'No hay modelo configurado',
  'day-ceiling': 'Se alcanzó el tope de gasto del día',
  attempts: 'Se agotaron los intentos',
  'not-for-a-model': 'Ejercicio propio o sin cifras',
  'signal-over': 'La señal ya había terminado',
  'no-longer-allowed': 'El dato ya no se comparte',
  'consent-withdrawn': 'La persona retiró su autorización',
}

const CHANGES: Record<AssistantShadowChange['kind'], string> = {
  target_load: 'Carga',
  target_reps: 'Repeticiones',
  target_sets: 'Series',
}

export function reasonLabel(reason: AssistantRunsReason['reason']): string {
  return REASONS[reason] ?? reason
}

/** «Carga: de 80 kg a 75 kg». */
export function changeLine(change: AssistantShadowChange): string {
  const unit = change.unit ? `\u00a0${change.unit}` : ''
  return `${CHANGES[change.kind] ?? change.kind}: de ${figure(change.from)}${unit} a ${figure(change.to)}${unit}`
}

/** «Propuesta para el profesional», «Aviso para la persona, en inglés». */
export function textAddressee(text: AssistantShadowText): string {
  const kind = text.kind === 'proposal' ? 'Propuesta' : 'Aviso'
  const reader = text.recipient === 'professional' ? 'el profesional' : 'la persona'
  return `${kind} para ${reader}${text.language === 'en' ? ', en inglés' : ''}`
}

/** A rule writes the same sentence every time; what a model wrote is what needs reading. */
export const WRITERS: Record<
  AssistantShadowText['written_by'],
  { label: string; variant: 'info' | 'secondary' }
> = {
  model: { label: 'Modelo', variant: 'info' },
  rule: { label: 'Regla', variant: 'secondary' },
}

/** A request costs a cent or less, so what rounds to nothing must not read as free. */
export function usd(value: number): string {
  if (value > 0 && value < 0.005) return 'Menos de USD\u00a00,01'
  const amount = new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
  return `USD\u00a0${amount}`
}

const plural = (count: number, one: string, many: string): string =>
  `${figure(count)} ${count === 1 ? one : many}`

/** What the fourteen days mean, before any figure. */
export function runsHeadline(runs: AssistantRuns): {
  variant: 'info' | 'success' | 'warning'
  title: string
  detail: string
} {
  const { summary } = runs
  if (summary.verdict === 'exceeded') {
    const over = [
      ...(summary.broken > 0
        ? [
            `${plural(summary.broken, 'ejecución se abandonó', 'ejecuciones se abandonaron')} después de todos los intentos`,
          ]
        : []),
      ...((summary.without_model_share ?? 0) >= runs.without_model_limit
        ? [
            `el ${share(summary.without_model_share)} de los textos se escribió sin modelo (debe ser menos del ${share(runs.without_model_limit)})`,
          ]
        : []),
      ...((summary.refused_share ?? 0) >= runs.refused_limit
        ? [
            `la revisión rechazó el ${share(summary.refused_share)} de los borradores (debe ser menos del ${share(runs.refused_limit)})`,
          ]
        : []),
    ].join('; ')
    return {
      variant: 'warning',
      title: summary.broken > 0 ? 'Hay ejecuciones rotas' : 'Spot está sobre un límite',
      detail: over ? `${over.charAt(0).toUpperCase()}${over.slice(1)}.` : 'Revisa las cifras.',
    }
  }
  if (summary.verdict === 'met') {
    return {
      variant: 'success',
      title: 'Se cumplen los tres límites',
      detail:
        'Queda la lectura: quien firma la guía lee las propuestas en sombra y confirma que ninguna haría daño.',
    }
  }
  if (summary.days_counted === 0) {
    return {
      variant: 'info',
      title: 'Spot no ha hecho ninguna ejecución',
      detail:
        'Empiezan cuando Spot sale en sombra: escribe para quienes lo autorizaron y solo el equipo lo lee aquí.',
    }
  }
  const days = Math.max(0, runs.days_needed - summary.days_counted)
  const proposals = Math.max(0, runs.proposals_needed - summary.proposals_in_shadow)
  const missing = [
    ...(days > 0 ? [plural(days, 'día por medir', 'días por medir')] : []),
    ...(proposals > 0
      ? [plural(proposals, 'propuesta por escribir', 'propuestas por escribir')]
      : []),
  ].join(' y ')
  return {
    variant: 'info',
    title: `${days + proposals === 1 ? 'Falta' : 'Faltan'} ${missing}`,
    detail: `Hacen falta ${runs.days_needed} días sin ejecuciones rotas y ${runs.proposals_needed} propuestas en sombra para leer.`,
  }
}

export function runsMessage(code: string): string {
  const messages: Record<string, string> = {
    forbidden: `Ver las ejecuciones pide el deber «${dutyLabel('view_platform_metrics')}». Los deberes llegan con el rol de administrador: si se negó, tu rol ya no está vigente y otro administrador debe otorgártelo de nuevo.`,
    'network-unavailable': 'No hay conexión con el API.',
    'upstream-unavailable': 'El servicio no respondió. Reintenta en un momento.',
  }
  return messages[code] ?? 'No se pudieron leer las ejecuciones.'
}
