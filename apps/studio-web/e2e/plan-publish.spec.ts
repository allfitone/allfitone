import { expect, test, type Page } from '@playwright/test'

import {
  activeMembership,
  createStudioApiFixture,
  draftPlan,
  error,
  installStudioApiMock,
  MONTHLY_PLAN_ID,
  planOnSale,
  type StudioApiFixture,
} from './studio-api-mock'

/*
 * HU-STUDIO-075: putting a price on sale. Criterion 1 is the dialog's four
 * questions; criteria 2 and 3 are said under them before the click, along with
 * the price it retires and the new one read back as it will stand; criterion 4
 * is the remote warning, because the payment link a remote price needs
 * (HU-STUDIO-088) does not exist yet.
 */

const PLANS_PATH = `/organizations/${activeMembership.organization_id}/billing/plans`
const MONTHLY_PATH = `${PLANS_PATH}/${MONTHLY_PLAN_ID}`
const DRAFT_PATH = `${PLANS_PATH}/${draftPlan.plan_id}`
const AMOUNT = 'Precio en pesos colombianos (COP)'

function publishes(fixture: StudioApiFixture) {
  return fixture.requests.filter(
    (request) => request.method === 'POST' && request.path.endsWith('/versions'),
  )
}

/** The plan's page, with the dialog that publishes a price open over it. */
async function openOwner(page: Page, path: string, action: string) {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  await installStudioApiMock(page, fixture)
  await page.goto(path)
  await page.getByRole('button', { name: action }).click()
  const dialog = page.getByRole('dialog', { name: action })
  await expect(dialog).toBeVisible()
  return { fixture, dialog }
}

test('a new price retires the one on sale, and the dialog says so first', async ({ page }) => {
  const { fixture, dialog } = await openOwner(page, MONTHLY_PATH, 'Cambiar el precio')
  await expect(dialog.getByLabel(AMOUNT)).toHaveValue('120000')

  await dialog.getByLabel(AMOUNT).fill('130.000')

  // Before the click: the price as it will stand, and what publishing it changes.
  await expect(dialog.locator('[data-plan-price-preview]')).toHaveText(
    /^\$\s?130\.000(,00)? al mes · Presencial$/,
  )
  await expect(dialog).toContainText(/Se retira el precio que está a la venta ahora: \$\s?120\.000/)
  await expect(dialog).toContainText('Quien ya está suscrito conserva el precio que aceptó')
  await expect(dialog).toContainText('Un precio publicado no se edita nunca')
  await dialog.getByRole('button', { name: 'Publicar este precio' }).click()

  await expect(page.getByText('Publicado: la versión 3 está a la venta.')).toBeVisible()
  await expect(dialog).toHaveCount(0)
  const prices = page.locator('[data-studio-register="plan-prices"] tbody tr')
  await expect(prices.first()).toContainText('Versión 3')
  await expect(prices.first()).toContainText(/\$\s?130\.000/)
  await expect(prices.first()).toContainText('A la venta')
  await expect(prices.nth(1)).toContainText('Retirada')
  expect(publishes(fixture)[0]?.body).toEqual({
    amount_minor: 13000000,
    currency_code: 'COP',
    billing_period: 'month',
    delivery_mode: 'in_person',
  })
})

test('a draft’s first price puts it on sale in Space', async ({ page }) => {
  const { fixture, dialog } = await openOwner(page, DRAFT_PATH, 'Publicar un precio')

  await dialog.getByLabel(AMOUNT).fill('1200000')
  await dialog.getByRole('radio', { name: 'Anual' }).click()

  await expect(dialog).toContainText('Desde ese momento se ofrece en Allfit Space')
  await expect(dialog).not.toContainText('Se retira')
  await expect(dialog).not.toContainText('Quien ya está suscrito')
  await dialog.getByRole('button', { name: 'Publicar este precio' }).click()

  const offer = page.locator('[data-plan-offer]')
  await expect(offer).toHaveAttribute('data-plan-offer', 'on_sale')
  await expect(offer).toContainText(/\$\s?1\.200\.000(,00)? al año · Presencial/)
  expect(publishes(fixture)[0]?.body).toMatchObject({
    amount_minor: 120000000,
    billing_period: 'year',
  })
})

