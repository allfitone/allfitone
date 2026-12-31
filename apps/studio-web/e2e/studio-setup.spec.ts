/**
 * The first day of a space: four questions beside the coach's own Studio, which opens
 * to the whole screen at the end. The window runs Studio's real screens and asks the
 * server for nothing, so what the server hears is only what the person sent.
 */
import { expect, test, type Page } from '@playwright/test'

import {
  chooseWork,
  confirmAll,
  createSpace,
  nameSpace,
  newcomer,
  presentYourself,
} from './setup-steps'
import {
  activeMembership,
  createStudioApiFixture,
  error,
  installStudioApiMock,
  secondActiveMembership,
  terminatedMembership,
  type StudioApiFixture,
} from './studio-api-mock'

const SPACE = '/organizations/01991600-5000-7000-8000-000000000001'
const studioInTheWindow = (page: Page) => page.frameLocator('[data-slot="setup-scene-frame"]')
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })
const currentStep = (page: Page) =>
  page.locator('[data-slot="setup-progress"] [aria-current="step"]')

function sent(fixture: StudioApiFixture, method: string, path: string) {
  return fixture.requests.filter((request) => request.method === method && request.path === path)
}

async function open(page: Page, fixture: StudioApiFixture) {
  await installStudioApiMock(page, fixture)
  await page.goto('/app')
  await expect(heading(page, '¿Cómo trabajas?')).toBeVisible()
}

test('a coach alone goes from the first question to their own Inicio', async ({ page }) => {
  const fixture = newcomer()
  await open(page, fixture)

  await chooseWork(page, 'solo')
  await expect(currentStep(page)).toContainText('Nombre')
  await nameSpace(page, 'Laura Coach')
  await presentYourself(page)
  await createSpace(page)

  await expect(heading(page, 'Invita a tu primer cliente')).toBeVisible()
  await expect(page.locator('[data-slot="setup-scene-message"]')).toContainText(
    'Laura Coach quiere entrenarte',
  )
  await page.getByLabel('Correo de tu cliente').fill('Camila@example.com')
  await page.getByRole('button', { name: 'Dejar lista la invitación' }).click()

  await expect(page).toHaveURL(SPACE)
  await expect(page.getByRole('heading', { name: 'Empieza por tu primera sesión' })).toBeVisible()
  await expect(page.getByText('Invitación lista para c***@example.com')).toBeVisible()
  await expect(page.getByText('Allfit One está revisando Laura Coach')).toBeVisible()

  expect(sent(fixture, 'POST', '/studio/v1/organizations')[0]?.body).toEqual({
    display_name: 'Laura Coach',
    type_code: 'professional_practice',
    responsible_party: { kind: 'natural_person', name: 'Laura Gómez' },
  })
  const [held] = sent(fixture, 'PUT', `/studio/v1${SPACE}/held-client-invitation`)
  expect(held?.body).toMatchObject({ channel: 'email', contact: 'camila@example.com' })
})

test('a team answers for its company, invites a coach and trains clients too', async ({ page }) => {
  const fixture = newcomer()
  await open(page, fixture)

  await chooseWork(page, 'team')
  await nameSpace(page, 'Box Norte', 'Box Norte S.A.S.')
  await presentYourself(page)
  await createSpace(page)

  await expect(heading(page, 'Suma a tu primer coach')).toBeVisible()
  await page.getByLabel('Correo del coach').fill('dario@example.com')
  await page.getByRole('checkbox', { name: 'Yo también entreno clientes' }).click()
  await page.getByRole('button', { name: 'Enviar la invitación' }).click()
  await expect(page).toHaveURL(SPACE)

  expect(sent(fixture, 'POST', '/studio/v1/organizations')[0]?.body).toEqual({
    display_name: 'Box Norte',
    type_code: 'gym',
    responsible_party: { kind: 'legal_entity', name: 'Box Norte S.A.S.' },
  })
  expect(sent(fixture, 'POST', `/studio/v1${SPACE}/invitations`)[0]?.body).toEqual({
    channel: 'email',
    contact: 'dario@example.com',
    intents: [{ kind: 'membership', proposed_role_code: 'coach' }],
  })
  const granted = fixture.requests.find(
    (request) => request.path.endsWith('/roles') && request.method === 'POST',
  )
  expect(granted?.body).toEqual({ role_code: 'coach' })
})

