/**
 * Asking a client for more than she shares: `HU-STUDIO-095`.
 *
 * The rules are the server's (`OP-PRV-026`, `OP-PRV-027`). What lives here is
 * how the screen reads their answer and the words it says, which is the part a
 * coach meets:
 *
 * - **Only more than she shares may be asked.** The server says which levels
 *   are still open per category, so nothing here decides it again.
 * - **Asking changes nothing.** She answers in her app, each permission on its
 *   own, and until then he reads and does exactly what he did.
 * - **One request waits at a time**, for seven days.
 * - **A no closes that category for thirty days.** The server says until when;
 *   the screen says it rather than hiding the category without a reason.
 *
 * The levels keep Studio's two words, «leer» and «registrar», the ones her card
 * and the invitation already use.
 */

import {
  StudioApiError,
  type AccessLevel,
  type InformationCategory,
  type RelationshipScopeRequestState,
  type RequestableScope,
  type ScopeCode,
  type ScopeRequest,
  type ScopeRequestCreate,
} from './studio-api'

export type ScopeAsk = ScopeRequestCreate['scopes'][number]

/** What the form holds: the level chosen for each category that is ticked. */
export type ScopeRequestDraft = Readonly<Partial<Record<ScopeCode, AccessLevel>>>

const DAY = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium' })

export function requestDay(instant: string): string {
  return DAY.format(new Date(instant))
}

/** Still closed after a no or a withdrawal. The server keeps the date. */
export function isBlocked(scope: RequestableScope, now: Date): boolean {
  return scope.blocked_until !== null && new Date(scope.blocked_until).getTime() > now.getTime()
}

/** What may be asked now, in the catalogue's order. */
export function askableScopes(
  state: RelationshipScopeRequestState,
  now: Date,
): readonly RequestableScope[] {
  return state.scopes.filter(
    (scope) => scope.requestable_access_levels.length > 0 && !isBlocked(scope, now),
  )
}

/** What she said no to, or took back, too recently to be asked again. */
export function blockedScopes(
  state: RelationshipScopeRequestState,
  now: Date,
): readonly RequestableScope[] {
  return state.scopes.filter(
    (scope) => scope.requestable_access_levels.length > 0 && isBlocked(scope, now),
  )
}

/**
 * The level a category starts at when it is ticked: the lowest still open.
 *
 * Where she already shares reading, the only thing left to ask is the raise, so
 * that is what a tick means there. Where she shares nothing, asking to read is
 * the smaller thing to ask of her, and the coach raises it on purpose.
 */
export function defaultLevel(scope: RequestableScope): AccessLevel {
  return scope.requestable_access_levels.includes('read') ? 'read' : 'contribute'
}

/** The level in the coach's words, as the thing being asked for. */
export function askedLevelLabel(level: AccessLevel): string {
  return level === 'contribute' ? 'Leer y registrar' : 'Solo leer'
}

/** The same, for a line that names what a category is being raised from. */
export function askLine(
  name: string,
  level: AccessLevel,
  shared: AccessLevel | null | undefined,
): string {
  if (level === 'contribute' && shared === 'read') {
    return `${name}: subir de solo leer a leer y registrar`
  }
  return `${name}: ${askedLevelLabel(level).toLowerCase()}`
}

export function scopeName(
  code: ScopeCode,
  state: RelationshipScopeRequestState | undefined,
  catalog: readonly InformationCategory[] | undefined,
): string {
  return (
    catalog?.find((category) => category.scope_code === code)?.display_name ??
    state?.scopes.find((scope) => scope.scope_code === code)?.display_name ??
    code
  )
}

/** The body of the command: what is ticked, in the catalogue's order. */
export function scopeRequestBody(
  draft: ScopeRequestDraft,
  state: RelationshipScopeRequestState,
): ScopeRequestCreate {
  return {
    scopes: state.scopes.flatMap((scope) => {
      const level = draft[scope.scope_code]
      return level ? [{ scope_code: scope.scope_code, access_level: level }] : []
    }),
  }
}

/** Whether the request that waits already asks for this, at this level or above. */
export function waitsFor(state: RelationshipScopeRequestState | undefined, ask: ScopeAsk): boolean {
  return (
    state?.pending?.options.some(
      (option) =>
        option.scope_code === ask.scope_code &&
        (option.access_level === ask.access_level || option.access_level === 'contribute'),
    ) ?? false
  )
}

/** Her answers, accepted first: what he can now do reads before what he cannot. */
export function answeredOptions(request: ScopeRequest): {
  accepted: ScopeRequest['options']
  declined: ScopeRequest['options']
} {
  return {
    accepted: request.options.filter((option) => option.decision === 'accepted'),
    declined: request.options.filter((option) => option.decision !== 'accepted'),
  }
}

/** Her answer to one thing asked, as a sentence that wraps on a phone. */
export function answerLine(
  name: string,
  level: AccessLevel,
  decision: ScopeRequest['options'][number]['decision'],
): string {
  const asked = `${name} (${askedLevelLabel(level).toLowerCase()})`
  return decision === 'accepted' ? `Aceptó ${asked}` : `No aceptó ${asked}`
}

/**
 * What the dialog says before the click. None of it is on the form.
 *
 * The third line is only said when it is true: a request for one thing does not
 * need the reminder that she answers each on its own.
 */
export function requestConsequences(asked: number): readonly string[] {
  return [
    'Lo ve en su app y lo decide ella. Mientras no responda, sigues viendo y haciendo lo mismo que hoy.',
    'Solo puede esperar una solicitud a la vez: hasta que responda, o pasen siete días, no le puedes pedir otra cosa.',
    ...(asked > 1
      ? ['Responde cada permiso por separado, así que puede aceptar unos y otros no.']
      : []),
    'Si dice que no, no se le puede volver a pedir lo mismo durante treinta días.',
  ]
}

/** Why the request did not go out, in words the coach can act on. */
export function scopeRequestFailure(error: unknown): string {
  if (!(error instanceof StudioApiError)) {
    return 'La conexión falló y no se le pidió nada. Puedes volver a intentarlo.'
  }
  if (error.status === 409) {
    return 'No se le pudo pedir: ya hay una solicitud esperando su respuesta, o dijo que no a esto hace menos de treinta días. Vuelve a cargar para ver cómo está.'
  }
  if (error.status === 422) {
    return 'Ya comparte eso, o ese nivel no se puede pedir para esa categoría. Vuelve a cargar para ver qué se le puede pedir ahora.'
  }
  if (error.status === 403) {
    return 'Pedir permisos es de quien la atiende y puede invitar clientes. Tu membresía no lo permite aquí.'
  }
  if (error.status === 404) {
    return 'No encontramos a esta persona entre las que atiendes.'
  }
  return 'No se le pudo pedir en este momento y no cambió nada. Puedes volver a intentarlo.'
}
