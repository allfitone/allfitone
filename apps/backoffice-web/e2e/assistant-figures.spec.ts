import { expect, test } from '@playwright/test'

import {
  NO_FIGURES,
  WITHHELD_FIGURES,
  activeSession,
  assistantFiguresRecord,
  assistantSpendRecord,
  createBackofficeFixture,
  mockBackofficeApi,
} from './backoffice-api-mock'

const value = (name: string): string => `[data-business-metric="${name}"] [data-business-value]`
const note = (name: string): string => `[data-business-metric="${name}"] [data-business-note]`

test('the figures say whether the goal is met, and show the five of everybody and of each line', async ({
  context,
  page,
}) => {
  await mockBackofficeApi(context, createBackofficeFixture({ session: activeSession() }))

  await page.goto('/panel')
  await page.getByRole('link', { name: 'Cifras de Spot' }).click()
  await expect(page).toHaveTitle('Cifras de Spot | Allfit Backoffice')

  await expect(page.locator('[data-figures-headline]')).toContainText(
    'Se confirma el 62,7\u00a0% de lo que se decide',
  )
  await expect(page.locator('[data-figures-headline]')).toContainText(
    'La meta para abrir Spot a todos es el 50\u00a0%',
  )
  await expect(page.locator(value('confirmed'))).toHaveText('62,7\u00a0%')
  await expect(page.locator(note('confirmed'))).toHaveText(
    '74 de 118 decididas. Meta: 50\u00a0%. Otras 9 vencieron sin decisión.',
  )
  await expect(page.locator(value('unadjusted'))).toHaveText('73,8\u00a0%')
  await expect(page.locator(value('time'))).toHaveText('19,5\u00a0h')
  await expect(page.locator(value('improved'))).toHaveText('63,2\u00a0%')
  await expect(page.locator(note('improved'))).toHaveText(
    '24 de 38 con resultado a las tres semanas.',
  )
  await expect(page.locator(value('useful'))).toHaveText('73,5\u00a0%')

  await expect(page.locator('[data-figures-row]')).toHaveCount(10)
  const professionals = page.locator('[data-figures-row="professional"]')
  await expect(professionals).toContainText('Profesionales')
  await expect(professionals).toContainText('66,3\u00a0%')
  await expect(professionals).toContainText('14\u00a0h')
  const alone = page.locator('[data-figures-row="self"]')
  await expect(alone).toContainText('Personas que entrenan solas')
  await expect(alone).toContainText('2,2\u00a0días')
  await expect(page.locator('[data-figures-row="self/progress"]')).toContainText('80,7\u00a0%')

  const small = page.locator('[data-figures-row="professional/missed-sessions"]')
  await expect(small).toContainText('Sesiones perdidas')
  await expect(small).toContainText('Grupo muy pequeño')
  await expect(small.locator('td').nth(1)).toHaveText('—')
  await expect(small.locator('td').nth(2)).toHaveText('—')
})

test('before anybody decides, the screen says so and shows dashes, never zeros per cent', async ({
  context,
  page,
}) => {
  const fixture = createBackofficeFixture({
    session: activeSession(),
    assistantFigures: {
      figures: assistantFiguresRecord({
        total: NO_FIGURES,
        recipients: [
          { ...NO_FIGURES, recipient: 'self', signals: [] },
          { ...NO_FIGURES, recipient: 'professional', signals: [] },
        ],
      }),
    },
  })
  await mockBackofficeApi(context, fixture)

  await page.goto('/figures')
  await expect(page.locator('[data-figures-headline]')).toContainText(
    'Todavía nadie ha decidido una propuesta',
  )
  for (const name of ['confirmed', 'unadjusted', 'time', 'improved', 'useful']) {
    await expect(page.locator(value(name))).toHaveText('—')
  }
  await expect(page.locator(note('confirmed'))).toHaveText(
    'De las propuestas que alguien confirma o descarta. Meta: 50\u00a0%.',
  )
  await expect(page.locator('[data-figures-row]')).toHaveCount(2)
  await expect(page.locator('[data-figures-row="professional"] td').nth(1)).toHaveText('0')

  fixture.assistantFigures = {
    figures: assistantFiguresRecord({
      total: WITHHELD_FIGURES,
      recipients: [
        { ...WITHHELD_FIGURES, recipient: 'self', signals: [] },
        { ...WITHHELD_FIGURES, recipient: 'professional', signals: [] },
      ],
    }),
  }
  await page.reload()
  await expect(page.locator('[data-figures-headline]')).toContainText(
    'Hay muy pocas personas para publicar cifras',
  )
  await expect(page.locator(note('time'))).toHaveText(
    'No se publica: hay menos de 5 personas detrás.',
  )

  const full = assistantFiguresRecord()
  fixture.assistantFigures = {
    figures: { ...full, total: { ...full.total, confirmed_share: 0.412 } },
  }
  await page.reload()
  await expect(page.locator('[data-figures-headline]')).toContainText(
    'Está por debajo de la meta para abrir Spot a todos, que es el 50\u00a0%',
  )
})

