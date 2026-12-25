/**
 * Presentation rules for the Allfit Space waitlist (`HU-BO-035`).
 *
 * The screen answers "who joined, through where, and who is not a real person?". Three
 * things shape it that the schema cannot carry.
 *
 * **A stored value is never shown raw.** A channel arrives as whatever a link said, in
 * lower case: `instagram` is read «Instagram», and a source nobody listed keeps its
 * own spelling with a capital rather than being dropped into «otros».
 *
 * **The list has no referrals.** It had them until the owner dropped them in December
 * 2026, and the API still answers what they left on each sign-up: a code, who invited
 * it, a count, and a discard that only ever meant "does not count as a referral". None
 * of it is shown. A sign-up that arrived with somebody's link reads «Directo», and the
 * only discard the screen knows is the one a person of the team decided: fraud.
 *
 * **A mark changes more than a label**, so what it does to this particular sign-up is
 * spelled out before the command, never after. So is what taking it back does: the
 * sign-up counts again, but the number it gave up is not reserved for it.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

export type WaitlistSignup = AllfitV1Schemas['BackofficeWaitlistSignup']
export type WaitlistSignupPage = AllfitV1Schemas['BackofficeWaitlistSignupPage']
export type WaitlistTotals = AllfitV1Schemas['BackofficeWaitlistTotals']
export type WaitlistChannel = AllfitV1Schemas['BackofficeWaitlistChannel']
export type WaitlistChannelTotal = WaitlistTotals['channels'][number]
export type WaitlistFilter = 'confirmed' | 'unconfirmed' | 'founding_members' | 'discarded'

export const FOUNDING_MEMBER_NUMBERS = 100

/** Confirmed first: it is what the team is usually counting. */
export const WAITLIST_FILTERS: readonly WaitlistFilter[] = [
  'confirmed',
  'unconfirmed',
  'founding_members',
  'discarded',
]

const FILTER_LABELS: Record<WaitlistFilter, string> = {
  confirmed: 'Confirmaron su correo',
  unconfirmed: 'Sin confirmar',
  founding_members: 'Founding Members',
  // The API's `discarded` also answers what the referrals discarded: see `shownSignups`.
  discarded: 'Marcadas como fraude',
}

/** What the closed filter says, including when it filters nothing. */
export function filterLabel(filter: WaitlistFilter | 'any'): string {
  return filter === 'any' ? 'Todas' : FILTER_LABELS[filter]
}

// The spelling each network uses for itself. Anything else keeps its own, capitalised.
const SOURCE_NAMES: Record<string, string> = {
  instagram: 'Instagram',
  ig: 'Instagram',
  tiktok: 'TikTok',
  facebook: 'Facebook',
  fb: 'Facebook',
  whatsapp: 'WhatsApp',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  twitter: 'X',
  x: 'X',
  google: 'Google',
  telegram: 'Telegram',
  email: 'Correo',
  newsletter: 'Newsletter',
}

export function sourceLabel(source: string): string {
  const known = SOURCE_NAMES[source.trim().toLowerCase()]
  if (known) return known
  const trimmed = source.trim()
  return trimmed === '' ? 'Sin nombre' : trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
}

/** `referral` is what a sign-up invited by somebody was called. It reads as direct. */
export function channelLabel(channel: WaitlistChannel): string {
  if (channel.kind === 'source') return sourceLabel(channel.source ?? '')
  if (channel.kind === 'other') return 'Otros canales'
  return 'Directo'
}

export function channelMeaning(channel: WaitlistChannel): string {
  if (channel.kind === 'source') return 'El link con el que llegó nombraba este canal.'
  if (channel.kind === 'other') return 'Los canales más pequeños, sumados.'
  return 'Llegó sin canal en el link.'
}

/**
 * The totals by channel as the screen reads them: one «Directo» row for every sign-up
 * whose link named no channel, largest first, with the sum of the smallest ones last.
 */
export function channelTotals(channels: readonly WaitlistChannelTotal[]): WaitlistChannelTotal[] {
  const folded: WaitlistChannelTotal[] = []
  for (const row of channels) {
    if (row.channel.kind !== 'referral' && row.channel.kind !== 'direct') {
      folded.push(row)
      continue
    }
    const direct = folded.find((candidate) => candidate.channel.kind === 'direct')
    if (direct) {
      direct.signups += row.signups
      direct.confirmed += row.confirmed
    } else {
      folded.push({ ...row, channel: { kind: 'direct', source: null } })
    }
  }
  const rank = (row: WaitlistChannelTotal) => (row.channel.kind === 'other' ? 1 : 0)
  return folded.sort((a, b) => rank(a) - rank(b) || b.signups - a.signups)
}

