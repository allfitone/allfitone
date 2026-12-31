import { expect, test, type Page } from '@playwright/test'

import {
  activeMembership,
  activeTeamMember,
  createStudioApiFixture,
  installStudioApiMock,
} from './studio-api-mock'

const STUDIO_ORIGIN = 'http://127.0.0.1:3101'
const SESSION_KEY = 'allfit-studio-session:v1'
const LOGOUT = '/studio/v1/auth/logout'

/** The closes a tab sent to the API, by the reason each one carried. */
function closesIn(fixture: ReturnType<typeof createStudioApiFixture>): unknown[] {
  return fixture.requests
    .filter((request) => request.method === 'POST' && request.path === LOGOUT)
    .map((request) => request.body)
}

/** Seeds what this browser remembers, once: the pages a close returns to keep what it wrote. */
async function remember(page: Page, record: Record<string, unknown>): Promise<void> {
  await page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem('e2e-seeded')) return
      sessionStorage.setItem('e2e-seeded', 'yes')
      localStorage.setItem(key, value)
    },
    [SESSION_KEY, JSON.stringify({ version: 1, ...record })] as const,
  )
}

test('ignores a manual logout form submission without explicit button activation', async ({
  page,
}) => {
  const fixture = createStudioApiFixture()
  await installStudioApiMock(page, fixture)
  await page.goto('/app')
  await expect(page.getByRole('heading', { name: '¿Cómo trabajas?' })).toBeVisible()

  await page.locator('form:has(input[name="reason"][value="manual"])').evaluate((form) => {
    ;(form as HTMLFormElement).requestSubmit()
  })

  await expect(page.getByRole('heading', { name: '¿Cómo trabajas?' })).toBeVisible()
  expect(
    fixture.requests.filter(
      (request) => request.method === 'POST' && request.path === '/studio/v1/auth/logout',
    ),
  ).toHaveLength(0)
})

test('clears the browser session and browser history cannot reveal the workspace', async ({
  page,
}) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)

  await page.goto(`/organizations/${activeMembership.organization_id}`)
  await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible()

  await page.getByRole('button', { name: 'Cerrar sesión' }).click()

  await expect(page.getByRole('link', { name: 'Empezar con Studio' }).first()).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL('/es')
  await expect(page.getByRole('link', { name: 'Empezar con Studio' }).first()).toBeVisible()
  await expect(page.getByText(activeMembership.display_name)).not.toBeVisible()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('allfit-studio-session:v1')
        if (!raw) return undefined
        const record = JSON.parse(raw) as { status?: string; confirmedAt?: number }
        return record.status === 'ended' && typeof record.confirmedAt === 'number'
      }),
    )
    .toBe(true)
  expect(
    fixture.requests.some(
      (request) =>
        request.method === 'POST' &&
        request.path === '/studio/v1/auth/logout' &&
        request.body === 'reason=manual',
    ),
  ).toBe(true)
})

/**
 * The person pressing this button is present and knows what they asked for, so the
 * workspace stays in place instead of being replaced by an explanatory screen. What it
 * must not do is stay usable or stay readable: `inert` removes it from reach and the
 * veil removes it from legibility until the redirect lands.
 */
test('keeps the workspace inert and illegible in place while a manual logout is in flight', async ({
  page,
}) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  await page.goto(`/organizations/${activeMembership.organization_id}`)
  await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible()
  await page.evaluate(() => {
    HTMLFormElement.prototype.submit = function recordPendingLogout() {
      document.documentElement.dataset.logoutPending = 'true'
    }
  })

  await page.getByRole('button', { name: 'Cerrar sesión' }).click()

  await expect(page.locator('html')).toHaveAttribute('data-logout-pending', 'true')
  await expect(page.locator('[data-session-ending]')).toHaveAttribute('inert', '')
  await expect(page.locator('[data-session-ending]')).toHaveCSS('filter', /blur\(7px\)/)
  await expect(page.locator('[data-session-ending] form button')).toBeDisabled()
  await expect(page.getByRole('status')).toHaveText('Cerrando tu sesión…')
  await expect(page.locator('[data-session-closing]')).toHaveCount(0)
  await expect(page.locator('html')).not.toHaveAttribute('data-session-locked', 'true')
})

