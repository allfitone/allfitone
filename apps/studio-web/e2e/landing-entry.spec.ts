/**
 * The public landing at `/es` and `/en`, and the way from it into Studio.
 *
 * The landing used to be one state of the workspace entry: every visit asked
 * the API who was there before painting anything, so a first-time visitor
 * waited on that round trip and saw nothing while the API was slow or down.
 * Now the landing paints without asking, and the question moves to the moment
 * somebody asks to enter.
 *
 * "Entrar" decides on click, because only the browser knows whether it holds a
 * Studio session. None, and it goes to the sign-in screen. Possibly one,
 * and it goes through `/app`, whose guard verifies before it trusts. Until the
 * page hydrates the anchor points at `/app`, so an early click is a safe one.
 *
 * Only the landing has languages. `/` picks one from the browser, and the
 * workspace behind it keeps its Spanish, unprefixed addresses.
 */
import { expect, test } from '@playwright/test'

import { activeMembership, createStudioApiFixture, installStudioApiMock } from './studio-api-mock'

const SESSION_KEY = 'allfit-studio-session:v1'

test('an anonymous visit reads nothing from the API', async ({ page }) => {
  const fixture = createStudioApiFixture({ signedOut: true })
  await installStudioApiMock(page, fixture)

  await page.goto('/es')
  await expect(page.getByRole('heading', { level: 1, name: /Tus clientes/ })).toBeVisible()
  // A late bootstrap would show up here; idle is when its absence means something.
  await page.waitForLoadState('networkidle')

  expect(fixture.requests.map((request) => `${request.method} ${request.path}`)).toEqual([])
})

// The main action is for someone new, so it opens account creation; whoever has
// an account signs in beside it. `sign-up.spec.ts` and `sign-in.spec.ts` follow
// each screen from there.
test('without a Studio session, the main action creates an account', async ({ page }) => {
  const fixture = createStudioApiFixture({ signedOut: true })
  await installStudioApiMock(page, fixture)
  await page.goto('/en')

  await page.getByRole('link', { name: 'Start with Studio' }).first().click()

  await expect(page).toHaveURL('/en/sign-up')
  expect(fixture.requests.some((request) => request.path === '/studio/v1/auth/start')).toBe(false)
})

test('without a Studio session, «Entrar» in the header opens the sign-in screen', async ({
  page,
}) => {
  const fixture = createStudioApiFixture({ signedOut: true })
  await installStudioApiMock(page, fixture)
  await page.goto('/es')

  await page.getByRole('banner').getByRole('link', { name: 'Entrar', exact: true }).click()

  await expect(page).toHaveURL('/es/sign-in')
  expect(fixture.requests.some((request) => request.path === '/studio/v1/auth/start')).toBe(false)
})

test('the sign-in screen leads back to the landing', async ({ page }) => {
  await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))
  await page.goto('/es/sign-in')

  await page.getByRole('link', { name: 'Allfit Studio, inicio' }).click()

  await expect(page).toHaveURL('/es')
})

test('the first Tab offers to skip to the content', async ({ page }) => {
  await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))
  await page.goto('/es')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  await page.keyboard.press('Tab')

  const skip = page.getByRole('link', { name: 'Saltar al contenido' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await expect(skip).toHaveAttribute('href', '#content')
})

/**
 * The header follows the scroll, so it is where someone who comes back every
 * day looks for the way in. From 480px it holds the language switch too; below
 * that the switch waits in the menu rather than push the menu off the screen.
 */
for (const { width, switchIn } of [
  { width: 360, switchIn: 'menu' },
  { width: 390, switchIn: 'menu' },
  { width: 430, switchIn: 'menu' },
  { width: 480, switchIn: 'header' },
] as const) {
  test(`at ${String(width)}px the header keeps «Entrar» and one language switch shows`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 })
    await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))
    await page.goto('/es')

    const enter = page.getByRole('banner').getByRole('link', { name: 'Entrar', exact: true })
    await expect(enter).toBeInViewport({ ratio: 1 })
    const languages = page.getByRole('group', { name: 'Idioma' })
    if (switchIn === 'menu') {
      await expect(languages).toHaveCount(0)
      await page.getByRole('button', { name: 'Abrir el menú' }).click()
    }
    await expect(languages).toHaveCount(1)
    await expect(languages).toBeInViewport({ ratio: 1 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0)
  })
}

