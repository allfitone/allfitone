/**
 * The Space account web: signing in, a gym's plans, the payment's return and what the
 * person pays (ADR-056).
 *
 * Every page reads `/api/space/*` from the browser, so the suite answers those routes with
 * the shapes the relay documents and never needs the API or a session.
 */
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page, type Route } from '@playwright/test'

const ORG = '01930000-0000-7000-8000-000000000001'
const SUB = '01930000-0000-7000-8000-000000000003'
const OTHER = '01930000-0000-7000-8000-000000000004'
const MONTHLY = '01930000-0000-7000-8000-000000000002'
const YEARLY = '01930000-0000-7000-8000-000000000005'
const PAY_URL = 'https://pay.example.test/checkout?x=1'

const offer = (id: string, name: string, amount: number, period: 'month' | 'year') => ({
  plan_id: '01930000-0000-7000-8000-000000000009',
  plan_version_id: id,
  plan_name: name,
  version_number: 1,
  amount_minor: amount,
  currency_code: 'COP',
  billing_period: period,
  published_at: '2026-12-01T00:00:00.000Z',
})
const PLANS = {
  data: [
    offer(MONTHLY, 'Mensual', 12_000_000, 'month'),
    offer(YEARLY, 'Anual', 120_000_000, 'year'),
  ],
  page: { has_more: false, next_cursor: null },
}

const subscription = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  subscription_id: id,
  organization_id: ORG,
  organization_name: name,
  plan_name: 'Mensual',
  plan_version_id: MONTHLY,
  amount_minor: 12_000_000,
  currency_code: 'COP',
  billing_period: 'month',
  status: 'active',
  current_period_end: '2027-01-09',
  started_at: '2026-11-09T15:00:00.000Z',
  suspended_at: null,
  blocked_since: null,
  ...extra,
})
const CHARGES = {
  data: [
    {
      payment_id: '01930000-0000-7000-8000-000000000010',
      subscription_id: SUB,
      amount_minor: 12_000_000,
      currency_code: 'COP',
      result: 'succeeded',
      failure_code: null,
      occurred_at: '2026-12-09T15:00:00.000Z',
    },
  ],
  page: { has_more: false, next_cursor: null },
}
const NO_CHARGES = { data: [], page: { has_more: false, next_cursor: null } }

const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, json: body })

const ME = { given_name: 'Ana', family_name: 'Restrepo' }
const GYM = { organization_id: ORG, organization_name: 'Box Centro' }

// By default neither the name nor the gym is known; a test that needs them answers them.
test.beforeEach(async ({ page }) => {
  await page.route('**/api/space/me', (route) => json(route, 503, { error: 'unavailable' }))
  await page.route('**/api/space/organizations/*', (route) =>
    json(route, 404, { error: 'not-found' }),
  )
})

async function answerName(page: Page) {
  await page.route('**/api/space/me', (route) => json(route, 200, ME))
}

async function answerGym(page: Page) {
  await page.route(`**/api/space/organizations/${ORG}`, (route) => json(route, 200, GYM))
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze()
  const serious = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  )
  expect(serious.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([])
}

async function fillCredentials(page: Page, email = 'persona@example.com') {
  await page.getByLabel('Correo').fill(email)
  await page.getByLabel('Contraseña').fill('Secreta123')
  await page.getByRole('button', { name: 'Entrar' }).click()
}

async function answerSubscriptions(page: Page, data: unknown[]) {
  await page.route('**/api/space/subscriptions', (route) => json(route, 200, { data }))
  await page.route('**/api/space/subscriptions/*/payments', (route) =>
    json(route, 200, route.request().url().includes(SUB) ? CHARGES : NO_CHARGES),
  )
}