/**
 * Coming back from the provider used to cost two 401s behind two loading screens: the
 * guard verifying the ended session, then the entry screen bootstrapping from scratch.
 * The first answer is the whole answer.
 */
test('returning from a manual logout verifies the session once', async ({ page }) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  await page.goto(`/organizations/${activeMembership.organization_id}`)
  await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible()
  fixture.requests.length = 0

  await page.getByRole('button', { name: 'Cerrar sesión' }).click()

  await expect(page.getByRole('link', { name: 'Empezar con Studio' }).first()).toBeVisible()
  // The landing paints before the guard answers, so wait for the answer itself:
  // the record only turns confirmed once the API has said 401.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('allfit-studio-session:v1')
        return raw ? (JSON.parse(raw) as { confirmedAt?: number }).confirmedAt !== undefined : false
      }),
    )
    .toBe(true)
  expect(
    fixture.requests.filter(
      (request) => request.method === 'GET' && request.path === '/studio/v1/session',
    ),
  ).toHaveLength(1)
})

/**
 * Any request that resolves while the logout POST is already navigating answers 401.
 * Treating that as "the session ended, go home" would replace the location and cancel
 * the navigation, leaving the provider session alive.
 */
test('a background 401 during a manual logout does not cancel the navigation', async ({ page }) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  const workspace = `/organizations/${activeMembership.organization_id}`
  await page.goto(workspace)
  await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible()
  await page.evaluate(() => {
    HTMLFormElement.prototype.submit = function recordPendingLogout() {
      document.documentElement.dataset.logoutPending = 'true'
    }
  })

  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page.locator('[data-session-ending]')).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('allfit:studio-unauthenticated')))

  await expect(page).toHaveURL(workspace)
  await expect(page.locator('[data-session-ending]')).toBeVisible()
})

