/**
 * Creating a Studio account at `/es/sign-up` (ADR-055, OP-IDN-077 and OP-IDN-078).
 *
 * The person gives her own email and password, receives a six-digit code and,
 * once it is verified, enters with the session the API opens. The API answers
 * the same whether or not the address already has an account, so the screen
 * always moves on to the code.
 */
import { expect, test, type Page } from '@playwright/test'

import {
  activeMembership,
  createStudioApiFixture,
  installStudioApiMock,
  type MockResponse,
} from './studio-api-mock'

const REGISTRATIONS = '/studio/v1/auth/registrations'
const VERIFICATION = '/studio/v1/auth/registrations/verification'
const EMAIL = 'entrenadora@estudio.co'
const PASSWORD = 'Fuerza2026'

function signUpFixture({
  register = { status: 202 },
  verify = { status: 204 },
}: { register?: MockResponse; verify?: MockResponse } = {}) {
  return createStudioApiFixture({
    signedOut: true,
    memberships: [activeMembership],
    intercept: (request, fixture) => {
      if (request.method !== 'POST') return undefined
      if (request.path === REGISTRATIONS) return register
      if (request.path === VERIFICATION) {
        if (verify.status === 204) fixture.signedOut = false
        return verify
      }
      return undefined
    },
  })
}

async function fillAccount(page: Page, password = PASSWORD) {
  await page.getByLabel('Correo', { exact: true }).fill(EMAIL)
  await page.getByLabel('Contraseña', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click()
}

test('the password rules light up as the person types', async ({ page }) => {
  await installStudioApiMock(page, signUpFixture())
  await page.goto('/es/sign-up')

  await page.getByLabel('Contraseña', { exact: true }).fill('fuerza')
  const rules = page.getByRole('list', { name: 'La contraseña necesita' })
  await expect(rules.getByRole('listitem').filter({ hasText: 'Una minúscula' })).toHaveAttribute(
    'data-met',
    'true',
  )
  await expect(
    rules.getByRole('listitem').filter({ hasText: 'Una mayúscula' }),
  ).not.toHaveAttribute('data-met', 'true')
})

test('a weak password is explained and nothing is sent', async ({ page }) => {
  const fixture = signUpFixture()
  await installStudioApiMock(page, fixture)
  await page.goto('/es/sign-up')

  await fillAccount(page, 'fuerza')

  await expect(page.getByText('A la contraseña le falta lo que está en gris.')).toBeVisible()
  expect(fixture.requests.some((request) => request.path === REGISTRATIONS)).toBe(false)
})

test('the account is created, the code verified and the person enters', async ({ page }) => {
  const fixture = signUpFixture()
  await installStudioApiMock(page, fixture)
  await page.goto('/es/sign-up')

  await fillAccount(page)

  await expect(page.getByRole('heading', { level: 1, name: 'Escribe el código' })).toBeVisible()
  await expect(page.getByText(EMAIL)).toBeVisible()
  const registration = fixture.requests.find((request) => request.path === REGISTRATIONS)
  expect(registration?.body).toEqual({ email: EMAIL, password: PASSWORD })

  await page.getByLabel('Código de 6 dígitos').fill('123456')
  await page.getByRole('button', { name: 'Verificar y entrar' }).click()

  await expect(page).toHaveURL(/\/app/)
  const verification = fixture.requests.find((request) => request.path === VERIFICATION)
  expect(verification?.search).toBe('')
  expect(verification?.body).toEqual({ email: EMAIL, password: PASSWORD, code: '123456' })
})

test('a password the API refuses is explained on the account step', async ({ page }) => {
  await installStudioApiMock(
    page,
    signUpFixture({ register: { status: 422, body: { error: { code: 'weak-password' } } } }),
  )
  await page.goto('/es/sign-up')

  await fillAccount(page)

  await expect(page.getByText('A la contraseña le falta lo que está en gris.')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Crea tu cuenta' })).toBeVisible()
})

test('an incomplete code is explained and nothing is sent', async ({ page }) => {
  const fixture = signUpFixture()
  await installStudioApiMock(page, fixture)
  await page.goto('/es/sign-up')
  await fillAccount(page)

  await page.getByLabel('Código de 6 dígitos').fill('123')
  await page.getByRole('button', { name: 'Verificar y entrar' }).click()

  await expect(page.getByText('Escribe los 6 dígitos del código.')).toBeVisible()
  expect(fixture.requests.some((request) => request.path === VERIFICATION)).toBe(false)
})

test('a wrong or expired code is explained', async ({ page }) => {
  await installStudioApiMock(
    page,
    signUpFixture({ verify: { status: 401, body: { error: { code: 'unauthenticated' } } } }),
  )
  await page.goto('/es/sign-up')
  await fillAccount(page)

  await page.getByLabel('Código de 6 dígitos').fill('654321')
  await page.getByRole('button', { name: 'Verificar y entrar' }).click()

  await expect(page.getByText('Ese código no es correcto o ya venció.')).toBeVisible()
  await expect(page).toHaveURL('/es/sign-up')
})

// Changing the language loads the other page, which would lose the account and its code.
test('the language is chosen before the code is sent, not while it is typed', async ({ page }) => {
  await installStudioApiMock(page, signUpFixture())
  await page.goto('/es/sign-up')
  await expect(page.getByRole('group', { name: 'Idioma' })).toBeVisible()

  await fillAccount(page)

  await expect(page.getByRole('heading', { level: 1, name: 'Escribe el código' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Idioma' })).toHaveCount(0)
})

test('the person can go back and change the email', async ({ page }) => {
  await installStudioApiMock(page, signUpFixture())
  await page.goto('/es/sign-up')
  await fillAccount(page)

  await page.getByRole('button', { name: 'Cambiar correo' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Crea tu cuenta' })).toBeVisible()
  await expect(page.getByLabel('Correo', { exact: true })).toHaveValue(EMAIL)
})

test('the screen leads back to signing in', async ({ page }) => {
  await installStudioApiMock(page, signUpFixture())
  await page.goto('/es/sign-up')

  await page.getByRole('link', { name: 'Entra', exact: true }).click()

  await expect(page).toHaveURL('/es/sign-in')
})

test('the screen speaks English at /en/sign-up', async ({ page }) => {
  await installStudioApiMock(page, signUpFixture())
  await page.goto('/en/sign-up')

  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByRole('heading', { level: 1, name: 'Create your account' })).toBeVisible()
})