test('a remote price is warned as not chargeable yet, and backing out sends nothing', async ({
  page,
}) => {
  const { fixture, dialog } = await openOwner(page, DRAFT_PATH, 'Publicar un precio')
  await dialog.getByLabel(AMOUNT).fill('90000')
  await dialog.getByRole('radio', { name: 'Remoto' }).click()

  await expect(dialog).toContainText('no se ofrece en Allfit Space')
  await expect(dialog).toContainText('Ese link todavía no está disponible')
  await dialog.getByRole('button', { name: 'Cancelar' }).click()

  await expect(dialog).toHaveCount(0)
  expect(publishes(fixture)).toHaveLength(0)
})

test('the price already on sale is not offered for publishing again', async ({ page }) => {
  const { fixture, dialog } = await openOwner(page, MONTHLY_PATH, 'Cambiar el precio')

  await dialog.getByRole('button', { name: 'Publicar este precio' }).click()

  await expect(dialog.getByText('Ese precio ya es el que está a la venta.')).toBeVisible()
  expect(publishes(fixture)).toHaveLength(0)
})

test('centavos are refused before anything is sent', async ({ page }) => {
  const { fixture, dialog } = await openOwner(page, MONTHLY_PATH, 'Cambiar el precio')

  await dialog.getByLabel(AMOUNT).fill('120000,50')
  // Not a price, so nothing is read back as one.
  await expect(dialog.locator('[data-plan-price-preview]')).toHaveText('')
  await dialog.getByRole('button', { name: 'Publicar este precio' }).click()

  await expect(dialog.getByText(/pesos enteros, sin centavos/)).toBeVisible()
  expect(publishes(fixture)).toHaveLength(0)
})

test('a price published by somebody else a moment earlier is said as a conflict', async ({
  page,
}) => {
  const { fixture, dialog } = await openOwner(page, MONTHLY_PATH, 'Cambiar el precio')
  fixture.intercept = (request) =>
    request.method === 'POST' && request.path.endsWith('/versions')
      ? { status: 409, body: error('conflict') }
      : undefined

  await dialog.getByLabel(AMOUNT).fill('130000')
  await dialog.getByRole('button', { name: 'Publicar este precio' }).click()

  // Said in the dialog, which stays open with what was typed.
  await expect(dialog).toContainText('No se publicó')
  await expect(dialog).toContainText('al mismo tiempo')
  await expect(dialog.getByLabel(AMOUNT)).toHaveValue('130000')
})

test('a price that was already on sale by the time it landed says nothing changed', async ({
  page,
}) => {
  const { fixture, dialog } = await openOwner(page, MONTHLY_PATH, 'Cambiar el precio')
  // Somebody published this same price between the read and the click: the server answers 200.
  fixture.intercept = (request) =>
    request.method === 'POST' && request.path.endsWith('/versions')
      ? { status: 200, body: planOnSale }
      : undefined

  await dialog.getByLabel(AMOUNT).fill('130000')
  await dialog.getByRole('button', { name: 'Publicar este precio' }).click()

  await expect(page.getByText('Ese precio ya estaba a la venta; no cambió nada.')).toBeVisible()
})

test('a coach reads the prices without the way to publish one', async ({ page }) => {
  await installStudioApiMock(
    page,
    createStudioApiFixture({ memberships: [{ ...activeMembership, roles: ['coach'] }] }),
  )
  await page.goto(MONTHLY_PATH)

  await expect(page.locator('[data-studio-register="plan-prices"] tbody tr')).toHaveCount(2)
  await expect(page.locator('[data-plan-publish-action]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Cambiar el precio' })).toHaveCount(0)
})

test('an in-person price warns about Mercado Pago while the gym is not connected', async ({
  page,
}) => {
  const { dialog } = await openOwner(page, DRAFT_PATH, 'Publicar un precio')
  await dialog.getByLabel(AMOUNT).fill('90000')

  await expect(dialog).toContainText('cuenta de Mercado Pago en Cobros')
})

test('a connected gym is not warned about Mercado Pago when publishing', async ({ page }) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  fixture.gatewayConnection = { status: 'connected', connected_at: '2026-12-01T15:00:00.000Z' }
  await installStudioApiMock(page, fixture)
  await page.goto(DRAFT_PATH)
  await page.getByRole('button', { name: 'Publicar un precio' }).click()
  const dialog = page.getByRole('dialog', { name: 'Publicar un precio' })
  await dialog.getByLabel(AMOUNT).fill('90000')

  await expect(dialog).toContainText('Desde ese momento se ofrece en Allfit Space')
  await expect(dialog).not.toContainText('Mercado Pago')
})