test('without the duty the door says which one opens it', async ({ context, page }) => {
  await mockBackofficeApi(
    context,
    createBackofficeFixture({
      session: activeSession(),
      assistantFigures: { refusal: { status: 403, code: 'forbidden' } },
    }),
  )

  await page.goto('/figures')
  await expect(page.locator('[data-screen-refusal]')).toContainText('«Ver métricas de plataforma»')
})

test('the bill says what Spot cost this month, by function and model, and what may stop it', async ({
  context,
  page,
}) => {
  const fixture = createBackofficeFixture({ session: activeSession() })
  await mockBackofficeApi(context, fixture)

  await page.goto('/figures')
  await expect(page.locator(value('spend-month'))).toHaveText('USD\u00a019,34')
  await expect(page.locator(note('spend-month'))).toHaveText('1.418 peticiones a un modelo.')
  await expect(page.locator(value('spend-today'))).toHaveText('USD\u00a00,55')
  await expect(page.locator(value('spend-previous'))).toHaveText('USD\u00a04,31')

  await expect(page.locator('[data-spend-row]')).toHaveCount(4)
  const first = page.locator('[data-spend-row]').first()
  await expect(first).toContainText('Propuestas y avisos')
  await expect(first).toContainText('Claude Sonnet 4.6')
  await expect(first).toContainText('USD\u00a011,80')
  await expect(page.locator('[data-spend-row^="food-recognition"]')).toContainText(
    'Comida por foto',
  )
  await expect(page.locator('[data-spend-ceiling="food-recognition"]')).toContainText(
    'Sin tope. Hoy: USD\u00a00,09.',
  )
  await expect(page.locator('[data-spend-row^="weekly-summary"]')).toContainText(
    'Menos de USD\u00a00,01',
  )
  await expect(page.locator('[data-spend-ceiling="signal-response"]')).toContainText(
    'Hasta USD\u00a05,00. Hoy: USD\u00a00,41.',
  )
  await expect(page.locator('[data-spend-ceiling="weekly-summary"]')).toContainText(
    'Sin tope. Hoy: menos de USD\u00a00,01.',
  )

  fixture.assistantSpend = {
    spend: assistantSpendRecord({
      total: { month_requests: 0, today_usd: 0, month_usd: 0, previous_month_usd: 0 },
      lines: [],
    }),
  }
  await page.reload()
  await expect(page.locator(value('spend-month'))).toHaveText('USD\u00a00,00')
  await expect(page.locator('[data-spend-row]')).toHaveCount(0)
})

test('a bill that cannot be read leaves the figures on screen, and is asked for again', async ({
  context,
  page,
}) => {
  const fixture = createBackofficeFixture({
    session: activeSession(),
    assistantSpend: { refusal: { status: 503, code: 'upstream-unavailable' } },
  })
  await mockBackofficeApi(context, fixture)

  await page.goto('/figures')
  await expect(page.locator('[data-spend-failure]')).toContainText('El servicio no respondió')
  await expect(page.locator(value('confirmed'))).toHaveText('62,7\u00a0%')

  fixture.assistantSpend = {}
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.locator(value('spend-month'))).toHaveText('USD\u00a019,34')
})