test.describe('signing in', () => {
  test('a refused credential reads the same whatever the reason', async ({ page }) => {
    await page.route('**/api/space/session', (route) =>
      json(route, 401, { error: 'invalid-credentials' }),
    )
    await page.goto('/es/sign-in')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entra a tu cuenta')
    await fillCredentials(page)
    await expect(page.getByText('El correo o la contraseña no coinciden.')).toBeVisible()
  })

  test('a malformed email never reaches the server', async ({ page }) => {
    let calls = 0
    await page.route('**/api/space/session', (route) => {
      calls += 1
      return json(route, 200, { signed_in: true })
    })
    await page.goto('/es/sign-in')
    await fillCredentials(page, 'persona')
    await expect(
      page.getByText('Revisa el correo: necesita la forma nombre@correo.com.'),
    ).toBeVisible()
    expect(calls).toBe(0)
  })

  test('signing in returns to the page that asked', async ({ page }) => {
    const sent: unknown[] = []
    await page.route('**/api/space/session', (route) => {
      sent.push(route.request().postDataJSON())
      return json(route, 200, { signed_in: true })
    })
    await page.route('**/api/space/organizations/*/plans', (route) => json(route, 200, PLANS))
    await page.goto(`/es/sign-in?next=${encodeURIComponent(`/es/gyms/${ORG}/plans`)}`)
    await fillCredentials(page)
    await page.waitForURL(`**/es/gyms/${ORG}/plans`)
    expect(sent).toEqual([{ email: 'persona@example.com', password: 'Secreta123' }])
  })

  test('an outside address in next is ignored', async ({ page }) => {
    await page.route('**/api/space/session', (route) => json(route, 200, { signed_in: true }))
    await answerSubscriptions(page, [])
    await page.goto(`/es/sign-in?next=${encodeURIComponent('https://evil.example/es/x')}`)
    await fillCredentials(page)
    await page.waitForURL('**/es/subscriptions')
    expect(new URL(page.url()).host).not.toContain('evil')
  })
})

test.describe('a gym’s plans', () => {
  test('without a session the page asks to sign in and remembers where', async ({ page }) => {
    await page.route('**/api/space/organizations/*/plans', (route) =>
      json(route, 401, { error: 'signed-out' }),
    )
    await page.goto(`/es/gyms/${ORG}/plans`)
    await page.waitForURL('**/es/sign-in?**')
    expect(new URL(page.url()).searchParams.get('next')).toBe(`/es/gyms/${ORG}/plans`)
  })

  test('choosing a plan subscribes and sends the person to the payment page', async ({ page }) => {
    const subscribed: unknown[] = []
    let polls = 0
    await page.route('**/api/space/organizations/*/plans', (route) => json(route, 200, PLANS))
    await page.route('**/api/space/subscriptions', (route) => {
      subscribed.push(route.request().postDataJSON())
      return json(route, 201, { subscription_id: SUB, status: 'pending', checkout_url: null })
    })
    await page.route(`**/api/space/subscriptions/${SUB}/checkout`, (route) => {
      polls += 1
      return json(route, 200, { subscription_id: SUB, status: 'pending', checkout_url: PAY_URL })
    })
    await page.route('https://pay.example.test/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Pago</title>' }),
    )

    await page.goto(`/es/gyms/${ORG}/plans`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Planes de tu gimnasio')
    await expect(page.getByRole('radio', { name: 'Mensual' })).toBeChecked()
    await page.getByRole('radio', { name: 'Anual' }).click()
    await expect(page.getByRole('radio', { name: 'Anual' })).toBeChecked()
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByText('Revisa antes de pagar')).toBeVisible()
    expect(subscribed).toEqual([])
    await page.getByRole('button', { name: 'Pagar con Mercado Pago' }).click()

    await page.waitForURL(PAY_URL)
    expect(subscribed).toEqual([{ plan_version_id: YEARLY }])
    expect(polls).toBe(1)
  })

  test('the page names the gym and its review shows the plan before paying', async ({ page }) => {
    await answerGym(page)
    let subscribed = 0
    await page.route('**/api/space/organizations/*/plans', (route) => json(route, 200, PLANS))
    await page.route('**/api/space/subscriptions', (route) => {
      subscribed += 1
      return json(route, 201, { subscription_id: SUB, status: 'pending', checkout_url: null })
    })
    await page.goto(`/es/gyms/${ORG}/plans`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Box Centro')
    await expect(page.getByRole('link', { name: 'Suscripciones' }).first()).toBeVisible()

    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Box Centro')
    await expect(page.getByText('Plan Mensual')).toBeVisible()
    await expect(page.getByText(/^\$\s?120\.000$/)).toBeVisible()
    await expect(page.getByText('Hoy, al pagar')).toBeVisible()
    await expect(page.getByText('Revisar y pagar')).toBeVisible()
    await expect(page.locator('[aria-current="page"]')).toHaveCount(1)

    await page.getByRole('link', { name: 'Box Centro' }).click()
    await expect(page.getByRole('radio', { name: 'Anual' })).toBeVisible()
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByText('Revisar y pagar')).toBeVisible()

    await page.getByRole('button', { name: 'Cambiar de plan' }).click()
    await expect(page.getByRole('radio', { name: 'Anual' })).toBeVisible()
    expect(subscribed).toBe(0)
  })

  test('without the gym’s name the page keeps its generic title', async ({ page }) => {
    await page.route('**/api/space/organizations/*/plans', (route) => json(route, 200, PLANS))
    await page.goto(`/es/gyms/${ORG}/plans`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Planes de tu gimnasio')
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Planes de tu gimnasio')
  })

  test('a gym with no plans on offer says so', async ({ page }) => {
    await page.route('**/api/space/organizations/*/plans', (route) =>
      json(route, 200, { data: [], page: { has_more: false, next_cursor: null } }),
    )
    await page.goto(`/es/gyms/${ORG}/plans`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Tu gimnasio aún no recibe pagos en línea',
    )
  })

  test('a gym she does not train at is not found', async ({ page }) => {
    await page.route('**/api/space/organizations/*/plans', (route) =>
      json(route, 404, { error: 'not-found' }),
    )
    await page.goto(`/es/gyms/${ORG}/plans`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('No encontramos este gimnasio')
  })

  test('a gym id that is not one is a 404', async ({ page }) => {
    const response = await page.goto('/es/gyms/nope/plans')
    expect(response?.status()).toBe(404)
  })
})

