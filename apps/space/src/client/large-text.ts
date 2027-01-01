/**
 * When the person's text size asks for another layout, and not only for more height.
 *
 * From here on, what shared one line no longer fits on it. The design system stacks its
 * own pieces at the same size (`BEFORE_AFTER_STACK_SCALE`).
 */

export const LARGE_TEXT_SCALE = 1.3

export function isLargeText(fontScale: number): boolean {
  // Android keeps its text size in 32 bits, so its own step of 1.3 arrives just under 1.3.
  return fontScale >= Math.fround(LARGE_TEXT_SCALE)
}
