/**
 * A hovered button in dark Studio lifts with a soft shadow, not a cyan halo.
 *
 * The Design System's dark hover shadow is `--afo-shadow-brand-glow-strong`: a
 * 42px cyan blur at 50% that spreads well past the button. On the sign-in
 * screen it read as an exaggerated haze around every outline button, and cyan
 * is reserved for action, focus and selection (DT-009), not for decoration.
 */
import { expect, test } from '@playwright/test'

import { activeMembership, createStudioApiFixture, installStudioApiMock } from './studio-api-mock'

const CYAN = '85, 239, 251'

test('a hovered button on the dark sign-in screen carries no cyan halo', async ({ page }) => {
  await installStudioApiMock(
    page,
    createStudioApiFixture({ signedOut: true, memberships: [activeMembership] }),
  )
  await page.goto('/es/sign-in')
  await expect(page.locator('[data-studio-sign-in]')).toHaveAttribute('data-afo-theme', 'dark')

  const google = page.getByRole('link', { name: 'Continuar con Google' })
  await expect(google).toBeVisible()
  // The entry animation and the hover transition must settle, or the read is a blend.
  const settled = () =>
    google.evaluate(async (element) => {
      await Promise.all(element.getAnimations({ subtree: true }).map((a) => a.finished))
      return getComputedStyle(element).boxShadow
    })

  const resting = await settled()
  await google.hover()
  await expect.poll(settled).not.toBe(resting)
  const hovered = await settled()

  test.info().annotations.push({ type: 'shadow', description: `${resting} -> ${hovered}` })
  expect(hovered).not.toContain(CYAN)
})