test('the invitation can wait, and Inicio offers it again', async ({ page }) => {
  const fixture = newcomer()
  await open(page, fixture)
  await chooseWork(page, 'solo')
  await nameSpace(page, 'Laura Coach')
  await presentYourself(page)
  await createSpace(page)

  await page.getByRole('button', { name: 'Lo hago después' }).click()
  await expect(page).toHaveURL(SPACE)
  await expect(page.getByText('Invita a tu primer cliente')).toBeVisible()

  await page.getByRole('button', { name: 'Invitar' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Dejar lista la invitación' }).click()
  await expect(dialog.getByText('Escribe un correo completo')).toBeVisible()
  await dialog.getByLabel('Correo de tu cliente').fill('camila@example.com')
  await dialog.getByRole('button', { name: 'Dejar lista la invitación' }).click()

  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Invitación lista para c***@example.com')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cambiar' })).toBeVisible()
})

test('an account already activated is not asked who it is again', async ({ page }) => {
  const fixture = createStudioApiFixture()
  await open(page, fixture)
  await expect(page.locator('[data-slot="setup-progress-step"]')).toHaveCount(3)

  await chooseWork(page, 'solo')
  await nameSpace(page, 'Espacio de Ada')
  await createSpace(page)

  await expect(heading(page, 'Invita a tu primer cliente')).toBeVisible()
  expect(sent(fixture, 'POST', '/studio/v1/onboarding-attempts')).toHaveLength(0)
  expect(sent(fixture, 'POST', '/studio/v1/organizations')[0]?.body).toMatchObject({
    responsible_party: { kind: 'natural_person', name: 'Ada Lovelace' },
  })
})

test('a name the account already carries leaves only what has to be confirmed', async ({
  page,
}) => {
  const fixture = newcomer({
    session: {
      authenticated: true,
      registration_status: 'registration_incomplete',
      identity: { given_name: 'Ada', family_name: 'Lovelace' },
    },
  })
  await open(page, fixture)
  await chooseWork(page, 'solo')
  await nameSpace(page, 'Espacio de Ada')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(heading(page, 'Solo falta que confirmes')).toBeVisible()
  await expect(page.getByLabel('Nombres')).toHaveCount(0)
  await createSpace(page)
  await expect(page.getByText('Marca las tres para seguir.')).toBeVisible()
  expect(sent(fixture, 'POST', '/studio/v1/organizations')).toHaveLength(0)

  await confirmAll(page)
  await createSpace(page)
  await expect(heading(page, 'Invita a tu primer cliente')).toBeVisible()
})

test('what is missing is said beside its field, and nothing travels', async ({ page }) => {
  const fixture = newcomer()
  await open(page, fixture)
  await chooseWork(page, 'team')
  await page.getByRole('checkbox', { name: /a nombre de una empresa/ }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Escribe un nombre para seguir.')).toBeVisible()
  await expect(page.getByText('Escribe el nombre legal de la empresa.')).toBeVisible()
  await expect(page.getByLabel('Nombre de tu espacio')).toHaveAttribute('aria-invalid', 'true')

  await nameSpace(page, 'Box Norte')
  await page.getByLabel('Nombre legal de la empresa').fill('Box Norte S.A.S.')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await createSpace(page)
  await expect(page.getByText('Escribe tu nombre.')).toBeVisible()
  await expect(page.getByText('Escribe tu apellido.')).toBeVisible()
  expect(fixture.requests.filter(({ method }) => method !== 'GET')).toHaveLength(1)
})

test('a retry repeats the same commands and an edited answer sends a new one', async ({ page }) => {
  let refusals = 2
  const fixture = newcomer({
    intercept: (request) => {
      if (request.method !== 'POST' || request.path !== '/studio/v1/organizations') return undefined
      refusals -= 1
      return refusals >= 0 ? { status: 503, body: error('upstream-unavailable') } : undefined
    },
  })
  await open(page, fixture)
  await chooseWork(page, 'solo')
  await nameSpace(page, 'Laura Coach')
  await presentYourself(page)

  const creations = () => sent(fixture, 'POST', '/studio/v1/organizations')
  await createSpace(page)
  await expect(page.getByText(/No pudimos crear tu espacio/)).toBeVisible()
  await createSpace(page)
  await expect.poll(() => creations().length).toBe(2)
  await expect(page.getByText(/No pudimos crear tu espacio/)).toBeVisible()

  await page.getByRole('button', { name: 'Atrás' }).click()
  await nameSpace(page, 'Laura Entrena')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByLabel('Nombres')).toHaveValue('Laura')
  await createSpace(page)
  await expect(heading(page, 'Invita a tu primer cliente')).toBeVisible()

  const keys = creations().map(({ headers }) => headers['idempotency-key'])
  expect(keys[1]).toBe(keys[0])
  expect(keys[2]).not.toBe(keys[0])
  // The account was activated on the first try, and once is enough.
  expect(fixture.requests.filter(({ path }) => path.endsWith('/completion'))).toHaveLength(1)
})

