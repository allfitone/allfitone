import { expect, test, type Page } from '@playwright/test'

import {
  ASSISTANT_OBSERVATION_ID,
  ASSISTANT_PRESCRIPTION_ID,
  ASSISTANT_UNSEEN_NOTICE_ID,
  assistantMutes,
  clientCard,
  createStudioApiFixture,
  holderMembership,
  installStudioApiMock,
  watchedClientAssistant,
  type StudioApiFixture,
} from './studio-api-mock'

/**
 * HU-STUDIO-089, 090, 093 and 094 — what the assistant left a professional
 * about one client, and what he does with it.
 *
 * The stories turn on three things a screen can get wrong. **Nothing enters
 * her plan until he confirms:** every decision is one command, and what is
 * sent names only what he changed. **A refusal does not guess:** the one 409
 * stands for several facts, so the screen says so and reads the list again.
 * **Silence has a reason:** when nothing reaches him the screen says which of
 * the reasons applies, and still shows what was decided before.
 */

const ORG = holderMembership.organization_id
const PERSON = clientCard.person_id
const SCREEN = `/organizations/${ORG}/clients/people/${PERSON}/assistant`
const BASE = `/studio/v1/organizations/${ORG}/clients/${PERSON}/intelligence`

async function open(page: Page, overrides: Partial<StudioApiFixture> = {}) {
  const fixture = createStudioApiFixture({
    memberships: [holderMembership],
    clientAssistant: watchedClientAssistant(),
    ...overrides,
  })
  await installStudioApiMock(page, fixture)
  await page.goto(SCREEN)
  await expect(page.locator('[data-client-assistant-screen]')).toBeVisible()
  return fixture
}

const sent = (fixture: StudioApiFixture, path: string) =>
  fixture.requests.filter((request) => request.method !== 'GET' && request.path === path)

const proposal = (page: Page, id: string) =>
  page.locator(`[data-client-assistant-proposal="${id}"]`)

test('shows what waits, what was decided, what he saw and what he muted', async ({ page }) => {
  await open(page)

  await expect(page.locator('[data-client-assistant-proposal]')).toHaveCount(2)
  await expect(page.locator('[data-client-assistant-notice]')).toHaveCount(1)
  await expect(
    page.locator('[data-client-assistant-settled] [data-client-assistant-row]'),
  ).toHaveCount(3)
  await expect(
    page.locator('[data-client-assistant-seen-panel] [data-client-assistant-row]'),
  ).toHaveCount(1)
  await expect(page.locator('[data-client-assistant-mute-row]')).toHaveCount(assistantMutes.length)

  // The stored words name nobody: the screen paints her name and the exercise.
  const waiting = proposal(page, ASSISTANT_PRESCRIPTION_ID)
  await expect(waiting).toContainText('Ana Álvarez lleva 3 semanas en 80 kg de Press banca')
  await expect(waiting).not.toContainText('{person}')
  await expect(waiting.locator('[data-client-assistant-evidence] a')).toHaveCount(3)
})

test('confirms a proposal as it was written, with an empty body', async ({ page }) => {
  const fixture = await open(page)

  await proposal(page, ASSISTANT_PRESCRIPTION_ID).locator('[data-client-assistant-confirm]').click()

  await expect(page.locator('[data-client-assistant-proposal]')).toHaveCount(1)
  await expect(
    page.locator('[data-client-assistant-settled] [data-client-assistant-row]'),
  ).toHaveCount(4)
  const [command] = sent(fixture, `${BASE}/proposals/${ASSISTANT_PRESCRIPTION_ID}/confirmation`)
  expect(command?.body).toEqual({})
  expect(command?.headers['idempotency-key']).toBeTruthy()
})

test('confirms with his own values and names only the one he changed', async ({ page }) => {
  const fixture = await open(page)

  await proposal(page, ASSISTANT_PRESCRIPTION_ID)
    .locator('[data-client-assistant-adjust-open]')
    .click()
  const dialog = page.locator('[data-client-assistant-dialog]')
  await dialog.getByLabel('Carga (kg)').fill('77,5')
  await dialog.getByRole('button', { name: 'Confirmar con estos valores' }).click()

  await expect(dialog).toBeHidden()
  const [command] = sent(fixture, `${BASE}/proposals/${ASSISTANT_PRESCRIPTION_ID}/confirmation`)
  expect(command?.body).toEqual({ changes: [{ kind: 'target_load', value: 77.5 }] })
})

