/**
 * The home of an organization (`HU-STUDIO-081`): two figures, a way to the
 * dashboard, and the notices as an inbox ordered by urgency.
 *
 * `screens.ts` already proves the panel arrives. What this file holds is what
 * the home adds on top of that answer — the two figures, the groups, the clear
 * line — and each of those is a second reading of numbers the server sent, so
 * each one is checked against the fixture and never against the screen's own
 * arithmetic.
 */
import { expect, test, type Page } from '@playwright/test'

import { MOBILE } from './screens'
import {
  activeMembership,
  createStudioApiFixture,
  installStudioApiMock,
  secondActiveMembership,
  studioToday,
  studioTodayCoach,
  studioTodayEmpty,
} from './studio-api-mock'

const ORG = activeMembership.organization_id
const workspace = `/organizations/${ORG}`

async function openHome(page: Page, today: unknown = studioToday): Promise<void> {
  await installStudioApiMock(
    page,
    createStudioApiFixture({ memberships: [activeMembership], today }),
  )
  await page.goto(workspace)
  await expect(page.locator('[data-today-metrics]')).toBeVisible()
}

async function openCoachHome(page: Page): Promise<void> {
  await installStudioApiMock(
    page,
    createStudioApiFixture({
      memberships: [secondActiveMembership],
      today: { ...studioTodayCoach, organization_id: secondActiveMembership.organization_id },
    }),
  )
  await page.goto(`/organizations/${secondActiveMembership.organization_id}`)
  await expect(page.locator('[data-today-metrics]')).toBeVisible()
}

/** The slots of the notices in one group, in the order they are drawn. */
async function slots(page: Page, group: 'waiting' | 'next'): Promise<string[]> {
  return page
    .locator(`[data-today-group="${group}"] [data-today-notice]`)
    .evaluateAll((items) => items.map((item) => item.getAttribute('data-today-notice-slot') ?? ''))
}

test('the home opens on two figures read from the indicators', async ({ page }) => {
  await openHome(page)

  const metrics = page.locator('[data-today-metric]')
  await expect(metrics).toHaveCount(2)

  // 14+11+9+7+6+4+2+0 held by the eight coaches, plus the 2 nobody holds.
  const clients = page.locator('[data-today-metric="clients"]')
  await expect(clients.locator('[data-today-metric-value]')).toHaveText('55')
  // November: 8 begun and 1 ended.
  await expect(clients.locator('[data-today-metric-detail]')).toContainText('+7 este mes')

  // 48 of 56 in the last closed week, 44 of 56 the week before: 86 and 79.
  const adherence = page.locator('[data-today-metric="adherence"]')
  await expect(adherence.locator('[data-today-metric-value]')).toHaveText('86 %')
  await expect(adherence.locator('[data-today-metric-detail]')).toContainText('+7')

  // The charts left the home: they live on the dashboard now.
  await expect(page.locator('[data-today-indicator]')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Ver dashboard' })).toHaveAttribute(
    'href',
    `${workspace}/dashboard`,
  )
})

/*
 * The fourth criterion, on the figures: an indicator her roles do not open never
 * arrived, so it has no figure. A «0 clientes» for a coach would answer a
 * question the server refused.
 */
test('a coach reads only the figure her roles open', async ({ page }) => {
  await openCoachHome(page)

  await expect(page.locator('[data-today-metric]')).toHaveCount(1)
  await expect(page.locator('[data-today-metric="adherence"]')).toBeVisible()
  await expect(page.locator('[data-today-metric="clients"]')).toHaveCount(0)
})

// Past twelve coaches the load is cut, and a sum of part of it would be wrong.
test('the clients figure is left out when the load did not list every coach', async ({ page }) => {
  const items = Array.from({ length: 12 }, (_, index) => ({
    membership_id: `01991600-7000-7000-8000-0000000004${String(index).padStart(2, '0')}`,
    display_name: `Coach ${index + 1}`,
    clients: 3,
  }))
  await openHome(page, {
    ...studioToday,
    indicators: {
      ...studioToday.indicators,
      professional_load: { count: 15, unassigned: 0, items },
    },
  })

  await expect(page.locator('[data-today-metric="clients"]')).toHaveCount(0)
  await expect(page.locator('[data-today-metric="adherence"]')).toBeVisible()
})

