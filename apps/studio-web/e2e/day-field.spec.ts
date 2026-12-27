import { expect, test, type Page } from '@playwright/test'

import { typed } from './day-field'
import { DESKTOP, MOBILE, SCREENS, openScreen, type Screen } from './screens'

/*
 * The date field every Studio form uses, driven through two of them. What each
 * form does with its day is in that form's own spec.
 */

function screen(stories: string): Screen {
  const found = SCREENS.find((entry) => entry.stories === stories)
  if (!found) throw new Error(`no screen «${stories}»`)
  return found
}

const NUTRITION = 'HU-068 · her meals of the last seven days, by her day'

async function openNutrition(page: Page) {
  await openScreen(page, screen(NUTRITION), DESKTOP)
}

test('chooses a day from the Design System calendar, in Spanish', async ({ page }) => {
  await openNutrition(page)

  await expect(page.locator('input[type="date"]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Abrir calendario' }).first().click()
  const calendar = page.locator('[data-slot="calendar"]')
  await expect(calendar).toContainText('julio 2026')
  await calendar.getByRole('button', { name: /20 de julio/ }).click()

  await expect(calendar).toHaveCount(0)
  await expect(page.getByLabel('Desde')).toHaveValue('20/07/2026')
})

/*
 * The picker alone keeps the last good day under text it cannot read, and the
 * form would send that day while the screen shows another thing.
 */
test('text that is not a day is never sent as the day before it', async ({ page }) => {
  await openNutrition(page)
  const asked: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/nutrition')) asked.push(request.url())
  })

  await page.getByLabel('Desde').fill('31/02/2026')
  await page.getByLabel('Desde').blur()
  await expect(page.getByText('Escribe una fecha válida en formato DD/MM/AAAA.')).toBeVisible()

  await page.getByRole('button', { name: 'Consultar' }).click()
  await expect(page.getByLabel('Desde')).toHaveValue('31/02/2026')
  await expect(page.getByText('Escribe una fecha válida en formato DD/MM/AAAA.')).toBeVisible()
  expect(asked).toEqual([])
})

/*
 * One real press, down and up on the same point. An error removed when the
 * field loses focus would move the button away between the two.
 */
test('correcting a day and pressing the button takes one press', async ({ page }) => {
  await openNutrition(page)
  await page.getByLabel('Desde').fill(typed('2026-06-01'))
  await page.getByRole('button', { name: 'Consultar' }).click()
  await expect(page.getByText('Puedes consultar hasta 31 días seguidos.')).toBeVisible()

  await page.getByLabel('Desde').fill(typed('2026-07-20'))
  await expect(page.getByText('Puedes consultar hasta 31 días seguidos.')).toHaveCount(0)
  const read = page.waitForRequest((request) => request.url().includes('2026-07-20'))
  await page.getByRole('button', { name: 'Consultar' }).click()
  await read
})

// Two columns on a phone left room for «23/07/» and not for the year.
test('a phone shows the whole date', async ({ page }) => {
  await openScreen(page, screen(NUTRITION), MOBILE)

  for (const label of ['Desde', 'Hasta']) {
    const hidden = await page
      .getByLabel(label)
      .evaluate((input) => input.scrollWidth - input.clientWidth)
    expect(hidden).toBeLessThanOrEqual(0)
  }
})