test('a manual logout covers another Studio tab immediately', async ({ context, page }) => {
  const other = await context.newPage()
  let releaseLogout: (() => void) | undefined
  let recordLogoutRequest: (() => void) | undefined
  const logoutRelease = new Promise<void>((resolve) => {
    releaseLogout = resolve
  })
  const logoutRequested = new Promise<void>((resolve) => {
    recordLogoutRequest = resolve
  })
  const fixture = createStudioApiFixture({
    memberships: [activeMembership],
    intercept: async (request, current) => {
      if (request.method !== 'POST' || request.path !== '/studio/v1/auth/logout') return undefined
      recordLogoutRequest?.()
      await logoutRelease
      current.signedOut = true
      return { status: 303, headers: { Location: `${STUDIO_ORIGIN}/` } }
    },
  })
  await installStudioApiMock(page, fixture)
  await installStudioApiMock(other, fixture)
  await page.goto(`/organizations/${activeMembership.organization_id}`)
  await other.goto(`/organizations/${activeMembership.organization_id}`)
  await expect(other.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible()

  const logoutNavigation = page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await logoutRequested

  await expect(other.getByRole('status')).toHaveText('Cerrando tu sesión…')
  await expect(other.getByText(activeMembership.display_name)).toHaveCount(0)

  releaseLogout?.()
  await logoutNavigation
  // The tab that did not ask is the one that gets told what changed.
  await expect(other).toHaveURL('/es/sign-in')
  await expect(other.getByText('Cerraste la sesión en otra pestaña.')).toBeVisible()
  await expect(page).toHaveURL('/es')
})

test('a new cross-tab session cannot reuse the previous session query cache', async ({
  context,
  page,
}) => {
  const other = await context.newPage()
  const fixture = createStudioApiFixture({
    memberships: [activeMembership],
    organizationMemberships: [activeTeamMember],
  })
  await installStudioApiMock(page, fixture)
  await installStudioApiMock(other, fixture)
  await page.goto('/es')
  await other.goto(`/organizations/${activeMembership.organization_id}/team`)
  await expect(other.getByText('Ada Lovelace', { exact: true })).toBeVisible()
  const requestsBeforeSessionChange = fixture.requests.filter(
    (request) => request.method === 'GET' && request.path.endsWith('/memberships'),
  ).length

  await page.evaluate(() => {
    localStorage.setItem(
      'allfit-studio-session:v1',
      JSON.stringify({ version: 1, status: 'ended', endedAt: Date.now(), reason: 'manual' }),
    )
  })
  await expect(other.locator('[data-session-closing]')).toBeVisible()

  fixture.organizationMemberships = [
    { ...activeTeamMember, membership_id: 'new-session-member', display_name: 'Grace Hopper' },
  ]
  fixture.session = {
    authenticated: true,
    registration_status: 'complete',
    identity: { given_name: 'Grace', family_name: 'Hopper' },
  }
  await page.evaluate(() => {
    localStorage.setItem(
      'allfit-studio-session:v1',
      JSON.stringify({ version: 1, status: 'active', lastActivityAt: Date.now() }),
    )
  })

  await expect(other.getByText('Grace Hopper', { exact: true })).toBeVisible()
  await expect(other.getByText('Ada Lovelace', { exact: true })).toHaveCount(0)
  expect(
    fixture.requests.filter(
      (request) => request.method === 'GET' && request.path.endsWith('/memberships'),
    ).length,
  ).toBeGreaterThan(requestsBeforeSessionChange)
})

test('closes at thirty minutes and deliberate activity resets the deadline', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-08-10T12:00:00.000Z') })
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  await page.goto(`/organizations/${activeMembership.organization_id}`)
  await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible()
  await page.evaluate(() => {
    HTMLFormElement.prototype.requestSubmit = function recordIdleLogout() {
      const reason = new FormData(this).get('reason')
      document.documentElement.dataset.logoutReason = typeof reason === 'string' ? reason : ''
    }
  })

  await page.clock.fastForward(30 * 60 * 1000 - 1_000)
  await expect(page.locator('[data-session-closing]')).toHaveCount(0)

  await page.keyboard.press('Tab')
  await page.clock.fastForward(1_000)
  await expect(page.locator('[data-session-closing]')).toHaveCount(0)

  await page.clock.fastForward(30 * 60 * 1000)
  await expect(page.locator('[data-session-closing]')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-logout-reason', 'inactivity')
  await expect(page.locator('[data-session-content]')).toHaveCount(0)
  await expect(page.getByText(activeMembership.display_name)).toHaveCount(0)
})

test('shows a recoverable notice when only the browser logout can be confirmed', async ({
  page,
}) => {
  const fixture = createStudioApiFixture({
    intercept: (request, current) => {
      if (request.method !== 'POST' || request.path !== '/studio/v1/auth/logout') return undefined
      current.signedOut = true
      return { status: 303, headers: { Location: `${STUDIO_ORIGIN}/?logout=partial` } }
    },
  })
  await installStudioApiMock(page, fixture)
  await page.goto('/app')
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()

  await expect(page.getByText('La sesión se cerró en este equipo')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Empezar con Studio' }).first()).toBeVisible()
  await expect(page).toHaveURL('/es')
})

test('offers reauthentication when a restored page retains the secure logout lock', async ({
  page,
}) => {
  const fixture = createStudioApiFixture({ signedOut: true })
  await installStudioApiMock(page, fixture)
  await page.addInitScript(() => {
    localStorage.setItem(
      'allfit-studio-session:v1',
      JSON.stringify({ version: 1, status: 'ended', endedAt: Date.now() }),
    )
  })

  await page.goto('/es')
  await expect(page.getByRole('link', { name: 'Empezar con Studio' }).first()).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')))
  await expect(page.getByRole('link', { name: 'Empezar con Studio' }).first()).toBeVisible()
  await page
    .getByRole('link', { name: 'Empezar con Studio' })
    .first()
    .evaluate((link) => {
      link.addEventListener('click', (event) => event.preventDefault(), { once: true })
      ;(link as HTMLElement).click()
    })
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('allfit-studio-session:v1')))
    .toBeNull()
})