test('does not send a value the plan cannot hold', async ({ page }) => {
  const fixture = await open(page)

  await proposal(page, ASSISTANT_PRESCRIPTION_ID)
    .locator('[data-client-assistant-adjust-open]')
    .click()
  const dialog = page.locator('[data-client-assistant-dialog]')
  await dialog.getByLabel('Repeticiones').fill('0')
  await dialog.getByRole('button', { name: 'Confirmar con estos valores' }).click()

  await expect(dialog.locator('[data-invalid="true"]')).toHaveCount(1)
  expect(sent(fixture, `${BASE}/proposals/${ASSISTANT_PRESCRIPTION_ID}/confirmation`)).toEqual([])
})

test('sends an observation with his words instead of the proposed ones', async ({ page }) => {
  const fixture = await open(page)

  await proposal(page, ASSISTANT_OBSERVATION_ID)
    .locator('[data-client-assistant-adjust-open]')
    .click()
  const dialog = page.locator('[data-client-assistant-dialog]')
  await dialog.getByRole('textbox').fill('Ana, cuéntame cómo vas con el horario y lo ajustamos.')
  await dialog.getByRole('button', { name: 'Confirmar y enviar' }).click()

  await expect(dialog).toBeHidden()
  const [command] = sent(fixture, `${BASE}/proposals/${ASSISTANT_OBSERVATION_ID}/confirmation`)
  expect(command?.body).toEqual({
    observation: 'Ana, cuéntame cómo vas con el horario y lo ajustamos.',
  })
})

test('dismisses with its reason, and asks for one first', async ({ page }) => {
  const fixture = await open(page)

  await proposal(page, ASSISTANT_PRESCRIPTION_ID)
    .locator('[data-client-assistant-dismiss-open]')
    .click()
  const dialog = page.locator('[data-client-assistant-dialog]')
  await dialog.getByRole('button', { name: 'Descartar propuesta' }).click()
  await expect(dialog).toContainText('Elige un motivo.')
  expect(sent(fixture, `${BASE}/proposals/${ASSISTANT_PRESCRIPTION_ID}/dismissal`)).toEqual([])

  await dialog.getByRole('radio').first().check()
  await dialog.getByRole('button', { name: 'Descartar propuesta' }).click()

  await expect(dialog).toBeHidden()
  await expect(page.locator('[data-client-assistant-proposal]')).toHaveCount(1)
  const [command] = sent(fixture, `${BASE}/proposals/${ASSISTANT_PRESCRIPTION_ID}/dismissal`)
  expect(command?.body).toHaveProperty('reason')
})

test('says a refused decision changed nothing and reads the list again', async ({ page }) => {
  const fixture = await open(page, { assistantDecisionOutcome: 'conflict' })
  const reads = () =>
    fixture.requests.filter((one) => one.method === 'GET' && one.path === `${BASE}/proposals`)
      .length
  const before = reads()

  await proposal(page, ASSISTANT_PRESCRIPTION_ID).locator('[data-client-assistant-confirm]').click()

  await expect(page.locator('[data-client-assistant-failure]')).toContainText(
    'Esta propuesta ya no se puede decidir',
  )
  await expect.poll(reads).toBeGreaterThan(before)
})

test('marks a notice seen and moves it under what he already saw', async ({ page }) => {
  const fixture = await open(page)

  await page.locator('[data-client-assistant-notice] [data-client-assistant-seen]').click()

  await expect(page.locator('[data-client-assistant-notice]')).toHaveCount(0)
  await expect(
    page.locator('[data-client-assistant-seen-panel] [data-client-assistant-row]'),
  ).toHaveCount(2)
  expect(
    sent(fixture, `${BASE}/notices/${ASSISTANT_UNSEEN_NOTICE_ID}/acknowledgement`),
  ).toHaveLength(1)
})

test('mutes a kind for this client and lifts it again', async ({ page }) => {
  const fixture = await open(page)

  await page.locator('[data-client-assistant-notice] [data-client-assistant-mute]').click()
  await expect(page.locator('[data-client-assistant-mute-row]')).toHaveCount(2)
  expect(sent(fixture, `${BASE}/mutes/progress`).map((one) => one.method)).toEqual(['PUT'])

  await page.locator('[data-client-assistant-unmute]').first().click()
  await expect(page.locator('[data-client-assistant-mute-row]')).toHaveCount(1)
})

test('says why nothing reaches him, and keeps what was decided', async ({ page }) => {
  const watched = watchedClientAssistant()
  await open(page, {
    clientAssistant: { ...watched, state: 'no_consent', proposals: watched.proposals.slice(2) },
  })

  await expect(page.locator('[data-client-assistant-state]')).toBeVisible()
  await expect(page.locator('[data-client-assistant-proposal]')).toHaveCount(0)
  await expect(
    page.locator('[data-client-assistant-settled] [data-client-assistant-row]'),
  ).toHaveCount(3)
})
