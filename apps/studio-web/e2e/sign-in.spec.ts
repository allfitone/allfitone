/**
 * The sign-in screen at `/es/sign-in` and `/en/sign-in` (ADR-055, OP-IDN-076).
 *
 * Email and password travel to the API in a JSON body, never in a URL. The API
 * answers with the session cookie and the screen enters the workspace. Every
 * refused credential reads the same, so the screen never says whether an
 * address has an account (HU-STUDIO-001, criterion 2).
 */
import { expect, test } from '@playwright/test'

import {
  activeMembership,
  createStudioApiFixture,
  installStudioApiMock,
  type MockResponse,
} from './studio-api-mock'

const SESSIONS = '/studio/v1/auth/sessions'
const GOOGLE = 'http://127.0.0.1:8080/studio/v1/auth/start?method=google'

function signInFixture(answer: MockResponse = { status: 204 }) {
  return createStudioApiFixture({
    signedOut: true,
    memberships: [activeMembership],
    intercept: (request, fixture) => {
      if (request.method !== 'POST' || request.path !== SESSIONS) return undefined
      if (answer.status === 204) fixture.signedOut = false
      return answer
    },
  })
}

test('a browser without a session goes from the landing to the sign-in screen', async ({
  page,
}) => {
  const fixture = signInFixture()
  await installStudioApiMock(page, fixture)
  await page.goto('/es')

  // The main action creates an account; signing in is the header's «Entrar».
  await page.getByRole('banner').getByRole('link', { name: 'Entrar', exact: true }).click()

  await expect(page).toHaveURL('/es/sign-in')
  await expect(page.getByRole('heading', { level: 1, name: 'Entra a Studio' })).toBeVisible()
  expect(fixture.requests.map((request) => request.path)).toEqual([])
})

test('email and password travel in a JSON body and the person enters the workspace', async ({
  page,
}) => {
  const fixture = signInFixture()
  await installStudioApiMock(page, fixture)
  await page.goto('/es/sign-in')

  await page.getByLabel('Correo', { exact: true }).fill('  entrenadora@estudio.co ')
  await page.getByLabel('Contraseña', { exact: true }).fill('Fuerza2026')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()

  await expect(page).toHaveURL(/\/app/)
  const post = fixture.requests.find((request) => request.path === SESSIONS)
  expect(post?.method).toBe('POST')
  expect(post?.search).toBe('')
  expect(post?.body).toEqual({ email: 'entrenadora@estudio.co', password: 'Fuerza2026' })
})

test('a refused credential reads the same whatever the cause', async ({ page }) => {
  const fixture = signInFixture({ status: 401, body: { error: { code: 'unauthenticated' } } })
  await installStudioApiMock(page, fixture)
  await page.goto('/es/sign-in')

  await page.getByLabel('Correo', { exact: true }).fill('entrenadora@estudio.co')
  await page.getByLabel('Contraseña', { exact: true }).fill('Equivocada1')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()

  await expect(page.getByText('El correo o la contraseña no coinciden.')).toBeVisible()
  await expect(page).toHaveURL('/es/sign-in')
})

test('too many attempts are explained', async ({ page }) => {
  const fixture = signInFixture({ status: 429, body: { error: { code: 'rate-limited' } } })
  await installStudioApiMock(page, fixture)
  await page.goto('/es/sign-in')

  await page.getByLabel('Correo', { exact: true }).fill('entrenadora@estudio.co')
  await page.getByLabel('Contraseña', { exact: true }).fill('Fuerza2026')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()

  await expect(page.getByText('Hiciste muchos intentos.', { exact: false })).toBeVisible()
})

test('an incomplete address is explained and goes nowhere', async ({ page }) => {
  const fixture = signInFixture()
  await installStudioApiMock(page, fixture)
  await page.goto('/es/sign-in')

  const email = page.getByLabel('Correo', { exact: true })
  await email.fill('laura@')
  await page.getByLabel('Contraseña', { exact: true }).fill('Fuerza2026')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()

  await expect(
    page.getByText('Escribe un correo completo, por ejemplo nombre@tuestudio.co.'),
  ).toBeVisible()
  await expect(email).toBeFocused()
  await expect(email).toHaveAttribute('aria-invalid', 'true')
  expect(fixture.requests.some((request) => request.path === SESSIONS)).toBe(false)
})

test('a missing password is asked for and nothing is sent', async ({ page }) => {
  const fixture = signInFixture()
  await installStudioApiMock(page, fixture)
  await page.goto('/es/sign-in')

  await page.getByLabel('Correo', { exact: true }).fill('entrenadora@estudio.co')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()

  await expect(page.getByText('Escribe tu contraseña.')).toBeVisible()
  await expect(page.getByLabel('Contraseña', { exact: true })).toBeFocused()
  expect(fixture.requests.some((request) => request.path === SESSIONS)).toBe(false)
})

test('the password can be shown and hidden again', async ({ page }) => {
  await installStudioApiMock(page, signInFixture())
  await page.goto('/es/sign-in')

  const password = page.getByLabel('Contraseña', { exact: true })
  await expect(password).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Mostrar contraseña' }).click()
  await expect(password).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Ocultar contraseña' }).click()
  await expect(password).toHaveAttribute('type', 'password')
})

test('Google goes straight to the provider', async ({ page }) => {
  await installStudioApiMock(page, signInFixture())
  await page.goto('/es/sign-in')

  await expect(page.getByRole('link', { name: 'Continuar con Google' })).toHaveAttribute(
    'href',
    GOOGLE,
  )
})

test('the screen leads to creating an account and to recovering a password', async ({ page }) => {
  await installStudioApiMock(page, signInFixture())
  await page.goto('/es/sign-in')

  await page.getByRole('link', { name: 'Créala' }).click()
  await expect(page).toHaveURL('/es/sign-up')

  await page.goto('/es/sign-in')
  await page.getByRole('link', { name: '¿La olvidaste?' }).click()
  await expect(page).toHaveURL('/es/password-reset')
})

test('the screen speaks English at /en/sign-in', async ({ page }) => {
  await installStudioApiMock(page, signInFixture())
  await page.goto('/en/sign-in')

  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Studio' })).toBeVisible()
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible()
})

test('the illustrative windows are hidden from assistive technology', async ({ page }) => {
  await installStudioApiMock(page, signInFixture())
  await page.goto('/es/sign-in')

  await expect(page.getByText('Laura Méndez').first()).toBeAttached()
  await expect(page.getByRole('heading', { name: 'Laura Méndez' })).toHaveCount(0)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the form fits without scrolling sideways', async ({ page }) => {
    await installStudioApiMock(page, signInFixture())
    await page.goto('/es/sign-in')

    await expect(page.getByLabel('Contraseña', { exact: true })).toBeVisible()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })
})
