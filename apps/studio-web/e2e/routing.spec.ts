import { expect, test } from '@playwright/test'

import {
  activeMembership,
  createStudioApiFixture,
  error,
  installStudioApiMock,
  secondActiveMembership,
  terminatedMembership,
} from './studio-api-mock'

test('routes one active membership directly and ignores terminated history', async ({ page }) => {
  const fixture = createStudioApiFixture({
    memberships: [activeMembership, terminatedMembership],
  })
  await installStudioApiMock(page, fixture)

  await page.goto('/app')

  await expect(page).toHaveURL(`/organizations/${activeMembership.organization_id}`)
  await expect(
    page.getByRole('heading', { name: /personas? sin profesional asignado/ }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible()
  await expect(
    page.locator('[data-sidebar-organization]').getByText(activeMembership.display_name, {
      exact: true,
    }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Mi cuenta', exact: true })).toBeVisible()
  await expect(page.getByText(/perfil profesional/i)).toHaveCount(0)
  expect(
    fixture.requests.filter(
      (request) => request.method === 'GET' && request.path === '/studio/v1/entry-context',
    ),
  ).toHaveLength(1)
  expect(
    fixture.requests.filter(
      (request) =>
        request.method === 'GET' &&
        (request.path === '/studio/v1/session' || request.path === '/studio/v1/me/memberships'),
    ),
  ).toHaveLength(0)
})

test('shows the organization selector only for multiple active memberships', async ({ page }) => {
  const fixture = createStudioApiFixture({
    memberships: [activeMembership, terminatedMembership, secondActiveMembership],
  })
  await installStudioApiMock(page, fixture)

  await page.goto('/app')

  await expect(page.getByRole('heading', { name: '¿Dónde quieres trabajar hoy?' })).toBeVisible()
  await expect(page.getByText(activeMembership.display_name)).toBeVisible()
  await expect(page.getByText(secondActiveMembership.display_name)).toBeVisible()
  await expect(page.getByText(terminatedMembership.display_name)).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Mi cuenta', exact: true })).toHaveCount(0)
})

test('revalidates memberships after the in-memory entry snapshot expires', async ({ page }) => {
  await page.addInitScript(() => {
    const clock = window as Window & { __studioTestNow?: number }
    clock.__studioTestNow = 1_800_000_000_000
    Date.now = () => clock.__studioTestNow ?? 0
  })
  const fixture = createStudioApiFixture({
    memberships: [activeMembership, secondActiveMembership],
  })
  await installStudioApiMock(page, fixture)
  await page.goto('/app')

  await page
    .locator('[data-membership-card]')
    .filter({ hasText: activeMembership.display_name })
    .getByRole('button', { name: 'Entrar al espacio' })
    .click()
  await expect(page).toHaveURL(`/organizations/${activeMembership.organization_id}`)
  expect(
    fixture.requests.filter((request) => request.path === '/studio/v1/me/memberships'),
  ).toHaveLength(0)

  await page.evaluate(() => {
    const clock = window as Window & { __studioTestNow?: number }
    clock.__studioTestNow = (clock.__studioTestNow ?? 0) + 31_000
  })
  await page.getByLabel('Cambiar de organización').click()
  await page.getByRole('option', { name: secondActiveMembership.display_name }).click()
  await expect(page).toHaveURL(`/organizations/${secondActiveMembership.organization_id}`)
  await expect
    .poll(
      () =>
        fixture.requests.filter((request) => request.path === '/studio/v1/me/memberships').length,
    )
    .toBe(1)
})

test('names the active organization in the workspace, and says nothing else of it', async ({
  page,
}) => {
  const fixture = createStudioApiFixture({
    memberships: [activeMembership, terminatedMembership, secondActiveMembership],
  })
  await installStudioApiMock(page, fixture)

  await page.goto(`/organizations/${activeMembership.organization_id}`)

  await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible()
  const organizationContext = page.locator('[data-sidebar-organization]')
  await expect(
    organizationContext.getByText(activeMembership.display_name, { exact: true }),
  ).toBeVisible()
  // Its type and her role were two tags under the name; the menu no longer carries them.
  await expect(organizationContext.getByText('Equipo', { exact: true })).toHaveCount(0)
  await expect(organizationContext.getByText('Propietario', { exact: true })).toHaveCount(0)
  await expect(page.getByLabel('Cambiar de organización')).toBeVisible()
  await expect(page.getByText(terminatedMembership.display_name)).toHaveCount(0)
})

test('replaces the organization context without retaining the previous workspace', async ({
  page,
}) => {
  const fixture = createStudioApiFixture({
    memberships: [activeMembership, secondActiveMembership],
    intercept: async (request) => {
      if (
        request.method === 'GET' &&
        request.path === '/studio/v1/me/memberships' &&
        page.url().includes(secondActiveMembership.organization_id)
      ) {
        await new Promise((resolve) => setTimeout(resolve, 250))
      }
      return undefined
    },
  })
  await installStudioApiMock(page, fixture)
  await page.goto(`/organizations/${activeMembership.organization_id}`)

  await page.getByLabel('Cambiar de organización').click()
  await page.getByRole('option', { name: secondActiveMembership.display_name }).click()

  await expect(page).toHaveURL(`/organizations/${secondActiveMembership.organization_id}`)
  const organizationContext = page.locator('[data-sidebar-organization]')
  await expect(
    organizationContext.getByText(secondActiveMembership.display_name, { exact: true }),
  ).toBeVisible()
  await expect(
    organizationContext.getByText(activeMembership.display_name, { exact: true }),
  ).toHaveCount(0)

  const storage = await page.evaluate(() => ({
    local: Object.entries(localStorage),
    session: Object.entries(sessionStorage),
  }))
  expect(JSON.stringify(storage)).not.toContain(activeMembership.organization_id)
  expect(JSON.stringify(storage)).not.toContain(secondActiveMembership.organization_id)
})

test('blocks direct access to a terminated organization membership', async ({ page }) => {
  const fixture = createStudioApiFixture({
    memberships: [activeMembership, terminatedMembership],
  })
  await installStudioApiMock(page, fixture)

  await page.goto(`/organizations/${terminatedMembership.organization_id}`)

  await expect(page.getByText('Este espacio no está disponible')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Elegir otro espacio' })).toBeVisible()
  await expect(page.getByText(terminatedMembership.display_name)).toHaveCount(0)
})

test('revalidates a restored workspace and blocks a membership that ended', async ({ page }) => {
  const fixture = createStudioApiFixture({
    memberships: [activeMembership, secondActiveMembership],
  })
  await installStudioApiMock(page, fixture)
  await page.goto(`/organizations/${activeMembership.organization_id}`)
  await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible()

  await page.waitForTimeout(1_100)
  fixture.memberships = [
    { ...activeMembership, status: 'terminated', ended_at: '2026-08-10T12:00:00.000Z' },
    secondActiveMembership,
  ]
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')))

  await expect(page.getByText('Este espacio no está disponible')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toHaveCount(0)
})

test('blocks revalidation without remounting the workspace state', async ({ page }) => {
  let delayRevalidation = false
  let releaseRevalidation: (() => void) | undefined
  const fixture = createStudioApiFixture({
    memberships: [activeMembership],
    intercept: async (request) => {
      if (
        delayRevalidation &&
        request.method === 'GET' &&
        request.path === '/studio/v1/me/memberships'
      ) {
        await new Promise<void>((resolve) => {
          releaseRevalidation = resolve
        })
      }
      return undefined
    },
  })
  await installStudioApiMock(page, fixture)
  await page.goto(`/organizations/${activeMembership.organization_id}/team`)

  const terminatedFilter = page.getByRole('button', { name: 'Finalizados' })
  await terminatedFilter.click()
  await expect(page.getByText('Camila Torres')).toBeVisible()

  await page.waitForTimeout(1_100)
  delayRevalidation = true
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')))

  const protectedContent = page.locator('[data-organization-protected-content]')
  await expect(protectedContent).toHaveAttribute('inert', '')
  await expect(protectedContent).toHaveAttribute('aria-hidden', 'true')
  // Illegible and out of reach, but still there. Hiding it outright blanked the
  // page for a check that usually resolves in milliseconds, which reads as a
  // reload; a logout in flight already answers this with the same blur.
  await expect(protectedContent).toBeVisible()
  await expect(protectedContent).toHaveCSS('filter', /blur\(7px\)/)
  await expect(page.locator('[data-organization-verification-overlay]')).toBeVisible()

  releaseRevalidation?.()
  await expect(page.locator('[data-organization-verification-overlay]')).toHaveCount(0)
  await expect(terminatedFilter).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Camila Torres')).toBeVisible()
})

test('recovers from a temporary organization context failure without exposing content', async ({
  page,
}) => {
  let available = false
  const fixture = createStudioApiFixture({
    memberships: [activeMembership],
    intercept: (request) =>
      request.method === 'GET' && request.path === '/studio/v1/me/memberships' && !available
        ? { status: 503, body: error('upstream-unavailable') }
        : undefined,
  })
  await installStudioApiMock(page, fixture)
  await page.goto(`/organizations/${activeMembership.organization_id}`)

  await expect(page.getByText('No pudimos comprobar tu acceso')).toBeVisible()
  await expect(page.getByText(activeMembership.display_name)).toHaveCount(0)

  available = true
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible()
})

test('returns an expired organization session to the access landing', async ({ page }) => {
  const fixture = createStudioApiFixture({
    memberships: [activeMembership],
    intercept: (request) =>
      request.method === 'GET' &&
      (request.path === '/studio/v1/me/memberships' || request.path === '/studio/v1/entry-context')
        ? { status: 401, body: error('unauthenticated') }
        : undefined,
  })
  await installStudioApiMock(page, fixture)

  await page.goto(`/organizations/${activeMembership.organization_id}`)

  await expect(page).toHaveURL('/es')
  await expect(page.getByRole('link', { name: 'Empezar con Studio' }).first()).toBeVisible()
  await expect(page.getByText(activeMembership.display_name)).toHaveCount(0)
})

test('switches by keyboard and browser history does not restore the previous organization', async ({
  page,
}) => {
  const memberships = [activeMembership, secondActiveMembership]
  const fixture = createStudioApiFixture({
    memberships,
    me: { profile: null, memberships },
  })
  await installStudioApiMock(page, fixture)
  await page.goto('/account')
  await page.getByRole('button', { name: 'Mis espacios' }).click()

  const firstMembership = page
    .locator('[data-membership-card]')
    .filter({ hasText: activeMembership.display_name })
  await firstMembership.getByRole('button', { name: 'Entrar al espacio' }).click()
  await expect(page).toHaveURL(`/organizations/${activeMembership.organization_id}`)

  await page.getByLabel('Cambiar de organización').focus()
  await page.keyboard.press('Enter')
  const secondOption = page.getByRole('option', {
    name: secondActiveMembership.display_name,
  })
  await secondOption.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(`/organizations/${secondActiveMembership.organization_id}`)

  await page.goBack()
  await expect(page).toHaveURL('/account')
  await expect(
    page.getByRole('heading', { name: activeMembership.display_name, level: 1 }),
  ).toHaveCount(0)
})

test('returns unauthenticated sessions to the access landing', async ({ page }) => {
  const fixture = createStudioApiFixture({
    intercept: (request) =>
      request.path === '/studio/v1/entry-context'
        ? { status: 401, body: error('unauthenticated') }
        : undefined,
  })
  await installStudioApiMock(page, fixture)

  await page.goto('/app')

  await expect(page).toHaveURL('/es')
  await expect(page.getByRole('link', { name: 'Empezar con Studio' }).first()).toBeVisible()
})

test.describe('organization context on mobile', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('keeps the active organization and switcher inside the viewport', async ({ page }) => {
    const fixture = createStudioApiFixture({
      memberships: [activeMembership, secondActiveMembership],
    })
    await installStudioApiMock(page, fixture)
    await page.goto(`/organizations/${activeMembership.organization_id}`)

    await page.getByRole('button', { name: /Abrir o cerrar navegación/ }).click()
    await expect(
      page.locator('[data-sidebar-organization]').getByText(activeMembership.display_name, {
        exact: true,
      }),
    ).toBeVisible()
    await expect(page.getByLabel('Cambiar de organización')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
})
