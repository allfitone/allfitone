/**
 * How much the assistant does for a professional in a gym, in words.
 *
 * `HU-STUDIO-091`. Three levels, and two people who choose: the professional
 * for themselves in «Mi cuenta», and the owner for the whole team as a ceiling.
 * What counts is the lower of the two, which the server answers as
 * `effective_level`; this module only says it.
 *
 * The screen never computes who may raise what. A level above the gym's
 * maximum is a `409` at the server, so the control does not offer it, and says
 * whose decision that is.
 */
import type { AssistantLevel, OrganizationRole, ProfessionalAssistantLevel } from './studio-api'

const SET_ASSISTANT_MAXIMUM = 'set_assistant_maximum'

const RANK: Readonly<Record<AssistantLevel, number>> = { off: 0, flags: 1, proposes: 2 }

/** In the order a person raises them, which is the order the control shows. */
export const ASSISTANT_LEVELS: readonly { value: AssistantLevel; label: string }[] = [
  { value: 'off', label: 'Apagado' },
  { value: 'flags', label: 'Avisa' },
  { value: 'proposes', label: 'Avisa y propone' },
]

export function isAssistantLevel(value: unknown): value is AssistantLevel {
  return ASSISTANT_LEVELS.some((level) => level.value === value)
}

export function assistantLevelLabel(level: AssistantLevel): string {
  return ASSISTANT_LEVELS.find((entry) => entry.value === level)?.label ?? level
}

/** Whether the gym lets a professional choose this level. */
export function levelWithinMaximum(level: AssistantLevel, maximum: AssistantLevel): boolean {
  return RANK[level] <= RANK[maximum]
}

/** What a professional's own level means for them, said to them. */
export function ownLevelSentence(level: AssistantLevel): string {
  if (level === 'off') {
    return 'Spot no te avisa ni te propone nada aquí. A tus clientes les sigue avisando igual.'
  }
  if (level === 'flags') {
    return 'Spot te avisa lo que ve. Lo que sería una propuesta te llega como aviso.'
  }
  return 'Spot te avisa y te deja cambios listos para que los confirmes.'
}

/**
 * The gym holds them under what they chose: said, with what they get meanwhile.
 * `null` when their own choice is what counts.
 */
export function heldByGymSentence(
  level: ProfessionalAssistantLevel,
  organizationName: string,
): string | null {
  if (level.effective_level === level.level) return null
  const ceiling = assistantLevelLabel(level.maximum_level)
  if (level.maximum_level === 'off') {
    return `${organizationName} tiene a Spot apagado para todo el equipo. Tu elección queda guardada para cuando lo enciendan.`
  }
  return `${organizationName} permite como máximo «${ceiling}». Tu elección queda guardada para cuando lo suban.`
}

/** What the team's ceiling means, said to the owner who sets it. */
export function teamMaximumSentence(level: AssistantLevel): string {
  if (level === 'off') {
    return 'Spot no avisa ni propone nada al equipo. A las personas que entrenan les sigue avisando igual.'
  }
  if (level === 'flags') {
    return 'Spot avisa al equipo y no deja cambios listos para confirmar.'
  }
  return 'Spot avisa y deja cambios listos para confirmar. Cada profesional puede bajarlo para sí.'
}

/** Only the owner holds it: one row in the catalogue, and the route demands it. */
export function canSetAssistantMaximum(
  roles: readonly string[],
  catalog: readonly OrganizationRole[] | undefined,
): boolean {
  if (!catalog?.length) return false
  return roles.some((role) =>
    catalog
      .find((entry) => entry.code === role)
      ?.capabilities.some((capability) => capability.code === SET_ASSISTANT_MAXIMUM),
  )
}

export function levelFailure(status: number): string {
  if (status === 409) {
    return 'La organización bajó su máximo mientras elegías. Mira de nuevo lo que permite.'
  }
  if (status === 403) return 'Tu membresía en esta organización ya no lo permite.'
  return 'No se pudo guardar. No cambió nada, así que puedes intentarlo otra vez.'
}
