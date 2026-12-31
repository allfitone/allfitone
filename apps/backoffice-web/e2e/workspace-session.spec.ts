import { expect, test, type BrowserContext, type Page } from '@playwright/test'

import {
  activeSession,
  createBackofficeFixture,
  mockBackofficeApi,
  type BackofficeFixture,
} from './backoffice-api-mock'

/**
 * The session lifecycle inside the workspace, where the protected data lives.
 *
 * The access screen hands a confirmed session straight to Inicio and never shows it
 * itself, so every rule about a live session is held here: it ends at the deadline,
 * across tabs, on return and on Back. Ending never asks anything of the operator: the
 * Backoffice finishes the close by itself and the sign-in says why it is there.
 */

const LOGIN = { name: 'Identifica tu acceso.' }

function workspace(page: Page) {
  return page.locator('[data-backoffice-content]')
}

const ENDED = {
  inactivity: 'Tu sesión terminó por inactividad.',
  elsewhere: 'Cerraste la sesión en otra pestaña.',
  expired: 'El acceso anterior terminó',
  unfinished: 'No pudimos cerrar tu sesión anterior.',
}

async function expectSignedOut(page: Page, reason?: keyof typeof ENDED) {
  await expect(page.getByRole('heading', LOGIN)).toBeVisible({ timeout: 10_000 })
  await expect(workspace(page)).toHaveCount(0)
  await expect(page.getByText('Ada Lovelace', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Completar cierre' })).toHaveCount(0)
  for (const [key, text] of Object.entries(ENDED)) {
    await expect(page.getByText(text)).toHaveCount(key === reason ? 1 : 0)
  }
}

function logouts(fixture: BackofficeFixture) {
  return fixture.requests
    .filter((request) => request.path === '/backoffice/v1/auth/logout')
    .map((request) => request.body)
}

function passwords(fixture: BackofficeFixture) {
  return fixture.requests.filter((request) => request.path === '/backoffice/v1/auth/password')
}

/** What a browser keeps when its tab went away before the API confirmed the end. */
async function leaveHalfClosed(context: BrowserContext, reason: 'inactivity' | 'manual') {
  await context.addInitScript((endReason) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', 'yes')
    localStorage.setItem(
      'allfit-backoffice-session:v1',
      JSON.stringify({
        version: 1,
        status: 'ended',
        endedAt: Date.now() - 60_000,
        reason: endReason,
      }),
    )
  }, reason)
}

async function signIn(page: Page) {
  await page.getByLabel('Correo').fill('operator@example.test')
  await page.getByLabel('Contraseña').fill('Password123!')
  await page.getByRole('button', { name: 'Continuar', exact: true }).click()
}

test('the workspace ends at the API session deadline and says it was inactivity', async ({
  context,
  page,
}) => {
  const session = activeSession()
  session.inactivity_expires_at = new Date(Date.now() + 1_500).toISOString()
  const fixture = createBackofficeFixture({ session })
  await mockBackofficeApi(context, fixture)

  await page.goto('/team')
  await expect(workspace(page)).toBeVisible()

  await expectSignedOut(page, 'inactivity')
  expect(logouts(fixture)).toEqual([{ reason: 'inactivity' }])

  // It explains this arrival only: a later visit is an ordinary one.
  await page.reload()
  await expectSignedOut(page)
})

test('the twelve-hour limit is not blamed on inactivity', async ({ context, page }) => {
  const session = activeSession()
  session.absolute_expires_at = new Date(Date.now() + 1_500).toISOString()
  const fixture = createBackofficeFixture({ session })
  await mockBackofficeApi(context, fixture)

  await page.goto('/team')
  await expect(workspace(page)).toBeVisible()

  await expectSignedOut(page, 'expired')
})

test('meaningful activity keeps the workspace past the deadline it first read', async ({
  context,
  page,
}) => {
  const fixture = createBackofficeFixture({ session: activeSession() })
  await mockBackofficeApi(context, fixture)
  await page.clock.install()

  await page.goto('/team')
  await expect(workspace(page)).toBeVisible()

  // The API extends inactivity on every request; the heartbeat is how the page learns it.
  const extended = activeSession()
  extended.inactivity_expires_at = new Date(Date.now() + 40 * 60_000).toISOString()
  fixture.session = extended
  await page.clock.fastForward('02:00')
  await page.locator('[data-backoffice-header]').click()
  // Wait for the page to hold the new deadline, not for a request: the clock must not outrun it.
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('allfit-backoffice-session:v1')))
    .toContain(`"inactivityExpiresAt":${Date.parse(extended.inactivity_expires_at)}`)

  await page.clock.fastForward('20:00')
  await expect(workspace(page)).toBeVisible()
  expect(fixture.requests.some((r) => r.path === '/backoffice/v1/auth/logout')).toBe(false)
})

test('a sign-out in another tab clears the workspace without revealing it', async ({ context }) => {
  const fixture = createBackofficeFixture({ session: activeSession() })
  await mockBackofficeApi(context, fixture)
  const access = await context.newPage()
  const working = await context.newPage()
  await access.goto('/')
  await working.goto('/team')
  await expect(workspace(working)).toBeVisible()

  await access.getByRole('button', { name: 'Cerrar sesión' }).click()

  await expectSignedOut(working, 'elsewhere')
})

