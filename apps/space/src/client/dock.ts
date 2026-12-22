/**
 * Where the floating tab bar sits, and how high something must float to clear it.
 *
 * One place for both, so a toast cannot drift behind the bar again: it was placed from the
 * screen's edge while the bar stood on the safe area, and on a phone with a home indicator
 * the two met.
 *
 * The same rule places every other bar or card anchored at the bottom, because the bottom
 * inset means two things: on iPhone a strip holding the home indicator, on Android the
 * navigation bar itself. Standing on the inset looked right on the first and stuck to the
 * buttons on the second (TECH-368).
 */

import type { PlatformOSType } from 'react-native'

/** The bar's height. */
export const DOCK_HEIGHT = 70

/** The least room between something floating at the bottom and what lies under it. */
const FLOAT_GAP = 12

/**
 * What a card floating at the bottom keeps above the safe area. On iPhone the inset holds
 * only the home indicator, so the card may stand on it; on Android it is the navigation
 * bar itself, and a card standing on it reads as stuck to it.
 */
export const floatingLift = (os: PlatformOSType): number => (os === 'android' ? FLOAT_GAP : 0)

/** Where something anchored at the bottom stands: above the safe area, never closer than 12. */
export const bottomClearance = (insetBottom: number, os: PlatformOSType): number =>
  Math.max(insetBottom + floatingLift(os), FLOAT_GAP)

/** The bar's distance from the bottom edge. */
export const dockBottom = bottomClearance

/** The bottom of something that floats above the bar, with a gap between them. */
export const aboveDock = (insetBottom: number, os: PlatformOSType, gap = FLOAT_GAP): number =>
  dockBottom(insetBottom, os) + DOCK_HEIGHT + gap

/** The room scrolling content keeps between its last row and the bar. */
const CONTENT_GAP = 24

/**
 * Where scrolling content must end on a screen that runs under the bar. The bar stands on
 * Android's navigation bar, so its height alone left the last row behind it (TECH-407).
 */
export const contentAboveDock = (insetBottom: number, os: PlatformOSType): number =>
  aboveDock(insetBottom, os, CONTENT_GAP)

/** The bar's inner padding, either side of the four columns. */
export const BAR_PADDING = 2

/** What the drop is made of: Liquid Glass where the phone draws it and the person wants it. */
export function dropMaterial(input: {
  readonly liquidGlass: boolean
  readonly reduceTransparency: boolean
}): 'glass' | 'tint' {
  return input.liquidGlass && !input.reduceTransparency ? 'glass' : 'tint'
}

/** Where the drop's left edge sits over a tab, in a bar of some width and columns. */
export function dropOffset(index: number, width: number, count: number): number {
  'worklet'
  return BAR_PADDING + index * ((width - BAR_PADDING * 2) / count)
}

/** The tab a drop released at some offset lands on: the nearest column, inside the bar. */
export function nearestTab(offset: number, width: number, count: number): number {
  'worklet'
  const column = (width - BAR_PADDING * 2) / count
  return Math.min(count - 1, Math.max(0, Math.round((offset - BAR_PADDING) / column)))
}

/** How much a drop moving at some speed (points per second) stretches: 0 resting, 1 at most. */
export function stretchFor(velocity: number): number {
  'worklet'
  return Math.min(1, Math.abs(velocity) / 2400)
}

/** Whether a touch at some offset lands on the drop, with 12 points of room either side. */
export function onDrop(touch: number, dropLeft: number, dropWidth: number): boolean {
  'worklet'
  return touch >= dropLeft - 12 && touch <= dropLeft + dropWidth + 12
}

/** The tab under a touch at some point across the bar, clamped to the bar's ends. */
export function tabAt(touch: number, width: number, count: number): number {
  'worklet'
  const column = (width - BAR_PADDING * 2) / count
  return Math.min(count - 1, Math.max(0, Math.floor((touch - BAR_PADDING) / column)))
}

/**
 * How much a drop sent along the bar stretches in a frame where it moved `delta` points
 * in `ms` milliseconds: with its speed, so it is longest mid-way and gathers as it lands.
 */
export function travelStretch(delta: number, ms: number): number {
  'worklet'
  if (ms <= 0) return 0
  return Math.min(1, Math.abs((delta / ms) * 1000) / 1600)
}
