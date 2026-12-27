import { expect, test, type Page } from '@playwright/test'

import {
  clientCard,
  createStudioApiFixture,
  holderMembership,
  installStudioApiMock,
  type StudioApiFixture,
} from './studio-api-mock'

/**
 * HU-STUDIO-095 — asking a client for a permission she does not share.
 *
 * The rules are the database's: who may ask, for what, how long it waits and
 * for how long a no closes a category. What is checked here is the half the
 * screen owns — that her card names nothing she does not share until the coach
 * chooses to ask, that only codes and levels are sent, that asking is never
 * shown as having, and that every refusal is put into words.
 */

const ORG = holderMembership.organization_id
const PERSON = clientCard.person_id
const CARD = `/organizations/${ORG}/clients/people/${PERSON}`
const PROGRAMS = `${CARD}/programs`

const NEVER_SHARED = [
  'Tu historial de entrenamiento',
  'Lo que comes',
  'Fotos de tus comidas',
  'Objetivos nutricionales',
]
// What she took back is on her card already, under «Lo que retiró».
const ASKABLE = [...NEVER_SHARED, 'Progreso corporal']

/** Her training shared to read: the case that keeps a coach from assigning. */
const readOnlyCard = {
  ...clientCard,
  sections: clientCard.sections.map((section) =>
    section.scope_code === 'relationship_training' ? { ...section, access_level: 'read' } : section,
  ),
}

const waitingForTraining = {
  id: '01991600-7000-7000-8000-000000000a01',
  relationship_id: clientCard.relationship.id,
  status: 'pending' as const,
  requested_at: '2026-12-25T15:00:00.000Z',
  expires_at: '2027-01-01T15:00:00.000Z',
  decided_at: null,
  options: [
    {
      scope_code: 'relationship_training',
      display_name: 'Entrenamiento con nosotros',
      access_level: 'contribute' as const,
      decision: null,
    },
  ],
}

async function open(
  page: Page,
  path: string,
  overrides: Partial<StudioApiFixture> = {},
  change: (fixture: StudioApiFixture) => void = () => undefined,
) {
  const fixture = createStudioApiFixture({ memberships: [holderMembership], ...overrides })
  change(fixture)
  await installStudioApiMock(page, fixture)
  // Pinned so «closed until» is a day still ahead whenever this runs.
  await page.clock.setFixedTime(new Date('2026-12-26T15:00:00.000Z'))
  await page.goto(path)
}

/** Every request body sent to `OP-PRV-026`, in order. */
function requestsSent(page: Page): unknown[] {
  const sent: unknown[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/scope-requests')) {
      sent.push(request.postDataJSON())
    }
  })
  return sent
}

const panel = (page: Page) => page.locator('[data-client-scope-request]')
const dialog = (page: Page) => page.locator('[data-client-scope-request-dialog]')

/*
 * `HU-STUDIO-083`, criterion 2, still holds with this panel on her card: what
 * she does not share is named only once the coach chooses to ask for it.
 */
