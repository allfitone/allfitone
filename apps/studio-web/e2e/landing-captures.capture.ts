/**
 * The workspace as the landing shows it: real screens of this build, in the
 * dark theme Studio opens in, drawn against the same mock the end-to-end suite
 * uses. See `landing-captures.config.ts` for how to run it.
 *
 * Every shot is taken twice, at a desk's width and at a phone's, because a
 * desk-wide capture shrunk onto a phone cannot be read. The landing shows the
 * one that fits.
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
  bodySharingClientCard,
  clientCard,
  coachedTeam,
  createStudioApiFixture,
  goalSharingClientCard,
  holderMembership,
  installStudioApiMock,
  nutritionSharingClientCard,
  organizationRoleCatalog,
} from './studio-api-mock'

const OUT = 'public/images/landing'
const ORG = activeMembership.organization_id
const COACH_ORG = holderMembership.organization_id
const PERSON = `/organizations/${COACH_ORG}/clients/people/${clientCard.person_id}`

/** Sample text as the mock writes it, and as the landing shows it. */
const SAMPLE_TEXT: readonly (readonly [string, string])[] = [
  ['Bartholomew Featherstonehaugh', 'Camilo Rojas'],
  ['Jo Li', 'Valentina Pardo'],
  ['c***@correo-institucional-muy-largo.example.test', 'm***@gmail.com'],
  ['b***@ejemplo.test', 's***@hotmail.com'],
  ['Allfit Gym', 'Estudio Fuerza Chapinero'],
  ['Ada Lovelace', 'Natalia Ríos'],
  ['physiotherapist', 'Fisioterapeuta'],
  [
    'Sentadilla búlgara con mancuernas y pausa de tres segundos abajo',
    'Sentadilla búlgara con mancuernas',
  ],
]
const SAMPLE_INITIALS: readonly (readonly [string, string])[] = [
  ['BF', 'CR'],
  ['JL', 'VP'],
]

/** A card that shares every category, so the client's screens have something to show. */
function sharingEverything() {
  const beyond = <T extends { scope_code: string }>(sections: readonly T[]) =>
    sections.filter(
      (section) => !clientCard.sections.some((shared) => shared.scope_code === section.scope_code),
    )
  return {
    ...clientCard,
    sections: [
      ...clientCard.sections,
      ...beyond(bodySharingClientCard.sections),
      ...beyond(nutritionSharingClientCard.sections),
      ...beyond(goalSharingClientCard.sections),
    ],
    withdrawn: [],
  }
}

const owner = () =>
  createStudioApiFixture({
    memberships: [activeMembership],
    organizationRoles: organizationRoleCatalog,
    organizationMemberships: coachedTeam(),
  })
const coach = () =>
  createStudioApiFixture({
    memberships: [holderMembership],
    organizationRoles: organizationRoleCatalog,
    clientCard: sharingEverything(),
  })

/**
 * How one shot is framed at one width. A screen is the whole window. A frame is
 * the part it anchors on with the same air on every side, so a card never
 * touches the picture's edge, and of a fixed height when the pictures shown in
 * one row must share one size.
 */
type Framing =
  | { readonly kind: 'screen' }
  | {
      readonly kind: 'frame'
      readonly part: string
      /** In CSS pixels; absent, as tall as the part itself. */
      readonly height?: number
    }

interface Size {
  readonly suffix: string
  readonly width: number
  readonly height: number
  readonly framing: Framing
}

interface Shot {
  readonly name: string
  readonly path: string
  readonly fixture: () => ReturnType<typeof createStudioApiFixture>
  /** What arriving means on this screen. */
  readonly ready: string
  readonly sizes: readonly Size[]
}

// At 1180px a step's part is about as wide as its picture is drawn, so the
// step captures show at their own size and stay sharp. 592px is the invitation
// form whole with its air above and below, the tallest part that must not be cut.
const STEP_DESK = { width: 1180, height: 900 }
const PHONE = { width: 390, height: 844 }

