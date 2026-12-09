/**
 * The open consent bar floats over the bottom edge, and the page gains room at
 * its end so nothing under the bar is out of reach. That room must not turn a
 * screen that fits the window into one that scrolls: the setup frame is already
 * at least as tall as the window, so room added below it was pure scroll, and
 * «Tu espacio está listo» scrolled into an empty band under its own panel.
 */
import { expect, test, type Page } from '@playwright/test'

import { createStudioApiFixture, installStudioApiMock } from './studio-api-mock'

// Tall enough that the ready step fits with the bar open over it.
const ROOMY = { width: 1440, height: 1200 }

async function verticalScroll(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
  )
}

async function openReadyStep(page: Page) {
  await page.setViewportSize(ROOMY)
  await installStudioApiMock(page, createStudioApiFixture(), { consent: 'undecided' })
  await page.goto('/app')
  await page.getByRole('button', { name: /Trabajo por mi cuenta/ }).click()
  await page.getByLabel('Nombre visible').fill('Estudio de Ada')
  await page.getByRole('button', { name: 'Crear mi espacio' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /Tu espacio está listo/ })).toBeVisible()
  await expect(page.getByText('Analítica opcional')).toBeVisible()
}

test('the open consent bar does not make a setup step that fits scroll', async ({ page }) => {
  await openReadyStep(page)

  expect(await verticalScroll(page)).toBeLessThanOrEqual(0)
})

test('the setup step still ends clear of the open consent bar', async ({ page }) => {
  await openReadyStep(page)

  const enter = page.getByRole('button', { name: 'Entrar al workspace' })
  const bar = page.locator('[data-analytics-panel]')
  const panel = page.locator('[data-slot="setup-panel"]')
  const [panelBox, barBox, enterBox] = await Promise.all([
    panel.boundingBox(),
    bar.boundingBox(),
    enter.boundingBox(),
  ])
  expect(panelBox && barBox && enterBox).toBeTruthy()
  if (!panelBox || !barBox || !enterBox) return
  expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(barBox.y)
  expect(enterBox.y + enterBox.height).toBeLessThanOrEqual(barBox.y)
})