test('at rest her card names nothing she does not share', async ({ page }) => {
  await open(page, CARD)

  await expect(panel(page).getByRole('heading', { name: 'Pedirle algo más' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Elegir qué pedirle' })).toBeVisible()
  for (const name of NEVER_SHARED) {
    await expect(page.getByText(name)).toHaveCount(0)
  }
})

test('choosing lists only what can still be asked', async ({ page }) => {
  await open(page, CARD)
  await page.getByRole('button', { name: 'Elegir qué pedirle' }).click()

  const options = panel(page).getByRole('checkbox')
  await expect(options).toHaveCount(ASKABLE.length)
  for (const name of ASKABLE) {
    await expect(panel(page).getByRole('checkbox', { name: new RegExp(name) })).toBeVisible()
  }
  // Shared in full, and shared at the only level it admits: neither is offered.
  await expect(
    panel(page).getByRole('checkbox', { name: /Entrenamiento con nosotros/ }),
  ).toHaveCount(0)
  await expect(panel(page).getByRole('checkbox', { name: /Contexto de salud/ })).toHaveCount(0)
})

test('what she shares to read is offered as a raise, not as something new', async ({ page }) => {
  await open(page, CARD, { clientCard: readOnlyCard })
  await page.getByRole('button', { name: 'Elegir qué pedirle' }).click()

  const raise = panel(page).getByRole('checkbox', { name: /Entrenamiento con nosotros/ })
  await expect(raise).toBeVisible()
  await expect(panel(page)).toContainText('hoy solo lo puedes leer')
})

test('reviewing with nothing marked sends nothing', async ({ page }) => {
  const sent = requestsSent(page)
  await open(page, CARD)
  await page.getByRole('button', { name: 'Elegir qué pedirle' }).click()
  await page.getByRole('button', { name: 'Revisar la solicitud' }).click()

  await expect(page.getByText('Marca al menos un permiso para pedírselo.')).toBeVisible()
  await expect(dialog(page)).toHaveCount(0)
  expect(sent).toHaveLength(0)
})

/*
 * Criteria 3 and 4. The dialog says that asking grants nothing before the
 * click, and the request carries no text of the coach's: codes and levels.
 */
test('says what asking does, then sends codes and levels only', async ({ page }) => {
  const sent = requestsSent(page)
  await open(page, CARD)
  await page.getByRole('button', { name: 'Elegir qué pedirle' }).click()
  await panel(page)
    .getByRole('checkbox', { name: /Progreso corporal/ })
    .click()
  await panel(page)
    .getByRole('checkbox', { name: /Objetivos nutricionales/ })
    .click()
  await page.getByRole('combobox', { name: 'Nivel que le pides' }).click()
  await page.getByRole('option', { name: 'Leer y registrar' }).click()
  await page.getByRole('button', { name: 'Revisar la solicitud' }).click()

  await expect(dialog(page)).toContainText('Pedirle esto a Ana Álvarez')
  await expect(dialog(page)).toContainText('Pedir no te da nada todavía')
  await expect(dialog(page)).toContainText('Progreso corporal: solo leer')
  await expect(dialog(page)).toContainText('Objetivos nutricionales: leer y registrar')
  await expect(dialog(page)).toContainText('siete días')
  await expect(dialog(page)).toContainText('treinta días')
  await expect(dialog(page)).toContainText('por separado')
  expect(sent).toHaveLength(0)

  await page.getByRole('button', { name: 'Pedírselo' }).click()

  await expect(panel(page)).toContainText('Esperando su respuesta')
  expect(sent).toEqual([
    {
      scopes: [
        { scope_code: 'body_progress', access_level: 'read' },
        { scope_code: 'nutrition_guidance', access_level: 'contribute' },
      ],
    },
  ])
  await expect(panel(page)).toContainText('Progreso corporal: solo leer')
  await expect(panel(page).getByRole('checkbox')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Elegir qué pedirle' })).toHaveCount(0)
})

test('backing out of the dialog asks nothing', async ({ page }) => {
  const sent = requestsSent(page)
  await open(page, CARD)
  await page.getByRole('button', { name: 'Elegir qué pedirle' }).click()
  await panel(page)
    .getByRole('checkbox', { name: /Lo que comes/ })
    .click()
  await page.getByRole('button', { name: 'Revisar la solicitud' }).click()
  await page.getByRole('button', { name: 'No pedir', exact: true }).click()

  await expect(dialog(page)).toHaveCount(0)
  await expect(panel(page).getByRole('checkbox', { name: /Lo que comes/ })).toBeChecked()
  expect(sent).toHaveLength(0)
})

/* Criteria 5 to 7: one request at a time, and it is shown as waiting. */
test('a request that waits shows what was asked and takes no other', async ({ page }) => {
  await open(page, CARD, { clientCard: readOnlyCard }, (fixture) => {
    if (fixture.scopeRequests) fixture.scopeRequests.pending = waitingForTraining
  })

  await expect(panel(page)).toContainText('Esperando su respuesta')
  await expect(panel(page)).toContainText('Se lo pediste el 25/12/2026')
  await expect(panel(page)).toContainText('Tiene hasta el 1/01/2027')
  await expect(panel(page)).toContainText(
    'Entrenamiento con nosotros: subir de solo leer a leer y registrar',
  )
  await expect(page.getByRole('button', { name: 'Elegir qué pedirle' })).toHaveCount(0)
})

/* Criteria 7 and 8: her answer per thing asked, and since when a no reopens. */
test('her answer is shown per thing asked, and a no says since when', async ({ page }) => {
  await open(page, CARD, {}, (fixture) => {
    const state = fixture.scopeRequests
    if (!state) return
    state.last_answered = {
      ...waitingForTraining,
      status: 'decided',
      decided_at: '2026-12-26T14:00:00.000Z',
      options: [
        {
          scope_code: 'nutrition_guidance',
          display_name: 'Objetivos nutricionales',
          access_level: 'read',
          decision: 'accepted',
        },
        {
          scope_code: 'body_progress',
          display_name: 'Progreso corporal',
          access_level: 'read',
          decision: 'rejected',
        },
      ],
    }
    const closed = state.scopes.find((scope) => scope.scope_code === 'body_progress')
    if (closed) closed.blocked_until = '2027-01-25T14:00:00.000Z'
  })

  await expect(panel(page)).toContainText('Respondió tu última solicitud el 26/12/2026')
  await expect(panel(page)).toContainText('Aceptó Objetivos nutricionales (solo leer)')
  await expect(panel(page)).toContainText('No aceptó Progreso corporal (solo leer)')

  await page.getByRole('button', { name: 'Elegir qué pedirle' }).click()
  await expect(panel(page).getByRole('checkbox', { name: /Progreso corporal/ })).toHaveCount(0)
  await expect(panel(page)).toContainText('Progreso corporal (desde el 25/01/2027)')
})

test('a refusal by the server is put into words and nothing is shown as asked', async ({
  page,
}) => {
  await open(page, CARD, { scopeRequestOutcome: 'conflict' })
  await page.getByRole('button', { name: 'Elegir qué pedirle' }).click()
  await panel(page)
    .getByRole('checkbox', { name: /Lo que comes/ })
    .click()
  await page.getByRole('button', { name: 'Revisar la solicitud' }).click()
  await page.getByRole('button', { name: 'Pedírselo' }).click()

  await expect(dialog(page)).toContainText('No se le pidió nada')
  await expect(dialog(page)).toContainText('ya hay una solicitud esperando su respuesta')
  await expect(panel(page)).not.toContainText('Esperando su respuesta')
})

/* Criterion 1: the server decides who may ask, and the screen offers nothing to the rest. */
test('somebody who may not ask sees her card without the panel', async ({ page }) => {
  await open(page, CARD, { scopeRequests: null })

  await expect(page.getByRole('heading', { name: 'Contexto de salud' })).toBeVisible()
  await expect(panel(page)).toHaveCount(0)
})

/*
 * Where the need shows up. `HU-STUDIO-046` already names the missing permission;
 * this is the way out it did not have.
 */
test('where a program cannot be assigned, the permission can be asked for', async ({ page }) => {
  const sent = requestsSent(page)
  await open(page, PROGRAMS, { clientCard: readOnlyCard })

  const note = page.locator('[data-client-programs-cannot-assign]')
  await expect(note).toContainText('solo para leerlo')
  await note.getByRole('button', { name: 'Pedirle el permiso' }).click()

  await expect(dialog(page)).toContainText(
    'Entrenamiento con nosotros: subir de solo leer a leer y registrar',
  )
  await expect(dialog(page)).not.toContainText('por separado')
  await page.getByRole('button', { name: 'Pedírselo' }).click()

  const asked = page.locator('[data-client-programs-permission-asked]')
  await expect(asked).toContainText('Ya le pediste el permiso')
  await expect(asked).toContainText('Cuando lo acepte en su app')
  await expect(note).toHaveCount(0)
  expect(sent).toEqual([
    { scopes: [{ scope_code: 'relationship_training', access_level: 'contribute' }] },
  ])
  // Asking is not having: there is still no form to assign with.
  await expect(page.locator('[data-client-program-assignment]')).toHaveCount(0)
})

test('a permission she closed for now says since when, and offers nothing', async ({ page }) => {
  await open(page, PROGRAMS, { clientCard: readOnlyCard }, (fixture) => {
    const training = fixture.scopeRequests?.scopes.find(
      (scope) => scope.scope_code === 'relationship_training',
    )
    if (training) training.blocked_until = '2027-01-25T14:00:00.000Z'
  })

  const note = page.locator('[data-client-programs-cannot-assign]')
  await expect(note).toContainText('se lo puedes volver a pedir desde el 25/01/2027')
  await expect(page.getByRole('button', { name: 'Pedirle el permiso' })).toHaveCount(0)
})

test('while another request waits, the permission cannot be asked for yet', async ({ page }) => {
  await open(page, PROGRAMS, { clientCard: readOnlyCard }, (fixture) => {
    if (!fixture.scopeRequests) return
    fixture.scopeRequests.pending = {
      ...waitingForTraining,
      options: [
        {
          scope_code: 'body_progress',
          display_name: 'Progreso corporal',
          access_level: 'read',
          decision: null,
        },
      ],
    }
  })

  const note = page.locator('[data-client-programs-cannot-assign]')
  await expect(note).toContainText('Ya hay otra solicitud esperando su respuesta')
  await expect(page.getByRole('button', { name: 'Pedirle el permiso' })).toHaveCount(0)
})

test('somebody who may not ask reads the note as it always was', async ({ page }) => {
  await open(page, PROGRAMS, { clientCard: readOnlyCard, scopeRequests: null })

  const note = page.locator('[data-client-programs-cannot-assign]')
  await expect(note).toContainText('solo para leerlo')
  await expect(page.getByRole('button', { name: 'Pedirle el permiso' })).toHaveCount(0)
})