test('the notices are grouped by who waits, in the order of debt', async ({ page }) => {
  await openHome(page)

  expect(await slots(page, 'waiting')).toEqual(['unassigned', 'terminations'])
  expect(await slots(page, 'next')).toEqual([
    'client-invitations',
    'training',
    'team-invitations',
    'new-clients',
  ])

  // One urgent tone, and only on what somebody waits on.
  await expect(
    page.locator('[data-today-group="waiting"] [data-today-notice-waiting]'),
  ).toHaveCount(2)
  await expect(page.locator('[data-today-group="next"] [data-today-notice-waiting]')).toHaveCount(0)

  // No notice arrived empty, so there is no clear line.
  await expect(page.locator('[data-today-clear]')).toHaveCount(0)
})

test('a notice that arrived empty is a line, not a card', async ({ page }) => {
  await openHome(page, {
    ...studioToday,
    notices: {
      ...studioToday.notices,
      team_invitations: {
        ...studioToday.notices.team_invitations,
        count: 0,
        awaiting: 0,
        items: [],
      },
    },
  })

  await expect(page.locator('[data-today-notice-slot="team-invitations"]')).toHaveCount(0)
  await expect(page.locator('[data-today-clear]')).toContainText('invitaciones al equipo')
})

test('each row still leads to the one thing it acts on', async ({ page }) => {
  await openHome(page)

  const unassigned = page.locator('[data-today-notice-slot="unassigned"]')
  await expect(
    unassigned.getByRole('link', { name: /Bartholomew Featherstonehaugh/ }),
  ).toHaveAttribute(
    'href',
    `${workspace}/clients/${studioToday.notices.unassigned_relationships.items[1]?.relationship_id}`,
  )

  const invitations = page.locator('[data-today-notice-slot="client-invitations"]')
  await expect(invitations.getByRole('link', { name: 'Ver invitados' })).toHaveAttribute(
    'href',
    `${workspace}/clients?status=invited`,
  )

  // The training notice acts on one client at a time: its remainder is a count.
  const training = page.locator('[data-today-notice-slot="training"]')
  await expect(training.getByText('y 4 más')).toBeVisible()
  await expect(training.getByRole('link', { name: 'y 4 más' })).toHaveCount(0)
})

/*
 * `empty` is the server's word. The team is a state and never makes the day
 * non-empty, so the message is said and no group is drawn.
 */
test('a day with nothing waiting says so and draws no group', async ({ page }) => {
  await openHome(page, { ...studioTodayEmpty, organization_id: ORG })

  await expect(page.locator('[data-today-calm]')).toContainText('Nada espera por ti ahora')
  await expect(page.locator('[data-today-group]')).toHaveCount(0)
  await expect(page.locator('[data-today-notice]')).toHaveCount(0)
  // An owner with nobody yet: zero clients is a fact, said as a figure.
  await expect(page.locator('[data-today-metric="clients"] [data-today-metric-value]')).toHaveText(
    '0',
  )
})

test('nothing spills sideways on the narrowest phone', async ({ page }) => {
  await openHome(page)

  await page.setViewportSize({ width: MOBILE.width, height: 900 })
  const lefts = await page
    .locator('[data-today-metric]')
    .evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().left)))
  expect(new Set(lefts).size).toBe(1)

  await page.setViewportSize({ width: 320, height: 700 })
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
})

test('a refusal still says so instead of drawing figures', async ({ page }) => {
  await installStudioApiMock(
    page,
    createStudioApiFixture({ memberships: [activeMembership], today: null }),
  )
  await page.goto(workspace)

  await expect(page.getByText('No puedes ver el estado de esta organización')).toBeVisible()
  await expect(page.locator('[data-today-metrics]')).toHaveCount(0)
})

/*
 * The compact scale (prototype 99): body type carries the page, and only the
 * figures keep the display face. Everything was a step or two too large.
 */
test('the home reads at the compact scale', async ({ page }) => {
  await openHome(page)

  const measure = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => {
        const style = getComputedStyle(element)
        return { size: Number.parseFloat(style.fontSize), family: style.fontFamily }
      })

  const hello = await measure('[data-today-hello]')
  expect(hello.size).toBe(24)
  expect(hello.family).toContain('Manrope')

  expect((await measure('[data-today-metric-value]')).size).toBe(36)
  expect((await measure('[data-today-notice-title]')).size).toBe(14)
  expect((await measure('[data-today-notice-note]')).size).toBeLessThanOrEqual(13)

  const icon = await page.locator('[data-today-notice-icon]').first().boundingBox()
  expect(icon?.width).toBe(32)

  // The text shrank; the targets did not.
  const action = await page.locator('[data-today-notice-action]').first().boundingBox()
  expect(action?.height ?? 0).toBeGreaterThanOrEqual(44)
})
