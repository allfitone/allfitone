import { expect, test } from '@playwright/test'

import {
  activeSession,
  attentionPanelRecord,
  createBackofficeFixture,
  directoryOrganization,
  mockBackofficeApi,
  organizationFileRecord,
} from './backoffice-api-mock'

/**
 * TECH-403 — a gym created in Studio waits for Allfit before it takes clients.
 *
 * What is asserted is what the screens must make true: the panel says how many wait and
 * leads to them, the directory and the file never call a waiting gym «Operando», the
 * file says what the gym cannot do yet, and activating it changes that on the spot.
 */

test('the panel counts the gyms waiting and leads to the directory filtered by them', async ({
  context,
  page,
}) => {
  const fixture = createBackofficeFixture({
    session: activeSession(),
    attention: {
      panel: attentionPanelRecord({
        awaiting_activation: {
          availability: 'available',
          count: 1,
          oldest_requested_at: '2026-12-18T15:00:00.000Z',
        },
      }),
    },
    organizationDirectory: {
      organizations: [
        directoryOrganization({
          display_name: 'Gimnasio Nuevo',
          awaiting_activation: true,
          people_served: 0,
        }),
        directoryOrganization({ display_name: 'Gimnasio Antiguo' }),
      ],
    },
  })
  await mockBackofficeApi(context, fixture)

  await page.goto('/panel')
  const waiting = page.locator('[data-attention-notice="awaiting-activation"]')
  await expect(waiting).toContainText(
    '1 gimnasio creado en Studio espera que lo actives para recibir clientes.',
  )
  await waiting.getByRole('link', { name: 'Ver los gimnasios por activar' }).click()

  await expect(page).toHaveURL('/organizations?status=awaiting_activation')
  await expect(page.getByRole('combobox', { name: 'Estado' })).toContainText(
    'Pendiente de activación',
  )
  await expect(page.locator('[data-organization-row]')).toHaveCount(1)
  await expect(page.locator('[data-organization-row]')).toContainText('Pendiente de activación')
  await expect(page.locator('[data-organization-row]')).not.toContainText('Operando')
})

test('the file says what a waiting gym cannot do, and activating lets it take clients', async ({
  context,
  page,
}) => {
  const record = organizationFileRecord()
  record.activation = {
    ...record.activation,
    awaiting_activation: true,
    requested_at: '2026-12-18T15:00:00.000Z',
  }
  record.premium = { gives_pro: false, reason: 'organization_awaiting_activation' }
  record.people_served = 0
  record.relationship_counts = { active: 0, terminated: 0 }
  await mockBackofficeApi(
    context,
    createBackofficeFixture({ session: activeSession(), organizationFiles: { files: [record] } }),
  )

  await page.goto(`/organizations/${record.organization.organization_id}`)
  await expect(page.locator('#file-status')).toHaveText('Pendiente de activación')
  await expect(page.locator('[data-activation-state]')).toContainText('no puede invitar clientes')
  await expect(page.locator('[data-activation-does]')).toContainText('revisa que sea real')

  await page.locator('[data-activation-save]').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Activar', exact: true }).click()

  await expect(page.locator('[data-activation-outcome]')).toContainText('ya puede invitar clientes')
  await expect(page.locator('#file-status')).toHaveText('Operando')
  await expect(page.locator('[data-activation-state]')).toContainText('Activado')
  await expect(page.locator('[data-activation-save]')).toHaveCount(0)
})

test('a gym that never waited shows nothing about activation', async ({ context, page }) => {
  const record = organizationFileRecord()
  await mockBackofficeApi(
    context,
    createBackofficeFixture({ session: activeSession(), organizationFiles: { files: [record] } }),
  )

  await page.goto(`/organizations/${record.organization.organization_id}`)
  await expect(page.locator('#file-status')).toHaveText('Operando')
  await expect(page.locator('[data-activation-panel]')).toHaveCount(0)
})
