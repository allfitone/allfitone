/**
 * TECH-403 — presentation rules for activating a gym created in Studio.
 *
 * **Say what it cannot do yet, not only that it waits.** A waiting gym builds its
 * catalogue, programmes, sites and team like any other. What waits is everything a
 * client brings: Pro, and the data she shares. An operator who reads only «pendiente»
 * cannot tell a broken gym from a new one.
 *
 * **Check before letting it in.** Anybody can create a gym in Studio under any name, so
 * the reason this command exists is to look first. The copy says so beside the button.
 *
 * **Nothing to undo.** Activating lets the gym take clients from then on. Stopping it
 * later is suspending, a different decision with its own panel.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import { dutyLabel, formatInstant } from './platform-access'

export type OrganizationActivation = AllfitV1Schemas['OrganizationActivation']

export const WHAT_ACTIVATING_DOES =
  'Activarlo le permite invitar clientes, que reciben Pro por el gimnasio y le comparten los datos que acepten. Cualquiera puede crear un gimnasio en Studio con cualquier nombre: revisa que sea real antes de activarlo.'

export const ACTIVATION_OUTCOME = 'Listo: el gimnasio ya puede invitar clientes.'

/** Only a gym created in Studio ever waited; one Allfit created has nothing to show. */
export function showsActivation(activation: OrganizationActivation): boolean {
  return activation.requested_at !== null
}

/** What is true right now, in one sentence. */
export function activationState(activation: OrganizationActivation): string {
  if (activation.awaiting_activation) {
    const since = activation.requested_at ? ` el ${formatInstant(activation.requested_at)}` : ''
    return `Se creó en Studio${since} y espera a Allfit One. Ya arma su catálogo, programas, sedes y equipo, pero no puede invitar clientes, dar Pro ni pedir datos hasta que lo actives.`
  }
  return activation.activated_at
    ? // A time ends in «p. m.», so a period after it would print two.
      `Recibe clientes como cualquier gimnasio. Activado el ${formatInstant(activation.activated_at)}`
    : 'Recibe clientes como cualquier gimnasio.'
}

export function activationMessage(code: string): string {
  const messages: Record<string, string> = {
    forbidden: `Activar un gimnasio pide el deber «${dutyLabel('manage_organization_lifecycle')}». Los deberes llegan con el rol de administrador: si se negó, tu rol ya no está vigente y otro administrador debe otorgártelo de nuevo.`,
    'not-found': 'Ese gimnasio no existe.',
    'invalid-request': 'La petición no llevaba lo necesario para identificar la orden.',
    unauthenticated: 'Tu sesión terminó. Vuelve a iniciar sesión.',
    'upstream-unavailable': 'El servicio no respondió. El gimnasio no cambió de estado.',
    'network-unavailable': 'No hay conexión con el API. El gimnasio no cambió de estado.',
  }
  return messages[code] ?? 'No se pudo activar el gimnasio.'
}