test.describe('the payment’s return', () => {
  test('waits for the confirmation, then says the plan is active', async ({ page }) => {
    let polls = 0
    await page.route(`**/api/space/subscriptions/${SUB}/checkout`, (route) => {
      polls += 1
      return polls === 1
        ? json(route, 200, { subscription_id: SUB, status: 'pending', checkout_url: PAY_URL })
        : json(route, 200, { subscription_id: SUB, status: 'active', checkout_url: null })
    })
    await page.goto(`/es/subscriptions/${SUB}/return`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Un momento')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu plan está activo', {
      timeout: 10_000,
    })
    await expect(page.getByRole('link', { name: 'Ver mis suscripciones' })).toBeVisible()
  })

  test('an unpaid reservation that expired says nothing was charged', async ({ page }) => {
    await page.route(`**/api/space/subscriptions/${SUB}/checkout`, (route) =>
      json(route, 200, { subscription_id: SUB, status: 'expired', checkout_url: null }),
    )
    await page.goto(`/es/subscriptions/${SUB}/return`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pasaron 24 horas')
  })

  test('a payment this browser did not start is not found', async ({ page }) => {
    await page.route(`**/api/space/subscriptions/${SUB}/checkout`, (route) =>
      json(route, 404, { error: 'not-found' }),
    )
    await page.goto(`/es/subscriptions/${SUB}/return`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('No encontramos este pago')
  })
})

test.describe('what she pays', () => {
  test('an active plan with its charges, and cancelling it', async ({ page }) => {
    await answerSubscriptions(page, [subscription(SUB, 'Gimnasio Norte')])
    await answerName(page)
    const cancelled: string[] = []
    await page.route(`**/api/space/subscriptions/${SUB}/cancellation`, (route) => {
      cancelled.push(route.request().method())
      return json(route, 200, { subscription_id: SUB, status: 'ended' })
    })
    await page.goto('/es/subscriptions')

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hola, Ana')
    await expect(page.getByText('Tus planes con gimnasios.')).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Gimnasio Norte' })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Pagado' })).toBeVisible()

    await page.getByRole('button', { name: 'Cancelar plan' }).click()
    const dialog = page.getByRole('alertdialog')
    await expect(dialog).toContainText('¿Cancelar tu plan con Gimnasio Norte?')
    await dialog.getByRole('button', { name: 'Cancelar plan' }).click()

    await expect(dialog).toBeHidden()
    await expect(page.getByText('Cancelaste este plan')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Volver a suscribirme' })).toHaveAttribute(
      'href',
      `/es/gyms/${ORG}/plans`,
    )
    expect(cancelled).toEqual(['POST'])
  })

  test('keeping the plan closes the dialog without cancelling', async ({ page }) => {
    await answerSubscriptions(page, [subscription(SUB, 'Gimnasio Norte')])
    let cancels = 0
    await page.route(`**/api/space/subscriptions/${SUB}/cancellation`, (route) => {
      cancels += 1
      return json(route, 200, { subscription_id: SUB, status: 'ended' })
    })
    await page.goto('/es/subscriptions')
    await page.getByRole('button', { name: 'Cancelar plan' }).click()
    await page.getByRole('button', { name: 'Mantener mi plan' }).click()
    await expect(page.getByRole('alertdialog')).toBeHidden()
    expect(cancels).toBe(0)
  })

  test('a pending plan and a paused one each say what is missing', async ({ page }) => {
    const startedAt = new Date(Date.now() - 6 * 3_600_000).toISOString()
    await answerSubscriptions(page, [
      subscription(SUB, 'Gimnasio Norte', {
        status: 'pending',
        current_period_end: null,
        started_at: startedAt,
      }),
      subscription(OTHER, 'Box Centro', { blocked_since: '2026-12-09T15:00:00.000Z' }),
    ])
    await page.goto('/es/subscriptions')

    await expect(
      page.getByText('Falta terminar el pago de tu plan con Gimnasio Norte'),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Terminar el pago' })).toBeVisible()
    await expect(page.getByText('Box Centro pausó tu plan por un pago pendiente')).toBeVisible()
  })

  test('without her name the greeting still says hello', async ({ page }) => {
    await answerSubscriptions(page, [])
    await page.goto('/es/subscriptions')
    await expect(page.getByText('Aún no pagas ningún plan')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hola')
    await expect(page.getByText('Tus planes con gimnasios.')).toBeVisible()
  })

  test('with nothing to pay it says so', async ({ page }) => {
    await answerSubscriptions(page, [])
    await page.goto('/es/subscriptions')
    await expect(page.getByRole('heading', { level: 2 })).toHaveText('Aún no pagas ningún plan')
  })

  test('a failure can be tried again', async ({ page }) => {
    let calls = 0
    await page.route('**/api/space/subscriptions', (route) => {
      calls += 1
      return calls === 1
        ? json(route, 502, { error: 'unavailable' })
        : json(route, 200, { data: [] })
    })
    await page.goto('/es/subscriptions')
    await expect(page.getByText('No pudimos cargar tus suscripciones')).toBeVisible()
    await page.getByRole('button', { name: 'Reintentar' }).click()
    await expect(page.getByText('Aún no pagas ningún plan')).toBeVisible()
  })

  test('the English page speaks English', async ({ page }) => {
    await answerSubscriptions(page, [subscription(SUB, 'Gimnasio Norte')])
    await answerName(page)
    await page.goto('/en/subscriptions')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hello, Ana')
    await expect(page.getByRole('cell', { name: 'Paid' })).toBeVisible()
  })
})

test('every account page is private: out of search and without a referrer', async ({ page }) => {
  for (const path of [
    '/es/sign-in',
    '/es/subscriptions',
    `/es/gyms/${ORG}/plans`,
    `/es/subscriptions/${SUB}/return`,
  ]) {
    const response = await page.request.get(path)
    expect(response.headers()['referrer-policy']).toBe('no-referrer')
    expect(response.headers()['x-robots-tag']).toBe('noindex, nofollow')
    const html = await response.text()
    expect(html).toContain('<meta name="robots" content="noindex, nofollow"/>')
    expect(html).toContain('<meta name="referrer" content="no-referrer"/>')
  }
})

test.describe('accessibility on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, contextOptions: { reducedMotion: 'reduce' } })

  test('sign-in, with its error', async ({ page }) => {
    await page.route('**/api/space/session', (route) =>
      json(route, 401, { error: 'invalid-credentials' }),
    )
    await page.goto('/es/sign-in')
    await axe(page)
    await fillCredentials(page)
    await expect(page.getByText('El correo o la contraseña no coinciden.')).toBeVisible()
    await axe(page)
  })

  test('plans', async ({ page }) => {
    await page.route('**/api/space/organizations/*/plans', (route) => json(route, 200, PLANS))
    await page.goto(`/es/gyms/${ORG}/plans`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Planes de tu gimnasio')
    await axe(page)
  })

  test('plans with the gym’s name, and its review', async ({ page }) => {
    await answerGym(page)
    await page.route('**/api/space/organizations/*/plans', (route) => json(route, 200, PLANS))
    await page.goto(`/es/gyms/${ORG}/plans`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Box Centro')
    await axe(page)
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByRole('button', { name: 'Pagar con Mercado Pago' })).toBeVisible()
    await axe(page)
  })

  test('payment confirmed', async ({ page }) => {
    await page.route(`**/api/space/subscriptions/${SUB}/checkout`, (route) =>
      json(route, 200, { subscription_id: SUB, status: 'active', checkout_url: null }),
    )
    await page.goto(`/es/subscriptions/${SUB}/return`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu plan está activo')
    await axe(page)
  })

  test('subscriptions and the cancel dialog', async ({ page }) => {
    await answerSubscriptions(page, [subscription(SUB, 'Gimnasio Norte')])
    await answerName(page)
    await page.goto('/es/subscriptions')
    await expect(page.getByRole('cell', { name: 'Pagado' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hola, Ana')
    await axe(page)
    await page.getByRole('button', { name: 'Cancelar plan' }).click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await axe(page)
  })

  test('no subscriptions', async ({ page }) => {
    await answerSubscriptions(page, [])
    await page.goto('/es/subscriptions')
    await expect(page.getByText('Aún no pagas ningún plan')).toBeVisible()
    await axe(page)
  })
})