export const FRAUD_LABEL = 'Fraude'

export const FRAUD_MEANING =
  'Una persona del equipo la marcó como fraude. No tiene número de Founding Member.'

/** Whether a person of the team marked it. No other discard is shown. */
export function isMarkedAsFraud(signup: WaitlistSignup): boolean {
  return signup.discard_reason === 'fraud'
}

/** Undefined for a sign-up that holds no number: the screen draws nothing, not a dash. */
export function foundingLabel(number: number | null): string | undefined {
  return number === null ? undefined : `Founding Member N.º ${number}`
}

/** Whether the sign-up already has its Allfit Space account, as the column says it. */
export function accountLabel(signup: WaitlistSignup): string {
  return signup.has_space_account ? 'Sí' : 'No'
}

export interface WaitlistFilters {
  query: string
  filter: WaitlistFilter | 'any'
}

export const EMPTY_WAITLIST_FILTERS: WaitlistFilters = { query: '', filter: 'any' }

export type WaitlistFilterIssue = 'short-query' | 'long-query'

const MIN_QUERY = 2
/** The longest an email address is. */
const MAX_QUERY = 254

export function waitlistFilterIssue(filters: WaitlistFilters): WaitlistFilterIssue | undefined {
  const length = [...filters.query.trim()].length
  if (length !== 0 && length < MIN_QUERY) return 'short-query'
  if (length > MAX_QUERY) return 'long-query'
  return undefined
}

const FILTER_ISSUE_MESSAGES: Record<WaitlistFilterIssue, string> = {
  'short-query':
    'Escribe al menos dos caracteres del nombre o del correo. Con uno solo, la búsqueda sería la lista completa.',
  'long-query': 'La búsqueda es demasiado larga. Usa solo una parte del nombre o del correo.',
}

export function waitlistFilterIssueMessage(issue: WaitlistFilterIssue): string {
  return FILTER_ISSUE_MESSAGES[issue]
}

/** The query the API expects, with the empty fields left out rather than sent blank. */
export function toWaitlistQuery(
  filters: WaitlistFilters,
  cursor?: string,
): { q?: string; filter?: WaitlistFilter; cursor?: string } {
  const query = filters.query.trim()
  return {
    ...(query === '' ? {} : { q: query }),
    ...(filters.filter === 'any' ? {} : { filter: filters.filter }),
    ...(cursor ? { cursor } : {}),
  }
}

export function isFiltered(filters: WaitlistFilters): boolean {
  return filters.query.trim() !== '' || filters.filter !== 'any'
}

/**
 * The sign-ups of an answer that the screen lists. Under «Marcadas como fraude» the API
 * also answers the sign-ups the referrals discarded on joining, which are no longer
 * told apart from any other: they are left out there, and listed everywhere else.
 */
export function shownSignups(
  signups: readonly WaitlistSignup[],
  filters: WaitlistFilters,
): WaitlistSignup[] {
  return filters.filter === 'discarded' ? signups.filter(isMarkedAsFraud) : [...signups]
}

/**
 * What the screen says about the answer as a whole. "There are more" is said outright,
 * so a partial first page is never read as the whole list.
 */
export function waitlistAnswer(shown: number, hasMore: boolean, filters: WaitlistFilters): string {
  if (shown === 0) {
    // Only where `shownSignups` left a whole page out.
    if (hasMore) return 'Ninguna hasta aquí. Hay más: cárgalas al final de la lista.'
    return isFiltered(filters)
      ? 'Ninguna inscripción coincide con esta búsqueda.'
      : 'Todavía no hay nadie en la lista de espera.'
  }
  const count = shown === 1 ? '1 inscripción' : `${shown} inscripciones`
  return hasMore
    ? `${count} por ahora, de la más reciente a la más antigua. Hay más: cárgalas al final de la lista.`
    : `${count}, de la más reciente a la más antigua.`
}

