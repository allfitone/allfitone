/**
 * What the assistant advised a client during a session, as her coach reads it
 * (HU-STUDIO-096): on which set, what it said and what she did with it.
 *
 * An advice she did not answer says nothing of that: she may not have seen it.
 */

import type { ClientSessionTip } from './studio-api'

/** «Press de banca · serie 2»: the last set done when it was said. */
export function tipMoment(tip: ClientSessionTip): string {
  return tip.after_set === 0
    ? `${tip.movement_name} · al empezar`
    : `${tip.movement_name} · después de la serie ${String(tip.after_set)}`
}

export function tipLine(tip: ClientSessionTip): string {
  const load = mass(tip.load_value, tip)
  const suggested = tip.suggested_load_value === null ? '' : mass(tip.suggested_load_value, tip)
  const said: Record<ClientSessionTip['kind'], string> = {
    start: `La última vez hizo todas las series con ${load}. Spot sugirió probar ${suggested}.`,
    raise: `${done(tip, load)} Spot sugirió subir a ${suggested}.`,
    lower: `${done(tip, load)} Spot sugirió bajar a ${suggested}.`,
    hold: `${done(tip, load)} Spot sugirió quedarse en ${load}.`,
    rest: `${done(tip, load)} Había descansado poco: Spot sugirió descansar lo que pide la rutina y repetir con ${load}.`,
    aim: `Spot sugirió hacer una repetición más que la última vez con ${load}.`,
    improved: `${done(tip, load)} Spot le dijo que mejoró frente a la última vez.`,
    record: `${done(tip, load)} Spot le avisó que estaba cerca de su mejor serie con esa carga.`,
  }
  return said[tip.kind]
}

export function tipAnswer(tip: ClientSessionTip): string | null {
  if (tip.answer === 'used') return 'Lo usó'
  return tip.answer === 'kept' ? 'Siguió igual' : null
}

function done(tip: ClientSessionTip, load: string): string {
  if (tip.achieved_reps === null) return ''
  const reps =
    tip.achieved_reps === 1 ? '1 repetición' : `${String(tip.achieved_reps)} repeticiones`
  const asked = tip.target_reps === null ? '' : ` de ${String(tip.target_reps)}`
  return asked === ''
    ? `Hizo ${reps} con ${load}.`
    : `Hizo ${String(tip.achieved_reps)}${asked} repeticiones con ${load}.`
}

function mass(value: number, tip: ClientSessionTip): string {
  return `${value.toLocaleString('es-CO', { maximumFractionDigits: 2 })} ${tip.load_unit_code}`
}