test('a signed-in browser enters its workspace without the provider', async ({ page }) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({ version: 1, status: 'active', lastActivityAt: Date.now() }),
    )
  }, SESSION_KEY)

  await page.goto('/es')
  // Holding a session does not move anybody off the landing on its own.
  await expect(page.getByRole('heading', { level: 1, name: /Tus clientes/ })).toBeVisible()
  await expect(page).toHaveURL('/es')

  await page.getByRole('link', { name: 'Empezar con Studio' }).first().click()

  await expect(page).toHaveURL(`/organizations/${activeMembership.organization_id}`)
  expect(fixture.requests.some((request) => request.path === '/studio/v1/auth/start')).toBe(false)
})

/**
 * The landing has nothing to protect, but its way in does: a session this
 * browser ended may still be open at the API, and it is closed before anyone
 * signs in over it. The visitor came to read the landing, so they stay on it.
 */
test('a session ended here but still open is closed without leaving the landing', async ({
  page,
}) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  await page.addInitScript((key) => {
    if (sessionStorage.getItem('e2e-seeded')) return
    sessionStorage.setItem('e2e-seeded', 'yes')
    localStorage.setItem(
      key,
      JSON.stringify({ version: 1, status: 'ended', endedAt: Date.now(), reason: 'inactivity' }),
    )
  }, SESSION_KEY)

  await page.goto('/es')

  const closes = () =>
    fixture.requests.filter((request) => request.path === '/studio/v1/auth/logout')
  await expect.poll(() => closes().length).toBe(1)
  // Coming back, the guard asks once more: the 401 is what settles the close.
  await expect
    .poll(() => fixture.requests.filter((request) => request.path === '/studio/v1/session').length)
    .toBe(2)
  await expect(page).toHaveURL('/es')
  await expect(page.getByRole('heading', { level: 1, name: /Tus clientes/ })).toBeVisible()
  expect(closes()).toHaveLength(1)
  await page.getByRole('banner').getByRole('link', { name: 'Entrar', exact: true }).click()
  await expect(page).toHaveURL('/es/sign-in')
})

test('the workspace entry without a session returns to the landing', async ({ page }) => {
  const fixture = createStudioApiFixture({ signedOut: true })
  await installStudioApiMock(page, fixture)

  await page.goto('/app')

  await expect(page).toHaveURL('/es')
  await expect(page.getByRole('link', { name: 'Empezar con Studio' }).first()).toBeVisible()
})

test('a tab holding an invitation is taken back to it from the landing', async ({ page }) => {
  const invitationToken = 'A'.repeat(43)
  await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))
  await page.addInitScript((token) => {
    sessionStorage.setItem('allfit-invitation-token:v1', token)
  }, invitationToken)

  await page.goto('/es')

  await expect(page).toHaveURL('/invitations')
})

/**
 * The landing keeps nothing over the page. The consent bar waits for the first
 * scroll, because on a phone it covered the way in on arrival; it asks once,
 * then leaves, and the footer is where an answer can be changed.
 */
