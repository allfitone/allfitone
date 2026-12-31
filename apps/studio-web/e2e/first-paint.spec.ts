/**
 * What the first paint is allowed to claim.
 *
 * Two things were asserted before the app knew them, and both were visible as a
 * flash on every reload: the consent panel opened at people who had already
 * answered it, and the setup progress announced "step 1 of 3" to visitors who
 * were on their way to the access landing, which has no setup at all.
 *
 * Neither is a timing problem, so neither is fixed with a timer. The rule is
 * that a screen does not assert a state the app has not resolved.
 */
import { expect, test, type Page } from '@playwright/test'

import { activeMembership, createStudioApiFixture, installStudioApiMock } from './studio-api-mock'

/** The steps of the setup, as the Design System marks them. */
const SETUP_PROGRESS = '[data-slot="setup-progress"]'

declare global {
  interface Window {
    __loadingStageSeen?: boolean
  }
}

test.describe('server-rendered first paint', () => {
  // No JavaScript means no hydration, so this is exactly the markup that
  // reaches the browser before any effect has run.
  test.use({ javaScriptEnabled: false })

  test('does not open the consent panel before the decision is known', async ({ page }) => {
    await page.goto('/es')

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByText('Analítica opcional')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Permitir analítica' })).toHaveCount(0)
  })

  test('does not announce a setup step it has not resolved', async ({ page }) => {
    await page.goto('/es')

    await expect(page.locator(SETUP_PROGRESS)).toHaveCount(0)
  })

  // The landing is public, so it has nothing to wait for. Its way in points at
  // the workspace entry until a script can tell who is here.
  test('paints the landing itself rather than an empty frame', async ({ page }) => {
    await page.goto('/es')

    await expect(page.getByRole('heading', { level: 1, name: /Tus clientes/ })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Empezar con Studio' }).first()).toHaveAttribute(
      'href',
      '/app',
    )
  })
})

test('an undecided visitor still gets the consent panel once it is known', async ({ page }) => {
  // installStudioApiMock seeds a denied decision unless told otherwise, so an
  // undecided visitor has to be asked for explicitly.
  await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }), {
    consent: 'undecided',
  })
  await page.goto('/es')
  // The landing asks once the visitor scrolls; `landing-entry.spec.ts` holds why.
  await page.mouse.wheel(0, 400)

  await expect(page.getByText('Analítica opcional')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Permitir analítica' })).toBeVisible()
})

test('a decided visitor never sees the consent panel', async ({ page }) => {
  await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))
  await page.goto('/es')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // The decision is read after hydration; idle is when its absence means something.
  await page.waitForLoadState('networkidle')

  await expect(page.locator('[data-analytics-controls]')).toHaveCount(0)
})

test('the setup progress appears once the step is actually known', async ({ page }) => {
  await installStudioApiMock(page, createStudioApiFixture())
  await page.goto('/app')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  // The setup does know where the person is, so it says so. This is the other
  // half: the rule is "do not claim what you do not know", not "never show progress".
  await expect(page.locator(SETUP_PROGRESS)).toHaveCount(1)
  await expect(page.locator(SETUP_PROGRESS).locator('[aria-current="step"]')).toContainText(
    'Tu trabajo',
  )
})

/**
 * Watches the DOM from before navigation, so "it never appeared" is a recorded
 * fact rather than a lucky poll after the moment has passed.
 */
async function watchForLoadingStage(page: Page): Promise<() => Promise<boolean>> {
  await page.addInitScript(() => {
    const flag = { seen: false }
    Object.defineProperty(window, '__loadingStageSeen', { get: () => flag.seen })
    const look = () => {
      if (document.querySelector('[data-studio-loading]')) flag.seen = true
    }
    // The script runs before the document is parsed, so documentElement may not
    // exist yet. Observing `document` itself works from the very first node.
    new MutationObserver(look).observe(document, { childList: true, subtree: true })
    look()
  })
  return () => page.evaluate(() => window.__loadingStageSeen as boolean)
}

test('a reload that already knows the answer never paints a loading card', async ({ page }) => {
  const seen = await watchForLoadingStage(page)
  // What the app itself writes after the API answers 401 once.
  await page.addInitScript(() => {
    localStorage.setItem(
      'allfit-studio-session:v1',
      JSON.stringify({ version: 1, status: 'ended', endedAt: Date.now(), confirmedAt: Date.now() }),
    )
  })
  await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))

  await page.goto('/app')
  await expect(page).toHaveURL('/es')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  expect(await seen(), 'the loading card painted on a reload that needed no wait').toBe(false)
})

test('a wait long enough to feel is still announced', async ({ page }) => {
  await installStudioApiMock(
    page,
    createStudioApiFixture({
      signedOut: true,
      intercept: async (request) => {
        if (request.path === '/studio/v1/entry-context') {
          await new Promise((resolve) => setTimeout(resolve, 3_000))
        }
        return undefined
      },
    }),
  )

  await page.goto('/app')

  // Nothing is claimed immediately, and the indicator arrives once the wait has
  // earned it rather than being suppressed outright.
  await expect(page.getByText('Preparando tu espacio…')).toBeVisible()
})

test('consulting an invitation is not step one of onboarding', async ({ page }) => {
  await installStudioApiMock(
    page,
    createStudioApiFixture({
      memberships: [activeMembership],
      intercept: async (request) => {
        if (request.path === '/studio/v1/invitations/resolve') {
          await new Promise((resolve) => setTimeout(resolve, 15_000))
        }
        return undefined
      },
    }),
  )
  await page.goto(`/invitations#token=${'A'.repeat(43)}`)

  await expect(page.getByText('Consultando la invitación…')).toBeVisible()
  await expect(page.locator(SETUP_PROGRESS)).toHaveCount(0)
})
