import { expect, test, type Page } from '@playwright/test'

import {
  activeMembership,
  clientCard,
  createStudioApiFixture,
  installStudioApiMock,
  studioToday,
  todayAssistant,
  watchedClientAssistant,
} from './studio-api-mock'

/**
 * HU-STUDIO-089 criterion 1 — the home says who the assistant left something
 * about, and takes him where he decides it.
 *
 * The entry carries counts and names, never her words: those are read on the
 * client's own screen, where the read is recorded under her training. With
 * nothing left the assistant is not named at all, so a professional with it
 * off, or with nothing to decide, sees the home as it always was.
 */

const ORG = activeMembership.organization_id

async function openHome(page: Page, assistant: unknown) {
  const today = structuredClone(studioToday) as Record<string, unknown> & {
    notices: Record<string, unknown>
  }
  if (assistant !== undefined) today.notices['assistant'] = assistant
  await installStudioApiMock(
    page,
    createStudioApiFixture({
      memberships: [activeMembership],
      today,
      clientAssistant: watchedClientAssistant(),
    }),
  )
  await page.goto(`/organizations/${ORG}`)
  await expect(page.locator('[data-today-notice-slot]').first()).toBeVisible()
}

test('names each client with what waits and opens where it is decided', async ({ page }) => {
  await openHome(page, todayAssistant)

  const entry = page.locator('[data-today-notice-slot="assistant"]')
  await expect(entry).toContainText('4')
  await expect(entry).toContainText('clientes con algo de Spot por decidir')
  const first = entry.getByRole('link', { name: /Ana Álvarez/ })
  await expect(first).toContainText('2 propuestas')
  await expect(first).toContainText('1 aviso')

  await first.click()
  await expect(page).toHaveURL(
    new RegExp(`/organizations/${ORG}/clients/people/${clientCard.person_id}/assistant$`),
  )
  await expect(page.locator('[data-client-assistant-proposal]')).toHaveCount(2)
})

test('does not name the assistant when it left nothing', async ({ page }) => {
  await openHome(page, undefined)

  await expect(page.locator('[data-today-notice-slot="assistant"]')).toHaveCount(0)
  await expect(page.getByText('Spot', { exact: false })).toHaveCount(0)
})