test('the window is Studio itself, written by the answers and quiet to the server', async ({
  page,
}) => {
  const fixture = newcomer()
  await open(page, fixture)
  const studio = studioInTheWindow(page)
  await expect(studio.getByText('Hoy tienes 7 pendientes')).toBeVisible()

  // The first question never changes it, whatever is pointed at.
  await page.getByRole('button', { name: /Con un equipo/ }).hover()
  await expect(studio.getByText('Hoy tienes 7 pendientes')).toBeVisible()

  await chooseWork(page, 'team')
  await nameSpace(page, 'Box Norte')
  await expect(studio.locator('[data-organization-facts]')).toContainText('Box Norte')
  await page.getByRole('button', { name: 'Atrás' }).click()
  await expect(studio.getByText('Hoy tienes 7 pendientes')).toBeVisible()

  await chooseWork(page, 'team')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByLabel('Nombres').fill('Laura')
  await expect(studio.getByText('Laura', { exact: true }).first()).toBeVisible()

  expect(fixture.requests.map(({ path }) => path)).toEqual([
    '/studio/v1/entry-context',
    '/studio/v1/onboarding-attempts',
  ])
})

test('the page in the window shows nothing and asks nothing when opened alone', async ({
  page,
}) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  const response = await page.goto('/setup/preview')

  expect(response?.headers()['content-security-policy']).toBe("frame-ancestors 'self'")
  await expect(page.locator('body')).toHaveText('')
  expect(fixture.requests).toHaveLength(0)
})

test.describe('whoever is joining a team', () => {
  const wait = async (page: Page, fixture: StudioApiFixture) => {
    await open(page, fixture)
    await page.getByRole('button', { name: 'Me va a invitar un equipo' }).click()
    await expect(heading(page, 'Espera el correo de tu equipo')).toBeVisible()
  }
  const check = (page: Page) =>
    page.getByRole('button', { name: 'Ya acepté la invitación' }).click()

  test('creates nothing, and can go back to the question', async ({ page }) => {
    const fixture = createStudioApiFixture()
    await wait(page, fixture)
    await check(page)
    await expect(page.getByText('Todavía no estás en ningún equipo.')).toBeVisible()

    await page.getByRole('button', { name: 'Atrás' }).click()
    await expect(heading(page, '¿Cómo trabajas?')).toBeVisible()
    expect(fixture.requests.filter(({ method }) => method !== 'GET')).toHaveLength(0)
  })

  test('enters the space that counts on them', async ({ page }) => {
    const fixture = createStudioApiFixture()
    await wait(page, fixture)
    fixture.memberships = [terminatedMembership, activeMembership]
    await check(page)

    await expect(page).toHaveURL(`/organizations/${activeMembership.organization_id}`)
  })

  test('chooses between several', async ({ page }) => {
    const fixture = createStudioApiFixture()
    await wait(page, fixture)
    fixture.memberships = [activeMembership, secondActiveMembership]
    await check(page)

    await expect(page.getByRole('heading', { name: '¿Dónde quieres trabajar hoy?' })).toBeVisible()
  })

  for (const { name, status } of [
    { name: 'leaves for the way in when the session ended', status: 401 },
    { name: 'is told when the check failed, and may repeat it', status: 503 },
  ]) {
    test(name, async ({ page }) => {
      let failing = false
      const fixture = createStudioApiFixture({
        intercept: (request) =>
          failing && request.path === '/studio/v1/entry-context'
            ? { status, body: error('unavailable') }
            : undefined,
      })
      await wait(page, fixture)
      failing = true
      await check(page)

      if (status === 401) {
        await expect(page).toHaveURL('/es')
        return
      }
      await expect(page.getByText('No pudimos comprobarlo. Inténtalo de nuevo.')).toBeVisible()
      failing = false
      fixture.memberships = [activeMembership]
      await check(page)
      await expect(page).toHaveURL(`/organizations/${activeMembership.organization_id}`)
    })
  }
})

for (const width of [320, 360, 375, 390, 412, 432, 768, 1024]) {
  test(`every question fits a screen ${width} px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await open(page, newcomer())
    const fits = async () => {
      const spilled = await page.locator('[data-setup-ask]').evaluate((ask) =>
        [...ask.querySelectorAll<HTMLElement>('button, input, h1, p, label, a, li')]
          .filter((element) => {
            const box = element.getBoundingClientRect()
            return box.width > 1 && (box.left < 0 || box.right > innerWidth + 0.5)
          })
          .map((element) => element.outerHTML.slice(0, 120)),
      )
      expect(spilled).toEqual([])
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0)
    }

    await fits()
    await chooseWork(page, 'team')
    await nameSpace(page, 'Centro de Entrenamiento Funcional del Norte', 'Centro Norte S.A.S.')
    await fits()
    await presentYourself(page)
    await fits()
    await createSpace(page)
    await expect(heading(page, 'Suma a tu primer coach')).toBeVisible()
    await fits()
  })
}
