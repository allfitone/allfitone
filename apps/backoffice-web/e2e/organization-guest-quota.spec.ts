import { expect, test } from '@playwright/test'

import {
  activeSession,
  createBackofficeFixture,
  guestQuotaRecord,
  mockBackofficeApi,
  organizationFileRecord,
} from './backoffice-api-mock'

/**
 * `HU-BO-034` — fixing what a gym may fill, from the gym's own file.
 *
 * What is asserted here is what the screen has to say out loud: that no quota is no
 * limit rather than zero, that a number below the occupancy is warned about before it
 * is sent and ends nothing when it is, and that the duty this asks for is not the one
 * that opened the file.
 */

function gymWithoutQuota() {
  return organizationFileRecord()
}

test('a gym nobody sold a number to has no limit, and says nobody has set one', async ({
  context,
  page,
}) => {
  const record = gymWithoutQuota()
  await mockBackofficeApi(
    context,
    createBackofficeFixture({
      session: activeSession(),
      organizationFiles: { files: [record] },
    }),
  )

  await page.goto(`/organizations/${record.organization.organization_id}?tab=plan`)

  await expect(page.locator('[data-quota-seats]')).toContainText('No tiene cupo fijado')
  await expect(page.locator('[data-quota-occupancy]')).toContainText(
    'Ocupa 3: 2 relaciones vigentes y 1 invitación sin responder.',
  )
  await expect(page.locator('[data-quota-left]')).toContainText('no tiene límite')
  await expect(page.locator('[data-quota-last-change]')).toContainText('Nadie ha fijado el cupo')
  await expect(page.locator('[data-quota-unlimited-note]')).toBeVisible()
  await expect(page.locator('[data-quota-agreement]')).toContainText(
    'Todavía no hay un acuerdo registrado.',
  )
})

test('fixes a number and reads back what it replaced', async ({ context, page }) => {
  const record = gymWithoutQuota()
  const fixture = createBackofficeFixture({
    session: activeSession(),
    organizationFiles: { files: [record] },
  })
  await mockBackofficeApi(context, fixture)

  await page.goto(`/organizations/${record.organization.organization_id}?tab=plan`)

  await page.getByRole('checkbox', { name: 'Sin límite' }).click()
  await page.locator('#quota-seats').fill('50')
  await page.getByLabel('Referencia del acuerdo').fill('  CONTRATO-2026-014 ')
  await page.locator('[data-quota-save]').click()

  await expect(page.locator('[data-quota-outcome]')).toContainText(
    '50 personas, bajo el acuerdo CONTRATO-2026-014',
  )
  await expect(page.locator('[data-quota-seats]')).toContainText('Puede tener 50 personas')
  await expect(page.locator('[data-quota-agreement]')).toContainText(
    'Acuerdo vigente: CONTRATO-2026-014.',
  )
  await expect(page.locator('[data-quota-left]')).toContainText('Le quedan 47 lugares.')
  await expect(page.locator('[data-quota-last-change]')).toContainText('antes no tenía límite')
  // Criterion 3: who made each change, and what it replaced; HU-BO-027: under which agreement.
  await expect(page.locator('[data-quota-last-change]')).toContainText('por Lucía Comercial')
  await expect(page.locator('[data-quota-change]')).toHaveCount(1)
  await expect(page.locator('[data-quota-change]').first()).toContainText(
    'Lucía Comercial · Sin límite → 50 personas · acuerdo CONTRATO-2026-014',
  )
  // The box empties after each decision: the next one names its own agreement.
  await expect(page.getByLabel('Referencia del acuerdo')).toHaveValue('')

  const commands = fixture.requests.filter(
    (request) =>
      request.method === 'POST' &&
      request.path ===
        `/backoffice/v1/organizations/${record.organization.organization_id}/guest-quota`,
  )
  expect(commands).toHaveLength(1)
  expect(commands[0]?.body).toEqual({ seats: 50, agreement_reference: 'CONTRATO-2026-014' })
  expect(commands[0]?.headers['idempotency-key']).toBeTruthy()
  expect(commands[0]?.headers['command-id']).toBeTruthy()
})