/**
 * A browser holds back animation frames in a tab nobody is looking at, and an idle
 * tab is exactly that. A close that waited for one never left the browser, so the
 * session stayed open at the API and the next Studio tab found it half closed.
 */
test('an idle close reaches the API from a tab in the background', async ({ page }) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  await page.addInitScript(() => {
    // Only while the tab is away: the sign-in screen is what the person comes back to.
    if (!window.location.pathname.startsWith('/organizations')) return
    window.requestAnimationFrame = () => 0
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden' })
  })
  await remember(page, { status: 'active', lastActivityAt: Date.now() - 30 * 60 * 1000 + 4_000 })

  await page.goto(`/organizations/${activeMembership.organization_id}`)

  await expect.poll(() => closesIn(fixture), { timeout: 12_000 }).toEqual(['reason=inactivity'])
  await expect(page).toHaveURL('/es/sign-in')
  await expect(page.getByText('Tu sesión terminó por inactividad.')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Entra a Studio' })).toBeVisible()
})

test('Studio finishes a half-closed session by itself and opens the sign-in screen', async ({
  page,
}) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  await remember(page, { status: 'ended', endedAt: Date.now(), reason: 'inactivity' })

  await page.goto(`/organizations/${activeMembership.organization_id}`)

  await expect(page).toHaveURL('/es/sign-in')
  await expect(page.getByText('Tu sesión terminó por inactividad.')).toBeVisible()
  await expect(page.getByLabel('Correo', { exact: true })).toBeVisible()
  expect(closesIn(fixture)).toEqual(['reason=recovery'])
  // The previous session never asked for anything beyond whether it was still open.
  expect(
    fixture.requests.filter(
      (request) => request.method === 'GET' && request.path !== '/studio/v1/session',
    ),
  ).toEqual([])
})

test('a close with no reason to tell opens the sign-in screen without a notice', async ({
  page,
}) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  await remember(page, { status: 'ended', endedAt: Date.now() })

  await page.goto(`/organizations/${activeMembership.organization_id}`)

  await expect(page).toHaveURL('/es/sign-in')
  await expect(page.getByRole('heading', { level: 1, name: 'Entra a Studio' })).toBeVisible()
  await expect(page.locator('[data-session-notice]')).toHaveCount(0)
  expect(closesIn(fixture)).toEqual(['reason=recovery'])
})

test('a close Studio cannot check says so on the sign-in screen and can be retried', async ({
  page,
}) => {
  let reachable = false
  const fixture = createStudioApiFixture({
    memberships: [activeMembership],
    intercept: (request) =>
      request.path === '/studio/v1/session' && !reachable
        ? { status: 503, body: { error: { code: 'upstream-unavailable' } } }
        : undefined,
  })
  await installStudioApiMock(page, fixture)
  await remember(page, { status: 'ended', endedAt: Date.now(), reason: 'inactivity' })

  await page.goto(`/organizations/${activeMembership.organization_id}`)

  await expect(page).toHaveURL('/es/sign-in', { timeout: 15_000 })
  await expect(page.getByText('No pudimos cerrar tu sesión anterior.')).toBeVisible()
  await expect(page.getByText(activeMembership.display_name)).toHaveCount(0)
  expect(closesIn(fixture)).toEqual([])

  reachable = true
  await page.getByRole('button', { name: 'Reintentar' }).click()

  await expect.poll(() => closesIn(fixture)).toEqual(['reason=recovery'])
  await expect(page).toHaveURL('/es/sign-in')
  await expect(page.getByText('Tu sesión terminó por inactividad.')).toBeVisible()
  await expect(page.getByText('No pudimos cerrar tu sesión anterior.')).toHaveCount(0)
})

/**
 * Forgetting the ended session before the API lets go of it would leave the old
 * cookie alone with a browser that no longer knows to distrust it: one Back from
 * Google and the previous person's workspace opens.
 */
