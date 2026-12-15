/**
 * The workspace as the landing shows it: real screens of this build, in the
 * dark theme Studio opens in, drawn against the same mock the end-to-end suite
 * uses. See `landing-captures.config.ts` for how to run it.
 *
 * The mock's people are written to break layouts — the longest surname, an
 * address that never ends — which is right for a test and wrong for a shop
 * window. So the visible sample names are swapped for ordinary ones before each
 * capture. Nothing else on the screen is touched: the counts, the labels and
 * the layout are what the product draws.
 */
import { expect, test, type Page } from '@playwright/test'

import {
  activeMembership,
  coachedTeam,
  createStudioApiFixture,
  installStudioApiMock,
} from './studio-api-mock'

const OUT = 'public/images/landing'
const ORG = activeMembership.organization_id

/** Sample text as the mock writes it, and as the landing shows it. */
const SAMPLE_TEXT: readonly (readonly [string, string])[] = [
  ['Bartholomew Featherstonehaugh', 'Camilo Rojas'],
  ['Jo Li', 'Valentina Pardo'],
  ['c***@correo-institucional-muy-largo.example.test', 'm***@gmail.com'],
  ['b***@ejemplo.test', 's***@hotmail.com'],
  ['Allfit Gym', 'Estudio Fuerza Chapinero'],
]
const SAMPLE_INITIALS: readonly (readonly [string, string])[] = [
  ['BF', 'CR'],
  ['JL', 'VP'],
]

async function useSampleNames(page: Page): Promise<void> {
  await page.evaluate(
    ({ text, initials }) => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        let value = node.nodeValue ?? ''
        for (const [from, to] of text) value = value.split(from).join(to)
        for (const [from, to] of initials) if (value.trim() === from) value = to
        node.nodeValue = value
      }
    },
    { text: SAMPLE_TEXT, initials: SAMPLE_INITIALS },
  )
  // The floating privacy control belongs to whoever is using the screen, not to the picture.
  await page.addStyleTag({ content: '[data-analytics-controls] { display: none !important; }' })
}

const VIEWPORTS = [
  { name: 'v1', width: 1440, height: 900 },
  // The same screen on a phone, for the landing's narrow widths.
  { name: 'mobile-v1', width: 390, height: 844 },
] as const

for (const viewport of VIEWPORTS) {
  test(`Inicio, the day a coach opens Studio to (${viewport.name})`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await installStudioApiMock(
      page,
      createStudioApiFixture({
        memberships: [activeMembership],
        organizationMemberships: coachedTeam(),
      }),
    )
    await page.goto(`/organizations/${ORG}`)
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 })
    await page.waitForLoadState('networkidle')
    await useSampleNames(page)

    await page.screenshot({
      path: `${OUT}/studio-inicio-${viewport.name}.jpg`,
      type: 'jpeg',
      quality: 90,
    })
  })
}
