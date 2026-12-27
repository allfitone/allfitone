import { expect, test, type Page } from '@playwright/test'

import {
  activeMembership,
  createStudioApiFixture,
  installStudioApiMock,
  secondActiveMembership,
  type StudioApiFixture,
} from './studio-api-mock'

/**
 * HU-STUDIO-091 — how much the assistant does, for one professional in each
 * gym and for a whole team.
 *
 * Two levels meet here and the screen must not blur them. **His own**, chosen
 * gym by gym in «Mi cuenta», and **the gym's maximum**, set by whoever holds
 * `set_assistant_maximum`. What counts is the lower of the two, so a level
 * above the gym's is not offered, and the row says whose decision holds him.
 * Nobody without the capability is shown the gym's control, or asks for it.
 */

const OWNED = activeMembership.organization_id
const COACHED = secondActiveMembership.organization_id
const level = (organization: string) =>
  `/studio/v1/organizations/${organization}/intelligence/level`
const dailyEmail = (organization: string) =>
  `/studio/v1/organizations/${organization}/intelligence/daily-email`
const maximum = (organization: string) =>
  `/studio/v1/organizations/${organization}/intelligence/maximum-level`

async function install(page: Page, overrides: Partial<StudioApiFixture>) {
  const fixture = createStudioApiFixture(overrides)
  await installStudioApiMock(page, fixture)
  return fixture
}

const writes = (fixture: StudioApiFixture, path: string) =>
  fixture.requests.filter((request) => request.method === 'PUT' && request.path === path)

/** «Mi cuenta» with two gyms; the second holds its team at «Avisa». */
async function openAccount(page: Page) {
  const fixture = await install(page, {
    memberships: [activeMembership, secondActiveMembership],
    me: { profile: null, memberships: [activeMembership, secondActiveMembership] },
    assistantLevels: { [COACHED]: { level: 'proposes', maximum_level: 'flags' } },
  })
  await page.goto('/account?tab=preferences')
  await expect(page.locator('[data-account-assistant-gym]')).toHaveCount(2)
  return fixture
}

const gym = (page: Page, name: string) =>
  page.locator('[data-account-assistant-gym]').filter({ hasText: name })

test('offers his level gym by gym and says when the gym holds him under it', async ({ page }) => {
  await openAccount(page)

  const own = gym(page, activeMembership.display_name)
  await expect(own.getByRole('button', { name: 'Avisa y propone' })).toBeEnabled()
  await expect(own.locator('[data-account-assistant-sentence]')).toContainText(
    'Spot te avisa y te deja cambios listos',
  )

  const held = gym(page, secondActiveMembership.display_name)
  await expect(held.getByRole('button', { name: 'Avisa y propone' })).toBeDisabled()
  await expect(held.locator('[data-account-assistant-sentence]')).toContainText(
    `${secondActiveMembership.display_name} permite como máximo «Avisa»`,
  )
})

test('saves the level he chooses for one gym only', async ({ page }) => {
  const fixture = await openAccount(page)

  const own = gym(page, activeMembership.display_name)
  await own.getByRole('button', { name: 'Apagado' }).click()

  await expect(own.locator('[data-account-assistant-sentence]')).toContainText(
    'Spot no te avisa ni te propone nada aquí',
  )
  expect(writes(fixture, level(OWNED)).map((request) => request.body)).toEqual([{ level: 'off' }])
  expect(writes(fixture, level(COACHED))).toEqual([])
})

test('turns the daily email off for one gym', async ({ page }) => {
  const fixture = await openAccount(page)

  const own = gym(page, activeMembership.display_name)
  await own.getByRole('switch').click()

  await expect(own.getByRole('switch')).not.toBeChecked()
  expect(writes(fixture, dailyEmail(OWNED)).map((request) => request.body)).toEqual([
    { enabled: false },
  ])
})

test('lets the owner set the most the assistant does for the team', async ({ page }) => {
  const fixture = await install(page, { memberships: [activeMembership] })
  await page.goto(`/organizations/${OWNED}/organization`)

  const section = page.locator('[data-organization-assistant]')
  await section.getByRole('button', { name: 'Avisa', exact: true }).click()

  await expect
    .poll(() => writes(fixture, maximum(OWNED)).map((request) => request.body))
    .toEqual([{ level: 'flags' }])
  await expect(section.locator('[data-organization-assistant-sentence]')).toBeVisible()
})

test('shows no team control to a role without the capability, and asks nothing', async ({
  page,
}) => {
  const coach = { ...activeMembership, roles: ['coach'] }
  const fixture = await install(page, { memberships: [coach] })
  await page.goto(`/organizations/${OWNED}/organization`)

  await expect(page.locator('[data-workspace-section]').first()).toBeVisible()
  await expect(page.locator('[data-organization-assistant]')).toHaveCount(0)
  expect(fixture.requests.filter((request) => request.path === maximum(OWNED))).toEqual([])
})
