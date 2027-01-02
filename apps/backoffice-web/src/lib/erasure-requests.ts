/**
 * Presentation rules for the erasure tracking panel.
 *
 * The screen answers one question — *is anything still owed to a person who asked
 * us to erase their data* — so the copy is built around the thirty days rather
 * than around the rows.
 *
 * The server sends a target date, never a countdown: days computed on the server
 * are days in the server's zone. The remaining days are worked out here, in the
 * reader's own zone, and a request inside the last five days is marked before it
 * is late rather than after.
 *
 * A suspended category is not pending work. It is held by a legal obligation, and
 * counting it as something the team forgot would push an officer to "finish" a
 * disposition the law says to keep.
 *
 * Nothing that was erased travels here, and neither does the person's name. The
 * subject is an identifier, on purpose: this panel tracks the request, it does not
 * open the file.
 *
 * A legal hold is offered from a request on the kinds of data still waiting there:
 * it opens the hold form on that person with those kinds marked. The hold itself
 * covers the person's data of those kinds, not just this request, and its rules are
 * `legal-holds.ts`'s.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import { HOLDABLE_CATEGORIES, holdReasonLabel, type HoldableCategory } from './legal-holds'
import { dutyLabel } from './platform-access'

export type ErasureRequest = AllfitV1Schemas['ErasureRequest']
export type ErasureRequestPage = AllfitV1Schemas['ErasureRequestPage']
export type ErasureRequestState = AllfitV1Schemas['ErasureRequestState']
export type ErasureRequestCategory = AllfitV1Schemas['ErasureRequestCategory']
type DataClassificationCode = AllfitV1Schemas['DataClassificationCode']
type DispositionAction = AllfitV1Schemas['DispositionAction']

/** How close to the limit a request has to be before the panel marks it. */
export const DUE_SOON_DAYS = 5

const DAY = 24 * 60 * 60 * 1000

export type Urgency = 'overdue' | 'due_soon' | 'on_time' | 'held' | 'resolved'

export function urgencyOf(request: ErasureRequest, now = Date.now()): Urgency {
  if (request.status === 'closed') return 'resolved'
  // HU-BO-033: all that remains is kept by a legal hold, so nothing is owed yet.
  if (request.pending_items === 0 && request.suspended_items > 0) return 'held'
  const remaining = Date.parse(request.due_at) - now
  if (Number.isNaN(remaining)) return 'on_time'
  if (remaining < 0) return 'overdue'
  return remaining <= DUE_SOON_DAYS * DAY ? 'due_soon' : 'on_time'
}

export type UrgencyTone = 'destructive' | 'warning' | 'secondary' | 'success'

export function urgencyTone(urgency: Urgency): UrgencyTone {
  if (urgency === 'overdue') return 'destructive'
  if (urgency === 'due_soon') return 'warning'
  return urgency === 'resolved' ? 'success' : 'secondary'
}

export interface ErasureRow {
  id: string
  subject: string
  opened: string
  due: string
  urgency: Urgency
  urgencyLabel: string
  missing: string
  resolution: string[]
}

export function requestRows(page: ErasureRequestPage, now = Date.now()): ErasureRow[] {
  return page.items.map((request) => {
    const urgency = urgencyOf(request, now)
    return {
      id: request.id,
      subject: request.subject_person_id,
      opened: formatDay(request.opened_at),
      due: formatDay(request.due_at),
      urgency,
      urgencyLabel: urgencyLabel(request, urgency, now),
      missing: missingSentence(request),
      resolution: request.categories.map(categoryLine),
    }
  })
}

function urgencyLabel(request: ErasureRequest, urgency: Urgency, now: number): string {
  if (urgency === 'resolved') return 'Resuelta'
  // Short: the badge shares a row that must fit a laptop; «Falta» says why at length.
  if (urgency === 'held') return 'En espera legal'
  const days = Math.ceil((Date.parse(request.due_at) - now) / DAY)
  if (Number.isNaN(days)) return 'Sin fecha objetivo'
  if (days < 0) return `${plural(Math.abs(days), 'día', 'días')} de retraso`
  if (days === 0) return 'Vence hoy'
  return `Faltan ${plural(days, 'día', 'días')}`
}

function missingSentence(request: ErasureRequest): string {
  const parts: string[] = []
  if (request.pending_items > 0) {
    parts.push(`Falta ${plural(request.pending_items, 'categoría', 'categorías')}`)
  }
  if (request.suspended_items > 0) {
    parts.push(
      `${plural(request.suspended_items, 'categoría', 'categorías')} en espera por una obligación legal`,
    )
  }
  return parts.length > 0 ? parts.join(' · ') : 'Nada pendiente'
}

const CLASSIFICATION_LABELS: Record<DataClassificationCode, string> = {
  operational: 'Operación',
  audit: 'Auditoría',
  identity_pii: 'Identidad',
  training: 'Entrenamiento',
  body: 'Cuerpo',
  nutrition: 'Nutrición',
  health: 'Salud',
}

const PENDING_LABELS: Record<DispositionAction, string> = {
  delete: 'pendiente de eliminar',
  anonymize: 'pendiente de anonimizar',
  retain_restricted: 'pendiente de conservar con acceso restringido',
}

const DONE_LABELS: Record<DispositionAction, string> = {
  delete: 'eliminado',
  anonymize: 'anonimizado',
  retain_restricted: 'conservado',
}

/**
 * What can still be suspended: what waits, of a kind the platform deletes. Not what
 * was erased, and not what a hold already keeps.
 */
export function holdableCategories(request: ErasureRequest): ErasureRequestCategory[] {
  return request.categories.filter(
    (category) =>
      category.status === 'pending' &&
      category.hold === null &&
      HOLDABLE_CATEGORIES.includes(category.data_classification_code as HoldableCategory),
  )
}

