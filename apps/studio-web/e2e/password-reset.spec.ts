/**
 * Asking for a password-recovery link at `/es/password-reset` (ADR-055,
 * OP-IDN-079). The answer is the same whether or not the address has an account
 * (HU-STUDIO-003); the provider sends the link and owns the page that sets the
 * new password.
 */
import { expect, test } from '@playwright/test'

import { createStudioApiFixture, installStudioApiMock, type MockResponse } from './studio-api-mock'

const RESETS = '/studio/v1/auth/password-resets'

function resetFixture(answer: MockResponse = { status: 202 }) {
  return createStudioApiFixture({
    signedOut: true,
    intercept: (request) =>
      request.method === 'POST' && request.path === RESETS ? answer : undefined,
  })
}

test('the link is asked for and the answer never says whether the account exists', async ({
  page,
}) => {
  const fixture = resetFixture()
  await installStudioApiMock(page, fixture)
  await page.goto('/es/password-reset')
  await expect(page.getByRole('group', { name: 'Idioma' })).toBeVisible()

  await page.getByLabel('Correo', { exact: true }).fill(' entrenadora@estudio.co ')
  await page.getByRole('button', { name: 'Enviar enlace' }).click()

  const status = page.getByRole('status').filter({ hasText: 'Revisa tu correo' })
  await expect(status).toContainText('Si ese correo tiene una cuenta')
  // The other language would open an empty form and hide that the link was sent.
  await expect(page.getByRole('group', { name: 'Idioma' })).toHaveCount(0)
  const post = fixture.requests.find((request) => request.path === RESETS)
  expect(post?.search).toBe('')
  expect(post?.body).toEqual({ email: 'entrenadora@estudio.co' })
})

test('an incomplete address is explained and goes nowhere', async ({ page }) => {
  const fixture = resetFixture()
  await installStudioApiMock(page, fixture)
  await page.goto('/es/password-reset')

  await page.getByLabel('Correo', { exact: true }).fill('laura@')
  await page.getByRole('button', { name: 'Enviar enlace' }).click()

  await expect(
    page.getByText('Escribe un correo completo, por ejemplo nombre@tuestudio.co.'),
  ).toBeVisible()
  expect(fixture.requests.some((request) => request.path === RESETS)).toBe(false)
})

test('an unavailable service is explained', async ({ page }) => {
  await installStudioApiMock(
    page,
    resetFixture({ status: 503, body: { error: { code: 'unavailable' } } }),
  )
  await page.goto('/es/password-reset')

  await page.getByLabel('Correo', { exact: true }).fill('entrenadora@estudio.co')
  await page.getByRole('button', { name: 'Enviar enlace' }).click()

  await expect(
    page.getByText('No pudimos conectar con Studio. Inténtalo de nuevo en un momento.'),
  ).toBeVisible()
})

test('the screen leads back to signing in', async ({ page }) => {
  await installStudioApiMock(page, resetFixture())
  await page.goto('/es/password-reset')

  await page.getByRole('link', { name: 'Volver a entrar' }).click()

  await expect(page).toHaveURL('/es/sign-in')
})

test('the screen speaks English at /en/password-reset', async ({ page }) => {
  await installStudioApiMock(page, resetFixture())
  await page.goto('/en/password-reset')

  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByRole('heading', { level: 1, name: 'Reset your password' })).toBeVisible()
})
