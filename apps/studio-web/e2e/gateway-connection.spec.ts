import { expect, test, type Page } from '@playwright/test'

import {
  activeMembership,
  createStudioApiFixture,
  installStudioApiMock,
  type StudioApiFixture,
} from './studio-api-mock'

/*
 * HU-STUDIO-073: the Mercado Pago block of Cobros. The status is read from OP-PAY-001;
 * connecting is a form POST and disconnecting a DELETE, both the owner's alone.
 */

const BILLING_PATH = `/organizations/${activeMembership.organization_id}/billing`
const CONNECTED = { status: 'connected' as const, connected_at: '2026-12-01T15:00:00.000Z' }

function disconnects(fixture: StudioApiFixture) {
  return fixture.requests.filter(
    (request) => request.method === 'DELETE' && request.path.endsWith('/payment-gateway'),
  )
}

async function open(page: Page, fixture: StudioApiFixture, search = '') {
  await installStudioApiMock(page, fixture)
  await page.goto(`${BILLING_PATH}${search}`)
  const card = page.locator('[data-gateway-connection]')
  await expect(card).toBeVisible()
  return card
}

test('an owner not connected yet is offered to connect, and no disconnect', async ({ page }) => {
  const card = await open(page, createStudioApiFixture({ memberships: [activeMembership] }))

  await expect(card.locator('[data-gateway-status-badge]')).toHaveText('Sin conectar')
  await expect(card.getByRole('button', { name: 'Conectar Mercado Pago' })).toBeVisible()
  await expect(card.getByRole('button', { name: 'Desconectar' })).toHaveCount(0)
})

test('a connected gym reads «Conectado» with the day, and the owner may disconnect', async ({
  page,
}) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  fixture.gatewayConnection = { ...CONNECTED }
  const card = await open(page, fixture)

  await expect(card.locator('[data-gateway-status-badge]')).toHaveText('Conectado')
  await expect(card.locator('[data-gateway-connected-since]')).toContainText('Conectada desde el')
  await expect(card.getByRole('button', { name: 'Conectar Mercado Pago' })).toHaveCount(0)
  await expect(card.getByRole('button', { name: 'Desconectar' })).toBeVisible()
})

test('disconnecting asks first, and backing out sends nothing', async ({ page }) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  fixture.gatewayConnection = { ...CONNECTED }
  const card = await open(page, fixture)

  await card.getByRole('button', { name: 'Desconectar' }).click()
  const dialog = page.locator('[data-gateway-disconnect-dialog]')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Nadie podrá suscribirse')
  await dialog.getByRole('button', { name: 'Mantenerla conectada' }).click()

  await expect(dialog).toHaveCount(0)
  expect(disconnects(fixture)).toHaveLength(0)
  await expect(card.locator('[data-gateway-status-badge]')).toHaveText('Conectado')
})

test('confirming disconnects, and the block offers to connect again', async ({ page }) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  fixture.gatewayConnection = { ...CONNECTED }
  const card = await open(page, fixture)

  await card.getByRole('button', { name: 'Desconectar' }).click()
  const dialog = page.locator('[data-gateway-disconnect-dialog]')
  await dialog.getByRole('button', { name: 'Desconectar ahora' }).click()

  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Mercado Pago quedó desconectado.')).toBeVisible()
  await expect(card.locator('[data-gateway-status-badge]')).toHaveText('Desconectado')
  await expect(card.locator('[data-gateway-revoked]')).toBeVisible()
  await expect(card.getByRole('button', { name: 'Conectar Mercado Pago' })).toBeVisible()
  expect(disconnects(fixture)).toHaveLength(1)
  expect(disconnects(fixture)[0]?.body ?? null).toBeNull()
})

test('a refused disconnect is said in the dialog, and nothing moves', async ({ page }) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  fixture.gatewayConnection = { ...CONNECTED }
  fixture.gatewayDisconnectOutcome = 'forbidden'
  const card = await open(page, fixture)

  await card.getByRole('button', { name: 'Desconectar' }).click()
  const dialog = page.locator('[data-gateway-disconnect-dialog]')
  await dialog.getByRole('button', { name: 'Desconectar ahora' }).click()

  await expect(dialog.locator('[data-gateway-disconnect-error]')).toContainText('propietario')
  await expect(dialog).toBeVisible()
})

test('an admin reads the status without a way to connect or disconnect', async ({ page }) => {
  const fixture = createStudioApiFixture({
    memberships: [{ ...activeMembership, roles: ['admin'] }],
  })
  fixture.gatewayConnection = { ...CONNECTED }
  const card = await open(page, fixture)

  await expect(card.locator('[data-gateway-status-badge]')).toHaveText('Conectado')
  await expect(card.locator('[data-gateway-owner-only]')).toBeVisible()
  await expect(card.getByRole('button', { name: 'Desconectar' })).toHaveCount(0)
  await expect(card.getByRole('button', { name: 'Conectar Mercado Pago' })).toHaveCount(0)
})

test('a coach never reads the connection', async ({ page }) => {
  const fixture = createStudioApiFixture({
    memberships: [{ ...activeMembership, roles: ['coach'] }],
  })
  await installStudioApiMock(page, fixture)
  await page.goto(BILLING_PATH)

  await expect(page.getByText('Las suscripciones no son de tu rol')).toBeVisible()
  await expect(page.locator('[data-gateway-connection]')).toHaveCount(0)
  expect(fixture.requests.some((request) => request.path.endsWith('/payment-gateway'))).toBe(false)
})

test('the way back from Mercado Pago is told once and dropped from the address', async ({
  page,
}) => {
  const fixture = createStudioApiFixture({ memberships: [activeMembership] })
  fixture.gatewayConnection = { ...CONNECTED }
  await open(page, fixture, '?gateway=connected')

  const notice = page.locator('[data-gateway-notice="connected"]')
  await expect(notice).toContainText('Mercado Pago quedó conectado')
  await expect(page).not.toHaveURL(/gateway=/)

  await page.reload()
  await expect(page.locator('[data-gateway-connection]')).toBeVisible()
  await expect(page.locator('[data-gateway-notice]')).toHaveCount(0)
})

for (const [outcome, title] of [
  ['cancelled', 'No se conectó Mercado Pago'],
  ['forbidden', 'Tu rol no conecta la cuenta de cobro'],
  ['conflict', 'Ya hay otra cuenta conectada'],
  ['failed', 'Mercado Pago no aceptó la autorización'],
  ['unavailable', 'No pudimos conectar Mercado Pago'],
] as const) {
  test(`the ${outcome} return is told as such`, async ({ page }) => {
    await open(
      page,
      createStudioApiFixture({ memberships: [activeMembership] }),
      `?gateway=${outcome}`,
    )
    await expect(page.locator(`[data-gateway-notice="${outcome}"]`)).toContainText(title)
    await expect(page).not.toHaveURL(/gateway=/)
  })
}

test('an unknown flag is ignored and still dropped', async ({ page }) => {
  await open(page, createStudioApiFixture({ memberships: [activeMembership] }), '?gateway=nope')
  await expect(page.locator('[data-gateway-notice]')).toHaveCount(0)
  await expect(page).not.toHaveURL(/gateway=/)
})
