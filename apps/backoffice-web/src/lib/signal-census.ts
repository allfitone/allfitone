/**
 * `HU-BO-038` — presentation rules for what Spot's rules would open.
 *
 * The verdict is the database's: this file says it in words and never works it out again.
 * A figure that is withheld is a dash and not a zero, as in the business panel, and a day
 * that does not count says which of the three reasons it is.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import { dutyLabel } from './platform-access'

export type SignalCensus = AllfitV1Schemas['SignalCensus']
export type SignalCensusDay = AllfitV1Schemas['SignalCensusDay']
export type SignalCensusRule = AllfitV1Schemas['SignalCensusRule']
export type SignalCensusVerdict = AllfitV1Schemas['SignalCensusVerdict']

const RULE_LABELS: Record<SignalCensusRule['kind'], string> = {
  'missed-sessions': 'Sesiones perdidas',
  'stalled-progress': 'Estancamiento',
  'performance-drop': 'Caída de rendimiento',
  progress: 'Progreso',
  'nutrition-gap': 'Nutrición',
  'plan-ending': 'Plan por terminar',
}

/** Each rule in one sentence, with a `{parameter}` where its number goes. */
const RULE_PHRASES: Record<SignalCensusRule['kind'], string> = {
  'missed-sessions':
    '{sessions_in_a_row} sesiones seguidas sin hacer, o {idle_days} días sin entrenar',
  'stalled-progress': '{weeks} semanas sin mejorar en un ejercicio',
  'performance-drop':
    'Baja del {drop%} en un ejercicio principal, o {abandoned_in_a_row} sesiones seguidas a medias',
  progress: 'Un récord, {kept_weeks} semanas cumpliendo el plan o una meta alcanzada',
  'nutrition-gap':
    '{days_not_logged} días seguidos sin registrar, o {days_away} de 7 días lejos de la meta',
  'plan-ending': 'Al plan le quedan {days_left} días o menos',
}

export const VERDICTS: Record<
  SignalCensusVerdict,
  { label: string; variant: 'secondary' | 'success' | 'warning' }
> = {
  waiting: { label: 'Midiendo', variant: 'secondary' },
  met: { label: 'Dentro del límite', variant: 'success' },
  exceeded: { label: 'Sobre el límite', variant: 'warning' },
}

export function ruleLabel(kind: SignalCensusRule['kind']): string {
  return RULE_LABELS[kind] ?? kind
}

/** The rule in words, or null when a number it needs did not arrive. */
export function thresholdsPhrase(
  kind: SignalCensusRule['kind'],
  thresholds: SignalCensusRule['thresholds'],
): string | null {
  let missing = false
  const phrase = RULE_PHRASES[kind]?.replace(/\{([a-z_]+)(%?)\}/g, (_, name: string, percent) => {
    const value = thresholds[name]
    if (value === undefined) {
      missing = true
      return ''
    }
    return percent ? share(value) : figure(value)
  })
  return phrase && !missing ? phrase : null
}

export function figure(value: number | null): string {
  if (value === null) return '—'
  return new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 }).format(value)
}

/** The `percent` style puts a space before the sign or not depending on the ICU at hand. */
export function share(value: number | null): string {
  if (value === null) return '—'
  const percent = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 }).format(value * 100)
  return `${percent}\u00a0%`
}

/** A day of the census is a date and not an instant: no time zone may move it. */
export function censusDay(value: string): string {
  return new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
    .format(new Date(`${value}T00:00:00Z`))
    .replaceAll(' de ', ' ')
    .replace('.', '')
}

export function dayStanding(day: SignalCensusDay): string {
  if (day.counts) return 'Cuenta'
  if (day.availability === 'below_threshold') return 'Grupo muy pequeño'
  return day.people_evaluated === 0 ? 'Nadie con Pro' : 'Umbrales anteriores'
}

/** What the fourteen days mean, before any figure. */
export function censusHeadline(census: SignalCensus): {
  variant: 'info' | 'success' | 'warning'
  title: string
  detail: string
} {
  const { summary, days_needed: needed, minimum_aggregate: minimum } = census
  if (summary.verdict === 'met') {
    return {
      variant: 'success',
      title: 'Se cumplen los dos límites',
      detail: 'Los umbrales sirven como están: Spot puede pasar a la siguiente fase.',
    }
  }
  if (summary.verdict === 'exceeded') {
    return {
      variant: 'warning',
      title: 'Se abrirían más señales de las previstas',
      detail:
        'Hay que subir los umbrales de lo que esté sobre el límite. Al cambiarlos, los días medidos empiezan de cero.',
    }
  }
  if (census.days.every((day) => day.people_evaluated === 0)) {
    return {
      variant: 'info',
      title: 'Todavía no hay nadie con Allfit Pro',
      detail: `El censo corre cada día y solo mira a quienes tienen Allfit Pro. Un día cuenta cuando son al menos ${minimum}.`,
    }
  }
  const missing = needed - summary.days_counted
  return {
    variant: 'info',
    title: missing === 1 ? 'Falta 1 día por medir' : `Faltan ${missing} días por medir`,
    detail: `Hacen falta ${needed} días con al menos ${minimum} personas con Allfit Pro y los umbrales de hoy.`,
  }
}

export function censusMessage(code: string): string {
  const messages: Record<string, string> = {
    forbidden: `Ver las señales pide el deber «${dutyLabel('view_platform_metrics')}». Los deberes llegan con el rol de administrador: si se negó, tu rol ya no está vigente y otro administrador debe otorgártelo de nuevo.`,
    'network-unavailable': 'No hay conexión con el API.',
    'upstream-unavailable': 'El servicio no respondió. Reintenta en un momento.',
  }
  return messages[code] ?? 'No se pudieron leer las señales.'
}
