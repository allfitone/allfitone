import { expect, test } from '@playwright/test'

import {
  activeMembership,
  createStudioApiFixture,
  installStudioApiMock,
  organizationWithSites,
  secondActiveMembership,
} from './studio-api-mock'

const organizationPath = `/organizations/${activeMembership.organization_id}/organization`
const editPath = `${organizationPath}/edit`

test('renames the organization and the card shows the new name', async ({ page }) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  await page.goto(organizationPath)

  await page.getByRole('link', { name: 'Editar datos' }).click()
  await expect(page).toHaveURL(new RegExp(`${editPath}$`))
  // The page says where you are. Unregistered, this route fell through to the
  // workspace's "Studio" fallback: one heading, naming the product.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar datos')
  await expect(page.getByLabel('Nombre')).toHaveValue(organizationWithSites.display_name)

  await page.getByLabel('Nombre').fill('Allfit Gym Norte')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()

  await expect(page).toHaveURL(new RegExp(`${organizationPath}$`))
  // The card's own value: the assistant's section below names the gym in a sentence.
  await expect(page.getByText('Allfit Gym Norte', { exact: true })).toBeVisible()

  // Only the field that moved, carrying the revision the screen was on, and no
  // `If-Match`: the Edge answers a conditional write before the function runs.
  const saved = fixture.requests.find((entry) => entry.method === 'PATCH')
  expect(saved?.body).toEqual({
    display_name: 'Allfit Gym Norte',
    expected_revision: organizationWithSites.revision_number,
  })
  expect(saved?.headers['if-match']).toBeUndefined()
})

test('clearing the legal name sends null rather than an empty string', async ({ page }) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  await page.goto(editPath)

  await page.getByLabel('Razón social').fill('')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()

  await expect(page).toHaveURL(new RegExp(`${organizationPath}$`))
  const saved = fixture.requests.find((entry) => entry.method === 'PATCH')
  expect(saved?.body).toEqual({
    legal_name: null,
    expected_revision: organizationWithSites.revision_number,
  })
})

test('with nothing changed there is nothing to save', async ({ page }) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  await page.goto(editPath)

  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()

  await page.getByLabel('Nombre').fill('Otro nombre')
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled()

  await page.getByLabel('Nombre').fill(organizationWithSites.display_name)
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  expect(fixture.requests.filter((entry) => entry.method === 'PATCH')).toHaveLength(0)
})

/** The type says how the space started: it is not shown here, and nothing offers to move it. */
test('says nothing of the type, which is not hers to change', async ({ page }) => {
  await installStudioApiMock(page, createStudioApiFixture({ memberships: [activeMembership] }))
  await page.goto(editPath)

  await expect(page.getByLabel('Razón social')).toBeVisible()
  await expect(page.getByRole('combobox')).toHaveCount(0)
  await expect(page.getByText('Tipo', { exact: true })).toHaveCount(0)
})

/**
 * Criterion 4. Two people editing the same organization: the save carries the
 * revision the screen was showing, the server compares it with the row it holds,
 * and refuses rather than letting the second write erase the first.
 *
 * The wording is the point. Retrying with the same stale copy would overwrite
 * the other edit, so the only honest instruction is to look again.
 */
test('an organization someone else saved first is refused, not overwritten', async ({ page }) => {
  let elsewhere = true
  const fixture = createStudioApiFixture({
    memberships: [activeMembership],
    intercept: (request, fixture) => {
      if (elsewhere && request.method === 'PATCH') {
        elsewhere = false
        // Someone else's save lands between this screen loading and its save.
        const organization = fixture.organization as { revision_number: number }
        organization.revision_number += 1
      }
      return undefined
    },
  })
  await installStudioApiMock(page, fixture)
  await page.goto(editPath)

  await page.getByLabel('Nombre').fill('Allfit Gym Sur')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()

  await expect(page.getByText('Alguien más cambió estos datos mientras los editabas')).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`${editPath}$`))
})

test('a name is required: an empty one is refused before it travels', async ({ page }) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  await page.goto(editPath)

  await page.getByLabel('Nombre').fill('   ')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()

  await expect(page.getByText('Escribe el nombre de la organización.')).toBeVisible()
  expect(fixture.requests.filter((entry) => entry.method === 'PATCH')).toHaveLength(0)
})

test('a role that does not manage the organization cannot reach the screen', async ({ page }) => {
  await installStudioApiMock(
    page,
    createStudioApiFixture({ memberships: [secondActiveMembership] }),
  )
  const coachOrganization = `/organizations/${secondActiveMembership.organization_id}/organization`

  await page.goto(coachOrganization)
  await expect(page.getByRole('link', { name: 'Editar datos' })).toHaveCount(0)

  await page.goto(`${coachOrganization}/edit`)
  await expect(page.getByText('Tu rol no administra la organización')).toBeVisible()
  await expect(page.getByLabel('Nombre')).toHaveCount(0)
})
