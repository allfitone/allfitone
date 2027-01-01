/**
 * The row of a floating button over a screen that scrolls (TECH-464). Seen on a phone: the
 * description of a programme passed under the back button, and neither could be read.
 */

import { describe, expect, test } from 'bun:test'

import { barFade } from './floating-bar'

const BAR = 96

describe('when the row of a floating button turns solid', () => {
  test('T-SPC-UNIT-1064 it is solid by the time the first text reaches it', () => {
    for (const textTop of [180, 250, 400]) {
      const [, solid] = barFade(textTop, BAR)
      expect(textTop - solid).toBeGreaterThanOrEqual(BAR)
    }
  })

  test('T-SPC-UNIT-1065 at rest it is clear, also when the text starts right under it', () => {
    for (const textTop of [BAR - 10, BAR, BAR + 4, 250]) {
      const [from, solid] = barFade(textTop, BAR)
      expect(from).toBeGreaterThanOrEqual(0)
      // Two equal ends would leave nothing to fade between.
      expect(solid).toBeGreaterThan(from)
    }
  })
})
