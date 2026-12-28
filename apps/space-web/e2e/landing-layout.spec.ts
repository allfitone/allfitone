/** Nothing on the landing or the waitlist leaves the screen or its own box, at any width. */
import { expect, test } from '@playwright/test'

import { crowdedTitles, escapedElements, LAYOUT_WIDTHS } from './landing-measures'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

for (const path of ['/es', '/en', '/es/waitlist', '/en/waitlist']) {
  test(`every element of ${path} stays in its box`, async ({ page }) => {
    await page.goto(path)
    await page.evaluate(() => document.fonts.ready)
    expect(await crowdedTitles(page)).toEqual([])

    for (const width of LAYOUT_WIDTHS) {
      await page.setViewportSize({ width, height: 800 })
      await expect
        .poll(() => escapedElements(page), { message: `at ${String(width)}px`, timeout: 2_000 })
        .toEqual([])
    }
  })
}
