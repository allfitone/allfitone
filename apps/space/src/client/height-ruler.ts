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
 * the muscle figure uses, and it stops at the ears: the head and the hair are parts of
 * their own, which `headPaths` brings. The crown is not at the top of the box either:
 * `HEAD_TOP` is where the hair ends, measured from the library paths.
 *
 * The ruler's offset and the value it reads are one function and its inverse, so a
 * resting scroll can never disagree with what is saved. Units and conversion are
 * `measures-form.ts`'s; the value is held in canonical centimetres and only drawn in
 * the unit shown.
 */

import { bodyFemaleFront } from 'react-native-body-highlighter/dist/assets/bodyFemaleFront'
import { bodyFront } from 'react-native-body-highlighter/dist/assets/bodyFront'

import type { BodyDeclaration } from './body'
import { displayIn, formatInches, SCALES, type LengthUnit } from './measures-form'

export type FigureSex = 'male' | 'female'

/** Where the crown sits, as a share of the wrapper's box height. Measured, not chosen. */
export const HEAD_TOP: Readonly<Record<FigureSex, number>> = { female: 0.026, male: 0.0666 }

/** Points between two ticks: one centimetre, or one inch. */
export const TICK_GAP = 8

/** Only a declared male body draws the male outline; declining is not a third body. */
export function figureSex(sex: string | null | undefined): FigureSex {
  return sex === 'male' ? 'male' : 'female'
}

/** The head and the hair, seen from the front, as the paths that draw them. */
export function headPaths(sex: FigureSex): readonly string[] {
  const parts = sex === 'male' ? bodyFront : bodyFemaleFront
  return parts
    .filter(({ slug }) => slug === 'head' || slug === 'hair')
    .flatMap(({ path }) => path?.common ?? [])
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

export type RulerRow = { readonly value: number; readonly selectable: boolean }

export type RulerLayout = {
  readonly paddingTop: number
  readonly paddingBottom: number
  readonly above: number
  readonly below: number
  readonly rows: readonly RulerRow[]
}

/**
 * The rows the ruler draws. Past either end of the scale it keeps drawing ticks that
 * cannot be chosen, so at 130 cm the window is still full of ruler, not empty padding.
 */
export function rulerLayout(unit: LengthUnit, mark: number, windowHeight: number): RulerLayout {
  const { min, max } = SCALES[unit]
  const above = Math.floor(mark / TICK_GAP)
  // The shortest row's own gap is part of the window under the mark.
  const rest = Math.max(0, windowHeight - mark - TICK_GAP)
  const below = Math.floor(rest / TICK_GAP)
  const rows = Array.from({ length: above + (max - min + 1) + below }, (_, index) => {
    const value = max + above - index
    return { value, selectable: value >= min && value <= max }
  })
  return {
    paddingTop: mark - above * TICK_GAP,
    paddingBottom: rest - below * TICK_GAP,
    above,
    below,
    rows,
  }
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
