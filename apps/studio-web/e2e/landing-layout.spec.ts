/** Nothing on the landing leaves the screen or its own box, at any width. */
import { expect, test } from '@playwright/test'

import { crowdedTitles, escapedElements, LAYOUT_WIDTHS } from './landing-measures'
import { createStudioApiFixture, installStudioApiMock } from './studio-api-mock'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

for (const locale of ['es', 'en']) {
  test(`every element of the ${locale} landing stays in its box`, async ({ page }) => {
    await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))
    await page.goto(`/${locale}`)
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