test('signing out of the workspace ends the session in every tab', async ({ context }) => {
  const fixture = createBackofficeFixture({ session: activeSession() })
  await mockBackofficeApi(context, fixture)
  const first = await context.newPage()
  const second = await context.newPage()
  await first.goto('/team')
  await second.goto('/people')
  await expect(workspace(first)).toBeVisible()
  await expect(workspace(second)).toBeVisible()

  await first.getByRole('button', { name: 'Cerrar sesión' }).click()

  await expectSignedOut(first)
  await expectSignedOut(second, 'elsewhere')
  expect(logouts(fixture)).toEqual([{ reason: 'manual' }])
})

test('a sign-out the API never confirmed is finished without asking anybody', async ({
  context,
  page,
}) => {
  const fixture = createBackofficeFixture({ session: activeSession(), logoutFails: true })
  await mockBackofficeApi(context, fixture)
  await page.goto('/team')
  await expect(workspace(page)).toBeVisible()

  await page.getByRole('button', { name: 'Cerrar sesión' }).click()

  await expectSignedOut(page)
  expect(logouts(fixture)).toEqual([{ reason: 'manual' }, { reason: 'recovery' }])
  expect(fixture.session).toBeUndefined()
})

test('a session an earlier tab left half closed is closed on arrival, and says why', async ({
  context,
  page,
}) => {
  const fixture = createBackofficeFixture({ session: activeSession() })
  await mockBackofficeApi(context, fixture)
  await leaveHalfClosed(context, 'inactivity')

  await page.goto('/team')

  await expectSignedOut(page, 'inactivity')
  expect(logouts(fixture)).toEqual([{ reason: 'recovery' }])
})

test('a close the API keeps losing waits on the sign-in, with a way to retry it', async ({
  context,
  page,
}) => {
  const fixture = createBackofficeFixture({ session: activeSession(), logoutFails: 'always' })
  await mockBackofficeApi(context, fixture)
  await leaveHalfClosed(context, 'inactivity')

  await page.goto('/')
  await expectSignedOut(page, 'unfinished')

  // Neither a reload nor the way to reset a password forgets that it is still open.
  await page.getByRole('button', { name: 'Olvidé mi contraseña' }).click()
  await page.getByRole('button', { name: 'Volver al acceso' }).click()
  await expectSignedOut(page, 'unfinished')
  await page.reload()
  await expectSignedOut(page, 'unfinished')

  fixture.logoutFails = false
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expectSignedOut(page, 'inactivity')
  expect(fixture.session).toBeUndefined()
})

test('nobody signs in over a session that is still open', async ({ context, page }) => {
  const fixture = createBackofficeFixture({ session: activeSession(), logoutFails: 'always' })
  await mockBackofficeApi(context, fixture)
  await leaveHalfClosed(context, 'manual')
  await page.goto('/')
  await expectSignedOut(page, 'unfinished')

  await signIn(page)
  await expect(page.getByText('Acceso no confirmado')).toBeVisible()
  expect(passwords(fixture)).toHaveLength(0)

  fixture.logoutFails = false
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Confirma el código.' })).toBeVisible()
  const order = fixture.requests.map((request) => request.path)
  expect(order.lastIndexOf('/backoffice/v1/auth/logout')).toBeLessThan(
    order.indexOf('/backoffice/v1/auth/password'),
  )
  expect(passwords(fixture)).toHaveLength(1)
})

test('an unfinished close gives way to the session another tab opened', async ({ context }) => {
  const fixture = createBackofficeFixture({ session: activeSession(), logoutFails: 'always' })
  await mockBackofficeApi(context, fixture)
  const page = await context.newPage()
  const other = await context.newPage()
  // Any address of the same origin: this tab only has to share the stored record.
  await other.goto('/no-such-page')
  await leaveHalfClosed(context, 'manual')
  await page.goto('/')
  await expectSignedOut(page, 'unfinished')

  await other.evaluate(() => {
    const now = Date.now()
    localStorage.setItem(
      'allfit-backoffice-session:v1',
      JSON.stringify({
        version: 1,
        status: 'active',
        lastVerifiedAt: now,
        inactivityExpiresAt: now + 60 * 60_000,
        absoluteExpiresAt: now + 12 * 60 * 60_000,
      }),
    )
  })

  await expect(page).toHaveURL(/\/panel$/)
  await expect(workspace(page)).toBeVisible()
})

test('returning to a workspace tab whose session was revoked does not show it', async ({
  context,
  page,
}) => {
  const fixture = createBackofficeFixture({ session: activeSession() })
  await mockBackofficeApi(context, fixture)
  await page.goto('/team')
  await expect(workspace(page)).toBeVisible()

  fixture.session = undefined
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

  await expectSignedOut(page, 'expired')
})

test('going Back to a workspace whose session was revoked meanwhile does not show it', async ({
  context,
  page,
}) => {
  const fixture = createBackofficeFixture({ session: activeSession() })
  await mockBackofficeApi(context, fixture)
  await page.goto('/team')
  await expect(workspace(page)).toBeVisible()
  await page.goto('about:blank')

  fixture.session = undefined
  await page.goBack()

  await expectSignedOut(page, 'expired')
})
