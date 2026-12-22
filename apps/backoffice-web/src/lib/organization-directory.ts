/**
 * Presentation rules for the organization directory.
 *
 * The directory answers "where is this gym, and is it operating?" — the question
 * the team asks before opening a gym's file. Three things shape it that the schema
 * cannot carry.
 *
 * **Unclaimed is not a quiet active.** An unclaimed organization exists because
 * Allfit created it for a sale and its owner has not accepted yet. It does not
 * operate: nobody joins its team and it serves nobody. Rendered like an active
 * one, it reads as a working gym that merely has little activity.
 *
 * **An unknown count is not zero.** How many people an organization serves is
 * counted from service relationships, which do not exist yet. Until they do the
 * server returns null, and the screen says the number is not available instead of
 * printing a zero that would say the gym serves nobody.
 *
 * **A search is a question.** One letter would page the whole directory under
 * another name, so the screen asks for two before it asks the server.
 *
 * **Waiting is not operating.** A gym created in Studio is `active` and takes no clients
 * until Allfit activates it (TECH-403). Its row says «Pendiente de activación», and the
 * filter finds it, although waiting is not a lifecycle state of its own.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

export type OrganizationSummary = AllfitV1Schemas['BackofficeOrganizationSummary']
export type OrganizationPage = AllfitV1Schemas['BackofficeOrganizationPage']
export type OrganizationStatus = AllfitV1Schemas['OrganizationLifecycleStatus']

/** Operating first: it is what the team is usually looking for. */
export const ORGANIZATION_STATUSES: readonly OrganizationStatus[] = [
  'active',
  'suspended',
  'unclaimed',
  'closed',
  'cancelled',
]

const STATUS_LABELS: Record<OrganizationStatus, string> = {
  active: 'Operando',
  suspended: 'Suspendido',
  unclaimed: 'Sin reclamar',
  closed: 'Cerrado',
  cancelled: 'Cancelado sin reclamar',
}

export function statusLabel(status: OrganizationStatus): string {
  return STATUS_LABELS[status]
}

/** A lifecycle state, or the gyms created in Studio that Allfit has not activated yet. */
export type DirectoryStatusFilter = OrganizationStatus | 'awaiting_activation'

const AWAITING_LABEL = 'Pendiente de activación'
const AWAITING_MEANING =
  'Se creó en Studio. Arma su catálogo, programas, sedes y equipo, pero no recibe clientes hasta que Allfit One lo active.'

/** The waiting gyms right after the ones operating: they are about to be. */
export const DIRECTORY_STATUS_FILTERS: readonly DirectoryStatusFilter[] = [
  'active',
  'awaiting_activation',
  'suspended',
  'unclaimed',
  'closed',
  'cancelled',
]

/** What the closed filter says, including when it filters nothing. */
export function statusFilterLabel(status: DirectoryStatusFilter | 'any'): string {
  if (status === 'any') return 'Todos'
  return status === 'awaiting_activation' ? AWAITING_LABEL : STATUS_LABELS[status]
}

const STATUS_MEANINGS: Record<OrganizationStatus, string> = {
  active: 'Su dueño lo reclamó y está operando.',
  suspended:
    'Allfit One le cortó el servicio y no opera. No terminó ninguna relación ni se le quitó ningún permiso: se levanta y vuelve a operar.',
  unclaimed: 'Allfit One lo creó y su dueño todavía no aceptó. Existe, pero no opera.',
  closed: 'Operó y se cerró.',
  cancelled: 'Allfit One lo creó, nadie lo reclamó y se canceló.',
}

export function statusMeaning(status: OrganizationStatus): string {
  return STATUS_MEANINGS[status]
}

export type StatusTone = 'success' | 'warning' | 'secondary'

/** A row's state as the badge says it: a waiting gym does not read as operating. */
export function rowStatus(
  organization: Pick<OrganizationSummary, 'status' | 'awaiting_activation'>,
): { label: string; tone: StatusTone; meaning: string } {
  if (organization.awaiting_activation) {
    return { label: AWAITING_LABEL, tone: 'warning', meaning: AWAITING_MEANING }
  }
  return {
    label: statusLabel(organization.status),
    tone: statusTone(organization.status),
    meaning: statusMeaning(organization.status),
  }
}

/** Only the two states the team acts on stand out; the ended ones stay neutral. */
export function statusTone(status: OrganizationStatus): StatusTone {
  if (status === 'active') return 'success'
  if (status === 'unclaimed') return 'warning'
  return 'secondary'
}

