/**
 * `HU-BO-041` — presentation rules for what Spot spends on models.
 *
 * Every amount is the database's, in US dollars and by days of UTC: this file names the roles
 * and the models as a person would and never adds anything up again.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import { usd } from './assistant-runs'
import { dutyLabel } from './platform-access'
import { figure } from './signal-census'

export type AssistantSpend = AllfitV1Schemas['AssistantSpend']

const ROLES: Record<string, string> = {
  'signal-response': 'Propuestas y avisos',
  'weekly-summary': 'Resumen semanal',
  'meal-suggestion': 'Sugerencia de comida',
  'food-recognition': 'Comida por foto',
}

/** A role added since this screen was written still has a line, with the name it came with. */
export const roleName = (role: string): string => ROLES[role] ?? role

/** `bedrock/us.anthropic.claude-sonnet-4-6` is «Claude Sonnet 4.6»; another vendor's stays as is. */
export function modelName(model: string): string {
  const [, family, major, minor] = /claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(model) ?? []
  if (!family || !major) return model.slice(model.indexOf('/') + 1)
  const name = `${family.charAt(0).toUpperCase()}${family.slice(1)}`
  return `Claude ${name} ${minor ? `${major}.${minor}` : major}`
}

/** A date is not an instant: no time zone may move its month. */
export function monthName(startsOn: string): string {
  const name = new Intl.DateTimeFormat('es-CO', { month: 'long', timeZone: 'UTC' }).format(
    new Date(`${startsOn}T00:00:00Z`),
  )
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`
}

export interface SpendTile {
  name: 'month' | 'today' | 'previous'
  label: string
  value: string
  note: string
}

export function spendTiles(spend: AssistantSpend): SpendTile[] {
  const { total } = spend
  const requests = total.month_requests
  return [
    {
      name: 'month',
      label: `${monthName(spend.month_starts_on)}, hasta hoy`,
      value: usd(total.month_usd),
      note:
        requests === 1
          ? 'Una petición a un modelo.'
          : `${figure(requests)} peticiones a un modelo.`,
    },
    {
      name: 'today',
      label: 'Hoy',
      value: usd(total.today_usd),
      note: 'El día cambia a las 7 p. m. de Colombia.',
    },
    {
      name: 'previous',
      label: monthName(spend.previous_month_starts_on),
      value: usd(total.previous_month_usd),
      note: 'El mes completo.',
    },
  ]
}

export interface CeilingRow {
  role: string
  label: string
  detail: string
}

/** What each role may spend in a day and has spent of it, whoever spent the most first. */
export function ceilingRows(spend: AssistantSpend): CeilingRow[] {
  return [...spend.ceilings]
    .sort((one, other) => other.today_usd - one.today_usd)
    .map(({ role, today_usd: today, usd_a_day: ceiling }) => {
      const spent = usd(today).replace(/^Menos/, 'menos')
      return {
        role,
        label: roleName(role),
        detail:
          ceiling === null ? `Sin tope. Hoy: ${spent}.` : `Hasta ${usd(ceiling)}. Hoy: ${spent}.`,
      }
    })
}

export function spendMessage(code: string): string {
  const messages: Record<string, string> = {
    forbidden: `Ver el gasto pide el deber «${dutyLabel('view_platform_metrics')}».`,
    'network-unavailable': 'No hay conexión con el API.',
    'upstream-unavailable': 'El servicio no respondió. Reintenta en un momento.',
  }
  return messages[code] ?? 'No se pudo leer el gasto.'
}
