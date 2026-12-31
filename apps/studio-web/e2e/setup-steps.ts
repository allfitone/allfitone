/** The answers of the setup, for the suites that need to be past one of its questions. */
import { expect, type Page } from '@playwright/test'

import { TEST_ANALYTICS_ID, createStudioApiFixture, type StudioApiFixture } from './studio-api-mock'

/** Somebody who just signed up: nothing activated, no name and no space. */
export function newcomer(overrides: Partial<StudioApiFixture> = {}): StudioApiFixture {
  return createStudioApiFixture({
    session: {
      authenticated: true,
      registration_status: 'registration_incomplete',
      identity: {},
      analytics: { distinct_id: TEST_ANALYTICS_ID },
    },
    ...overrides,
  })
}

export async function chooseWork(page: Page, kind: 'solo' | 'team') {
  await page
    .getByRole('button', { name: kind === 'solo' ? /Por mi cuenta/ : /Con un equipo/ })
    .click()
  await expect(page.getByLabel('Nombre de tu espacio')).toBeVisible()
}

export async function nameSpace(page: Page, name: string, legalName?: string) {
  await page.getByLabel('Nombre de tu espacio').fill(name)
  if (legalName === undefined) return
  await page.getByRole('checkbox', { name: /a nombre de una empresa/ }).click()
  await page.getByLabel('Nombre legal de la empresa').fill(legalName)
}

export async function presentYourself(page: Page) {
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByLabel('Nombres').fill('Laura')
  await page.getByLabel('Apellidos').fill('Gómez')
  await confirmAll(page)
}

export async function confirmAll(page: Page) {
  for (const checkbox of await page.getByRole('checkbox').all()) await checkbox.click()
}

export const createSpace = (page: Page) =>
  page.getByRole('button', { name: 'Crear mi espacio' }).click()