test('a close the API never completes is tried once and keeps Google shut', async ({ page }) => {
  const fixture = createStudioApiFixture({
    memberships: [activeMembership],
    intercept: (request) =>
      request.method === 'POST' && request.path === LOGOUT
        ? { status: 303, headers: { Location: `${STUDIO_ORIGIN}/` } }
        : undefined,
  })
  await installStudioApiMock(page, fixture)
  await remember(page, { status: 'ended', endedAt: Date.now(), reason: 'manual' })

  await page.goto(`/organizations/${activeMembership.organization_id}`)

  await expect(page.getByText('No pudimos cerrar tu sesión anterior.')).toBeVisible()
  await expect(page).toHaveURL('/es/sign-in')
  expect(closesIn(fixture)).toEqual(['reason=recovery'])

  await page.getByRole('link', { name: 'Continuar con Google' }).click()

  await expect.poll(() => closesIn(fixture)).toEqual(['reason=recovery', 'reason=recovery'])
  await expect(page.getByText('No pudimos cerrar tu sesión anterior.')).toBeVisible()
  expect(fixture.requests.some((request) => request.path === '/studio/v1/auth/start')).toBe(false)
  await page.goto(`/organizations/${activeMembership.organization_id}`)
  await expect(page).toHaveURL('/es/sign-in')
  await expect(page.getByText(activeMembership.display_name)).toHaveCount(0)
})

test('a new password sign-in replaces the session that could not be closed', async ({ page }) => {
  let reachable = false
  const fixture = createStudioApiFixture({
    memberships: [activeMembership],
    intercept: (request) => {
      if (request.path === '/studio/v1/session' && !reachable) {
        return { status: 503, body: { error: { code: 'upstream-unavailable' } } }
      }
      if (request.method === 'POST' && request.path === '/studio/v1/auth/sessions') {
        reachable = true
        return { status: 204 }
      }
      return undefined
    },
  })
  await installStudioApiMock(page, fixture)
  await remember(page, { status: 'ended', endedAt: Date.now(), reason: 'inactivity' })
  await page.goto('/es/sign-in')
  await expect(page.getByText('No pudimos cerrar tu sesión anterior.')).toBeVisible()

  await page.getByLabel('Correo', { exact: true }).fill('entrenadora@estudio.co')
  await page.getByLabel('Contraseña', { exact: true }).fill('Fuerza2026')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()

  await expect(page).toHaveURL(`/organizations/${activeMembership.organization_id}`)
  await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible()
  expect(closesIn(fixture)).toEqual([])
})

test('an idle close waits for the network instead of leaving for an error page', async ({
  context,
  page,
}) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  await remember(page, { status: 'active', lastActivityAt: Date.now() - 30 * 60 * 1000 + 4_000 })
  const workspace = `/organizations/${activeMembership.organization_id}`
  await page.goto(workspace)
  await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible()

  await context.setOffline(true)
  await expect(page.getByRole('status')).toHaveText('Cerrando tu sesión…', { timeout: 10_000 })
  await expect(page.locator('[data-session-content]')).toHaveCount(0)
  await expect(page).toHaveURL(workspace)
  expect(closesIn(fixture)).toEqual([])

  await context.setOffline(false)
  await expect(page).toHaveURL('/es/sign-in')
  await expect(page.getByText('Tu sesión terminó por inactividad.')).toBeVisible()
  expect(closesIn(fixture)).toEqual(['reason=inactivity'])
})

test('preserves a pending team invitation while Studio finishes the close', async ({ page }) => {
  const invitationToken = 'A'.repeat(43)
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  await remember(page, { status: 'ended', endedAt: Date.now() })
  await page.addInitScript((token) => {
    sessionStorage.setItem('allfit-invitation-token:v1', token)
  }, invitationToken)

  await page.goto('/es')

  await expect(page).toHaveURL('/invitations')
  await expect.poll(() => closesIn(fixture)).toEqual(['reason=recovery'])
  await expect(page).toHaveURL('/invitations')
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('allfit-invitation-token:v1')))
    .toBe(invitationToken)
})