test('a number below the occupancy is warned about before it is sent, and ends nothing', async ({
  context,
  page,
}) => {
  const record = organizationFileRecord({
    guest_quota: guestQuotaRecord('placeholder', { seats: 50, places_left: 47 }),
  })
  record.guest_quota.organization_id = record.organization.organization_id
  const fixture = createBackofficeFixture({
    session: activeSession(),
    organizationFiles: { files: [record] },
  })
  await mockBackofficeApi(context, fixture)

  await page.goto(`/organizations/${record.organization.organization_id}?tab=plan`)

  await page.locator('#quota-seats').fill('1')
  await expect(page.locator('[data-quota-warning]')).toContainText('por debajo de lo que ya ocupa')
  await expect(page.locator('[data-quota-warning]')).toContainText('Nadie sale del gimnasio')

  await page.getByLabel('Referencia del acuerdo').fill('OTROSI-2026-031')
  await page.locator('[data-quota-save]').click()

  await expect(page.locator('[data-quota-seats]')).toContainText('Puede tener 1 persona')
  await expect(page.locator('[data-quota-left]')).toContainText('por encima de su cupo en 2')
  // The three people it already has are still there: the file still counts them.
  await page.getByRole('tab', { name: 'Resumen' }).click()
  await expect(page.locator('[data-file-people-served]')).toContainText('Atiende a 3 personas')
})

test('removing the limit is its own decision, and an empty box is not one', async ({
  context,
  page,
}) => {
  const record = organizationFileRecord({
    guest_quota: guestQuotaRecord('placeholder', { seats: 50, places_left: 47 }),
  })
  record.guest_quota.organization_id = record.organization.organization_id
  const fixture = createBackofficeFixture({
    session: activeSession(),
    organizationFiles: { files: [record] },
  })
  await mockBackofficeApi(context, fixture)

  await page.goto(`/organizations/${record.organization.organization_id}?tab=plan`)

  // Clearing the field decides nothing: the command is refused before it is sent.
  await page.locator('#quota-seats').fill('')
  await page.locator('[data-quota-save]').click()
  await expect(page.locator('[data-quota-failure]')).toContainText('número de personas')

  await page.getByRole('checkbox', { name: 'Sin límite' }).click()
  // HU-BO-027: no decision without the agreement it stands on, refused before it is sent.
  await page.locator('[data-quota-save]').click()
  await expect(page.locator('[data-quota-failure]')).toContainText('referencia del acuerdo')

  await page.getByLabel('Referencia del acuerdo').fill('OTROSI-2026-031')
  await page.locator('[data-quota-save]').click()

  await expect(page.locator('[data-quota-outcome]')).toContainText('sin límite')
  await expect(page.locator('[data-quota-seats]')).toContainText('acuerdo sin tope')

  const commands = fixture.requests.filter(
    (request) =>
      request.method === 'POST' &&
      request.path ===
        `/backoffice/v1/organizations/${record.organization.organization_id}/guest-quota`,
  )
  expect(commands).toHaveLength(1)
  expect(commands[0]?.body).toEqual({ seats: null, agreement_reference: 'OTROSI-2026-031' })
})

test('without the commercial duty the panel says which one is missing', async ({
  context,
  page,
}) => {
  const record = gymWithoutQuota()
  await mockBackofficeApi(
    context,
    createBackofficeFixture({
      session: activeSession(),
      organizationFiles: { files: [record] },
      guestQuota: { refusal: { status: 403, code: 'forbidden' } },
    }),
  )

  await page.goto(`/organizations/${record.organization.organization_id}?tab=plan`)

  await page.getByRole('checkbox', { name: 'Sin límite' }).click()
  await page.locator('#quota-seats').fill('50')
  await page.getByLabel('Referencia del acuerdo').fill('CONTRATO-2026-014')
  await page.locator('[data-quota-save]').click()

  await expect(page.locator('[data-quota-failure]')).toContainText(
    '«Administrar lo comercial de la plataforma»',
  )
  // The file itself is still open: a refused command is not a refused read.
  await expect(page.getByRole('heading', { name: record.organization.display_name })).toBeVisible()
})
