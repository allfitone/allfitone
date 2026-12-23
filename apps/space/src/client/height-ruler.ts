/**
 * The height screen opened from «Datos fitness», minus the rendering.
 *
 * TestFlight found the «Estatura» row opening «Cuerpo», which records weight, measures
 * and photos but never height, so height could not be changed after the onboarding.
 * The screen that replaces it draws a body outline that stands still, a mark fixed on
 * its crown, and a ruler that slides under the mark. Moving the ruler rather than the
 * mark is the point: the mark and the head always agree, and the gesture is the one the
 * onboarding wheel already taught.
 *
 * **The outline is the library's, not a drawing of ours.** It is the same front outline
 * the muscle figure uses, so the crown is not at the top of its box: `HEAD_TOP` is where
 * it sits, measured from the library paths, and the test pins it.
 *
 * The ruler's offset and the value it reads are one function and its inverse, so a
 * resting scroll can never disagree with what is saved. Units and conversion are
 * `measures-form.ts`'s; the value is held in canonical centimetres and only drawn in
 * the unit shown.
 */

import type { BodyDeclaration } from './body'
import { displayIn, formatInches, SCALES, type LengthUnit } from './measures-form'

export type FigureSex = 'male' | 'female'

/** Where the crown sits, as a share of the wrapper's box height. Measured, not chosen. */
export const HEAD_TOP: Readonly<Record<FigureSex, number>> = { female: 0.0835, male: 0.1152 }

/** Points between two ticks: one centimetre, or one inch. */
export const TICK_GAP = 8

/** Only a declared male body draws the male outline; declining is not a third body. */
export function figureSex(sex: string | null | undefined): FigureSex {
  return sex === 'male' ? 'male' : 'female'
}

/** How far down the figure's box the mark sits, in points. */
export function markOffset(sex: FigureSex, figureHeight: number): number {
  return HEAD_TOP[sex] * figureHeight
}

/** The scroll offset that rests `value` under the mark. The tallest value is at the top. */
export function offsetFor(value: number, unit: LengthUnit): number {
  return (SCALES[unit].max - value) * TICK_GAP
}

/** What the ruler reads under the mark at `offset`, held inside the scale. */
export function valueAt(offset: number, unit: LengthUnit): number {
  const { min, max } = SCALES[unit]
  const read = max - Math.round(offset / TICK_GAP)
  return Math.min(max, Math.max(min, read))
}

export type Tick =
  | { readonly kind: 'major'; readonly label: string }
  | { readonly kind: 'mid' }
  | { readonly kind: 'minor' }

/** Every ten centimetres or every foot is labelled; every five, or half a foot, is longer. */
export function tickFor(value: number, unit: LengthUnit): Tick {
  const major = unit === 'cm' ? 10 : 12
  if (value % major === 0) {
    return { kind: 'major', label: unit === 'cm' ? String(value) : formatInches(value) }
  }
  return value % (major / 2) === 0 ? { kind: 'mid' } : { kind: 'minor' }
}

/** What the screen sends: what she read, in the unit she read it in; the database converts. */
export function heightDeclaration(
  canonical: number,
  unit: LengthUnit,
  measuredOn: string,
): BodyDeclaration {
  return {
    metric_code: 'body_height',
    value: displayIn(canonical, unit),
    unit,
    measured_on: measuredOn,
  }
}
