/**
 * When the row behind a floating button turns solid, so no text is read through it.
 *
 * The screens that open on a photograph keep their button fixed over it. Once the
 * photograph has scrolled away, the text passed under the button (TECH-464).
 */

/** How many points of scroll the row takes from clear to solid. */
const FADE = 40

/** The scroll offsets where the row starts to show, and where it is solid. */
export function barFade(
  textTop: number,
  barHeight: number,
): readonly [from: number, solid: number] {
  const solid = Math.max(1, textTop - barHeight)
  return [Math.max(0, solid - FADE), solid]
}
