import { expect, test } from '@playwright/test'

import {
  activeSession,
  createBackofficeFixture,
  mockBackofficeApi,
  signalCensusRecord,
} from './backoffice-api-mock'

test('the census says whether Spot may go on, and which rule holds it', async ({
  context,
  page,
}) => {
  await mockBackofficeApi(context, createBackofficeFixture({ session: activeSession() }))

  await page.goto('/panel')
  await page.getByRole('link', { name: 'Señales de Spot' }).click()

  await expect(page.locator('[data-census-headline]')).toContainText(
    'Se abrirían más señales de las previstas',
  )
  await expect(page.locator('[data-business-metric="days"] [data-business-value]')).toHaveText(
    '14 de 14',
  )
  await expect(page.locator('[data-business-metric="rules"] [data-business-value]')).toHaveText(
    '5 de 6',
  )

  const missed = page.locator('[data-census-kind="missed-sessions"]')
  await expect(missed).toContainText('2 sesiones seguidas sin hacer, o 7 días sin entrenar')
  await expect(missed).toContainText('Sobre el límite')
  await expect(page.locator('[data-census-kind="progress"]')).toContainText('Dentro del límite')
  await expect(page.locator('[data-census-day]')).toHaveCount(14)
})

test('with nobody on Allfit Pro the screen says so, and a small group is a dash', async ({
  context,
  page,
}) => {
  const full = signalCensusRecord()
  const empty = signalCensusRecord({
    summary: { days_counted: 0, signals_per_person_week: null, verdict: 'waiting' },
    rules: full.rules.map((rule) => ({
      ...rule,
      people_open: null,
      signals_per_person_week: null,
      people_share_most: null,
      verdict: 'waiting',
    })),
    days: full.days.map((day) => ({
      ...day,
      counts: false,
      people_evaluated: 0,
      people_active: 0,
      people_open: 0,
      signals_opened: 0,
    })),
  })
  const fixture = createBackofficeFixture({
    session: activeSession(),
    signalCensus: { census: empty },
  })
  await mockBackofficeApi(context, fixture)

  await page.goto('/signals')
  await expect(page.locator('[data-census-headline]')).toContainText(
    'Todavía no hay nadie con Allfit Pro',
  )
  await expect(page.locator('[data-census-kind="progress"]')).toContainText('Midiendo')

  const [newest, ...older] = empty.days
  if (!newest) throw new Error('the fixture has days')
  fixture.signalCensus = {
    census: {
      ...empty,
      days: [
        {
          ...newest,
          availability: 'below_threshold',
          people_evaluated: null,
          people_active: null,
          people_open: null,
          signals_opened: null,
        },
        ...older,
      ],
    },
  }
  await page.reload()
  await expect(page.locator('[data-census-headline]')).toContainText('Faltan 14 días por medir')
  const small = page.locator('[data-census-day]').first()
  await expect(small).toContainText('—')
  await expect(small).toContainText('Grupo muy pequeño')
})

test('without the duty the door says which one opens it', async ({ context, page }) => {
  await mockBackofficeApi(
    context,
    createBackofficeFixture({
      session: activeSession(),
      signalCensus: { refusal: { status: 403, code: 'forbidden' } },
    }),
  )

  await page.goto('/signals')
  await expect(page.locator('[data-screen-refusal]')).toContainText('«Ver métricas de plataforma»')
})
