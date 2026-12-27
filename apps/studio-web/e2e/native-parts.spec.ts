import { expect, test, type Page } from '@playwright/test'

import { DESKTOP, MOBILE, SCREENS, openScreen, type Screen } from './screens'

/*
 * The parts of a screen a browser draws by itself: the clear mark of a search,
 * the fill of a field it completed, the scrollbars and the corner that stretches
 * a long text box. None of them may look like the browser's own page inside
 * Studio.
 */

function screen(stories: string): Screen {
  const found = SCREENS.find((entry) => entry.stories === stories)
  if (!found) throw new Error(`no screen «${stories}»`)
  return found
}

const SIGN_IN = 'entry · sign-in screen'

const SEARCHES = [
  ['HU-024 · the client directory with people and an unanswered invitation', 'Buscar por nombre'],
  ['HU-044 · the content a gym has made', 'Buscar plantillas'],
  ['HU-044 · the programs of a gym', 'Buscar programas'],
  ['HU-067 · the movements a gym can plan with', 'Buscar un movimiento'],
  ['HU-077 · the plans tab beside the subscriptions', 'Buscar planes'],
  ['HU-078 · who pays, in each of the three states', 'Buscar persona'],
] as const

async function emptiesItself(page: Page, name: string) {
  const search = page.getByRole('searchbox', { name })
  const clear = page.getByRole('button', { name: 'Borrar la búsqueda' })

  await expect(clear).toHaveCount(0)
  await search.fill('zzz')
  await clear.click()
  await expect(search).toHaveValue('')
  await expect(search).toBeFocused()
  await expect(clear).toHaveCount(0)
}

for (const [stories, name] of SEARCHES) {
  test(`«${name}» is emptied with the Design System's own button: ${stories}`, async ({ page }) => {
    await openScreen(page, screen(stories), DESKTOP)
    await emptiesItself(page, name)
  })
}

test('the search for an ended relationship brings the whole list back', async ({ page }) => {
  await openScreen(page, screen('HU-061 · opening a case, on a phone'), MOBILE)
  const people = page.locator('[data-historical-case-picker-results] li')
  await expect(people).toHaveCount(1)

  await page.getByRole('searchbox', { name: 'Buscar por nombre' }).fill('zzz')
  await expect(people).toHaveCount(0)
  await page.getByRole('button', { name: 'Borrar la búsqueda' }).click()
  await expect(people).toHaveCount(1)
})

test('a search on a phone keeps its button inside the field', async ({ page }) => {
  await openScreen(page, screen('HU-044 · the content a gym has made'), MOBILE)
  const search = page.getByRole('searchbox', { name: 'Buscar plantillas' })
  await search.fill('fuerza')

  const field = await search.boundingBox()
  const button = await page.getByRole('button', { name: 'Borrar la búsqueda' }).boundingBox()
  if (!field || !button) throw new Error('the search or its button has no box')
  expect(button.width).toBeGreaterThanOrEqual(44)
  expect(button.height).toBeGreaterThanOrEqual(44)
  expect(button.x).toBeGreaterThanOrEqual(field.x)
  expect(button.x + button.width).toBeLessThanOrEqual(field.x + field.width + 0.5)
})

const pageScheme = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)

for (const theme of ['dark', 'light'] as const) {
  test(`the page's scrollbar is the ${theme} one, inside and on the way in`, async ({ page }) => {
    await openScreen(page, screen('HU-044 · the content a gym has made'), DESKTOP, theme)
    await expect.poll(() => pageScheme(page)).toBe(theme)

    await page.goto(screen(SIGN_IN).path)
    await expect(page.locator('[data-studio-sign-in]')).toHaveAttribute('data-afo-theme', theme)
    expect(await pageScheme(page)).toBe(theme)
  })
}

test('an email the browser filled in looks like one typed by hand', async ({ page }) => {
  await openScreen(page, screen(SIGN_IN), DESKTOP)
  const email = page.locator('#sign-in-email')
  await email.fill('laura@allfit.one')
  await email.blur()
  // Read at rest: the surface fades back from the focused one.
  const typedLook = await email.evaluate(async (input) => {
    await Promise.all(input.getAnimations().map((animation) => animation.finished))
    const style = getComputedStyle(input)
    return { surface: style.backgroundColor, text: style.color }
  })

  // The state only a saved address gives, forced through the browser's protocol.
  const protocol = await page.context().newCDPSession(page)
  await protocol.send('DOM.enable')
  await protocol.send('CSS.enable')
  const { root } = await protocol.send('DOM.getDocument')
  const { nodeId } = await protocol.send('DOM.querySelector', {
    nodeId: root.nodeId,
    selector: '#sign-in-email',
  })
  await protocol.send('CSS.forcePseudoState', {
    nodeId,
    forcedPseudoClasses: ['autofill', '-webkit-autofill'],
  })
  await expect.poll(() => email.evaluate((input) => input.matches(':autofill'))).toBe(true)

  await expect(email).toHaveCSS('-webkit-text-fill-color', typedLook.text)
  await expect
    .poll(() => email.evaluate((input) => getComputedStyle(input).boxShadow))
    .toContain(`${typedLook.surface} 0px 0px 0px 1`)
})

const NOTE = Array.from(
  { length: 14 },
  (_, line) => `Serie ${line + 1}: buen control en la bajada.`,
)

for (const viewport of [DESKTOP, MOBILE]) {
  test(`a long observation grows with its text and has no corner to drag, at ${viewport.width}px`, async ({
    page,
  }) => {
    await openScreen(page, screen('HU-057 · anotar una observación sobre la sesión'), viewport)
    const note = page.getByLabel('Tu observación')
    await expect(note).toHaveCSS('resize', 'none')

    const height = () => note.evaluate((box) => box.getBoundingClientRect().height)
    const resting = await height()
    await note.fill(NOTE.join('\n'))
    await expect.poll(height).toBeGreaterThan(resting)
    // Nothing is left to scroll inside the box: the whole note is in sight.
    expect(await note.evaluate((box) => box.scrollHeight - box.clientHeight)).toBeLessThanOrEqual(1)
  })
}