export interface TotalFigure {
  key: 'signups' | 'confirmed' | 'with_account' | 'founding_members' | 'marked_as_fraud'
  label: string
  value: string
  note: string
}

/** A share of a whole as a rounded percentage, or undefined when there is no whole. */
export function shareLabel(part: number, whole: number): string | undefined {
  if (whole <= 0) return undefined
  return `${Math.round((part / whole) * 100)} %`
}

export function totalFigures(totals: WaitlistTotals): TotalFigure[] {
  const confirmedShare = shareLabel(totals.confirmed, totals.signups)
  const free = Math.max(FOUNDING_MEMBER_NUMBERS - totals.founding_members, 0)
  return [
    {
      key: 'signups',
      label: 'Inscritos',
      value: String(totals.signups),
      note: 'Todas las inscripciones, confirmadas o no.',
    },
    {
      key: 'confirmed',
      label: 'Confirmaron su correo',
      value: String(totals.confirmed),
      note: confirmedShare
        ? `${confirmedShare} de los inscritos.`
        : 'Nadie se ha inscrito todavía.',
    },
    {
      key: 'with_account',
      label: 'Con cuenta',
      value: String(totals.with_account),
      note: 'Ya crearon su cuenta de Allfit Space.',
    },
    {
      key: 'founding_members',
      label: 'Founding Members',
      value: `${totals.founding_members} de ${FOUNDING_MEMBER_NUMBERS}`,
      note:
        free === 0
          ? 'Los cien números están tomados.'
          : free === 1
            ? 'Queda 1 número libre.'
            : `Quedan ${free} números libres.`,
    },
    {
      key: 'marked_as_fraud',
      label: 'Marcadas como fraude',
      value: String(totals.marked_as_fraud),
      note: 'No tienen número de Founding Member.',
    },
  ]
}

export const MIN_FRAUD_REASON = 4
export const MAX_FRAUD_REASON = 200

/** The reason as it will be stored, or undefined when it is not one line of 4 to 200. */
export function parseFraudReason(text: string): string | undefined {
  const trimmed = text.trim()
  const length = [...trimmed].length
  if (length < MIN_FRAUD_REASON || length > MAX_FRAUD_REASON) return undefined
  // C0, DEL and C1: the same text the API and the database refuse.
  const control = [...trimmed].some((character) => {
    const code = character.codePointAt(0) ?? 0
    return code < 0x20 || (code >= 0x7f && code <= 0x9f)
  })
  return control ? undefined : trimmed
}

export const FRAUD_REASON_REQUIRED = `Escribe el motivo en una línea, de ${MIN_FRAUD_REASON} a ${MAX_FRAUD_REASON} caracteres. Queda en el registro de la marca.`

/** What the mark does to this sign-up, said before the command. */
export function fraudConsequences(signup: WaitlistSignup): string[] {
  const consequences: string[] = []
  if (signup.founding_number !== null) {
    consequences.push(
      signup.has_space_account
        ? `Pierde el número ${signup.founding_number} de Founding Member. Ya tiene cuenta, así que nadie lo hereda: el número queda sin dueño.`
        : `Pierde el número ${signup.founding_number} de Founding Member, que pasa a la siguiente persona confirmada que espera uno.`,
    )
  } else {
    consequences.push('No recibirá un número de Founding Member.')
  }
  consequences.push(
    'Queda registrado con tu nombre y con el motivo. La marca se puede quitar después.',
  )
  return consequences
}

/** What happened, read from the sign-up as it was before the mark. */
export function fraudOutcomeMessage(before: WaitlistSignup): string {
  const parts = [`La inscripción de ${before.name} quedó marcada como fraude.`]
  if (before.founding_number !== null) {
    parts.push(
      before.has_space_account
        ? `Perdió el número ${before.founding_number} de Founding Member, que queda sin dueño.`
        : `Su número ${before.founding_number} quedó libre para la siguiente persona confirmada.`,
    )
  }
  return parts.join(' ')
}

export const WITHDRAWAL_REASON_REQUIRED = `Escribe el motivo en una línea, de ${MIN_FRAUD_REASON} a ${MAX_FRAUD_REASON} caracteres. Queda en el registro de por qué se quitó la marca.`