function step(part: string): readonly Size[] {
  return [
    { suffix: 'v1', ...STEP_DESK, framing: { kind: 'frame', part, height: 592 } },
    { suffix: 'mobile-v1', ...PHONE, framing: { kind: 'frame', part, height: 620 } },
  ]
}

const SHOTS: readonly Shot[] = [
  {
    name: 'studio-inicio',
    path: `/organizations/${ORG}`,
    fixture: owner,
    ready: 'Pendientes',
    sizes: [
      { suffix: 'v1', width: 1440, height: 900, framing: { kind: 'screen' } },
      { suffix: 'mobile-v1', ...PHONE, framing: { kind: 'screen' } },
    ],
  },
  {
    name: 'studio-invitar',
    path: `/organizations/${ORG}/clients/invitations/new`,
    fixture: owner,
    ready: 'Qué quieres poder ver',
    sizes: step('[data-slot="setup-panel"]'),
  },
  {
    name: 'studio-programas',
    path: `${PERSON}/programs`,
    fixture: coach,
    ready: 'Ver y ajustar la prescripción',
    sizes: step('[data-client-program]'),
  },
  {
    name: 'studio-progreso',
    path: `${PERSON}/progress`,
    fixture: coach,
    ready: 'Semana a semana',
    sizes: step('[data-client-progress-screen]'),
  },
  {
    name: 'studio-dashboard',
    path: `/organizations/${ORG}/dashboard`,
    fixture: owner,
    ready: 'Altas y bajas de clientes',
    sizes: [
      {
        suffix: 'v1',
        width: 1440,
        height: 900,
        framing: { kind: 'frame', part: '[data-today-indicators]' },
      },
      {
        suffix: 'mobile-v1',
        ...PHONE,
        framing: { kind: 'frame', part: '[data-today-indicators]', height: 900 },
      },
    ],
  },
  {
    // Shown beside the privacy words at a phone's width on every screen, the
    // only width that column can draw it sharp at.
    name: 'studio-autorizo',
    path: PERSON,
    fixture: coach,
    ready: 'Lo que te autorizó',
    sizes: [
      {
        suffix: 'mobile-v1',
        ...PHONE,
        framing: { kind: 'frame', part: '[data-client-card-sections]', height: 640 },
      },
    ],
  },
]

/** The air kept on every side of a framed part: the same all round, and less
    than the gap between the workspace's cards, so no neighbour's edge shows. */
const FRAME_MARGIN = 16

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

for (const shot of SHOTS) {
  for (const size of shot.sizes) {
    test(`${shot.name} (${size.suffix})`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height })
      await installStudioApiMock(page, shot.fixture())
      await page.goto(shot.path)
      await expect(page.getByText(shot.ready, { exact: true }).first()).toBeVisible({
        timeout: 30_000,
      })
      await page.waitForLoadState('networkidle')
      await useSampleNames(page)

      const path = `${OUT}/${shot.name}-${size.suffix}.jpg`
      if (size.framing.kind === 'screen') {
        await page.screenshot({ path, type: 'jpeg', quality: 90 })
        return
      }
      const part = await page.locator(size.framing.part).first().boundingBox()
      if (!part) throw new Error(`${size.framing.part} is not on the screen`)
      const height = size.framing.height ?? part.height + 2 * FRAME_MARGIN
      // A part near the end of its page is framed from higher up rather than
      // cut short, so every frame of a row keeps the one height.
      const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight)
      const top = Math.max(0, Math.min(part.y - FRAME_MARGIN, pageHeight - height))
      await page.screenshot({
        path,
        type: 'jpeg',
        quality: 90,
        fullPage: true,
        clip: {
          x: part.x - FRAME_MARGIN,
          y: top,
          width: part.width + 2 * FRAME_MARGIN,
          height,
        },
      })
    })
  }
}
