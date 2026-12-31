/**
 * The open consent bar floats over the bottom edge, and the page gains room at its end
 * so nothing under the bar is out of reach. The setup is exactly as tall as the window,
 * so on a desktop that room comes from its column of questions and never from the page.
 */
import { expect, test, type Page } from '@playwright/test'

import { chooseWork, nameSpace, newcomer, presentYourself } from './setup-steps'
import { installStudioApiMock } from './studio-api-mock'

async function openLongestQuestion(page: Page) {
  await installStudioApiMock(page, newcomer(), { consent: 'undecided' })
  await page.goto('/app')
  await expect(page.getByText('Analítica opcional')).toBeVisible()
  await chooseWork(page, 'solo')
  await nameSpace(page, 'Laura Coach')
  await presentYourself(page)
}

/** Whether the last way out of the question can be brought clear of the bar. */
async function backClearsTheBar(page: Page): Promise<boolean> {
  const back = page.getByRole('button', { name: 'Atrás' })
  await page.locator('[data-setup-ask]').evaluate((ask) => {
    ask.scrollTo({ top: ask.scrollHeight })
    window.scrollTo({ top: document.documentElement.scrollHeight })
  })
  const [backBox, barBox] = await Promise.all([
    back.boundingBox(),
    page.locator('[data-analytics-panel]').boundingBox(),
  ])
  return Boolean(backBox && barBox && backBox.y + backBox.height <= barBox.y)
}

test('the open consent bar does not make the setup scroll on a desktop', async ({ page }) => {
  await openLongestQuestion(page)

  const spill = await page.evaluate(
    () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
  )
  expect(spill).toBeLessThanOrEqual(0)
})

for (const { name, viewport } of [
  { name: 'a desktop', viewport: { width: 1440, height: 900 } },
  { name: 'a short laptop', viewport: { width: 1280, height: 620 } },
  { name: 'a phone', viewport: { width: 390, height: 844 } },
]) {
  test(`every answer stays within reach of the bar on ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await openLongestQuestion(page)

    expect(await backClearsTheBar(page)).toBe(true)
  })
}
