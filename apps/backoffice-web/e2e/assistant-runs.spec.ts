import { expect, test } from '@playwright/test'

import {
  activeSession,
  assistantRunsRecord,
  createBackofficeFixture,
  mockBackofficeApi,
} from './backoffice-api-mock'

test('the runs say what is missing to go on, and show what was written in shadow', async ({
  context,
  page,
}) => {
  await mockBackofficeApi(context, createBackofficeFixture({ session: activeSession() }))

  await page.goto('/panel')
  await page.getByRole('link', { name: 'Ejecuciones de Spot' }).click()

  await expect(page.locator('[data-runs-headline]')).toContainText(
    'Faltan 5 días por medir y 9 propuestas por escribir',
  )
  await expect(page.locator('[data-business-metric="days"] [data-business-value]')).toHaveText(
    '9 de 14',
  )
  await expect(
    page.locator('[data-business-metric="without-model"] [data-business-value]'),
  ).toHaveText('12,3\u00a0%')
  await expect(page.locator('[data-business-metric="proposals"] [data-business-value]')).toHaveText(
    '21 de 30',
  )

  const proposal = page.locator('[data-shadow-text="proposal"]').first()
  await expect(proposal).toContainText('Estancamiento')
  await expect(proposal).toContainText('Propuesta para el profesional')
  await expect(proposal).toContainText('Modelo')
  await expect(proposal).toContainText('Para enviarle a la persona')
  await expect(proposal).toContainText('Carga: de 80\u00a0kg a 75\u00a0kg')
  await expect(page.locator('[data-shadow-text]')).toHaveCount(6)

  await expect(page.locator('[data-runs-reason="not-for-a-model"]')).toContainText(
    'Ejercicio propio o sin cifras',
  )
  await expect(page.locator('[data-runs-day]')).toHaveCount(14)
  await expect(page.locator('[data-runs-day="2026-12-24"]')).toContainText('USD\u00a00,10')
})

test('before the first run the screen says so and draws no table of zeros', async ({
  context,
  page,
}) => {
  const full = assistantRunsRecord()
  const fixture = createBackofficeFixture({
    session: activeSession(),
    assistantRuns: {
      runs: {
        ...full,
        summary: {
          days_counted: 0,
          runs: 0,
          by_model: 0,
          by_rule: 0,
          cancelled: 0,
          broken: 0,
          without_model_share: null,
          drafts: 0,
          refused_share: null,
          proposals_in_shadow: 0,
          cost_usd: 0,
          verdict: 'waiting',
        },
        reasons: [],
        texts: [],
      },
    },
  })
  await mockBackofficeApi(context, fixture)

  await page.goto('/runs')
  await expect(page.locator('[data-runs-headline]')).toContainText(
    'Spot no ha hecho ninguna ejecución',
  )
  await expect(
    page.locator('[data-business-metric="without-model"] [data-business-value]'),
  ).toHaveText('—')
  await expect(page.locator('[data-runs-empty]')).toHaveText('Spot no tiene textos en sombra.')
  await expect(page.locator('[data-runs-day]')).toHaveCount(0)

  fixture.assistantRuns = {
    runs: assistantRunsRecord({
      summary: { ...full.summary, broken: 2, verdict: 'exceeded' },
    }),
  }
  await page.reload()
  await expect(page.locator('[data-runs-headline]')).toContainText('Hay ejecuciones rotas')
  await expect(page.locator('[data-runs-headline]')).toContainText(
    '2 ejecuciones se abandonaron después de todos los intentos',
  )
})

test('without the duty the door says which one opens it', async ({ context, page }) => {
  await mockBackofficeApi(
    context,
    createBackofficeFixture({
      session: activeSession(),
      assistantRuns: { refusal: { status: 403, code: 'forbidden' } },
    }),
  )

  await page.goto('/runs')
  await expect(page.locator('[data-screen-refusal]')).toContainText('«Ver métricas de plataforma»')
})