/** What taking the mark back does to this sign-up, said before the command. */
export function withdrawalConsequences(signup: WaitlistSignup): string[] {
  const consequences: string[] = []
  // A withheld number went to nobody, so it is the one that comes back.
  const withheld = signup.fraud?.withheld_founding_number ?? null
  if (withheld !== null) {
    consequences.push(`Recupera el número ${withheld} de Founding Member, que nadie más tomó.`)
  } else {
    consequences.push(
      signup.confirmed_at === null
        ? 'Podrá recibir un número de Founding Member cuando confirme su correo.'
        : 'Vuelve a la fila de Founding Members y recibe el siguiente número que quede libre; el que tenía antes de la marca no se le reserva.',
    )
  }
  consequences.push('Queda registrado con tu nombre y con el motivo.')
  return consequences
}

/** What happened, read from the sign-up as the answer left it. */
export function withdrawalOutcomeMessage(after: WaitlistSignup): string {
  const parts = [`Se quitó la marca de fraude de la inscripción de ${after.name}.`]
  if (after.founding_number !== null) {
    parts.push(`Recibió el número ${after.founding_number} de Founding Member.`)
  } else if (after.confirmed_at !== null) {
    parts.push('Espera el siguiente número de Founding Member que quede libre.')
  }
  return parts.join(' ')
}

export function waitlistMessage(code: string): string {
  const messages: Record<string, string> = {
    forbidden:
      'Tu sesión no tiene vigente el deber que permite ver la lista de espera: administrar lo comercial de la plataforma. Los deberes llegan con el rol de administrador: si se negó, tu rol ya no está vigente y otro administrador debe otorgártelo de nuevo.',
    'invalid-request':
      'Alguno de los filtros no se pudo leer. Se rechaza en vez de ignorarlo, porque ignorarlo ampliaría la búsqueda.',
    'validation-failed': 'La búsqueda no cumple el contrato. Revisa lo que escribiste.',
    unauthenticated: 'Tu sesión terminó. Vuelve a iniciar sesión.',
    'upstream-unavailable': 'El servicio no respondió. Reintenta en un momento.',
    'network-unavailable': 'No hay conexión con el API.',
  }
  return messages[code] ?? 'No se pudo leer la lista de espera.'
}

export function fraudMessage(code: string): string {
  const messages: Record<string, string> = {
    forbidden:
      'Tu sesión no tiene vigente el deber que permite marcar fraude: administrar lo comercial de la plataforma.',
    'not-found': 'Esta inscripción ya no está en la lista: la persona pudo haberse retirado.',
    conflict: 'Esta inscripción ya estaba marcada como fraude. Recarga la lista para verla al día.',
    'validation-failed': FRAUD_REASON_REQUIRED,
    'invalid-request': 'La orden no se pudo leer. Recarga la pantalla e inténtalo de nuevo.',
    'idempotency-in-progress':
      'La marca anterior todavía se está procesando. Espera un momento y reintenta.',
    unauthenticated: 'Tu sesión terminó. Vuelve a iniciar sesión.',
    'upstream-unavailable': 'El servicio no respondió. Reintenta: la marca no se hará dos veces.',
    'network-unavailable':
      'No hay conexión con el API. Reintenta: si la marca ya se había hecho, no se hará dos veces.',
  }
  return messages[code] ?? 'No se pudo marcar la inscripción.'
}

export function withdrawalMessage(code: string): string {
  const messages: Record<string, string> = {
    forbidden:
      'Tu sesión no tiene vigente el deber que permite quitar una marca de fraude: administrar lo comercial de la plataforma.',
    'not-found': 'Esta inscripción ya no está en la lista: la persona pudo haberse retirado.',
    conflict:
      'Esta inscripción ya no estaba marcada como fraude. Recarga la lista para verla al día.',
    'validation-failed': WITHDRAWAL_REASON_REQUIRED,
    'invalid-request': 'La orden no se pudo leer. Recarga la pantalla e inténtalo de nuevo.',
    'idempotency-in-progress':
      'La orden anterior todavía se está procesando. Espera un momento y reintenta.',
    unauthenticated: 'Tu sesión terminó. Vuelve a iniciar sesión.',
    'upstream-unavailable':
      'El servicio no respondió. Reintenta: la marca no se quitará dos veces.',
    'network-unavailable':
      'No hay conexión con el API. Reintenta: si la marca ya se había quitado, no se quitará dos veces.',
  }
  return messages[code] ?? 'No se pudo quitar la marca de fraude.'
}