test.describe('privacy', () => {
  test('the consent bar asks after the first scroll and leaves once answered', async ({ page }) => {
    await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }), {
      consent: 'undecided',
    })
    await page.goto('/es')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    // The decision is read after hydration; idle is when the bar's absence means something.
    await page.waitForLoadState('networkidle')
    await expect(page.locator('[data-analytics-controls]')).toHaveCount(0)

    await page.mouse.wheel(0, 400)

    const panel = page.locator('[data-analytics-panel]')
    await expect(panel.getByText('Analítica opcional')).toBeVisible()
    await panel.getByRole('button', { name: 'No permitir' }).click()

    await expect(page.locator('[data-analytics-controls]')).toHaveCount(0)
  })

  // A link to a section, or a reload halfway down, scrolls before any listener
  // exists and sends no scroll event afterwards.
  test('a visitor who arrives already scrolled is asked too', async ({ page }) => {
    await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }), {
      consent: 'undecided',
    })

    await page.goto('/es#privacy')

    await expect(
      page.locator('[data-analytics-panel]').getByText('Analítica opcional'),
    ).toBeVisible()
  })

  // A «Permitir» that outshines «No permitir» leans on the answer it only asks for.
  test('both answers carry the same weight', async ({ page }) => {
    await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }), {
      consent: 'undecided',
    })
    await page.goto('/es')
    await page.waitForLoadState('networkidle')
    await page.mouse.wheel(0, 400)
    const panel = page.locator('[data-analytics-panel]')
    await expect(panel).toBeVisible()

    const looks = await panel.getByRole('button').evaluateAll((buttons) =>
      buttons.map((button) => {
        const style = getComputedStyle(button)
        return [style.backgroundColor, style.color, style.borderColor, style.fontWeight].join()
      }),
    )
    expect(looks).toHaveLength(2)
    expect(looks[0]).toBe(looks[1])
  })

  test('the footer reopens the question for a visitor who answered', async ({ page }) => {
    await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))
    await page.goto('/es')
    await page.waitForLoadState('networkidle')
    await expect(page.locator('[data-analytics-controls]')).toHaveCount(0)

    await page
      .getByRole('contentinfo')
      .getByRole('button', { name: 'Preferencias de analítica' })
      .click()

    const panel = page.locator('[data-analytics-panel]')
    await expect(panel.getByText('Analítica opcional')).toBeVisible()
    await expect(panel).toBeFocused()
    await panel.getByRole('button', { name: 'No permitir' }).click()
    await expect(page.locator('[data-analytics-controls]')).toHaveCount(0)
  })

  test('a decided visitor finds nothing floating over the landing', async ({ page }) => {
    await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))
    await page.goto('/en')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.waitForLoadState('networkidle')

    await expect(page.locator('[data-analytics-controls]')).toHaveCount(0)
  })
})

// Fragments are part of the address, so they are named in English like every route.
test('every section link in the header lands on its section, named in English', async ({
  page,
}) => {
  await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))
  for (const path of ['/es', '/en']) {
    await page.goto(path)
    const hrefs = await page
      .locator('header a[href^="#"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')))
    expect(hrefs).toEqual(['#uses', '#how-it-works', '#audience', '#privacy', '#questions'])
    for (const href of hrefs) await expect(page.locator(`section${href ?? ''}`)).toHaveCount(1)
    await expect(page.locator('main#content')).toHaveCount(1)
  }
})

/**
 * Like the Space landing's footer: the company and the sibling product side by
 * side, then the three legal documents on www.allfit.one, every one of them in
 * a new tab because each leaves the landing.
 */
test.describe('footer', () => {
  test('opens Allfit One and Allfit Space side by side, in new tabs', async ({ page }) => {
    await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))
    await page.goto('/es')

    const family = page
      .getByRole('contentinfo')
      .getByRole('link', { name: /^Allfit (One|Space)\b/ })
    await expect(family).toHaveCount(2)
    await expect(family.nth(0)).toHaveAttribute('href', 'https://www.allfit.one/es')
    await expect(family.nth(1)).toHaveAttribute('href', 'https://space.allfit.one/es')
    for (const link of await family.all()) {
      await expect(link).toHaveAttribute('target', '_blank')
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
    const [one, space] = await Promise.all([
      family.nth(0).boundingBox(),
      family.nth(1).boundingBox(),
    ])
    expect(Math.abs((one?.y ?? 0) - (space?.y ?? -100))).toBeLessThan(4)
  })

  test('opens the three legal documents in the page’s language, in new tabs', async ({ page }) => {
    await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))
    for (const [locale, names, newTab] of [
      ['es', ['Términos', 'Privacidad', 'Analítica'], '(se abre en una pestaña nueva)'],
      ['en', ['Terms', 'Privacy', 'Analytics'], '(opens in a new tab)'],
    ] as const) {
      await page.goto(`/${locale}`)
      const footer = page.getByRole('contentinfo')
      for (const [index, document] of (['terms', 'privacy', 'analytics'] as const).entries()) {
        const link = footer.getByRole('link', { name: `${names[index]} ${newTab}`, exact: true })
        await expect(link).toHaveAttribute(
          'href',
          `https://www.allfit.one/${locale}/legal/${document}`,
        )
        await expect(link).toHaveAttribute('target', '_blank')
        await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      }
    }
  })
})