export function peopleServedLabel(value: number): string {
  return value === 1 ? '1 persona' : `${value} personas`
}

export interface DirectoryFilters {
  query: string
  status: DirectoryStatusFilter | 'any'
}

export const EMPTY_DIRECTORY_FILTERS: DirectoryFilters = { query: '', status: 'any' }

/** A notice links here with a state; anything outside the closed set opens unfiltered. */
export function directoryFiltersFromStatus(status: string | null): DirectoryFilters {
  const known = DIRECTORY_STATUS_FILTERS.find((candidate) => candidate === status)
  return known ? { query: '', status: known } : EMPTY_DIRECTORY_FILTERS
}

export type DirectoryFilterIssue = 'short-query' | 'long-query'

const MAX_QUERY = 120

export function directoryFilterIssue(filters: DirectoryFilters): DirectoryFilterIssue | undefined {
  const query = filters.query.trim()
  if (query !== '' && query.length < 2) return 'short-query'
  if (query.length > MAX_QUERY) return 'long-query'
  return undefined
}

const FILTER_MESSAGES: Record<DirectoryFilterIssue, string> = {
  'short-query':
    'Escribe al menos dos letras del nombre. Con una sola, la búsqueda sería el directorio completo.',
  'long-query': 'El nombre buscado es demasiado largo. Usa solo una parte del nombre.',
}

export function directoryFilterIssueMessage(issue: DirectoryFilterIssue): string {
  return FILTER_MESSAGES[issue]
}

/** The query the API expects, with the empty fields left out rather than sent blank. */
/**
 * The search the directory's address asks. It lives there so that going back
 * from a gym's file lands on the list the operator left, not on a blank one.
 * Whatever the address says is checked like a typed search before it is sent.
 */
export function directoryFiltersFromAddress(search: {
  get(name: string): string | null
}): DirectoryFilters {
  const filters = {
    query: (search.get('q') ?? '').trim(),
    status: directoryFiltersFromStatus(search.get('status')).status,
  }
  return directoryFilterIssue(filters) ? { ...filters, query: '' } : filters
}

/** The address of a search: only what narrows, so the plain list keeps its plain address. */
export function directoryAddress(filters: DirectoryFilters): string {
  const search = new URLSearchParams(toDirectoryQuery(filters)).toString()
  return search ? `/organizations?${search}` : '/organizations'
}

export function toDirectoryQuery(
  filters: DirectoryFilters,
  cursor?: string,
): { q?: string; status?: DirectoryStatusFilter; cursor?: string } {
  const query = filters.query.trim()
  return {
    ...(query === '' ? {} : { q: query }),
    ...(filters.status === 'any' ? {} : { status: filters.status }),
    ...(cursor ? { cursor } : {}),
  }
}

export function isFiltered(filters: DirectoryFilters): boolean {
  return filters.query.trim() !== '' || filters.status !== 'any'
}

/**
 * What the screen says about the answer as a whole. "There are more" is said
 * outright, so a partial first page is never read as the whole directory.
 */
export function directoryAnswer(
  shown: number,
  hasMore: boolean,
  filters: DirectoryFilters,
): string {
  if (shown === 0) {
    return isFiltered(filters)
      ? 'Ningún gimnasio coincide con esta búsqueda.'
      : 'Todavía no hay ningún gimnasio en Allfit One.'
  }
  const count = shown === 1 ? '1 gimnasio' : `${shown} gimnasios`
  return hasMore ? `${count} por ahora. Hay más: cárgalos al final de la lista.` : `${count}.`
}

export function directoryMessage(code: string): string {
  const messages: Record<string, string> = {
    forbidden:
      'Tu sesión no tiene vigente un deber que permita ver el directorio: soporte o ciclo de vida de gimnasios. Los deberes llegan con el rol de administrador: si se negó, tu rol ya no está vigente y otro administrador debe otorgártelo de nuevo.',
    'invalid-request':
      'Alguno de los filtros no se pudo leer. Se rechaza en vez de ignorarlo, porque ignorarlo ampliaría la búsqueda.',
    'validation-failed': 'La búsqueda no cumple el contrato. Revisa el nombre buscado.',
    unauthenticated: 'Tu sesión terminó. Vuelve a iniciar sesión.',
    'upstream-unavailable': 'El servicio no respondió. Reintenta en un momento.',
    'network-unavailable': 'No hay conexión con el API.',
  }
  return messages[code] ?? 'No se pudo leer el directorio.'
}