/** The kinds a hold opened from this request starts with, each once. */
export function holdableKinds(request: ErasureRequest): HoldableCategory[] {
  return [
    ...new Set(
      holdableCategories(request).map(
        (category) => category.data_classification_code as HoldableCategory,
      ),
    ),
  ]
}

/** One line per category: what it held, what happened to it, and how much. */
export function categoryLine(category: ErasureRequestCategory): string {
  const name = CLASSIFICATION_LABELS[category.data_classification_code]
  const count = ` (${category.items})`
  if (category.status === 'suspended') {
    const hold = category.hold
    if (!hold) return `${name} · en espera por una obligación legal${count}`
    return `${name} · en espera por una obligación legal · ${holdReasonLabel(hold.reason_code)} · hasta ${formatDay(hold.valid_to)}${count}`
  }
  if (category.status === 'pending') {
    return `${name} · ${PENDING_LABELS[category.action]}${count}`
  }
  if (category.retained_until !== null) {
    return `${name} · conservado hasta ${formatDay(category.retained_until)}${count}`
  }
  if (category.result === 'failed') return `${name} · falló${count}`
  return `${name} · ${DONE_LABELS[category.action]}${count}`
}

export function panelSummary(
  page: ErasureRequestPage,
  status: ErasureRequestState,
  now = Date.now(),
): string {
  const total = page.items.length
  if (total === 0) {
    return status === 'open' ? 'Ninguna solicitud abierta.' : 'Ninguna solicitud resuelta.'
  }
  const late = page.items.filter((request) => urgencyOf(request, now) === 'overdue').length
  const soon = page.items.filter((request) => urgencyOf(request, now) === 'due_soon').length
  const held = page.items.filter((request) => urgencyOf(request, now) === 'held').length
  // With more to fetch the counts are of what is loaded, and the sentence says so.
  const loaded = page.has_more ? (total === 1 ? ' cargada' : ' cargadas') : ''
  const sentences = [
    (status === 'open'
      ? plural(total, 'solicitud abierta', 'solicitudes abiertas')
      : plural(total, 'solicitud resuelta', 'solicitudes resueltas')) + loaded,
  ]
  if (late > 0) sentences.push(`${late} pasada${late === 1 ? '' : 's'} de los 30 días`)
  if (soon > 0) sentences.push(`${soon} por vencer en ${DUE_SOON_DAYS} días o menos`)
  if (held > 0) sentences.push(`${held} en espera por una obligación legal`)
  const summary = `${sentences.join(', ')}.`
  return page.has_more ? `${summary} Hay más: «Ver más solicitudes» trae las siguientes.` : summary
}

/**
 * Where the next page starts: after the last row, by the instant the half is read in —
 * opened for the open half, closed for the resolved one. None when nothing is left.
 */
export function nextPageCursor(
  page: ErasureRequestPage,
  status: ErasureRequestState,
): { cursor_at: string; cursor_id: string } | undefined {
  const last = page.items[page.items.length - 1]
  if (!page.has_more || !last) return undefined
  const at = status === 'open' ? last.opened_at : last.closed_at
  return at ? { cursor_at: at, cursor_id: last.id } : undefined
}

/** A fetched page appended: each request once, and the newer answer about whether more remain. */
export function appendPage(
  current: ErasureRequestPage,
  next: ErasureRequestPage,
): ErasureRequestPage {
  const seen = new Set(current.items.map((request) => request.id))
  return {
    items: [...current.items, ...next.items.filter((request) => !seen.has(request.id))],
    has_more: next.has_more,
  }
}

export function emptyMessage(status: ErasureRequestState): string {
  return status === 'open'
    ? 'No hay solicitudes de eliminación pendientes.'
    : 'Todavía no se ha resuelto ninguna solicitud.'
}

export function erasureMessage(code: string): string {
  const messages: Record<string, string> = {
    forbidden: `Tu sesión no tiene vigente el deber «${dutyLabel('manage_privacy_requests')}». Los deberes llegan con el rol de administrador: si se negó, tu rol ya no está vigente y otro administrador debe otorgártelo de nuevo.`,
    'separation-of-duties':
      'Pediste o aprobaste un acceso excepcional a los datos de esta persona, así que no puedes decidir qué se conserva de ella. Pídeselo a alguien del equipo que no haya participado.',
    conflict:
      'Esa retención ya terminó: alguien la liberó o venció su fecha. Vuelve a abrir la página para ver el estado actual.',
    'not-found': 'Esa retención ya no existe.',
    'validation-failed': 'La retención no cumple el contrato. Revisa alcance, motivo y vigencia.',
    'idempotency-in-progress': 'El comando anterior sigue procesándose. Reintenta en un momento.',
    'invalid-request': 'La consulta no es válida. Vuelve a abrir la página.',
    unauthenticated: 'Tu sesión terminó. Vuelve a iniciar sesión.',
    'upstream-unavailable': 'El servicio no respondió. Reintenta en un momento.',
    'network-unavailable': 'No hay conexión con el API.',
  }
  return messages[code] ?? 'No se pudo leer el seguimiento.'
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

function formatDay(value: string): string {
  const parsed = Date.parse(value)
  if (Number.isNaN(parsed)) return '—'
  return new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium' }).format(parsed)
}

/** The requests open the screen; the legal holds are its second tab. */
export const ERASURE_TABS = ['requests', 'holds'] as const

export type ErasureTab = (typeof ERASURE_TABS)[number]

export function erasureTabFromQuery(value: string | null): ErasureTab {
  return ERASURE_TABS.find((tab) => tab === value) ?? 'requests'
}

export function erasureHref(tab: ErasureTab): string {
  return tab === 'requests' ? '/erasure-requests' : `/erasure-requests?tab=${tab}`
}