test.describe('languages', () => {
  test('`/` takes a Spanish browser to the Spanish landing', async ({ page }) => {
    await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))

    await page.goto('/')

    await expect(page).toHaveURL('/es')
    await expect(page.locator('html')).toHaveAttribute('lang', 'es')
  })

  test.describe('an English browser', () => {
    test.use({ locale: 'en-US' })

    test('is taken to the Spanish landing too', async ({ page }) => {
      await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))

      await page.goto('/')

      await expect(page).toHaveURL('/es')
      await expect(page.locator('html')).toHaveAttribute('lang', 'es')
    })

    test('still finds the English landing at /en, consent panel included', async ({ page }) => {
      await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }), {
        consent: 'undecided',
      })

      await page.goto('/en')

      await expect(page.locator('html')).toHaveAttribute('lang', 'en')
      await expect(page.getByRole('heading', { level: 1, name: /Your clients/ })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Start with Studio' }).first()).toHaveAttribute(
        'href',
        '/app',
      )
      await page.mouse.wheel(0, 400)
      await expect(page.getByText('Optional analytics')).toBeVisible()
    })
  })

  test('the switch opens the same landing in the other language', async ({ page }) => {
    await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))
    await page.goto('/es')
    const languages = page.getByRole('group', { name: 'Idioma' })
    await expect(languages.getByRole('button', { name: 'Español' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await languages.getByRole('button', { name: 'English' }).click()

    await expect(page).toHaveURL('/en')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByRole('heading', { level: 1, name: /Your clients/ })).toBeVisible()
  })

  // The API knows no language: it returns every close to `/`.
  test('a partial logout keeps its notice through the language redirect', async ({ page }) => {
    await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))

    await page.goto('/?logout=partial')

    await expect(page.getByText('La sesión se cerró en este equipo')).toBeVisible()
    await expect(page).toHaveURL('/es')
  })

  // A sign-up that waited on its email past the ten-minute state comes back here.
  // A fresh start now opens the sign-in screen rather than the provider itself.
  test('an expired sign-in explains itself and starts a fresh one', async ({ page }) => {
    const fixture = createStudioApiFixture({ signedOut: true })
    await installStudioApiMock(page, fixture)

    await page.goto('/?access=expired')

    const notice = page.getByRole('status').filter({ hasText: 'El acceso tardó demasiado' })
    await expect(notice).toBeVisible()
    await expect(page).toHaveURL('/es')

    await notice.getByRole('link', { name: 'Entrar de nuevo' }).click()

    await expect(page).toHaveURL('/es/sign-in')
    expect(fixture.requests.some((request) => request.path === '/studio/v1/auth/start')).toBe(false)
  })

  test('the workspace has no language prefix', async ({ page }) => {
    await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))

    const response = await page.goto('/en/app')

    expect(response?.status()).toBe(404)
    await expect(
      page.getByRole('heading', { level: 1, name: 'Esta página no existe' }),
    ).toBeVisible()
  })
})

// A Mercado Pago connection that outlived its state cookie lands here, not on Cobros.
test('an expired Mercado Pago connection explains itself on the landing', async ({ page }) => {
  await installStudioApiMock(page, createStudioApiFixture({ signedOut: true }))

  await page.goto('/?gateway=expired')

  const notice = page.locator('[data-gateway-notice="expired"]')
  await expect(notice).toContainText('La conexión con Mercado Pago tardó demasiado')
  await expect(page).not.toHaveURL(/gateway=/)
})
