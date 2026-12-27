/**
 * Every screen of the fourteen implemented Studio user stories, shared by the
 * suites that sweep all of them: the accessibility audit, the mobile layout
 * check and the Design System contract.
 *
 * A screen is what a person can be looking at, not a route. Most of these live
 * as states of a machine inside one route — `/` alone renders nine of them — so
 * counting `page.tsx` files undercounts the surface an audit has to cover.
 *
 * Kept in one place so a new screen is declared once and every sweep picks it
 * up, rather than three lists drifting apart.
 */
import { typed } from './day-field'
import { expect, type Page } from '@playwright/test'

import {
  TEST_ANALYTICS_ID,
  activeCoach,
  activeMembership,
  adaptedTemplate,
  activeTeamMember,
  coachedTeam,
  createStudioApiFixture,
  emptyExecutionDetail,
  enduranceExecutionDetail,
  draftedProgram,
  programVersionOne,
  STRENGTH_GLOBAL_MOVEMENT_ID,
  STRENGTH_OWN_MOVEMENT_ID,
  MONTHLY_PLAN_ID,
  activeSubscription,
  organizationWithLongSite,
  organizationWithoutSites,
  error,
  assignmentPrescription,
  installStudioApiMock,
  proposedCorrections,
  problem,
  publishedTemplate,
  unpublishedTemplate,
  professionalCredential,
  professionalPracticeOrganization,
  endedRelationshipState,
  professionalProfile,
  holderMembership,
  relationshipState,
  clientCard,
  clientExecutions,
  clientCardWithoutSections,
  emptyClientProgress,
  emptyTrainingProfile,
  narrowTrainingProfile,
  coveredClientCard,
  formerClientCard,
  secondActiveMembership,
  studioToday,
  studioTodayCoach,
  studioTodayEmpty,
  terminatedMembership,
  terminatedTeamMember,
  closedHistoricalCase,
  endedRelationshipHistory,
  expiredHistoricalCase,
  openHistoricalCase,
  narrowHealthContext,
  NUTRITION_TODAY,
  narrowNutritionMeals,
  goalSharingClientCard,
  nutritionProfessionalMe,
  ASSISTANT_OBSERVATION_ID,
  ASSISTANT_PRESCRIPTION_ID,
  todayAssistant,
  watchedClientAssistant,
  type StudioApiFixture,
} from './studio-api-mock'

export interface Viewport {
  name: string
  width: number
  height: number
}

export const DESKTOP: Viewport = { name: 'desktop', width: 1440, height: 900 }
export const MOBILE: Viewport = { name: 'mobile', width: 390, height: 844 }

export interface Screen {
  stories: string
  path: string
  fixture: () => StudioApiFixture
  /** Runs before the mock is installed — seeding storage a screen reads on load. */
  setup?: (page: Page) => Promise<void>
  /**
   * Proves the screen is on the page. Defaults to a level-1 heading, which is
   * wrong for a spinner stage, so those declare their own.
   */
  settled?: (page: Page) => Promise<void>
  /** Interaction needed to reach the screen once the route has loaded. */
  reveal?: (page: Page) => Promise<void>
  /** Pins a screen that only exists at one width, such as the mobile card list. */
  viewport?: Viewport
  /**
   * The mock seeds a denied analytics decision by default, so every screen
   * renders the collapsed privacy control. `undecided` leaves the consent panel
   * open instead — the state a person meets on their very first visit.
   */
  consent?: 'denied' | 'undecided'
  /**
   * False for stages that legitimately carry no heading — a spinner announces
   * itself through a live region instead, and demanding an h1 there would be
   * asserting a hierarchy the screen has no content to build.
   */
  hasHeading?: boolean
}

async function settledByHeading(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

/**
 * The organization's sites, in whichever presentation the room allows: a table
 * where it fits, a list of stacked rows where it does not. Every screen here is
 * swept at the mobile viewport as well as its own, so a locator naming one of
 * the two finds nothing on half the runs — which is how the register landing on
 * `getByRole('table')` broke the phone sweep of a screen it was not about.
 */
function sitesRegister(page: Page) {
  const name = 'Sedes de la organización'
  return page.getByRole('table', { name }).or(page.getByRole('list', { name }))
}

/**
 * A screen that opens with a dialog over it. The page's `h1` is behind a modal
 * then, out of the accessibility tree, so the dialog is what says it arrived.
 */
function settledByDialog(name: string): (page: Page) => Promise<void> {
  return async (page) => {
    await expect(page.getByRole('dialog', { name })).toBeVisible()
  }
}

/** Opens what the first subscription in a state takes, in its row or in its card. */
async function openSubscriptionMenu(page: Page, state: 'Al día' | 'En pausa'): Promise<void> {
  await page
    .locator(':is([data-billing-row], [data-billing-card])')
    .filter({ hasText: state })
    .first()
    .locator('[data-billing-menu]')
    .click()
}

// Scoped to the dialog: the list behind it has a discipline filter of its own.
function newMovementForm(page: Page) {
  return page.getByRole('dialog', { name: 'Nuevo movimiento' })
}

/**
 * The panel renders whatever it was given, so an h1 is no evidence that the one
 * read it exists for arrived — the `h1` is the organization's name, in the
 * shell, and it is there before anything is asked. The invitations register was
 * swept against its own failure state for exactly this reason: it had a
 * heading.
 *
 * Six notices and not seven: the team is a state, drawn on the dashboard and
 * never as a notice. The charts live there too, so the home has none.
 */
async function settledByToday(page: Page): Promise<void> {
  await settledByHeading(page)
  await expect(page.getByRole('heading', { name: /personas sin profesional/i })).toBeVisible()
  await expect(page.locator('[data-today-notice]')).toHaveCount(6)
  await expect(page.locator('[data-today-metrics]')).toBeVisible()
}

/*
 * The dashboard's indicators arrive in a download of their own, and a plot
 * draws only once it knows its width. A sweep before either audits a placeholder.
 */
async function settledByDashboard(page: Page, panels: number): Promise<void> {
  await settledByHeading(page)
  await expect(page.locator('[data-today-panel="dashboard"]')).toBeVisible()
  await settledByIndicators(page, panels)
}

async function settledByIndicators(page: Page, panels: number): Promise<void> {
  await expect(page.locator('[data-today-indicator]')).toHaveCount(panels)
  for (const plot of await page.locator('[data-slot="chart-plot"]').all()) {
    await expect(plot.locator('svg').first()).toBeVisible()
  }
}

/** The theme a screen is swept in. Left out, it is what a new account gets: dark. */
export type ScreenTheme = 'dark' | 'light'

const THEME_STORAGE_KEY = 'allfit-studio-theme:v1'

/**
 * Arranges a screen and waits until it is really on the page.
 *
 * A theme is said twice, as it is for a person who chose it: by her account,
 * and by the browser that remembers the account's last answer. Only the
 * workspace menu asks the account, so a screen without it shows what the
 * browser kept.
 */
export async function openScreen(
  page: Page,
  screen: Screen,
  viewport: Viewport,
  theme?: ScreenTheme,
): Promise<void> {
  await page.setViewportSize(screen.viewport ?? { width: viewport.width, height: viewport.height })
  await screen.setup?.(page)
  const fixture = screen.fixture()
  if (theme) {
    fixture.preferences = { theme }
    await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), {
      key: THEME_STORAGE_KEY,
      value: theme,
    })
  }
  await installStudioApiMock(page, fixture, screen.consent ? { consent: screen.consent } : {})
  await page.goto(screen.path)
  await (screen.settled ?? settledByHeading)(page)
  await screen.reveal?.(page)
  await settleAnimations(page)
}

/**
 * Audit the frame a person reads, not one on the way to it. A dialog is
 * "visible" to Playwright the instant it has a box, while its entrance is still
 * at `opacity: 0`, and axe composites the text against whatever shows through:
 * the revocation dialog reported 4.30:1 mid-fade and passes once it lands.
 *
 * Endless animations — the spinner, the skeleton shimmer — are skipped, because
 * a loading screen would otherwise never settle.
 */
async function settleAnimations(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
      .every((animation) => animation.playState !== 'running'),
  )
}

const workspace = `/organizations/${activeMembership.organization_id}`
const relationshipId = relationshipState.relationship_id
const clientCardPath = `${workspace}/clients/people/${clientCard.person_id}`
const assistantPath = `${clientCardPath}/assistant`

const withAssistant = () =>
  createStudioApiFixture({
    memberships: [holderMembership],
    clientAssistant: watchedClientAssistant(),
  })

const withTodayAssistant = () =>
  createStudioApiFixture({
    memberships: [activeMembership],
    today: {
      ...structuredClone(studioToday),
      notices: { ...structuredClone(studioToday.notices), assistant: todayAssistant },
    },
  })

const withAssistantLevels = () =>
  createStudioApiFixture({
    memberships: [activeMembership, secondActiveMembership],
    me: { profile: null, memberships: [activeMembership, secondActiveMembership] },
    assistantLevels: {
      [secondActiveMembership.organization_id]: { level: 'proposes', maximum_level: 'flags' },
    },
  })

function assistantProposal(page: Page, id: string) {
  return page.locator(`[data-client-assistant-proposal="${id}"]`)
}

async function settledByAssistant(page: Page): Promise<void> {
  await settledByHeading(page)
  await expect(page.locator('[data-client-assistant-proposal]')).toHaveCount(2)
}

async function settledByTodayAssistant(page: Page): Promise<void> {
  await expect(page.locator('[data-today-notice-slot="assistant"]')).toBeVisible()
}

/** Both gyms have answered: a row is drawn before its level is read. */
async function settledByAssistantLevels(page: Page): Promise<void> {
  await settledByHeading(page)
  await expect(page.locator('[data-account-assistant] [data-slot="toggle-group"]')).toHaveCount(2)
}

const trainingProfilePath = `${clientCardPath}/profile`
const executionsPath = `${clientCardPath}/executions`
const progressPath = `${clientCardPath}/progress`
const programsPath = `${clientCardPath}/programs`
const prescriptionPath = `${programsPath}/${assignmentPrescription.assignment_id}/prescription`
const executionDetailPath = `${executionsPath}/${clientExecutions[0]?.id ?? ''}`

/**
 * Una propuesta de este profesional esperando respuesta sobre la primera serie.
 *
 * The screen only treats a proposal as waiting until it expires, against the
 * browser's clock, so a fixed expiry turned this screen into a different one on
 * the day it passed. It is placed relative to the run, halfway through its term.
 */
function waitingProposal() {
  const day = 86_400_000
  const now = Date.now()
  return {
    id: '01991600-7000-7000-8000-00000000e801',
    client: { person_id: clientCard.person_id, name: 'Camila Cliente' },
    target: { execution_id: clientExecutions[0]?.id ?? '', set_order: 1 },
    field: 'achieved_reps',
    proposed: { value: 9, unit: null },
    reason: 'Conté nueve repeticiones, no ocho.',
    status: 'pending',
    cancel_reason: null,
    created_at: new Date(now - 15 * day).toISOString(),
    expires_at: new Date(now + 15 * day).toISOString(),
    settled_at: null,
  }
}

/** Una corriendo y dos terminadas: el vínculo que ya acumuló historia. */
function coversWithHistory() {
  const cover = (id: string, name: string, status: string, from: string, to: string) => ({
    assignment_id: id,
    membership_id: '01991600-7000-7000-8000-000000000003',
    professional_person_id: '01991600-7000-7000-8000-000000000203',
    display_name: name,
    status,
    valid_from: from,
    ends_on: to,
    accepted_by_person_at: from,
  })
  return {
    ...relationshipState,
    substitutions: [
      cover(
        '01991600-7000-7000-8000-000000000420',
        'Daniela Hoyos',
        'ended',
        '2026-03-01T00:00:00.000Z',
        '2026-03-12',
      ),
      cover(
        '01991600-7000-7000-8000-000000000421',
        'Sara Posada',
        'active',
        '2026-01-10T00:00:00.000Z',
        '2026-12-20',
      ),
      cover(
        '01991600-7000-7000-8000-000000000422',
        'Elena Soto',
        'ended',
        '2026-08-05T00:00:00.000Z',
        '2026-08-19',
      ),
    ],
  }
}

/** The fixture's cover is `proposed`; this one is actually running. */
function runningCover() {
  return {
    ...relationshipState,
    substitutions: [
      {
        assignment_id: '01991600-7000-7000-8000-000000000402',
        membership_id: '01991600-7000-7000-8000-000000000003',
        professional_person_id: '01991600-7000-7000-8000-000000000203',
        display_name: 'Daniela Hoyos',
        status: 'active',
        valid_from: '2026-10-10T00:00:00.000Z',
        ends_on: '2026-10-24',
        accepted_by_person_at: '2026-10-09T18:00:00.000Z',
      },
    ],
  }
}

const memberOfTwo = () =>
  createStudioApiFixture({
    memberships: [activeMembership, secondActiveMembership, terminatedMembership],
  })

/*
 * The default team is one owner, who holds no assignable role and so has
 * nothing to give back. Revoking needs somebody who actually holds one, and
 * two of them: with coach and admin together the dialog can show both sides of
 * criteria 2 and 3 from the same row.
 */
const teamWithARevocableRole = () =>
  createStudioApiFixture({
    memberships: [activeMembership],
    organizationMemberships: [
      activeTeamMember,
      { ...activeCoach, roles: ['coach', 'admin'] },
      terminatedTeamMember,
    ],
  })

const withProfile = () =>
  createStudioApiFixture({
    me: {
      profile: { ...professionalProfile, credentials: [professionalCredential] },
      memberships: [activeMembership, terminatedMembership],
    },
    memberships: [activeMembership],
  })

/**
 * The same account with a membership it may actually leave. `withProfile` holds
 * only the owner's, and an owner cannot resign — that card shows the transfer
 * note instead of the action, so the resignable state needs a second one.
 */
const withAResignableMembership = () =>
  createStudioApiFixture({
    me: {
      profile: { ...professionalProfile, credentials: [professionalCredential] },
      memberships: [activeMembership, secondActiveMembership, terminatedMembership],
    },
    memberships: [activeMembership],
  })

const withoutProfile = () =>
  createStudioApiFixture({
    me: { profile: null, memberships: [activeMembership] },
    memberships: [activeMembership],
  })

const withProfileAndNoCredentials = () =>
  createStudioApiFixture({
    me: {
      profile: { ...professionalProfile, credentials: [] },
      memberships: [activeMembership],
    },
    memberships: [activeMembership],
  })

/** Every space this person had has ended, which is not the same as never having one. */
const withoutActiveSpaces = () =>
  createStudioApiFixture({
    me: {
      profile: { ...professionalProfile, credentials: [professionalCredential] },
      memberships: [terminatedMembership],
    },
    memberships: [activeMembership],
  })

const asCoach = () => createStudioApiFixture({ memberships: [secondActiveMembership] })

// Bruno's relationship ended, with the coach who held him at the cut: HU-061's form.
const withEndedRelationship = () =>
  createStudioApiFixture({
    memberships: [activeMembership],
    relationshipHistory: structuredClone(endedRelationshipHistory),
  })

// The three states a case can be in, the expired one being the deadline at work.
const withEveryCaseState = () =>
  createStudioApiFixture({
    memberships: [activeMembership],
    historicalCases: structuredClone([
      openHistoricalCase,
      expiredHistoricalCase,
      closedHistoricalCase,
    ]),
  })

// Reading through a case: the case in the path, the relationship it names in the query.
const readingPath = (caseId: string) =>
  `${workspace}/historical-access-cases/${caseId}?relationship=${openHistoricalCase.relationship_id}`

/** HU-062 is on the page once every section it draws has answered. */
const settledReading = (sections: number) => async (page: Page) => {
  await settledByHeading(page)
  await expect(page.locator('[data-historical-reading-section]')).toHaveCount(sections)
  await expect(page.locator('[data-historical-reading-placeholder]')).toHaveCount(0)
}

/** HU-063's question, asked of the one open case. */
const openCloseDialog = async (page: Page) => {
  await page
    .locator('[data-historical-case][data-historical-case-state="open"]')
    .getByRole('button', { name: 'Cerrar el caso' })
    .click()
  await expect(page.getByRole('alertdialog')).toContainText('Un caso cerrado no se reabre')
}

/** Answers HU-061's form and sends it, then waits for what the screen says back. */
const fillAndOpenCase = (said: string) => async (page: Page) => {
  await page.getByRole('button', { name: 'Elegir a Bruno Bello' }).click()
  await page.getByRole('radio', { name: 'A ti' }).check()
  await page.getByRole('radio', { name: 'Disputa del servicio' }).check()
  await page.getByLabel('Referencia del caso').fill('RAD-2026-114')
  await page.getByLabel('Justificación').fill('Reclamo formal por el cobro de octubre.')
  await page.getByLabel('Duración').click()
  await page.getByRole('option', { name: '4 horas', exact: true }).click()
  await page.getByRole('button', { name: 'Abrir el caso' }).click()
  await expect(page.locator(said)).toBeVisible()
}

// One subscription paying, one paused and one ended: every state HU-078 names.
const withEverySubscriptionState = () =>
  createStudioApiFixture({
    memberships: [activeMembership],
    organizationSubscriptions: [
      activeSubscription,
      {
        ...activeSubscription,
        subscription_id: '01991600-7000-7000-8000-000000000602',
        person_name: 'Bruno Bedoya',
        status: 'suspended',
        suspended_at: '2026-10-18T09:00:00.000Z',
        current_period_end: '2026-11-01',
      },
      {
        ...activeSubscription,
        subscription_id: '01991600-7000-7000-8000-000000000603',
        person_name: 'Carla Castro',
        status: 'ended',
        ended_at: '2026-10-19T09:00:00.000Z',
      },
    ],
  })

/** Holds one endpoint open so a pending stage can be audited before it resolves. */
/**
 * The mock answers only POST on the invitations collection, so a GET falls
 * through to a 500 and the section renders its failure state. Auditing the two
 * stories about *reading* invitations against a screen that never showed one is
 * how this looked covered while covering nothing.
 */
const issuedInvitation = (id: string, status: string, expires_at: string) => ({
  id,
  status,
  channel: 'email',
  contact: `${id}@example.test`,
  created_at: '2026-09-01T00:00:00.000Z',
  expires_at,
  intents: [{ id: `${id}-intent`, kind: 'membership', status, proposed_role_code: 'staff' }],
})

const withIssuedInvitations = () =>
  createStudioApiFixture({
    memberships: [activeMembership, secondActiveMembership, terminatedMembership],
    intercept: (request) =>
      request.method === 'GET' && /\/invitations(\?|$)/.test(request.path)
        ? {
            status: 200,
            body: {
              data: [
                issuedInvitation('pendiente', 'pending', '2030-09-20T00:00:00.000Z'),
                issuedInvitation('decidida', 'completed', '2026-09-18T00:00:00.000Z'),
                issuedInvitation('revocada', 'revoked', '2026-09-15T00:00:00.000Z'),
                issuedInvitation('vencida', 'expired', '2026-08-30T00:00:00.000Z'),
              ],
              page: { next_cursor: null },
            },
          }
        : undefined,
  })

/**
 * The verification failure as an overlay rather than a page. The workspace had
 * already loaded, so the alert covers blurred content that must stay out of
 * reach — different markup from `organization · the access check failed`, which
 * replaces the page and was the only one of the two being swept.
 *
 * The first membership check succeeds and every later one fails, which is what
 * a revalidation against an unreachable API looks like.
 */
const withFailingRevalidation = () => {
  let checks = 0
  return createStudioApiFixture({
    memberships: [activeMembership],
    intercept: (request) => {
      if (request.method !== 'GET' || request.path !== '/studio/v1/me/memberships') return undefined
      checks += 1
      return checks > 1 ? { status: 503, body: error('upstream-unavailable') } : undefined
    },
  })
}

const stall = (path: string) => () =>
  createStudioApiFixture({
    intercept: async (request) => {
      if (request.path === path) await new Promise((resolve) => setTimeout(resolve, 15_000))
      return undefined
    },
  })

const failing = (path: string, status: number, code: string) => () =>
  createStudioApiFixture({
    intercept: (request) => (request.path === path ? { status, body: error(code) } : undefined),
  })

/** A read that never answers, for a person who is already a member. */
const stallingFor = (memberships: StudioApiFixture['memberships'], paths: RegExp) => () =>
  createStudioApiFixture({
    memberships,
    intercept: async (request) => {
      if (request.method === 'GET' && paths.test(request.path)) {
        await new Promise((resolve) => setTimeout(resolve, 15_000))
      }
      return undefined
    },
  })

/**
 * The same outage, for a person who is already a member: the failure has to sit
 * behind a session that resolves, or the screen under audit never renders.
 *
 * 503 rather than 500 because `shouldRetryStudioQuery` retries only that one,
 * which is what a person meets during a real outage. An always-failing path
 * covers both attempts.
 */
const failingFor = (memberships: StudioApiFixture['memberships'], paths: RegExp) => () =>
  createStudioApiFixture({
    memberships,
    intercept: (request) =>
      request.method === 'GET' && paths.test(request.path)
        ? { status: 503, body: error('upstream-unavailable') }
        : undefined,
  })

const SESSION_STORAGE_KEY = 'allfit-studio-session:v1'

/**
 * Seeds the locally ended session the guard finds on load. Which screen it then
 * shows depends on what the API answers when it verifies: a session still alive
 * locks the recovery closed, an unreachable one leaves the retry open.
 */
const endedSession = (reason: 'manual' | 'inactivity') => async (page: Page) => {
  await page.addInitScript(
    ([key, record]) => {
      localStorage.setItem(key, record)
    },
    [
      SESSION_STORAGE_KEY,
      JSON.stringify({ version: 1, status: 'ended', endedAt: Date.now(), reason }),
    ] as const,
  )
}

/** Holds the guard's recovery verification open so a session screen stays put. */
const withStalledVerification = () =>
  createStudioApiFixture({
    memberships: [activeMembership],
    intercept: async (request) => {
      if (request.path === '/studio/v1/session') {
        await new Promise((resolve) => setTimeout(resolve, 15_000))
      }
      return undefined
    },
  })

/**
 * `/invitations` reads its token from the URL fragment, which a beforeInteractive
 * script moves into sessionStorage and wipes before anything renders. Navigating
 * with the fragment is therefore the real way in — no storage seeding required.
 */
const INVITATION_TOKEN = 'A'.repeat(43)
const INVITATION_ID = '01991600-7000-7000-8000-000000000201'
const INTENT_ID = '01991600-7000-7000-8000-000000000202'
const invitationWithToken = `/invitations#token=${INVITATION_TOKEN}`

const invitationPresentation = {
  id: INVITATION_ID,
  status: 'pending',
  organization: {
    id: activeMembership.organization_id,
    display_name: activeMembership.display_name,
    responsible_party: { kind: 'natural_person', name: 'Ada Owner' },
  },
  expires_at: '2030-08-18T12:00:00.000Z',
  intents: [{ id: INTENT_ID, kind: 'membership', status: 'pending', proposed_role_code: 'staff' }],
}

interface InvitationOptions {
  stallResolve?: boolean
  registrationIncomplete?: boolean
  resolve?: { status: number; body: unknown }
  decision?: { status: number; body: unknown }
  decisionOutcome?: 'accepted' | 'rejected'
  /** No space yet, so accepting is a setup step and the screen shows the bar. */
  newPerson?: boolean
  /** No session: the invitation still resolves, but deciding needs a sign-in. */
  signedOut?: boolean
  /**
   * An organization Allfit hands over (AFO-214) rather than a team invitation.
   * The same route and the same token: the page asks for a team invitation
   * first, so this makes that one answer 404 and the ownership one resolve.
   */
  ownership?: boolean
}

const ownershipPresentation = {
  id: INVITATION_ID,
  organization: {
    id: activeMembership.organization_id,
    display_name: activeMembership.display_name,
    type_name: 'Gimnasio',
    party_kind: 'legal_entity',
    legal_name: 'Norte Fitness SAS',
    site_name: 'Sede Principal',
  },
  expires_at: '2030-09-20T12:00:00.000Z',
  intent: { id: INTENT_ID, status: 'pending' },
}

function invitationFixture(options: InvitationOptions = {}): StudioApiFixture {
  const session = {
    authenticated: true,
    registration_status: options.registrationIncomplete ? 'registration_incomplete' : 'complete',
    identity: { given_name: 'Ada', family_name: 'Lovelace' },
    analytics: { distinct_id: TEST_ANALYTICS_ID },
  }

  return createStudioApiFixture({
    session,
    signedOut: Boolean(options.signedOut),
    memberships: options.newPerson ? [] : [activeMembership],
    intercept: async (request) => {
      if (request.path === '/studio/v1/invitations/resolve') {
        if (options.stallResolve) await new Promise((resolve) => setTimeout(resolve, 15_000))
        // A team token is tried first, so an ownership one has to be refused
        // here before the page will ask about it.
        if (options.ownership) return { status: 404, body: error('not-found') }
        return options.resolve ?? { status: 200, body: invitationPresentation }
      }
      if (request.path === '/studio/v1/ownership-invitations/resolve') {
        return { status: 200, body: ownershipPresentation }
      }
      if (request.path === '/studio/v1/ownership-invitations/decisions') {
        const decision = options.decisionOutcome ?? 'accepted'
        return {
          status: 200,
          body: {
            invitation_id: INVITATION_ID,
            invitation_status: 'completed',
            organization_id: activeMembership.organization_id,
            intent: { id: INTENT_ID, status: decision },
            replayed: false,
          },
        }
      }
      if (request.path === '/studio/v1/invitations/decisions') {
        if (options.decision) return options.decision
        const decision = options.decisionOutcome ?? 'accepted'
        return {
          status: 200,
          body: {
            invitation_id: INVITATION_ID,
            invitation_status: 'completed',
            organization_id: activeMembership.organization_id,
            intent: {
              id: INTENT_ID,
              kind: 'membership',
              status: decision,
              proposed_role_code: 'staff',
              membership_id: decision === 'accepted' ? activeMembership.membership_id : null,
            },
            replayed: false,
          },
        }
      }
      return undefined
    },
  })
}

export const SCREENS: Screen[] = [
  // --- `/app` · StudioEntry renders nine screens through one state machine ----
  {
    stories: 'entry · resolving the account',
    path: '/app',
    fixture: stall('/studio/v1/entry-context'),
    hasHeading: false,
    settled: async (page) => {
      await expect(page.getByText('Preparando tu espacio…')).toBeVisible()
    },
  },
  {
    stories: 'HU-001 · access landing',
    path: '/es',
    fixture: () => createStudioApiFixture({ signedOut: true }),
  },
  {
    // Every other screen renders the collapsed privacy control because the mock
    // seeds a denied decision. The open panel is what a first-time visitor
    // actually meets, and until now nothing had measured it. On the landing it
    // asks after the first scroll.
    stories: 'privacy · the consent panel on a first visit',
    path: '/es',
    fixture: () => createStudioApiFixture({ signedOut: true }),
    consent: 'undecided',
    settled: async (page) => {
      await page.mouse.wheel(0, 120)
      await expect(page.getByText('Analítica opcional')).toBeVisible()
    },
  },
  // The landing again in English: other words, other line lengths, and a
  // consent panel that has to clear them just the same.
  {
    stories: 'HU-001 · access landing in English',
    path: '/en',
    fixture: () => createStudioApiFixture({ signedOut: true }),
  },
  {
    stories: 'privacy · the consent panel on a first visit in English',
    path: '/en',
    fixture: () => createStudioApiFixture({ signedOut: true }),
    consent: 'undecided',
    settled: async (page) => {
      await page.mouse.wheel(0, 120)
      await expect(page.getByText('Optional analytics')).toBeVisible()
    },
  },
  // The way in for a browser without a session, in both of the landing's languages.
  {
    stories: 'entry · sign-in screen',
    path: '/es/sign-in',
    fixture: () => createStudioApiFixture({ signedOut: true }),
  },
  {
    stories: 'entry · sign-in screen in English',
    path: '/en/sign-in',
    fixture: () => createStudioApiFixture({ signedOut: true }),
  },
  {
    stories: 'entry · personal activation',
    path: '/app',
    fixture: () =>
      createStudioApiFixture({
        session: {
          authenticated: true,
          registration_status: 'registration_incomplete',
          identity: { given_name: 'Ada', family_name: 'Lovelace' },
          analytics: { distinct_id: TEST_ANALYTICS_ID },
        },
      }),
  },
  {
    // The link outlives its window. The form stays on screen with its submit
    // disabled, so the person can read why nothing they type will be accepted.
    stories: 'entry · the activation window closed',
    path: '/app',
    fixture: () =>
      createStudioApiFixture({
        session: {
          authenticated: true,
          registration_status: 'registration_incomplete',
          identity: { given_name: 'Ada', family_name: 'Lovelace' },
          analytics: { distinct_id: TEST_ANALYTICS_ID },
        },
        intercept: (request) =>
          request.method === 'POST' && request.path === '/studio/v1/onboarding-attempts'
            ? {
                status: 201,
                body: {
                  id: '01991600-4000-7000-8000-000000000001',
                  status: 'open',
                  eligibility_status: 'unknown',
                  expires_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
                  terms_version: 'platform_terms_v1',
                  privacy_notice_version: 'privacy_notice_v1',
                },
              }
            : undefined,
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('La activación venció')).toBeVisible()
    },
  },
  {
    // The waiting panel checks on demand rather than polling, so its failure is
    // the only one in the product a person provokes by pressing a button.
    stories: 'entry · the membership check did not finish',
    path: '/app',
    fixture: () =>
      createStudioApiFixture({
        intercept: (request) =>
          request.method === 'GET' && request.path === '/studio/v1/me/memberships'
            ? { status: 503, body: error('upstream-unavailable') }
            : undefined,
      }),
    reveal: async (page) => {
      await page.getByRole('button', { name: /Esperar una invitación/ }).click()
      await page.getByRole('button', { name: 'Comprobar de nuevo' }).click()
      await expect(page.getByText('La comprobación no terminó')).toBeVisible()
    },
  },
  {
    stories: 'HU-007 · how do you work today',
    path: '/app',
    fixture: createStudioApiFixture,
  },
  {
    stories: 'HU-007 · name your independent space',
    path: '/app',
    fixture: createStudioApiFixture,
    reveal: async (page) => {
      await page.getByRole('button', { name: /Trabajo por mi cuenta/ }).click()
      await expect(page.getByLabel('Nombre visible')).toBeVisible()
    },
  },
  {
    // The team choice leads somewhere else entirely: a type selector, a radio
    // group and a conditional field the independent form never renders.
    stories: 'HU-007 · name your team space',
    path: '/app',
    fixture: createStudioApiFixture,
    reveal: async (page) => {
      await page.getByRole('button', { name: /Tengo un equipo o centro/ }).click()
      await expect(page.getByLabel('Nombre visible')).toBeVisible()
    },
  },
  {
    // Choosing an entity reveals a required field the natural-person path never
    // shows, so this is a screen of its own rather than the same one toggled.
    stories: 'HU-007 · name your team space for an entity',
    path: '/app',
    fixture: createStudioApiFixture,
    reveal: async (page) => {
      await page.getByRole('button', { name: /Tengo un equipo o centro/ }).click()
      await page.getByRole('radio', { name: 'Entidad' }).click()
      await expect(page.getByLabel('Nombre legal de la entidad')).toBeVisible()
    },
  },
  {
    stories: 'HU-007 · the space is ready',
    path: '/app',
    fixture: createStudioApiFixture,
    reveal: async (page) => {
      await page.getByRole('button', { name: /Trabajo por mi cuenta/ }).click()
      await page.getByLabel('Nombre visible').fill('Estudio de Ada')
      await page.getByRole('button', { name: 'Crear mi espacio' }).click()
      await expect(
        page.getByRole('heading', { level: 1, name: /Tu espacio está listo/ }),
      ).toBeVisible()
    },
  },
  {
    stories: 'entry · waiting for an invitation',
    path: '/app',
    fixture: createStudioApiFixture,
    reveal: async (page) => {
      await page.getByRole('button', { name: /Esperar una invitación/ }).click()
    },
  },
  {
    stories: 'HU-004 · choose where to work today',
    path: '/app',
    fixture: () =>
      createStudioApiFixture({ memberships: [activeMembership, secondActiveMembership] }),
  },
  {
    stories: 'entry · the identity service is unreachable',
    path: '/app',
    fixture: failing('/studio/v1/entry-context', 503, 'upstream-unavailable'),
  },

  // --- `/invitations` · TeamInvitationDecision renders seven screens ----------
  {
    stories: 'invitation · consulting the invitation',
    path: invitationWithToken,
    fixture: () => invitationFixture({ stallResolve: true }),
    hasHeading: false,
    settled: async (page) => {
      await expect(page.getByText('Consultando la invitación…')).toBeVisible()
    },
  },
  {
    stories: 'HU-085 / HU-086 · decide on a team invitation',
    path: invitationWithToken,
    fixture: () => invitationFixture(),
  },
  {
    // What an invitee with no session sees — the "Entrar para decidir" view.
    // Every other invitation screen here was swept signed in, so the first thing
    // a person without an account meets had never been through any of the sweeps.
    stories: 'HU-085 / HU-086 · decide on a team invitation before signing in',
    path: invitationWithToken,
    fixture: () => invitationFixture({ signedOut: true }),
    // An h1 proves nothing here: the organization name is the heading whether or
    // not a session exists. Only the signed-out view offers this action.
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('link', { name: 'Entrar para decidir' })).toBeVisible()
    },
  },
  {
    // The same screen for someone with no space yet: accepting is their second
    // setup step, so it carries the progress bar the member's version does not.
    stories: 'HU-085 / HU-086 · decide on a team invitation as a new person',
    path: invitationWithToken,
    fixture: () => invitationFixture({ newPerson: true }),
  },
  {
    stories: 'invitation · activate the identity first',
    path: invitationWithToken,
    fixture: () => invitationFixture({ registrationIncomplete: true }),
  },
  {
    stories: 'HU-085 · the invitation is no longer available',
    path: '/invitations',
    fixture: () => invitationFixture(),
  },
  {
    stories: 'HU-086 · the invitation was sent to another account',
    path: invitationWithToken,
    fixture: () => invitationFixture({ decision: { status: 403, body: error('forbidden') } }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Rechazar' }).click()
      await expect(
        page.getByRole('heading', { level: 1, name: /enviada a otra cuenta/ }),
      ).toBeVisible()
    },
  },
  {
    // A 403 and a 404 each mean something the person can act on, so they get
    // their own screens. Everything else lands here, with the decision unmade.
    stories: 'HU-085 · the decision could not be saved',
    path: invitationWithToken,
    fixture: () => invitationFixture({ decision: { status: 503, body: error('unavailable') } }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Aceptar invitación' }).click()
      await expect(page.getByText('No pudimos guardar tu decisión')).toBeVisible()
    },
  },
  {
    stories: 'HU-086 · the invitation was rejected',
    path: invitationWithToken,
    fixture: () => invitationFixture({ decisionOutcome: 'rejected' }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Rechazar' }).click()
      await expect(page.getByRole('heading', { level: 1, name: /Rechazaste/ })).toBeVisible()
    },
  },
  {
    stories: 'invitation · the invitation could not be opened',
    path: invitationWithToken,
    fixture: () => invitationFixture({ resolve: { status: 503, body: error('unavailable') } }),
  },
  {
    // The same stage carries a different message after too many attempts, and
    // only that one tells the person to wait rather than retry.
    stories: 'invitation · too many attempts to open the invitation',
    path: invitationWithToken,
    fixture: () => invitationFixture({ resolve: { status: 429, body: error('rate-limited') } }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText(/Se hicieron demasiados intentos/)).toBeVisible()
    },
  },

  // --- the same route, for an organization Allfit hands over (AFO-214) --------
  // These arrived from `main` after the inventory was closed, so nothing had
  // swept them. Reviewing them found the faults the team panel had already had:
  // a title that ran five lines, and a summary list with no styling at all.
  {
    stories: 'AFO-214 · receive an organization Allfit hands over',
    path: invitationWithToken,
    fixture: () => invitationFixture({ ownership: true }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('button', { name: /Aceptar y recibir/ })).toBeVisible()
    },
  },
  {
    stories: 'AFO-214 · receive an organization before signing in',
    path: invitationWithToken,
    fixture: () => invitationFixture({ ownership: true, signedOut: true }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('link', { name: 'Entrar para decidir' })).toBeVisible()
    },
  },
  {
    // The rejection stage is shared with team invitations but says something
    // else: the organization stays, and stays shut.
    stories: 'AFO-214 · the handover was declined',
    path: invitationWithToken,
    fixture: () => invitationFixture({ ownership: true, decisionOutcome: 'rejected' }),
    reveal: async (page) => {
      await page.getByRole('button', { name: /Aceptar y recibir/ }).waitFor()
      await page.getByRole('button', { name: 'Rechazar' }).click()
      await expect(page.getByText(/sigue sin operar/)).toBeVisible()
    },
  },

  // --- `/organizations/[id]` · HU-081 what needs attention today ---
  {
    stories: 'HU-004 / HU-006 · workspace and memberships',
    path: workspace,
    fixture: memberOfTwo,
    settled: settledByToday,
  },
  {
    /*
     * Every notice a role can carry, at once — which is also the only arrangement
     * that shows the three things the panel gets wrong on its own: two notices
     * that count more than they list, a masked contact long enough to paint out
     * of its cell, and a role code this app has no word for.
     */
    stories: 'HU-081 · everything that needs attention today',
    path: workspace,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: settledByToday,
  },
  {
    // Below 640px the board is one column and the scoreboard counts two to a
    // line. Six notices are what shows whether a row still holds together there:
    // a masked contact beside its badges, a week's marks beside a long name.
    stories: 'HU-081 · everything that needs attention today, on a phone',
    path: workspace,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    settled: settledByToday,
  },
  {
    /*
     * A coach resolves one thing, so one notice arrives and the other six are
     * absent — not empty. This is the fourth criterion, and the only screen here
     * that proves the panel asks no role of its own: nothing but the server's
     * answer decides what it draws.
     */
    stories: 'HU-081 · a coach, for whom six of the seven notices are absent',
    path: `/organizations/${secondActiveMembership.organization_id}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [secondActiveMembership],
        today: {
          ...studioTodayCoach,
          organization_id: secondActiveMembership.organization_id,
        },
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('heading', { name: /por revisar esta semana/ })).toBeVisible()
      await expect(page.locator('[data-today-notice]')).toHaveCount(1)
    },
  },
  {
    // Nothing waiting is said on the scoreboard rather than left blank, and the
    // team is still under it: `team` is a state and never makes the day non-empty,
    // so a panel that counted its own cards to decide this would get it wrong here.
    stories: 'HU-081 · nothing waiting, which is said rather than left blank',
    path: workspace,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        today: { ...studioTodayEmpty, organization_id: activeMembership.organization_id },
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Nada espera por ti ahora')).toBeVisible()
    },
  },
  {
    // A membership that no longer reads this organization at all. The copy
    // offers no way to ask again, because this screen grants nothing.
    stories: 'HU-081 · a membership that may no longer read the organization',
    path: workspace,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership], today: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No puedes ver el estado de esta organización')).toBeVisible()
      /*
       * The seventh criterion as an absence: a refusal must never turn into an
       * action to ask for the permission again. Scope decisions happen inside
       * accepting a new relationship and nowhere else, so there is nothing here
       * to press — and an absence only stays true if something checks it.
       */
      await expect(page.getByRole('button', { name: /solicitar|permiso|pedir/i })).toHaveCount(0)
      await expect(page.getByRole('link', { name: /solicitar|permiso|pedir/i })).toHaveCount(0)
    },
  },
  {
    // The one read this screen makes, failing. One register, not two: the panel
    // is a single answer now, so there is no half-loaded version of it.
    stories: 'HU-081 · the panel could not be read',
    path: workspace,
    fixture: failingFor([activeMembership], /\/organizations\/[^/]+\/today$/),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No pudimos cargar lo que necesita tu atención')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/dashboard` · HU-081 how the organization is doing ---
  {
    stories: 'HU-081 · the dashboard with every indicator and the team',
    path: `${workspace}/dashboard`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => settledByDashboard(page, 3),
  },
  {
    stories: 'HU-081 · the dashboard on a phone',
    path: `${workspace}/dashboard`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    settled: async (page) => settledByDashboard(page, 3),
  },
  {
    // Panels with nothing to plot say so in words, beside the team.
    stories: 'HU-081 · the dashboard of an organization with nobody yet',
    path: `${workspace}/dashboard`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        today: { ...studioTodayEmpty, organization_id: activeMembership.organization_id },
      }),
    settled: async (page) => settledByDashboard(page, 2),
  },
  // --- `/organizations/[id]/clients` · HU-024 ---
  {
    // Both kinds of entry on one screen: two people who accepted and one who
    // has not answered. The unanswered one has no name at all, which is the
    // part worth looking at.
    stories: 'HU-024 · the client directory with people and an unanswered invitation',
    path: `${workspace}/clients`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      // `exact`, or it also matches the "Invitados" filter button.
      await expect(page.getByText('Invitado', { exact: true })).toBeVisible()
    },
  },
  {
    // The filter that only shows what nobody answered. The masked contact here
    // is deliberately long and has nowhere to break, which is the shape that
    // painted over its neighbour the last time.
    stories: 'HU-024 · only the invitations nobody answered',
    path: `${workspace}/clients`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('combobox', { name: 'Filtrar clientes por estado' }).click()
      await page.getByRole('option', { name: 'Invitados', exact: true }).click()
      await expect(page.getByText(/correo-institucional-muy-largo/)).toBeVisible()
    },
  },
  {
    /*
     * HU-082. A search that matched nobody: the box carries a term and the
     * register answers «nobody by that name», which has to read differently
     * from an empty gym — the state right below this one.
     */
    stories: 'HU-082 · a search that found nobody',
    path: `${workspace}/clients`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.locator('#client-directory-search').fill('zzz')
      await expect(page.getByText('No encontramos a nadie con ese nombre')).toBeVisible()
    },
  },
  {
    /*
     * HU-082. Among invitations the route refuses a search, so the box is
     * disabled with its reason beside it rather than removed. Disabled inputs
     * are where contrast fails, which is why this state is swept.
     */
    stories: 'HU-082 · the search turned off among invitations',
    path: `${workspace}/clients`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('combobox', { name: 'Filtrar clientes por estado' }).click()
      await page.getByRole('option', { name: 'Invitados', exact: true }).click()
      await expect(page.locator('#client-directory-search')).toBeDisabled()
    },
  },
  {
    stories: 'HU-024 · a directory with nobody in it yet',
    path: `${workspace}/clients`,
    fixture: () =>
      createStudioApiFixture({ memberships: [activeMembership], organizationClients: [] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Todavía no hay personas vinculadas')).toBeVisible()
    },
  },
  {
    // A coach reads a directory too — their own. The wording has to say so, or
    // a short list reads as clients gone missing.
    stories: 'HU-024 · the directory a coach reads',
    path: `/organizations/${secondActiveMembership.organization_id}/clients`,
    fixture: () => createStudioApiFixture({ memberships: [secondActiveMembership] }),
  },
  {
    stories: 'HU-024 · the directory could not be read',
    path: `${workspace}/clients`,
    fixture: failingFor([activeMembership], /\/organizations\/[^/]+\/clients$/),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No pudimos cargar los clientes')).toBeVisible()
    },
  },
  // --- the guest quota on the two screens that say it · HU-087 ---
  {
    // The gym is full. The figure is counted over the whole gym, so it is set
    // here rather than derived from the three entries the list shows.
    stories: 'HU-087 · a directory whose gym has no places left',
    path: `${workspace}/clients`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        guestQuota: { seats: 3, occupied: 3, places_left: 0, over_quota: false },
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText(/No queda ningún lugar/)).toBeVisible()
    },
  },
  {
    // Criterion 4 on the screen: the refusal is said before anything is typed,
    // and the button cannot be pressed to find it out. Over quota, not merely
    // full, because that is the state Allfit can create by lowering the number,
    // and it must not read as somebody having been removed.
    stories: 'HU-087 · the invitation form of a gym that is over its quota',
    path: `${workspace}/clients/invitations/new`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        guestQuota: { seats: 3, occupied: 4, places_left: 0, over_quota: true },
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No puedes invitar a nadie nuevo ahora')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Enviar invitación' })).toBeDisabled()
    },
  },
  // --- `/organizations/[id]/clients/[relationshipId]` · HU-025 ---
  {
    // The fullest the screen gets: a holder, a substitution nobody has answered
    // yet, and three permissions in three different states. If any of these
    // crowd each other, this is where it shows.
    stories: 'HU-025 · how a relationship stands, with permissions in three states',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Camilo Restrepo')).toBeVisible()
      await expect(page.getByText('Retirado')).toBeVisible()
    },
  },
  {
    // The relationship after it ended: that is the only state where a permission
    // is frozen, which is what "Sin nuevos datos" names. It is also the only
    // place the end date appears.
    stories: 'HU-025 · a relationship that ended, and the permissions it froze',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        relationshipState: endedRelationshipState,
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Sin nuevos datos').first()).toBeVisible()
      await expect(page.getByText('Finalización')).toBeVisible()
    },
  },
  {
    // Nobody in charge and nothing granted. Both are legitimate states, and the
    // screen has to read as a state rather than as a failure.
    stories: 'HU-025 · a relationship with no professional and no permissions',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        relationshipState: {
          ...relationshipState,
          holder: null,
          substitutions: [],
          grants: [],
        },
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Nadie la atiende todavía')).toBeVisible()
      await expect(page.getByText('No concedió ningún permiso')).toBeVisible()
    },
  },
  {
    // HU-027. The form only exists where the command would succeed: a live
    // relationship with nobody in charge, read by somebody who may assign.
    stories: 'HU-027 · choosing the professional for a client nobody attends',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organizationMemberships: coachedTeam(),
        relationshipState: { ...relationshipState, holder: null, substitutions: [] },
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Asignar no concede datos')).toBeVisible()
    },
  },
  {
    // The list open, which is the widest the panel ever gets and the state that
    // paints over whatever sits under it when it does not fit.
    stories: 'HU-027 · the coaches a client can be assigned to',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organizationMemberships: coachedTeam(),
        relationshipState: { ...relationshipState, holder: null, substitutions: [] },
      }),
    reveal: async (page) => {
      await page.getByRole('combobox', { name: 'Profesional responsable' }).click()
      await expect(page.getByRole('option', { name: 'Camilo Restrepo' })).toBeVisible()
    },
  },
  {
    // Somebody else got there first. A conflict, not an outage: the reader can
    // see what happened and what to do, so it is said in the field.
    stories: 'HU-027 · somebody else was assigned while the page was open',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organizationMemberships: coachedTeam(),
        relationshipState: { ...relationshipState, holder: null, substitutions: [] },
        assignmentOutcome: 'taken',
      }),
    reveal: async (page) => {
      await page.getByRole('combobox', { name: 'Profesional responsable' }).click()
      await page.getByRole('option', { name: 'Camilo Restrepo' }).click()
      await page.getByRole('button', { name: 'Asignar' }).click()
      await expect(page.getByText(/Alguien lo asignó mientras tenías/)).toBeVisible()
    },
  },
  {
    // HU-028. The dialog open, which is the state worth looking at: its three
    // sentences are the only warning an administrator gets that the client is
    // about to be emailed.
    stories: 'HU-028 · the warning before a client changes professional',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organizationMemberships: coachedTeam(),
        relationshipState: { ...relationshipState, substitutions: [] },
      }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Cambiar' }).click()
      await expect(page.getByText(/A la persona le llegará un correo/)).toBeVisible()
    },
  },
  {
    // Nobody to move the client to. The gym has one coach, who already has
    // them, so the dialog says that instead of offering an empty list.
    stories: 'HU-028 · there is no other coach to move the client to',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organizationMemberships: [activeTeamMember, activeCoach],
        relationshipState: { ...relationshipState, substitutions: [] },
      }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Cambiar' }).click()
      await expect(page.getByText(/No hay otro entrenador activo/)).toBeVisible()
    },
  },
  {
    // HU-029. The dialog open, which is the state worth looking at: its first
    // sentence is the only thing standing between "Proponer" and an
    // administrator believing the client is already covered.
    stories: 'HU-029 · the question put before a cover is proposed',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organizationMemberships: coachedTeam(),
        relationshipState: { ...relationshipState, substitutions: [] },
      }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Proponer suplencia' }).click()
      await expect(page.getByText(/No pasa nada hasta que la persona acepte/)).toBeVisible()
    },
  },
  {
    // Two date fields side by side and an error under them. A field grid that
    // collapses badly, or a message that crowds the footer, shows here and in
    // no other state.
    stories: 'HU-029 · a cover with no end date, refused before the round trip',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organizationMemberships: coachedTeam(),
        relationshipState: { ...relationshipState, substitutions: [] },
      }),
    reveal: async (page) => {
      // Tomorrow, in the reader's own timezone, so the start is the one thing
      // the dialog has no objection to and the end date is left alone.
      const pad = (value: number) => `${value}`.padStart(2, '0')
      const tomorrow = new Date()
      tomorrow.setDate(tomorrow.getDate() + 1)
      const startsOn = [
        tomorrow.getFullYear(),
        pad(tomorrow.getMonth() + 1),
        pad(tomorrow.getDate()),
      ].join('-')

      await page.getByRole('button', { name: 'Proponer suplencia' }).click()
      await page.getByRole('combobox', { name: 'Quién cubre' }).click()
      await page.getByRole('option', { name: 'Daniela Hoyos' }).click()
      await page.getByLabel('Desde').fill(typed(startsOn))
      await page.getByRole('button', { name: 'Proponer y preguntar' }).click()
      await expect(page.getByText(/corta el acceso cuando termina/)).toBeVisible()
    },
  },
  {
    /*
     * A cover in the list, which until STUDIO-94 nothing could create, so no
     * sweep had ever drawn one. Beside a badge reading "Esperando respuesta"
     * the dates had ten characters of column left and broke mid-date; the
     * layout sweep is where that belongs, not a pair of eyes.
     */
    stories: 'HU-029 · a cover waiting for an answer, in the list',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organizationMemberships: coachedTeam(),
        relationshipState,
      }),
    reveal: async (page) => {
      await expect(page.locator('[data-relationship-substitution-list]')).toContainText(
        'Daniela Hoyos',
      )
    },
  },
  {
    // The holder reading their own client. Since STUDIO-94 the action is
    // offered to them without any capability to assign, and the card has to
    // hold a heading and a button on one line at both widths.
    stories: 'HU-029 · the holder, who may ask for cover on their own client',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        organizationMemberships: coachedTeam(),
        relationshipState: { ...relationshipState, substitutions: [] },
      }),
    reveal: async (page) => {
      await expect(page.getByRole('button', { name: 'Proponer suplencia' })).toBeVisible()
    },
  },
  {
    /*
     * HU-030. A cover that is running, which is the only kind that can be cut
     * short — and the row now carries a third thing beside the name and the
     * badge. Stacked on a phone that is three lines where there were two.
     */
    stories: 'HU-030 · una suplencia corriendo, con la acción de terminarla',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organizationMemberships: coachedTeam(),
        relationshipState: runningCover(),
      }),
    reveal: async (page) => {
      await expect(page.getByRole('button', { name: 'Terminar', exact: true })).toBeVisible()
    },
  },
  {
    /*
     * The question itself. It is the one dialog in this card that takes an
     * access away rather than asking for one, so it is an `AlertDialog` and its
     * confirm button is destructive — worth looking at beside its siblings.
     */
    stories: 'HU-030 · la pregunta antes de cortar un acceso',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organizationMemberships: coachedTeam(),
        relationshipState: runningCover(),
      }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Terminar', exact: true }).click()
      await expect(
        page.getByText(/dejará de ver los datos de esta persona ahora mismo/),
      ).toBeVisible()
    },
  },
  {
    /*
     * HU-031. Un vínculo con historia: una suplencia corriendo y dos
     * terminadas. El servidor las entrega de la más vieja a la más nueva, así
     * que esta pantalla es donde se ve que la accionable encabeza la lista en
     * vez de quedar sepultada — y a la vez, cómo se lee una lista larga en un
     * teléfono.
     */
    stories: 'HU-031 · las suplencias de un cliente con historia',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organizationMemberships: coachedTeam(),
        relationshipState: coversWithHistory(),
      }),
    reveal: async (page) => {
      await expect(
        page.locator('[data-relationship-substitution-list] > li').first(),
      ).toContainText('Cubriendo')
    },
  },
  {
    /*
     * HU-032. La acción más pesada de Studio, en su sitio: al final de la
     * ficha, separada del resto, para que nadie la encuentre de camino a otra
     * cosa.
     */
    stories: 'HU-032 · la ficha con la acción de terminar el vínculo',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organizationMemberships: coachedTeam(),
        relationshipState,
      }),
    reveal: async (page) => {
      await expect(page.getByRole('button', { name: 'Terminar el vínculo' })).toBeVisible()
    },
  },
  {
    /*
     * El diálogo. Dice tres cosas que nadie adivina, en dos frases, y además
     * lleva un campo. En un teléfono es donde se ve si cabe o si el pie se sale
     * de la pantalla.
     */
    stories: 'HU-032 · la pregunta antes de cerrar la atención a alguien',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organizationMemberships: coachedTeam(),
        relationshipState,
      }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Terminar el vínculo' }).click()
      await expect(page.getByText(/Pasa ahora mismo, sin preaviso/)).toBeVisible()
    },
  },
  // --- `/organizations/[id]/clients/people/[personId]` · HU-083 ---
  {
    /*
     * The card as a coach normally meets it: two categories at two different
     * levels and one she took back. Every panel on the screen at once, which is
     * where they crowd each other if they are going to.
     */
    stories: 'HU-083 · a client card, with what she shares and what she took back',
    path: clientCardPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('heading', { name: 'Entrenamiento con nosotros' })).toBeVisible()
      await expect(page.getByText('Lo que retiró')).toBeVisible()
    },
  },
  {
    // Read by somebody covering: the only state that carries an end date, and
    // the one place a calendar day is rendered on this screen.
    stories: 'HU-083 · a card read by somebody covering, with the day the cover ends',
    path: clientCardPath,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], clientCard: coveredClientCard }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Cubres hasta')).toBeVisible()
    },
  },
  {
    // Assigned to her and allowed nothing. A legitimate state, and it has to
    // read as one rather than as a screen that failed to load.
    stories: 'HU-083 · a client who has authorized nothing yet',
    path: clientCardPath,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientCard: clientCardWithoutSections,
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Todavía no te autorizó ninguna categoría')).toBeVisible()
    },
  },
  {
    // Absent, or not the caller's to read — the operation answers the same for
    // both, so the screen says the same for both.
    stories: 'HU-083 · a card the caller does not attend',
    path: clientCardPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership], clientCard: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos esta ficha')).toBeVisible()
    },
  },
  {
    // HU-084, as far as this operation answers it: thirty days of why, with no
    // name and no reason beyond the three the contract lists.
    stories: 'HU-084 · why the caller no longer attends her',
    path: clientCardPath,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], clientCard: formerClientCard }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Ya no la atiendes')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/clients/people/[personId]/profile` · HU-051 ---
  {
    /*
     * The fullest the screen gets: a discipline, a goal, two experience claims
     * in force at once, two emphasis zones as two claims, and one datum whose
     * value the version withheld. Every row this screen can draw, at once.
     */
    stories: 'HU-051 · the training profile, with two claims in force at once',
    path: trainingProfilePath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      /*
       * Scoped to the group: two attributes carry that badge, because two of
       * them hold two readable claims each. An unscoped match is a strict-mode
       * violation rather than a failure of the screen.
       */
      const experience = page
        .locator('[data-client-profile-group]')
        .filter({ hasText: 'Experiencia de entrenamiento' })
      await expect(experience).toContainText('Tiene experiencia')
      await expect(experience).toContainText('2 vigentes')
    },
  },
  {
    // An older version of the same permission: fewer fields of the same person,
    // and an origin that did not travel either.
    stories: 'HU-051 · an older version of the permission, with fewer fields',
    path: trainingProfilePath,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientTrainingProfile: narrowTrainingProfile,
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Sin origen disponible')).toBeVisible()
    },
  },
  {
    // She shares the category and nothing inside it. A state, and it has to read
    // as one rather than as a screen that failed.
    stories: 'HU-051 · the category shared with nothing in it',
    path: trainingProfilePath,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientTrainingProfile: emptyTrainingProfile,
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No hay nada de su entrenamiento')).toBeVisible()
    },
  },
  {
    // Criterion 1: a refusal, not an empty profile, and it names what it takes.
    stories: 'HU-051 · without the training permission in force',
    path: trainingProfilePath,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], clientTrainingProfile: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No te autorizó su entrenamiento')).toBeVisible()
    },
  },
  {
    // Not attended, so not there — the same answer as for somebody absent.
    stories: 'HU-051 · a profile the caller does not attend',
    path: trainingProfilePath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership], clientCard: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos este perfil')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/clients/people/[personId]/executions` · HU-054 ---
  {
    /*
     * A full page of sessions, mixing what she trained with us and what she
     * trained alone, with a pager under it. Every shape a row can take is in the
     * first five: ours with a plan, hers without one, one nobody closed, one
     * with no completeness level, and one trained in another time zone.
     */
    stories: 'HU-054 · a page of her sessions, from two categories at once',
    path: executionsPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-execution]')).toHaveCount(25)
      await expect(page.getByRole('button', { name: 'Ver más' })).toBeVisible()
    },
  },
  {
    // Nothing to show, which is the same answer for a person who trained nothing
    // and for one who shares neither category. It has to read as a state.
    stories: 'HU-054 · no sessions to show, for either of two reasons',
    path: executionsPath,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], clientExecutions: [] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No hay sesiones que podamos mostrarte')).toBeVisible()
    },
  },
  {
    // The list moved under the reader, so the cursor is no longer good. Starting
    // over is the only honest recovery, and the pager is withdrawn meanwhile.
    stories: 'HU-054 · the cursor the server will not read again',
    path: executionsPath,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], executionsCursor: 'stale' }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Ver más' }).click()
      await expect(page.getByText('La lista cambió mientras la leías')).toBeVisible()
    },
  },
  {
    // Not attended, so not there — the same answer as for somebody absent.
    stories: 'HU-054 · sessions of a person the caller does not attend',
    path: executionsPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership], clientCard: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos estas sesiones')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/clients/people/[personId]/progress` · HU-056 ---
  {
    /*
     * The fullest the screen gets: four weeks, one of them with no volume
     * because nothing in it was weighed, one with nothing trained at all, and
     * four movements — one going up, one unchanged, one with nothing to compare
     * against, one going down, and one of them a movement only she can name.
     */
    stories: 'HU-056 · her weeks and her movements, with the figures that are missing',
    path: progressPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-progress-period]')).toHaveCount(4)
      await expect(page.getByText('Sin peso registrado').first()).toBeVisible()
    },
  },
  {
    // The same window grouped by month, which is a different question and a
    // different read.
    stories: 'HU-056 · the same window grouped by month',
    path: progressPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Por mes' }).click()
      await expect(page.getByRole('heading', { name: 'Mes a mes' })).toBeVisible()
    },
  },
  {
    // Nothing trained in the whole window, said once rather than drawn as a
    // dozen rows of zeros.
    stories: 'HU-056 · a window with no training in it',
    path: progressPath,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientProgress: emptyClientProgress,
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No hay nada que medir')).toBeVisible()
    },
  },
  {
    // Criterion 1 at its edge: nothing to compute from, so a refusal rather
    // than a window of zeros.
    stories: 'HU-056 · neither permission, so nothing to compute from',
    path: progressPath,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], clientProgress: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No te autorizó nada con lo que medir')).toBeVisible()
    },
  },
  {
    // Not attended, so not there — the same answer as for somebody absent.
    stories: 'HU-056 · progress of a person the caller does not attend',
    path: progressPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership], clientCard: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos este progreso')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/clients/people/[personId]/programs` · HU-047 ---
  {
    // Three programs, each with its calendar: the longest page the client's
    // screens draw, and the one where a session title somebody typed has to
    // wrap inside its column instead of over the next one.
    stories: 'HU-047 · the programs this relationship gave her',
    path: programsPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('2 de 6 sesiones hechas')).toBeVisible()
      await expect(
        page.getByText('Ya no lo administramos: el plan quedó en sus manos'),
      ).toBeVisible()
    },
  },
  {
    /*
     * The dialog that moves a session, open, with the clock pinned inside the
     * week the movable session lives in. Without pinning, the fixture's weeks
     * are behind today and no day is a control at all — which is correct
     * behaviour and shows nothing.
     */
    stories: 'HU-048 · the dialog that moves a session to another day of its week',
    path: programsPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    setup: async (page) => {
      await page.clock.setFixedTime(new Date('2026-10-13T15:00:00.000Z'))
    },
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('2 de 6 sesiones hechas')).toBeVisible()
    },
    reveal: async (page) => {
      await page
        .locator('[data-client-program]')
        .first()
        .locator('[data-client-session-move]')
        .click()
      await expect(page.locator('[data-client-session-move-week]')).toBeVisible()
    },
  },
  {
    // The refusal that is not an error: somebody moved it meanwhile, and the
    // answer carries the day it is on now. Swept because it is the one alert in
    // Studio that reports a day rather than a failure.
    stories: 'HU-048 · a session that moved while the dialog was open',
    path: programsPath,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        rescheduleOutcome: 'stale-draft',
      }),
    setup: async (page) => {
      await page.clock.setFixedTime(new Date('2026-10-13T15:00:00.000Z'))
    },
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('2 de 6 sesiones hechas')).toBeVisible()
    },
    reveal: async (page) => {
      await page
        .locator('[data-client-program]')
        .first()
        .locator('[data-client-session-move]')
        .click()
      await page.locator('[data-client-session-move-week] button').nth(5).click()
      await page.getByRole('button', { name: 'Mover a ese día' }).click()
      await expect(page.locator('[data-client-session-move-error]')).toBeVisible()
    },
  },
  {
    /*
     * The dialog that stops a program, open. Swept because a dialog is the one
     * surface a sweep misses by default: nothing on the page behind it says it
     * exists, and it carries the two sentences the story turns on.
     */
    stories: 'HU-050 · the dialog that stops a program the organization manages',
    path: programsPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('2 de 6 sesiones hechas')).toBeVisible()
    },
    reveal: async (page) => {
      await page
        .locator('[data-client-program]')
        .first()
        .getByRole('button', { name: 'Cancelar este programa' })
        .click()
      await expect(page.locator('[data-client-program-cancel-dialog]')).toBeVisible()
    },
  },
  {
    // A program after it was stopped: the card stays, its state changed, and the
    // sentence that says how many sessions stopped sits where the button was.
    stories: 'HU-050 · a program after it was stopped',
    path: programsPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('2 de 6 sesiones hechas')).toBeVisible()
    },
    reveal: async (page) => {
      const program = page.locator('[data-client-program]').first()
      await program.getByRole('button', { name: 'Cancelar este programa' }).click()
      await page.getByRole('button', { name: 'Cancelar ahora' }).click()
      await expect(program.locator('[data-client-program-cancel-outcome]')).toHaveText(
        'Cancelado. Se detuvo 1 sesión futura.',
      )
    },
  },
  {
    // The refusal a paused service answers, over the dialog that stays open.
    stories: 'HU-050 · a paused service refuses the cancellation',
    path: programsPath,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        cancelAssignmentOutcome: 'service-paused',
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('2 de 6 sesiones hechas')).toBeVisible()
    },
    reveal: async (page) => {
      await page
        .locator('[data-client-program]')
        .first()
        .getByRole('button', { name: 'Cancelar este programa' })
        .click()
      await page.getByRole('button', { name: 'Cancelar ahora' }).click()
      await expect(page.locator('[data-client-program-cancel-error]')).toBeVisible()
    },
  },
  {
    stories: 'HU-047 · nothing assigned to her yet',
    path: programsPath,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], relationshipAssignments: [] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Todavía no le asignamos ningún programa')).toBeVisible()
    },
  },
  {
    // Her training is not shared, so nothing is answered — which is a refusal
    // and not an empty list.
    stories: 'HU-047 · no training permission, so no programs to answer',
    path: programsPath,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], relationshipAssignments: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No te autorizó su entrenamiento')).toBeVisible()
    },
  },
  {
    // Criterion 3: the link ended, so the detached program stops being visible.
    stories: 'HU-047 · a coach who no longer attends her',
    path: programsPath,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], clientCard: formerClientCard }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('sus programas dejan de verse desde aquí')).toBeVisible()
    },
  },
  {
    // Not attended, so not there — the same answer as for somebody absent.
    stories: 'HU-047 · programs of a person the caller does not attend',
    path: programsPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership], clientCard: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos estos programas')).toBeVisible()
    },
  },
  // --- `.../executions/[executionId]` · HU-055 ---
  {
    // One session in full: two blocks, two families of results, and the notes
    // on it. The richest single screen the client's card leads to.
    stories: 'HU-055 · el resultado de una sesión',
    path: executionDetailPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('8 repeticiones · 80 kg · RPE 8')).toBeVisible()
    },
  },
  {
    // A run: one family, and the four it recorded nothing in drawn nowhere.
    stories: 'HU-055 · una sesión de carrera, con una sola familia',
    path: executionDetailPath,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientExecutionDetail: enduranceExecutionDetail,
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Vuelta 1')).toBeVisible()
    },
  },
  {
    // Criterion 4: nothing saved, and the two readings cannot be told apart.
    stories: 'HU-055 · una sesión sin resultados guardados',
    path: executionDetailPath,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientExecutionDetail: emptyExecutionDetail,
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No hay resultados guardados en esta sesión')).toBeVisible()
    },
  },
  {
    // The one 404 that stands for six reasons and names none.
    stories: 'HU-055 · una sesión que no se puede abrir',
    path: executionDetailPath,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        executionDetailOutcome: 'not-found',
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos esta sesión')).toBeVisible()
    },
  },
  {
    stories: 'HU-055 · no comparte ninguna de las dos categorías',
    path: executionDetailPath,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        executionDetailOutcome: 'scope-required',
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No te autorizó su entrenamiento')).toBeVisible()
    },
  },
  // --- `.../executions/[executionId]` · HU-057 ---
  {
    // Both categories at the writing level, so the picker has two options. The
    // default card holds only one, and one category draws no picker at all.
    stories: 'HU-057 · anotar una observación sobre la sesión',
    path: executionDetailPath,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientCard: {
          ...clientCard,
          sections: clientCard.sections.map((section) => ({
            ...section,
            access_level: 'contribute',
          })),
        },
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('button', { name: 'Dolor o limitación' })).toBeVisible()
    },
  },
  {
    // She withdrew the level while the form was open: a danger alert at the
    // foot of the longest screen in the product, which is where an overlay
    // audit has to be able to reach it.
    stories: 'HU-057 · le rechazan la observación por el permiso',
    path: executionDetailPath,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        observationOutcome: 'scope-required',
      }),
    reveal: async (page) => {
      await page.getByLabel('Tu observación').fill('Bajó la cadera antes de lo que debía.')
      await page.getByRole('button', { name: 'Guardar observación' }).click()
      await expect(page.locator('[data-client-observation-failure]')).toBeVisible()
    },
  },
  {
    // Nothing to write with, and the reason said rather than left out: the
    // level is hers to raise.
    stories: 'HU-057 · no puede anotar en esta sesión',
    path: executionDetailPath,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientCard: {
          ...clientCard,
          sections: clientCard.sections.map((section) => ({ ...section, access_level: 'read' })),
        },
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No puedes anotar en esta sesión')).toBeVisible()
    },
  },
  // --- `.../executions/[executionId]` · HU-058 ---
  {
    // The dialog that corrects his own observation: two fields, and above them
    // what the correction keeps and what it cannot move. A dialog over the
    // longest screen in the product, which is where an overlay has to hold its
    // contrast in both themes.
    stories: 'HU-058 · corregir mi propia observación',
    path: executionDetailPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    reveal: async (page) => {
      await page.locator('[data-client-observation-correct]').click()
      await expect(page.getByLabel('Motivo del cambio')).toBeVisible()
    },
  },
  {
    // The 409 that is not a failure: he corrected it from somewhere else, and
    // the dialog shows what it says now without throwing away what he typed.
    stories: 'HU-058 · la observación ya cambió desde otro lado',
    path: executionDetailPath,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], revisionOutcome: 'stale-draft' }),
    reveal: async (page) => {
      await page.locator('[data-client-observation-correct]').click()
      await page.getByLabel('Tu observación corregida').fill('Le subí la carga de 60 a 62,5 kg.')
      await page.getByLabel('Motivo del cambio').fill('No había anotado la carga exacta.')
      await page.getByRole('button', { name: 'Guardar la corrección' }).click()
      await expect(page.locator('[data-client-observation-correction-moved]')).toBeVisible()
    },
  },
  // --- `.../programs/[assignmentId]/prescription` · HU-049 ---
  {
    // Dos rutinas y las cuatro familias de paso a la vez: lo que la rutina pide
    // y lo ajustado, uno junto al otro. Es la pantalla con más pares de datos
    // por fila del producto, y donde un ancho de móvil aprieta primero.
    stories: 'HU-049 · la prescripción que le dimos',
    path: prescriptionPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('La rutina pide 40 kg')).toBeVisible()
    },
  },
  {
    // El diálogo que ajusta: el selector de objetivo, el valor con su unidad, y
    // arriba la frase de que la rutina del gimnasio no cambia.
    stories: 'HU-049 · ajustar un objetivo para ella',
    path: prescriptionPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    reveal: async (page) => {
      await page.locator('[data-client-prescription-adjust-open]').first().click()
      await expect(page.getByLabel('Series')).toBeVisible()
    },
  },
  {
    // El cuarto criterio llegando del servidor: el gimnasio ya no administra el
    // programa, así que se lee y no se ajusta.
    stories: 'HU-049 · el gimnasio ya no administra este programa',
    path: prescriptionPath,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], prescriptionOutcome: 'conflict' }),
    reveal: async (page) => {
      await page.locator('[data-client-prescription-adjust-open]').first().click()
      await page.getByLabel('Series').fill('5')
      await page.getByRole('button', { name: 'Guardar el ajuste' }).click()
      await expect(page.locator('[data-client-prescription-write-failure]')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/clients?tab=proposals` · HU-060 ---
  {
    // Las cinco respuestas que una propuesta puede tener, a la vez: es la única
    // forma de ver que los cinco estados se distinguen entre sí, y la fila más
    // larga de la pantalla es la que cita el motivo que ella leyó.
    stories: 'HU-060 · ver mis propuestas de corrección',
    path: `${workspace}/clients?tab=proposals`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        proposedCorrections: structuredClone(proposedCorrections),
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Esperando su respuesta')).toBeVisible()
    },
  },
  {
    // Sin ninguna propuesta: dice dónde se proponen, en vez de leerse como un
    // error. Es el estado que un administrador que no atiende a nadie ve siempre.
    stories: 'HU-060 · todavía no has propuesto ninguna',
    path: `${workspace}/clients?tab=proposals`,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], proposedCorrections: [] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Nada que seguir por ahora')).toBeVisible()
    },
  },
  // --- `.../executions/[executionId]` · HU-059 ---
  {
    // The dialog that proposes a correction: three fields, her own value under
    // the one in hand, and above them the sentence that nothing of hers moves.
    stories: 'HU-059 · proponer una corrección sobre una serie',
    path: executionDetailPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    reveal: async (page) => {
      await page.locator('[data-client-correction-propose]').first().click()
      await expect(page.getByLabel('Por qué se lo propones')).toBeVisible()
    },
  },
  {
    // A field that already waits on her: the form is not drawn for it, and the
    // alert carries the deadline and what expiring means.
    stories: 'HU-059 · ese dato ya está esperando su respuesta',
    path: executionDetailPath,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        proposedCorrections: [waitingProposal()],
      }),
    reveal: async (page) => {
      await page.locator('[data-client-correction-propose]').first().click()
      await expect(page.locator('[data-client-correction-waiting]')).toBeVisible()
    },
  },
  {
    // The refusal of his role, which is not the refusal of her permission: a
    // danger alert inside a dialog, where contrast is hardest to hold.
    stories: 'HU-059 · su rol no incluye proponer correcciones',
    path: executionDetailPath,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], proposalOutcome: 'forbidden' }),
    reveal: async (page) => {
      await page.locator('[data-client-correction-propose]').first().click()
      await page.getByLabel('Repeticiones que propones').fill('9')
      await page.getByLabel('Por qué se lo propones').fill('Conté nueve, no ocho.')
      await page.getByRole('button', { name: 'Enviar la propuesta' }).click()
      await expect(page.locator('[data-client-correction-failure]')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/clients/people/[personId]/programs` · HU-046 ---
  {
    // The form that gives her a program, under her list. Two versions to pick
    // from, so the select has something to open.
    stories: 'HU-046 · asignarle un programa',
    path: programsPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('heading', { name: 'Asignarle un programa' })).toBeVisible()
    },
  },
  {
    // What assigning does, before the click. The longest dialog in Studio.
    stories: 'HU-046 · lo que pasa al asignar',
    path: programsPath,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    // Pinned before the start day the form fills, so the day is never in the past.
    setup: async (page) => {
      await page.clock.setFixedTime(new Date('2026-11-20T15:00:00.000Z'))
    },
    reveal: async (page) => {
      await page.getByRole('combobox', { name: 'Programa' }).click()
      await page.getByRole('option', { name: /Bloque de fuerza/ }).click()
      await page.locator('#client-program-start').fill(typed('2026-12-01'))
      await page.getByRole('button', { name: 'Asignar el programa' }).click()
      await expect(page.getByText('Toda su agenda queda sembrada ahora mismo')).toBeVisible()
    },
  },
  {
    // Criterion 1: she shared her training only to read, so there is no form.
    stories: 'HU-046 · autorizó su entrenamiento solo para leerlo',
    path: programsPath,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientCard: {
          ...clientCard,
          sections: clientCard.sections.map((section) =>
            section.scope_code === 'relationship_training'
              ? { ...section, access_level: 'read' }
              : section,
          ),
        },
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('solo para leerlo')).toBeVisible()
    },
  },
  {
    // The gym has published nothing, which is fixed in the content section.
    stories: 'HU-046 · todavía no hay ninguna versión publicada',
    path: programsPath,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], organizationPrograms: [] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Todavía no hay ninguna versión publicada')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/clients/[relationshipId]/history` · HU-026 ---
  {
    // The timeline with every kind in it, including the handover whose two
    // halves share an instant. If a date column and a sentence crowd each
    // other, this is where it shows.
    stories: 'HU-026 · what a relationship has been through',
    path: `${workspace}/clients/${relationshipId}?tab=history`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Diana Entrante pasó a atenderla')).toBeVisible()
    },
  },
  {
    // Nothing has happened yet. The empty state has to say what will appear
    // here, because «no hay nada» alone reads as a screen that failed.
    stories: 'HU-026 · a relationship with nothing to tell yet',
    path: `${workspace}/clients/${relationshipId}?tab=history`,
    fixture: () =>
      createStudioApiFixture({ memberships: [activeMembership], relationshipHistory: [] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Todavía no hay nada que contar')).toBeVisible()
    },
  },
  {
    // A coach sees a shorter history and is told so above it, so the notice and
    // the list have to sit together without the warning swamping the content.
    stories: 'HU-026 · the history a coach reads, with the notice that it is partial',
    path: `/organizations/${secondActiveMembership.organization_id}/clients/${relationshipId}?tab=history`,
    fixture: () => createStudioApiFixture({ memberships: [secondActiveMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Ves tu parte de esta historia')).toBeVisible()
    },
  },
  {
    // A coach reads a narrower answer: the policy shows them their own
    // assignment and not the others, so the panel must not claim there are none.
    stories: 'HU-025 · the relationship a coach reads',
    path: `/organizations/${secondActiveMembership.organization_id}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [secondActiveMembership],
        relationshipState: { ...relationshipState, substitutions: [] },
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText(/muestra solo tu propia asignación/)).toBeVisible()
    },
  },
  {
    stories: 'HU-025 · a relationship that is not there, or not ours to read',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: () =>
      createStudioApiFixture({ memberships: [activeMembership], relationshipState: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos este vínculo')).toBeVisible()
    },
  },
  {
    stories: 'HU-025 · the relationship could not be read',
    path: `${workspace}/clients/${relationshipId}`,
    fixture: failingFor([activeMembership], /\/organizations\/[^/]+\/relationships\/[^/]+$/),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No pudimos cargar el estado del vínculo')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/clients?tab=authorizations` · HU-035 ---
  {
    // What every client authorized, across the directory. The widest row is a
    // person's name beside a category name, so this is where a register with
    // five columns has to decide between a table and cards.
    stories: 'HU-035 · what each person authorized us to see',
    path: `${workspace}/clients?tab=authorizations`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Contexto de salud')).toBeVisible()
    },
  },
  {
    // The same register as cards, which is what a phone gets.
    stories: 'HU-035 · what each person authorized, as cards',
    path: `${workspace}/clients?tab=authorizations`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Contexto de salud')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/clients?tab=categories` · HU-034 ---
  {
    // Seven cards of reference material, each with its own one-line limit. The
    // widest text on the page is a summary, so this is where a card's title and
    // its code badge compete for the same row on a phone.
    stories: 'HU-034 · what each category of information covers',
    path: `${workspace}/clients?tab=categories`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Contexto de salud')).toBeVisible()
    },
  },
  {
    // One card open. The client wording is quoted behind a rule, and it is the
    // longest prose the screen ever shows — four lines on a phone.
    stories: 'HU-034 · the wording the client will read',
    path: `${workspace}/clients?tab=categories`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page
        .locator('[data-category-card="health_context"]')
        .getByRole('button', { name: 'Ver lo que lee tu cliente' })
        .click()
      await expect(page.getByText('Lo que verá tu cliente')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/clients/invitations/new` · HU-023 ---
  {
    stories: 'HU-023 · inviting somebody, with the permissions to choose from',
    path: `${workspace}/clients/invitations/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Progreso corporal')).toBeVisible()
    },
  },
  {
    // Every box ticked, which is the widest the form ever gets and the state
    // where its descriptions have the least room.
    stories: 'HU-023 · asking for everything on offer',
    path: `${workspace}/clients/invitations/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      // The accessible name is now "Nombre: resumen", so these match on the
      // name rather than equalling it.
      for (const name of [/Entrenamiento con nosotros/, /Progreso corporal/, /Contexto de salud/]) {
        await page.getByRole('checkbox', { name }).click()
      }
      await expect(page.getByRole('checkbox', { name: /Contexto de salud/ })).toBeChecked()
    },
  },
  {
    // What a professional sees when the form refuses to send.
    stories: 'HU-023 · an invitation that asks for nothing',
    path: `${workspace}/clients/invitations/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByLabel('Correo electrónico').fill('ana@example.test')
      await page.getByRole('button', { name: 'Enviar invitación' }).click()
      await expect(page.getByText(/Marca al menos un permiso/)).toBeVisible()
    },
  },
  {
    /*
     * The catalogue is published from Backoffice and is empty everywhere today,
     * production included. Until somebody curates it this is the screen every
     * professional meets, so it is audited rather than left to chance.
     */
    stories: 'HU-023 · no permission has been published yet',
    path: `${workspace}/clients/invitations/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership], offerableScopes: [] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Todavía no hay permisos publicados')).toBeVisible()
    },
  },
  {
    stories: 'HU-023 · the invitation is on its way',
    path: `${workspace}/clients/invitations/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByLabel('Correo electrónico').fill('ana@example.test')
      await page.getByRole('checkbox', { name: /Progreso corporal/ }).click()
      await page.getByRole('button', { name: 'Enviar invitación' }).click()
      await expect(page.getByText('La invitación va en camino')).toBeVisible()
    },
  },
  {
    /*
     * HU-023 criteria 2, 6 and 7, which arrived after this screen shipped. The
     * acting persona is the whole point: only `coach` holds `assign_programs`,
     * so the five entries above — all inviting as the owner — see no program
     * block at all, and auditing them alone would audit nothing of this.
     */
    stories: 'HU-023 · the program a coach may offer with an invitation',
    path: `/organizations/${secondActiveMembership.organization_id}/clients/invitations/new`,
    fixture: asCoach,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('combobox', { name: 'Programa' })).toBeVisible()
    },
  },
  {
    /*
     * The state worth sweeping: a program chosen, which is what raises the
     * training permission. Three things land at once — the date field, the
     * sentence explaining the raise, and the level badge on the permission's
     * own row — and the badge sits inside a flex label beside text that wraps,
     * which is where a phone would show it squeezed.
     */
    stories: 'HU-023 · the warning that a program raises the permission',
    path: `/organizations/${secondActiveMembership.organization_id}/clients/invitations/new`,
    fixture: asCoach,
    reveal: async (page) => {
      await page.getByRole('combobox', { name: 'Programa' }).click()
      await page.getByRole('option', { name: /Bloque de fuerza/ }).click()
      await page.getByLabel('Empieza').fill(typed('2030-06-01'))
      await expect(page.getByText(/pedirá permiso para registrar su entrenamiento/)).toBeVisible()
    },
  },
  {
    /*
     * HU-013. The state worth sweeping is the dialog open: four paragraphs and
     * a warning, which is the most text this product puts in front of one
     * decision, and the only dialog whose own reader loses access by
     * succeeding. The default fixture ships a live subscription, so the
     * subscriptions are cleared — otherwise the button is disabled and the
     * dialog never opens.
     */
    stories: 'HU-013 · the warning before closing the organization',
    path: `${workspace}/organization`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.organizationSubscriptions = []
      return fixture
    },
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Cerrar la organización', exact: true }).click()
      await expect(page.getByRole('alertdialog')).toContainText('incluida la tuya')
    },
  },
  {
    /*
     * Blocked, which is the state most owners meet first: a gym with a live
     * subscription cannot close, and the reason sits beside a disabled button
     * rather than replacing it. The default fixture already has one.
     */
    stories: 'HU-013 · a closure a live subscription blocks',
    path: `${workspace}/organization`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No puedes cerrarla todavía')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/content` · HU-044 ---
  {
    /*
     * The first screen of the content block, and the shape the other registers
     * copy. The default tab carries the three living states at once — published
     * with a retired version, a draft with nothing published, and an adaptation
     * — so the toolbar, a card with a menu and a card without are all on it.
     */
    stories: 'HU-044 · the content a gym has made',
    path: `${workspace}/content`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('tab', { name: 'Plantillas' })).toBeVisible()
      await expect(page.getByText('Publicada v2')).toBeVisible()
    },
  },
  {
    // The menu open: the draft and each version apart, and the only place a
    // retired version is named.
    stories: 'HU-044 · the versions of a template',
    path: `${workspace}/content`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Versiones de Fuerza tren superior' }).click()
      await expect(page.getByRole('menuitem', { name: /retirada/ })).toBeVisible()
    },
  },
  {
    // The other view of the same list: a table, where the row with a menu must
    // not stand taller than its neighbours.
    stories: 'HU-044 · the list read as rows',
    path: `${workspace}/content`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: DESKTOP,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Filas' }).click()
      await expect(page.getByRole('table', { name: 'Plantillas' })).toBeVisible()
    },
  },
  {
    // Filters that leave nothing: said as a search with no match, with the way
    // out, and never as a gym with no content.
    stories: 'HU-044 · filters that leave nothing',
    path: `${workspace}/content`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('searchbox', { name: 'Buscar plantillas' }).fill('pliometría')
      await expect(page.getByText('Ninguna plantilla coincide')).toBeVisible()
    },
  },
  {
    // The programs tab by its address, which is how a link back arrives.
    stories: 'HU-044 · the programs of a gym',
    path: `${workspace}/content?tab=programs`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Publicado v2')).toBeVisible()
    },
  },
  {
    /*
     * Both tabs are empty, which is the screen every gym meets first and the
     * one that has to explain the order to work in: a program is built out of
     * published template versions, so the templates tab says so.
     */
    stories: 'HU-044 · a gym that has made nothing yet',
    path: `${workspace}/content`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.organizationSessionTemplates = []
      fixture.organizationPrograms = []
      return fixture
    },
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText(/Todavía no hay plantillas/)).toBeVisible()
    },
  },
  // --- `/organizations/[id]/content`, movements tab · HU-067 ---
  {
    // Both libraries and an archived movement in one list: every badge the
    // cards carry, side by side.
    stories: 'HU-067 · the movements a gym can plan with',
    path: `${workspace}/content`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('tab', { name: 'Movimientos' }).click()
      await page.getByRole('switch', { name: 'Incluir los archivados' }).click()
      await expect(page.getByText('Zancada lateral con banda')).toBeVisible()
    },
  },
  {
    stories: 'HU-067 · a search that finds nothing',
    path: `${workspace}/content`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('tab', { name: 'Movimientos' }).click()
      await page.getByLabel('Buscar un movimiento').fill('rotacion')
      await expect(page.getByText(/Ningún movimiento coincide/)).toBeVisible()
    },
  },
  // --- the creation dialog of a template, opened by its old address · HU-036 ---
  {
    // Submitted empty, so both field errors are in the dialog with the open form.
    stories: 'HU-036 · a new template, and what it still needs',
    path: `${workspace}/content/templates/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: settledByDialog('Nueva plantilla'),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Crear plantilla' }).click()
      await expect(page.getByText('Escribe el nombre de la plantilla.')).toBeVisible()
    },
  },
  {
    // Before Backoffice publishes a discipline nothing can be created, and the
    // screen says why instead of offering an empty list.
    stories: 'HU-036 · no discipline published yet',
    path: `${workspace}/content/templates/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership], disciplines: [] }),
    settled: async (page) => {
      await settledByDialog('Nueva plantilla')(page)
      await expect(page.getByText('Todavía no hay disciplinas publicadas')).toBeVisible()
    },
  },
  {
    stories: 'HU-036 · the server refused the template',
    path: `${workspace}/content/templates/new`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        templateCreateOutcome: 'not-found',
      }),
    settled: settledByDialog('Nueva plantilla'),
    reveal: async (page) => {
      // Scoped to the dialog: the list behind it has a discipline filter of its own.
      const form = page.getByRole('dialog', { name: 'Nueva plantilla' })
      await form.getByLabel('Disciplina').click()
      await page.getByRole('option', { name: 'Fuerza' }).click()
      await form.getByLabel('Nombre').fill('Fuerza tren inferior')
      await page.getByRole('button', { name: 'Crear plantilla' }).click()
      await expect(page.getByText(/Tu rol ya no crea contenido/)).toBeVisible()
    },
  },
  // --- `/organizations/[id]/content/templates/[templateId]` · HU-037 ---
  {
    // As it opens: every step a line, with what it asks for.
    stories: 'HU-037 · a draft with its steps',
    path: `${workspace}/content/templates/${publishedTemplate.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('3 series · 8 reps · 40 kg')).toBeVisible()
    },
  },
  {
    stories: 'HU-037 · a draft with its steps as lines on a phone',
    path: `${workspace}/content/templates/${publishedTemplate.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('3 series · 8 reps · 40 kg')).toBeVisible()
    },
  },
  {
    // A strength step with its three sets: the widest the form gets.
    stories: 'HU-037 · a step open, with its sets',
    path: `${workspace}/content/templates/${publishedTemplate.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page
        .getByRole('list', { name: 'Pasos' })
        .getByRole('heading')
        .getByRole('button')
        .first()
        .click()
      await expect(page.getByLabel('Repeticiones').first()).toBeVisible()
    },
  },
  {
    // Six columns have no room: a set becomes its type over its three numbers.
    stories: 'HU-037 · a step open on a phone',
    path: `${workspace}/content/templates/${publishedTemplate.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    reveal: async (page) => {
      await page
        .getByRole('list', { name: 'Pasos' })
        .getByRole('heading')
        .getByRole('button')
        .first()
        .click()
      await expect(page.getByLabel('Repeticiones').first()).toBeVisible()
    },
  },
  {
    stories: 'HU-037 · what can be done with a step',
    path: `${workspace}/content/templates/${publishedTemplate.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Opciones del paso 1' }).click()
      await expect(page.getByRole('menuitem', { name: 'Quitar el paso' })).toBeVisible()
    },
  },
  {
    stories: 'HU-037 · what the activity type is for',
    path: `${workspace}/content/templates/${publishedTemplate.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Para qué sirve el tipo de actividad' }).click()
      await expect(page.getByText(/Decide qué objetivos lleva cada paso/)).toBeVisible()
    },
  },
  {
    // Fresh from creation: no activity type yet, so no step can be added.
    stories: 'HU-037 · a draft that has not chosen its activity type',
    path: `${workspace}/content/templates/${unpublishedTemplate.id}`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.organizationSessionTemplates = fixture.organizationSessionTemplates.map((entry) => {
        const template = entry as typeof unpublishedTemplate
        return template.id === unpublishedTemplate.id
          ? {
              ...template,
              draft: {
                ...template.draft,
                content: { ...template.draft.content, activity_type_id: null },
              },
            }
          : entry
      })
      return fixture
    },
    settled: async (page) => {
      await settledByHeading(page)
      await expect(
        page.getByText('Elige un tipo de actividad para poder agregar pasos.'),
      ).toBeVisible()
    },
  },
  {
    stories: 'HU-037 · a value the server would refuse, named on its step',
    path: `${workspace}/content/templates/${publishedTemplate.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page
        .getByRole('list', { name: 'Pasos' })
        .getByRole('heading')
        .getByRole('button')
        .first()
        .click()
      await page.getByLabel('Esfuerzo (RPE)').first().fill('12')
      await page.getByRole('button', { name: 'Guardar', exact: true }).click()
      await expect(page.getByText('Este paso todavía no se puede guardar')).toBeVisible()
    },
  },
  {
    // Criterion 4: the saved draft beside the unsaved one, and the choice.
    stories: 'HU-037 · somebody else saved the draft first',
    path: `${workspace}/content/templates/${publishedTemplate.id}`,
    fixture: () =>
      createStudioApiFixture({ memberships: [activeMembership], draftSaveOutcome: 'stale' }),
    reveal: async (page) => {
      await page.getByLabel('Nombre').fill('Mi versión')
      await page.getByRole('button', { name: 'Guardar', exact: true }).click()
      await expect(page.getByText(/Alguien guardó este borrador/)).toBeVisible()
    },
  },
  {
    stories: 'HU-037 · the server refused the draft',
    path: `${workspace}/content/templates/${publishedTemplate.id}`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.intercept = (request) =>
        request.method === 'PUT'
          ? {
              status: 422,
              body: problem('validation-failed', 422, {
                errors: [{ code: 'movement', path: '/steps/0/movement_id', message: 'x' }],
              }),
            }
          : undefined
      return fixture
    },
    reveal: async (page) => {
      await page.getByLabel('Nombre').fill('Otro nombre')
      await page.getByRole('button', { name: 'Guardar', exact: true }).click()
      await expect(page.getByText('El servidor no aceptó el borrador')).toBeVisible()
    },
  },
  {
    // The picker holds the template's discipline, so mobility never shows here.
    stories: 'HU-037 · choosing a step’s movement',
    path: `${workspace}/content/templates/${publishedTemplate.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Opciones del paso 1' }).click()
      await page.getByRole('menuitem', { name: 'Cambiar el movimiento' }).click()
      await expect(
        page.getByRole('dialog', { name: 'Elegir un movimiento' }).getByText('Press de banca'),
      ).toBeVisible()
    },
  },
  {
    stories: 'HU-037 · a template that is not this organization’s',
    path: `${workspace}/content/templates/01991600-a000-7000-8000-000000000999`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos esta plantilla')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/content/templates/[templateId]`, publishing · HU-038 ---
  {
    // Criteria 1 and 2, read before the click that makes them true.
    stories: 'HU-038 · the question publishing asks',
    path: `${workspace}/content/templates/${publishedTemplate.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Publicar', exact: true }).click()
      await expect(page.getByText(/Una versión publicada no se edita nunca/)).toBeVisible()
    },
  },
  {
    stories: 'HU-038 · a version just published',
    path: `${workspace}/content/templates/${publishedTemplate.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Publicar', exact: true }).click()
      await page.getByRole('button', { name: 'Publicar versión' }).click()
      await expect(page.getByText(/Publicada la versión 3/)).toBeVisible()
    },
  },
  {
    // Criterion 3: the list of what an incomplete draft still lacks.
    stories: 'HU-038 · a draft that is not complete yet',
    path: `${workspace}/content/templates/${unpublishedTemplate.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Publicar', exact: true }).click()
      await page.getByRole('button', { name: 'Publicar versión' }).click()
      await expect(page.getByText('Al borrador le falta esto para publicarse')).toBeVisible()
    },
  },
  {
    stories: 'HU-038 · unsaved work waits to be saved before publishing',
    path: `${workspace}/content/templates/${publishedTemplate.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByLabel('Nombre').fill('Fuerza tren superior · bloque 2')
      // Why the button is off is said on it, to whoever points at it.
      await page.locator('[data-template-publish-action]').hover()
      await expect(page.getByText(/Guarda el borrador antes de publicar/)).toBeVisible()
    },
  },
  // --- the creation dialog of a program, opened by its old address · HU-041 ---
  {
    stories: 'HU-041 · a new program, and the name it still needs',
    path: `${workspace}/content/programs/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: settledByDialog('Nuevo programa'),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Crear programa' }).click()
      await expect(page.getByText('Escribe el nombre del programa.')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/content/programs/[programId]` · HU-041 ---
  {
    // Two weeks as a calendar, and the retired version the draft keeps, said twice.
    stories: 'HU-041 · a program by week, with a retired version kept',
    path: `${workspace}/content/programs/${draftedProgram.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('heading', { name: 'Semana 2', exact: true })).toBeVisible()
    },
  },
  {
    // Seven columns have no room: a week is the list of its sessions.
    stories: 'HU-041 · a program by week on a phone',
    path: `${workspace}/content/programs/${draftedProgram.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('heading', { name: 'Semana 2', exact: true })).toBeVisible()
    },
  },
  {
    // Criterion 1: an empty day asks for the template and names its version by number.
    stories: 'HU-041 · choosing the exact version a session uses',
    path: `${workspace}/content/programs/${draftedProgram.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    // A day's own button is the grid's: a phone adds through the week's, swept below.
    viewport: DESKTOP,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Agregar una sesión el día 2 de la semana 1' }).click()
      const form = page.getByRole('dialog', { name: 'Agregar una sesión' })
      await expect(form.getByLabel('Versión', { exact: true })).toContainText('Versión 2')
    },
  },
  {
    // What a session offers: another day, the version it is fixed to, taking it out.
    stories: 'HU-041 · a session opened to move it or take it out',
    path: `${workspace}/content/programs/${draftedProgram.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.locator('[data-program-session]').first().getByRole('button').click()
      await expect(page.getByRole('link', { name: 'Ver la versión 2' })).toBeVisible()
    },
  },
  {
    // The week's own button, where the day is one more thing to choose.
    stories: 'HU-041 · adding a session to a week on a phone',
    path: `${workspace}/content/programs/${draftedProgram.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Agregar sesión' }).first().click()
      const form = page.getByRole('dialog', { name: 'Agregar una sesión' })
      await expect(form.getByLabel('Día', { exact: true })).toContainText('Día 5')
    },
  },
  {
    stories: 'HU-041 · a week added and still empty',
    path: `${workspace}/content/programs/${draftedProgram.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Agregar semana' }).click()
      await expect(page.getByRole('heading', { name: 'Semana 3', exact: true })).toBeVisible()
    },
  },
  {
    // A program with no sessions in an organization with nothing published.
    stories: 'HU-041 · nothing published to compose with',
    path: `${workspace}/content/programs/${draftedProgram.id}`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.organizationSessionTemplates = []
      fixture.organizationPrograms = [
        {
          ...draftedProgram,
          draft: {
            ...draftedProgram.draft,
            content: { ...draftedProgram.draft.content, sessions: [] },
            deprecated_template_version_ids: [],
          },
        },
      ]
      return fixture
    },
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Todavía no hay versiones de plantilla que usar')).toBeVisible()
    },
  },
  {
    stories: 'HU-041 · somebody else saved the program first',
    path: `${workspace}/content/programs/${draftedProgram.id}`,
    fixture: () =>
      createStudioApiFixture({ memberships: [activeMembership], programDraftSaveOutcome: 'stale' }),
    reveal: async (page) => {
      await page.getByLabel('Nombre').fill('Mi versión del programa')
      await page.getByRole('button', { name: 'Guardar', exact: true }).click()
      await expect(page.getByText(/Alguien guardó este borrador/)).toBeVisible()
    },
  },
  {
    stories: 'HU-041 · the server refused the program draft',
    path: `${workspace}/content/programs/${draftedProgram.id}`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.intercept = (request) =>
        request.method === 'PUT'
          ? {
              status: 422,
              body: problem('validation-failed', 422, {
                errors: [{ code: 'template-version', path: '/sessions/0', message: 'x' }],
              }),
            }
          : undefined
      return fixture
    },
    reveal: async (page) => {
      await page.getByLabel('Nombre').fill('Otro nombre')
      await page.getByRole('button', { name: 'Guardar', exact: true }).click()
      await expect(page.getByText('El servidor no aceptó el borrador')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/content/programs/[programId]`, publishing · HU-042 ---
  {
    // Criteria 2 and 3, and the retired version the draft keeps, before it is done.
    stories: 'HU-042 · the question publishing a program asks',
    path: `${workspace}/content/programs/${draftedProgram.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Publicar', exact: true }).click()
      await expect(page.getByText('Vas a publicar versiones retiradas')).toBeVisible()
    },
  },
  {
    stories: 'HU-042 · a program version just published',
    path: `${workspace}/content/programs/${draftedProgram.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Publicar', exact: true }).click()
      await page.getByRole('button', { name: 'Publicar versión' }).click()
      await expect(page.getByText(/Publicada la versión 1/)).toBeVisible()
    },
  },
  {
    stories: 'HU-042 · an empty program that cannot be published yet',
    path: `${workspace}/content/programs/${draftedProgram.id}`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.organizationPrograms = [
        {
          ...draftedProgram,
          draft: {
            ...draftedProgram.draft,
            content: { ...draftedProgram.draft.content, sessions: [] },
            deprecated_template_version_ids: [],
          },
        },
      ]
      return fixture
    },
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Publicar', exact: true }).click()
      await page.getByRole('button', { name: 'Publicar versión' }).click()
      await expect(page.getByText('Al borrador le falta esto para publicarse')).toBeVisible()
    },
  },
  {
    stories: 'HU-042 · unsaved work waits to be saved before publishing',
    path: `${workspace}/content/programs/${draftedProgram.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByLabel('Nombre').fill('Hipertrofia · bloque 2')
      // Why the button is off is said on it, to whoever points at it.
      await page.locator('[data-program-publish-action]').hover()
      await expect(page.getByText(/Guarda el borrador antes de publicar/)).toBeVisible()
    },
  },
  // --- `/organizations/[id]/content/{templates,programs}/[id]/versions/[n]` · HU-045 ---
  {
    // The retired first version: the note, the details and a step's sets.
    stories: 'HU-045 · a retired template version, read whole',
    path: `${workspace}/content/templates/${publishedTemplate.id}/versions/1`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Serie 1: 10 repeticiones · 35 kg')).toBeVisible()
    },
  },
  {
    stories: 'HU-045 · a template version on a phone',
    path: `${workspace}/content/templates/${publishedTemplate.id}/versions/2`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Serie 1: 8 repeticiones · 40 kg')).toBeVisible()
    },
  },
  {
    stories: 'HU-045 · a program version by week',
    path: `${workspace}/content/programs/${draftedProgram.id}/versions/1`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.organizationPrograms = [
        { ...draftedProgram, status: 'published', versions: [programVersionOne] },
      ]
      return fixture
    },
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('heading', { name: 'Semana 2', exact: true })).toBeVisible()
    },
  },
  {
    // Each session's name, badge and link wrap inside a 390px card.
    stories: 'HU-045 · a program version on a phone',
    path: `${workspace}/content/programs/${draftedProgram.id}/versions/1`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.organizationPrograms = [
        { ...draftedProgram, status: 'published', versions: [programVersionOne] },
      ]
      return fixture
    },
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('heading', { name: 'Semana 2', exact: true })).toBeVisible()
    },
  },
  {
    stories: 'HU-045 · a version that is not this organization’s',
    path: `${workspace}/content/templates/${publishedTemplate.id}/versions/9`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos esta versión')).toBeVisible()
    },
  },
  {
    stories: 'HU-045 · a version that could not be read',
    path: `${workspace}/content/templates/${publishedTemplate.id}/versions/2`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.intercept = (request) =>
        request.method === 'GET' && request.path.endsWith('/versions/2')
          ? { status: 503, body: problem('upstream-unavailable', 503) }
          : undefined
      return fixture
    },
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No pudimos abrir la versión')).toBeVisible()
    },
  },
  // --- template version page and editor, starting from a version · HU-039 ---
  {
    stories: 'HU-039 · starting a draft from a version, said before the click',
    path: `${workspace}/content/templates/${publishedTemplate.id}/versions/2`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Partir de esta versión' }).click()
      await expect(page.getByRole('alertdialog')).toContainText('se pierde')
    },
  },
  {
    stories: 'HU-039 · a start from a version refused',
    path: `${workspace}/content/templates/${publishedTemplate.id}/versions/2`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.intercept = (request) =>
        request.path.endsWith('/derivation')
          ? { status: 404, body: problem('not-found', 404) }
          : undefined
      return fixture
    },
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Partir de esta versión' }).click()
      await page.getByRole('button', { name: 'Reemplazar el borrador' }).click()
      await expect(page.getByText('No se reemplazó el borrador')).toBeVisible()
    },
  },
  // --- program version page, retiring · HU-043 ---
  {
    stories: 'HU-043 · retiring a program version, said before the click',
    path: `${workspace}/content/programs/${draftedProgram.id}/versions/1`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.organizationPrograms = [
        { ...draftedProgram, status: 'published', versions: [programVersionOne] },
      ]
      return fixture
    },
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Retirar esta versión' }).click()
      await expect(page.getByRole('alertdialog')).toContainText('No se puede deshacer.')
    },
  },
  {
    stories: 'HU-043 · a program version just retired',
    path: `${workspace}/content/programs/${draftedProgram.id}/versions/1`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.organizationPrograms = [
        { ...draftedProgram, status: 'published', versions: [programVersionOne] },
      ]
      return fixture
    },
    viewport: MOBILE,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Retirar esta versión' }).click()
      await page.getByRole('button', { name: 'Retirar ahora' }).click()
      await expect(page.getByText('Ya no se puede asignar a nadie más.')).toBeVisible()
    },
  },
  {
    stories: 'HU-043 · a coach, told who retires a program version',
    path: `${workspace}/content/programs/${draftedProgram.id}/versions/1`,
    fixture: () => {
      const fixture = createStudioApiFixture({
        memberships: [{ ...activeMembership, roles: ['coach'] }],
      })
      fixture.organizationPrograms = [
        { ...draftedProgram, status: 'published', versions: [programVersionOne] },
      ]
      return fixture
    },
    settled: async (page) => {
      await settledByHeading(page)
      await expect(
        page.getByText('Retirar una versión corresponde a propietario y administración.'),
      ).toBeVisible()
    },
  },
  // --- template version page, retiring · HU-040 ---
  {
    stories: 'HU-040 · retiring a template version, said before the click',
    path: `${workspace}/content/templates/${publishedTemplate.id}/versions/2`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Retirar esta versión' }).click()
      await expect(page.getByRole('alertdialog')).toContainText('No se puede deshacer.')
    },
  },
  {
    stories: 'HU-040 · a template version just retired',
    path: `${workspace}/content/templates/${publishedTemplate.id}/versions/2`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Retirar esta versión' }).click()
      await page.getByRole('button', { name: 'Retirar ahora' }).click()
      await expect(page.getByText('Esta versión está retirada')).toBeVisible()
    },
  },
  {
    stories: 'HU-040 · a template version retirement refused',
    path: `${workspace}/content/templates/${publishedTemplate.id}/versions/2`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.intercept = (request) =>
        request.path.endsWith('/deprecation')
          ? { status: 403, body: problem('forbidden', 403) }
          : undefined
      return fixture
    },
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Retirar esta versión' }).click()
      await page.getByRole('button', { name: 'Retirar ahora' }).click()
      await expect(page.getByText('No se retiró')).toBeVisible()
    },
  },
  {
    stories: 'HU-040 · a coach, told who retires a template version',
    path: `${workspace}/content/templates/${publishedTemplate.id}/versions/2`,
    fixture: () =>
      createStudioApiFixture({ memberships: [{ ...activeMembership, roles: ['coach'] }] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(
        page.getByText('Retirar una versión corresponde a propietario y administración.'),
      ).toBeVisible()
    },
  },
  {
    // Criterion 1, where the draft is edited: it says what it was started from.
    stories: 'HU-039 · a draft that says the version it came from',
    path: `${workspace}/content/templates/${adaptedTemplate.id}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText(/Parte de una versión publicada\./)).toBeVisible()
    },
  },
  {
    stories: 'HU-041 · a program that is not this organization’s',
    path: `${workspace}/content/programs/01991600-9000-7000-8000-000000000999`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos este programa')).toBeVisible()
    },
  },
  // --- the creation dialog of a movement, opened by its old address · HU-064 ---
  {
    stories: 'HU-064 · a new movement, and what it still needs',
    path: `${workspace}/content/movements/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: settledByDialog('Nuevo movimiento'),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Crear movimiento' }).click()
      await expect(page.getByText('Escribe el nombre del movimiento.')).toBeVisible()
    },
  },
  {
    // The variant's three fields open under the field that chose it.
    stories: 'HU-064 · a new movement that is a variant of a global one',
    path: `${workspace}/content/movements/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    settled: settledByDialog('Nuevo movimiento'),
    reveal: async (page) => {
      await newMovementForm(page).getByLabel('Disciplina', { exact: true }).click()
      await page.getByRole('option', { name: 'Fuerza', exact: true }).click()
      await page.getByRole('button', { name: 'Elegir un movimiento del catálogo' }).click()
      await page
        .getByRole('dialog', { name: 'Elegir un movimiento' })
        .getByRole('option', { name: 'Press de banca' })
        .click()
      await expect(page.getByLabel('Nota de la variante')).toBeVisible()
    },
  },
  {
    stories: 'HU-064 · choosing the global movement a variant is of',
    path: `${workspace}/content/movements/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: settledByDialog('Nuevo movimiento'),
    reveal: async (page) => {
      await newMovementForm(page).getByLabel('Disciplina', { exact: true }).click()
      await page.getByRole('option', { name: 'Fuerza', exact: true }).click()
      await page.getByRole('button', { name: 'Elegir un movimiento del catálogo' }).click()
      await expect(
        page.getByRole('dialog', { name: 'Elegir un movimiento' }).getByText('Press de banca'),
      ).toBeVisible()
    },
  },
  {
    // Criterion 4: the repeated name refused on the field, not duplicated.
    stories: 'HU-064 · a name the organization already uses',
    path: `${workspace}/content/movements/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: settledByDialog('Nuevo movimiento'),
    reveal: async (page) => {
      await newMovementForm(page).getByLabel('Disciplina', { exact: true }).click()
      await page.getByRole('option', { name: 'Fuerza', exact: true }).click()
      await page.getByLabel('Nombre', { exact: true }).fill('Remo con mancuerna a una mano')
      await page.getByRole('button', { name: 'Crear movimiento' }).click()
      await expect(
        page.getByText('Ya hay un movimiento de tu organización con ese nombre.'),
      ).toBeVisible()
    },
  },
  // --- `/organizations/[id]/content/movements/[movementId]` · HU-064 ---
  {
    stories: 'HU-064 · a movement of our own',
    path: `${workspace}/content/movements/${STRENGTH_OWN_MOVEMENT_ID}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText(/Solo lo ve tu organización/)).toBeVisible()
    },
  },
  {
    stories: 'HU-064 · a movement of the global catalogue',
    path: `${workspace}/content/movements/${STRENGTH_GLOBAL_MOVEMENT_ID}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText(/Un movimiento del catálogo de Allfit/)).toBeVisible()
    },
  },
  // --- `/organizations/[id]/content/movements/[movementId]`, editing · HU-065 ---
  {
    // The name and its actions, then the form under them: the longest the page gets.
    stories: 'HU-065 · a movement of ours to correct, on a phone',
    path: `${workspace}/content/movements/${STRENGTH_OWN_MOVEMENT_ID}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('button', { name: 'Guardar', exact: true })).toBeVisible()
    },
  },
  {
    // Criterion 1, said to whoever asks what an edit changes.
    stories: 'HU-065 · what editing a movement changes, asked for',
    path: `${workspace}/content/movements/${STRENGTH_OWN_MOVEMENT_ID}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Qué cambia al editar el movimiento' }).click()
      await expect(page.getByText(/Editarlo no cambia el historial/)).toBeVisible()
    },
  },
  {
    // A variant chosen: the form at its fullest, with the change waiting to be saved.
    stories: 'HU-065 · a movement of ours made a variant, not saved yet',
    path: `${workspace}/content/movements/${STRENGTH_OWN_MOVEMENT_ID}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Elegir un movimiento del catálogo' }).click()
      await page
        .getByRole('dialog', { name: 'Elegir un movimiento' })
        .getByRole('option', { name: 'Press de banca' })
        .click()
      await expect(page.getByText('Hay cambios sin guardar.')).toBeVisible()
    },
  },
  {
    // Criterion 1: the discipline disabled and the rename refused on the field.
    stories: 'HU-065 · a movement a published version uses',
    path: `${workspace}/content/movements/${STRENGTH_OWN_MOVEMENT_ID}`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.movements = fixture.movements.map((entry) =>
        entry.movement.id === STRENGTH_OWN_MOVEMENT_ID ? { ...entry, nameLocked: true } : entry,
      )
      return fixture
    },
    reveal: async (page) => {
      await page.getByLabel('Nombre', { exact: true }).fill('Remo con kettlebell')
      await page.getByRole('button', { name: 'Guardar', exact: true }).click()
      await expect(page.getByText(/el nombre solo admite cambios de mayúsculas/)).toBeVisible()
    },
  },
  {
    stories: 'HU-065 · somebody else changed the movement first',
    path: `${workspace}/content/movements/${STRENGTH_OWN_MOVEMENT_ID}`,
    fixture: () =>
      createStudioApiFixture({ memberships: [activeMembership], movementEditOutcome: 'stale' }),
    reveal: async (page) => {
      await page.getByLabel('Otros nombres').fill('Remo unilateral')
      await page.getByRole('button', { name: 'Guardar', exact: true }).click()
      await expect(page.getByText(/Alguien cambió este movimiento/)).toBeVisible()
    },
  },
  {
    stories: 'HU-065 · an archived movement of ours, read and not edited',
    path: `${workspace}/content/movements/01991600-c000-7000-8000-000000000004`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText(/Está archivado: ya no se edita/)).toBeVisible()
    },
  },
  // --- `/organizations/[id]/content/movements/[movementId]`, archiving · HU-066 ---
  {
    stories: 'HU-066 · archiving, said before the click',
    path: `${workspace}/content/movements/${STRENGTH_OWN_MOVEMENT_ID}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Archivar', exact: true }).click()
      await expect(page.getByRole('alertdialog')).toContainText('No se puede deshacer.')
    },
  },
  {
    stories: 'HU-066 · a movement just archived',
    path: `${workspace}/content/movements/${STRENGTH_OWN_MOVEMENT_ID}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Archivar', exact: true }).click()
      await page.getByRole('button', { name: 'Archivar ahora' }).click()
      await expect(page.getByText(/Está archivado: ya no se edita/)).toBeVisible()
    },
  },
  {
    stories: 'HU-066 · an archive refused',
    path: `${workspace}/content/movements/${STRENGTH_OWN_MOVEMENT_ID}`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.intercept = (request) =>
        request.path.endsWith('/archival')
          ? { status: 403, body: problem('forbidden', 403) }
          : undefined
      return fixture
    },
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Archivar', exact: true }).click()
      await page.getByRole('button', { name: 'Archivar ahora' }).click()
      await expect(page.getByText('No se archivó')).toBeVisible()
    },
  },
  {
    stories: 'HU-066 · a coach, told who archives',
    path: `${workspace}/content/movements/${STRENGTH_OWN_MOVEMENT_ID}`,
    fixture: () =>
      createStudioApiFixture({ memberships: [{ ...activeMembership, roles: ['coach'] }] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(
        page.getByText('Archivar un movimiento corresponde a propietario y administración.'),
      ).toBeVisible()
    },
  },
  {
    stories: 'HU-064 · a movement that is not this organization’s',
    path: `${workspace}/content/movements/01991600-c000-7000-8000-000000000999`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos este movimiento')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/billing`, plans · HU-077 ---
  {
    // An owner opens on who pays; the plans are the second tab.
    stories: 'HU-077 · the plans tab beside the subscriptions',
    path: `${workspace}/billing`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('tab', { name: 'Planes' }).click()
      await expect(page.getByText('Mensual ilimitado')).toBeVisible()
    },
  },
  {
    // The other view of the same list, by the address a link back arrives with.
    stories: 'HU-077 · the plans read as rows',
    path: `${workspace}/billing?tab=plans`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: DESKTOP,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Filas' }).click()
      await expect(page.getByRole('table', { name: 'Planes' })).toBeVisible()
    },
  },
  {
    stories: 'HU-077 · a search that leaves no plan',
    path: `${workspace}/billing?tab=plans`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('searchbox', { name: 'Buscar planes' }).fill('pilates')
      await expect(page.getByText('Ningún plan coincide')).toBeVisible()
    },
  },
  {
    // HU-078 criterion 2 as well: no subscriptions tab, and the reason why.
    stories: 'HU-077 · the plans, for a role that does not see who pays',
    path: `${workspace}/billing`,
    fixture: () =>
      createStudioApiFixture({ memberships: [{ ...activeMembership, roles: ['coach'] }] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Mensual ilimitado')).toBeVisible()
    },
  },
  {
    stories: 'HU-077 · the plans on a phone',
    path: `${workspace}/billing`,
    fixture: () =>
      createStudioApiFixture({ memberships: [{ ...activeMembership, roles: ['coach'] }] }),
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Anual con nutrición')).toBeVisible()
    },
  },
  {
    stories: 'HU-077 · no plan yet',
    path: `${workspace}/billing`,
    fixture: () => {
      const fixture = createStudioApiFixture({
        memberships: [{ ...activeMembership, roles: ['coach'] }],
      })
      fixture.organizationPlans = []
      return fixture
    },
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Todavía no hay planes')).toBeVisible()
    },
  },
  {
    stories: 'HU-077 · the plans could not be read',
    path: `${workspace}/billing`,
    fixture: () => {
      const fixture = createStudioApiFixture({
        memberships: [{ ...activeMembership, roles: ['coach'] }],
      })
      fixture.intercept = (request) =>
        request.method === 'GET' && request.path.endsWith('/plans')
          ? { status: 503, body: problem('upstream-unavailable', 503) }
          : undefined
      return fixture
    },
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No pudimos cargar los planes')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/billing/plans/...`, create and rename · HU-074 ---
  {
    // The form's old address opens the dialog over the plans.
    stories: 'HU-074 · a new plan, the name and the price asked for',
    path: `${workspace}/billing/plans/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: settledByDialog('Nuevo plan'),
    reveal: async (page) => {
      const dialog = page.getByRole('dialog', { name: 'Nuevo plan' })
      await dialog.getByRole('button', { name: 'Crear y publicar' }).click()
      await expect(dialog.getByText('Escribe el nombre del plan.')).toBeVisible()
      await expect(dialog.getByText('Escribe el precio en pesos.')).toBeVisible()
    },
  },
  {
    stories: 'HU-074 · a new plan filled in, on a phone',
    path: `${workspace}/billing/plans/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    settled: settledByDialog('Nuevo plan'),
    reveal: async (page) => {
      const dialog = page.getByRole('dialog', { name: 'Nuevo plan' })
      await dialog.getByLabel('Nombre').fill('Dos veces por semana')
      await dialog.getByLabel('Precio en pesos colombianos (COP)').fill('70000')
      await expect(dialog.locator('[data-plan-price-preview]')).toContainText('70.000')
    },
  },
  {
    stories: 'HU-074 · a name the organization already uses',
    path: `${workspace}/billing/plans/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: settledByDialog('Nuevo plan'),
    reveal: async (page) => {
      const dialog = page.getByRole('dialog', { name: 'Nuevo plan' })
      await dialog.getByLabel('Nombre').fill('mensual ilimitado')
      await dialog.getByRole('button', { name: 'Guardar sin precio' }).click()
      await expect(dialog.getByText(/Ya hay un plan con ese nombre/)).toBeVisible()
    },
  },
  {
    stories: 'HU-074 · a plan created whose price was refused',
    path: `${workspace}/billing/plans/new`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.intercept = (request) =>
        request.method === 'POST' && request.path.endsWith('/versions')
          ? { status: 409, body: error('conflict') }
          : undefined
      return fixture
    },
    settled: settledByDialog('Nuevo plan'),
    reveal: async (page) => {
      const dialog = page.getByRole('dialog', { name: 'Nuevo plan' })
      await dialog.getByLabel('Nombre').fill('Dos veces por semana')
      await dialog.getByLabel('Precio en pesos colombianos (COP)').fill('70000')
      await dialog.getByRole('button', { name: 'Crear y publicar' }).click()
      await expect(dialog).toContainText('El plan se creó, pero su precio no se publicó')
    },
  },
  {
    stories: 'HU-074 · a role that does not create plans',
    path: `${workspace}/billing/plans/new`,
    fixture: () =>
      createStudioApiFixture({ memberships: [{ ...activeMembership, roles: ['coach'] }] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Tu rol no crea planes')).toBeVisible()
    },
  },
  {
    stories: 'HU-074 · a plan on its own page, for an owner',
    path: `${workspace}/billing/plans/${MONTHLY_PLAN_ID}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('button', { name: 'Cambiar el precio' })).toBeVisible()
    },
  },
  {
    // The bar with its three actions at once, which is its widest state.
    stories: 'HU-074 · a plan with its name changed and not yet saved, on a phone',
    path: `${workspace}/billing/plans/${MONTHLY_PLAN_ID}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    reveal: async (page) => {
      await page.getByLabel('Nombre').fill('Mensual sin límite')
      await expect(page.getByRole('button', { name: 'Guardar el nombre' })).toBeVisible()
    },
  },
  {
    stories: 'HU-074 · a plan on its own page, for a role that only reads it',
    path: `${workspace}/billing/plans/${MONTHLY_PLAN_ID}`,
    fixture: () =>
      createStudioApiFixture({ memberships: [{ ...activeMembership, roles: ['coach'] }] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(
        page.getByText('Cambiar un plan corresponde a quienes administran los cobros.'),
      ).toBeVisible()
    },
  },
  {
    stories: 'HU-074 · a plan on its own page, on a phone',
    path: `${workspace}/billing/plans/${MONTHLY_PLAN_ID}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-plan-summary]')).toContainText('Versión 2')
    },
  },
  {
    stories: 'HU-074 · a plan that is not this organization’s',
    path: `${workspace}/billing/plans/01991600-e000-7000-8000-000000000999`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos este plan')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/billing/plans/[planId]`, publish a price · HU-075 ---
  {
    stories: 'HU-075 · what replacing the price on sale changes, before the click',
    path: `${workspace}/billing/plans/${MONTHLY_PLAN_ID}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Cambiar el precio' }).click()
      const dialog = page.getByRole('dialog', { name: 'Cambiar el precio' })
      await dialog.getByLabel('Precio en pesos colombianos (COP)').fill('130000')
      await expect(dialog).toContainText('Se retira el precio')
    },
  },
  {
    stories: 'HU-075 · a remote first price, not chargeable yet',
    path: `${workspace}/billing/plans/01991600-e000-7000-8000-000000000003`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Publicar un precio' }).click()
      const dialog = page.getByRole('dialog', { name: 'Publicar un precio' })
      await dialog.getByLabel('Precio en pesos colombianos (COP)').fill('90000')
      await dialog.getByRole('radio', { name: 'Remoto' }).click()
      await expect(dialog).toContainText('todavía no está disponible')
    },
  },
  {
    stories: 'HU-075 · the price on sale, refused on the form',
    path: `${workspace}/billing/plans/${MONTHLY_PLAN_ID}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Cambiar el precio' }).click()
      const dialog = page.getByRole('dialog', { name: 'Cambiar el precio' })
      await dialog.getByRole('button', { name: 'Publicar este precio' }).click()
      await expect(dialog.getByText('Ese precio ya es el que está a la venta.')).toBeVisible()
    },
  },
  {
    stories: 'HU-075 · centavos, refused on the form',
    path: `${workspace}/billing/plans/${MONTHLY_PLAN_ID}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Cambiar el precio' }).click()
      const dialog = page.getByRole('dialog', { name: 'Cambiar el precio' })
      await dialog.getByLabel('Precio en pesos colombianos (COP)').fill('120000,50')
      await dialog.getByRole('button', { name: 'Publicar este precio' }).click()
      await expect(dialog.getByText(/pesos enteros, sin centavos/)).toBeVisible()
    },
  },
  {
    stories: 'HU-075 · the publish refused, said in the dialog',
    path: `${workspace}/billing/plans/${MONTHLY_PLAN_ID}`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.intercept = (request) =>
        request.method === 'POST' && request.path.endsWith('/versions')
          ? { status: 409, body: error('conflict') }
          : undefined
      return fixture
    },
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Cambiar el precio' }).click()
      const dialog = page.getByRole('dialog', { name: 'Cambiar el precio' })
      await dialog.getByLabel('Precio en pesos colombianos (COP)').fill('130000')
      await dialog.getByRole('button', { name: 'Publicar este precio' }).click()
      await expect(dialog).toContainText('No se publicó')
    },
  },
  // --- `/organizations/[id]/billing/plans/[planId]`, retire a price · HU-076 ---
  {
    stories: 'HU-076 · the menu that holds retiring',
    path: `${workspace}/billing/plans/${MONTHLY_PLAN_ID}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.locator('[data-plan-menu]').click()
      await expect(page.getByRole('menuitem', { name: 'Retirar el precio' })).toBeVisible()
    },
  },
  {
    stories: 'HU-076 · both halves of retiring, before the click',
    path: `${workspace}/billing/plans/${MONTHLY_PLAN_ID}`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    reveal: async (page) => {
      await page.locator('[data-plan-menu]').click()
      await page.getByRole('menuitem', { name: 'Retirar el precio' }).click()
      await expect(page.getByRole('alertdialog')).toContainText('no se cancela, no se suspende')
    },
  },
  {
    stories: 'HU-076 · a plan off sale, with nothing to retire',
    path: `${workspace}/billing/plans/01991600-e000-7000-8000-000000000002`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No tiene ningún precio a la venta ahora.')).toBeVisible()
    },
  },
  {
    stories: 'HU-076 · the retirement refused, said in the dialog',
    path: `${workspace}/billing/plans/${MONTHLY_PLAN_ID}`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.intercept = (request) =>
        request.method === 'POST' && request.path.endsWith('/deprecation')
          ? { status: 403, body: error('forbidden') }
          : undefined
      return fixture
    },
    reveal: async (page) => {
      await page.locator('[data-plan-menu]').click()
      await page.getByRole('menuitem', { name: 'Retirar el precio' }).click()
      await page.getByRole('button', { name: 'Retirar ahora' }).click()
      await expect(page.getByRole('alertdialog')).toContainText('No se retiró')
    },
  },
  // --- `/organizations/[id]/billing`, subscriptions · HU-078 ---
  {
    stories: 'HU-078 · who pays, in each of the three states',
    path: `${workspace}/billing`,
    fixture: withEverySubscriptionState,
    settled: async (page) => {
      await settledByHeading(page)
      // Rows on a desktop, cards on a phone: the sweep runs both.
      await expect(page.locator(':is([data-billing-row], [data-billing-card])')).toHaveCount(3)
    },
  },
  {
    stories: 'HU-078 · who pays, on a phone',
    path: `${workspace}/billing`,
    fixture: withEverySubscriptionState,
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-billing-card]')).toHaveCount(3)
    },
  },
  {
    stories: 'HU-078 · nobody pays here yet',
    path: `${workspace}/billing`,
    fixture: () =>
      createStudioApiFixture({ memberships: [activeMembership], organizationSubscriptions: [] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Todavía nadie paga aquí')).toBeVisible()
    },
  },
  {
    stories: 'HU-078 · a state nobody is in',
    path: `${workspace}/billing`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Terminadas' }).click()
      await expect(page.getByText('Ningún plan ha terminado')).toBeVisible()
    },
  },
  {
    stories: 'HU-078 · a name nobody has',
    path: `${workspace}/billing`,
    fixture: withEverySubscriptionState,
    reveal: async (page) => {
      await page.getByLabel('Buscar persona').fill('zzz')
      await expect(page.getByText('Ninguna persona coincide')).toBeVisible()
    },
  },
  {
    // Rows on a desktop, cards on a phone: the menu opens over both.
    stories: 'HU-078 · what a subscription takes, in its menu',
    path: `${workspace}/billing`,
    fixture: withEverySubscriptionState,
    reveal: async (page) => {
      await openSubscriptionMenu(page, 'Al día')
      await expect(page.getByRole('menuitem', { name: 'Pausar el plan' })).toBeVisible()
    },
  },
  {
    stories: 'HU-078 · who pays could not be read',
    path: `${workspace}/billing`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [activeMembership] })
      fixture.intercept = (request) =>
        request.method === 'GET' && request.path.endsWith('/subscriptions')
          ? { status: 503, body: problem('upstream-unavailable', 503) }
          : undefined
      return fixture
    },
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No pudimos cargar los cobros')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/billing`, pause and reactivate · HU-079 ---
  {
    stories: 'HU-079 · what pausing stops, and what it leaves alone',
    path: `${workspace}/billing`,
    fixture: withEverySubscriptionState,
    reveal: async (page) => {
      await openSubscriptionMenu(page, 'Al día')
      await page.getByRole('menuitem', { name: 'Pausar el plan' }).click()
      await expect(page.getByRole('dialog')).toContainText('Qué no cambia')
    },
  },
  {
    stories: 'HU-079 · what reactivating gives back, and what it does not',
    path: `${workspace}/billing`,
    fixture: withEverySubscriptionState,
    viewport: MOBILE,
    reveal: async (page) => {
      await openSubscriptionMenu(page, 'En pausa')
      await page.getByRole('menuitem', { name: 'Reactivar el plan' }).click()
      await expect(page.getByRole('dialog')).toContainText('Lo que cambió durante la pausa')
    },
  },
  {
    stories: 'HU-079 · a pause with no cause to close',
    path: `${workspace}/billing`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organizationSubscriptions: [{ ...activeSubscription, status: 'suspended' }],
        subscriptionOutcome: 'no-cause',
      }),
    reveal: async (page) => {
      await openSubscriptionMenu(page, 'En pausa')
      await page.getByRole('menuitem', { name: 'Reactivar el plan' }).click()
      await page.getByRole('button', { name: 'Reactivar y avisar' }).click()
      await expect(page.locator('[data-billing-error]')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/billing`, end a plan · HU-080 ---
  {
    stories: 'HU-080 · what ending closes, and what stays standing',
    path: `${workspace}/billing`,
    fixture: withEverySubscriptionState,
    reveal: async (page) => {
      await openSubscriptionMenu(page, 'Al día')
      await page.getByRole('menuitem', { name: 'Terminar el plan' }).click()
      await expect(page.getByRole('dialog')).toContainText('Sigue en pie la relación')
    },
  },
  {
    stories: 'HU-080 · ending a paused plan lifts the pause',
    path: `${workspace}/billing`,
    fixture: withEverySubscriptionState,
    viewport: MOBILE,
    reveal: async (page) => {
      await openSubscriptionMenu(page, 'En pausa')
      await page.getByRole('menuitem', { name: 'Terminar el plan' }).click()
      await expect(page.getByRole('dialog')).toContainText('levanta la pausa')
    },
  },
  // --- `/organizations/[id]/organization` · HU-011 ---
  {
    stories: 'HU-011 · the organization and its sites',
    path: `${workspace}/organization`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Allfit Gym SAS')).toBeVisible()
      await expect(sitesRegister(page)).toBeVisible()
    },
  },
  {
    // The same register in its other presentation, which is why both are
    // swept: with the room the sites are a table, and on a phone they are a
    // list that stacks each address under its name. The facts above them
    // reflow here too, from a row of columns to one.
    stories: 'HU-011 · the organization and its sites on a phone',
    path: `${workspace}/organization`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(sitesRegister(page)).toBeVisible()
    },
  },
  {
    // Two absences at once. Neither is an error, and neither may silently
    // remove its row.
    stories: 'HU-011 · an organization with no legal name and no sites',
    path: `${workspace}/organization`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organization: organizationWithoutSites,
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Sin razón social registrada')).toBeVisible()
      await expect(page.getByText('Aún no hay sedes registradas')).toBeVisible()
    },
  },
  {
    stories: 'HU-011 · the organization could not be read',
    path: `${workspace}/organization`,
    fixture: failingFor([activeMembership], /\/organizations\/[^/]+$/),
    settled: async (page) => {
      await expect(page.getByText('No pudimos cargar los datos de tu organización')).toBeVisible()
    },
  },
  {
    // Absent, or not ours to read: the API answers both with the same 404 and
    // this screen is what keeps them indistinguishable.
    stories: 'HU-011 · no organization to show',
    path: `${workspace}/organization`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership], organization: null }),
    settled: async (page) => {
      await expect(page.getByText('No encontramos esta organización')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/organization/sites/new` · HU-009 ---
  {
    stories: 'HU-009 · register a site',
    path: `${workspace}/organization/sites/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await expect(page.getByLabel('Nombre')).toBeVisible()
    },
  },
  {
    stories: 'HU-009 · register a site on a phone',
    path: `${workspace}/organization/sites/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    settled: async (page) => {
      await expect(page.getByLabel('Nombre')).toBeVisible()
    },
  },
  {
    // The form refuses in place rather than sending the person somewhere else:
    // a coach arriving by URL learns why, and where the sites are readable.
    stories: 'HU-009 · a role that does not manage sites',
    path: `/organizations/${secondActiveMembership.organization_id}/organization/sites/new`,
    fixture: () => createStudioApiFixture({ memberships: [secondActiveMembership] }),
    settled: async (page) => {
      await expect(page.getByText('Tu rol no administra las sedes')).toBeVisible()
    },
  },
  {
    // The name is required, and the message has to survive on both viewports.
    stories: 'HU-009 · the site needs a name',
    path: `${workspace}/organization/sites/new`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Registrar sede' }).click()
      await expect(page.getByText('Escribe el nombre de la sede.')).toBeVisible()
    },
  },
  {
    /*
     * The longest text the form allows, on the narrowest screen. Every other
     * site fixture is short enough that the row was never going to break, so
     * this is the only screen that puts the edit link under real pressure.
     */
    stories: 'HU-011 · a site whose name and address fill the field',
    path: `${workspace}/organization`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organization: organizationWithLongSite,
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByRole('link', { name: /^Editar Sede Villavicencio/ })).toBeVisible()
    },
  },
  // --- `/organizations/[id]/organization/sites/[siteId]` · HU-010 ---
  {
    stories: 'HU-010 · edit a site',
    path: `${workspace}/organization/sites/01991600-2000-7000-8000-000000000001`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await expect(page.getByLabel('Nombre')).toHaveValue('Sede Chapinero')
    },
  },
  {
    // The form and the withdrawal panel below it share a column here, so the
    // rule between them carries the whole separation.
    stories: 'HU-010 · edit a site on a phone',
    path: `${workspace}/organization/sites/01991600-2000-7000-8000-000000000001`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    settled: async (page) => {
      await expect(page.getByLabel('Nombre')).toHaveValue('Sede Chapinero')
    },
  },
  {
    // The confirmation carries criterion 1 of the story: what withdrawing does
    // not touch, said to the person about to do it.
    stories: 'HU-010 · confirming a site withdrawal',
    path: `${workspace}/organization/sites/01991600-2000-7000-8000-000000000001`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Retirar de servicio', exact: true }).click()
      await expect(page.getByRole('alertdialog')).toBeVisible()
    },
  },
  {
    // A withdrawn site offers the opposite action, and says what it restores.
    stories: 'HU-010 · putting a withdrawn site back in service',
    path: `${workspace}/organization/sites/01991600-2000-7000-8000-000000000003`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await expect(page.getByRole('button', { name: 'Poner en servicio' })).toBeVisible()
    },
  },
  {
    // A site that is not in this organization, whether it never existed or
    // belongs to another: the screen cannot tell, and neither may the reader.
    stories: 'HU-010 · the site is not there',
    path: `${workspace}/organization/sites/01991600-2000-7000-8000-000000000999`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await expect(page.getByText('No encontramos esta sede')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/organization/edit` · HU-008 ---
  {
    stories: 'HU-008 · update the organization',
    path: `${workspace}/organization/edit`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await expect(page.getByLabel('Nombre')).toHaveValue('Allfit Gym')
    },
  },
  {
    // Three fields and two actions in one column: the measure and the rhythm
    // between the fields are the whole layout here.
    stories: 'HU-008 · update the organization on a phone',
    path: `${workspace}/organization/edit`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    viewport: MOBILE,
    settled: async (page) => {
      await expect(page.getByLabel('Nombre')).toHaveValue('Allfit Gym')
    },
  },
  {
    // A gym has no transition out, so the type reads as a settled value with its
    // reason — a different shape from the field below.
    stories: 'HU-008 · a type that cannot change',
    path: `${workspace}/organization/edit`,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await expect(page.getByText('El tipo ya no se puede cambiar desde aquí')).toBeVisible()
    },
  },
  {
    // The one organization that can still become something else, so the only
    // state in which the type is a control at all.
    stories: 'HU-008 · a type that can still move',
    path: `${workspace}/organization/edit`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        organization: structuredClone(professionalPracticeOrganization),
      }),
    settled: async (page) => {
      await expect(page.getByRole('combobox')).toBeVisible()
    },
  },
  {
    // The refusal, which is a different screen from the form: a role that reads
    // these data but does not change them.
    stories: 'HU-008 · a role that does not manage the organization',
    path: `/organizations/${secondActiveMembership.organization_id}/organization/edit`,
    fixture: () => createStudioApiFixture({ memberships: [secondActiveMembership] }),
    settled: async (page) => {
      await expect(page.getByText('Tu rol no administra la organización')).toBeVisible()
    },
  },
  {
    stories: 'organization · verifying your access',
    path: workspace,
    fixture: stall('/studio/v1/me/memberships'),
    hasHeading: false,
    settled: async (page) => {
      await expect(page.getByText('Comprobando tu acceso…')).toBeVisible()
    },
  },
  {
    stories: 'organization · the membership was revoked',
    path: workspace,
    fixture: failing('/studio/v1/me/memberships', 403, 'forbidden'),
  },
  {
    stories: 'organization · the access check failed',
    path: workspace,
    fixture: failing('/studio/v1/me/memberships', 500, 'upstream-error'),
  },
  {
    stories: 'organization · the access check failed over a loaded workspace',
    path: workspace,
    fixture: withFailingRevalidation,
    settled: async (page) => {
      await settledByHeading(page)
      // The context revalidates on pageshow, but ignores one within a second
      // of the last verification.
      await page.waitForTimeout(1100)
      await page.evaluate(() => window.dispatchEvent(new Event('pageshow')))
      await expect(page.getByText('No pudimos comprobar tu acceso')).toBeVisible()
    },
  },

  // --- `/account` · one route, five views -------------------------------------
  { stories: 'HU-005 · professional profile', path: '/account', fixture: withProfile },
  {
    stories: 'HU-005 · declared credentials',
    path: '/account',
    fixture: withProfile,
    reveal: async (page) => {
      await page.getByRole('tab', { name: 'Perfil' }).click()
    },
  },
  {
    stories: 'HU-006 · the memberships you hold',
    path: '/account',
    fixture: withProfile,
    reveal: async (page) => {
      await page.getByRole('tab', { name: 'Vinculaciones' }).click()
      await expect(page.getByText('Vinculaciones activas')).toBeVisible()
    },
  },
  {
    /*
     * HU-022. The two cards together are the state worth sweeping: one offers
     * the action and the other explains, in the footer where the button would
     * be, why an owner has none. A card whose footer holds a paragraph and one
     * whose footer holds a full-width button sit side by side here, which is
     * where a mismatched footer would show.
     */
    stories: 'HU-022 · the memberships you may leave',
    path: '/account',
    fixture: withAResignableMembership,
    reveal: async (page) => {
      await page.getByRole('tab', { name: 'Vinculaciones' }).click()
      await expect(page.getByRole('button', { name: 'Renunciar a la vinculación' })).toBeVisible()
      await expect(page.getByText(/transferir la propiedad/)).toBeVisible()
    },
  },
  {
    /*
     * HU-022, the dialog. A coach is the state worth sweeping: only a coach
     * leaves clients with nobody attending them, so only this one draws the
     * long warning. Resigning with no clients shows a single short line.
     */
    stories: 'HU-022 · the warning before leaving an organization',
    path: '/account',
    fixture: withAResignableMembership,
    reveal: async (page) => {
      await page.getByRole('tab', { name: 'Vinculaciones' }).click()
      await page.getByRole('button', { name: 'Renunciar a la vinculación' }).click()
      await expect(page.getByText(/sin profesional responsable/)).toBeVisible()
    },
  },
  {
    // Not a failed load: the account is on screen and stays there. Retiring a
    // credential is what asks for the account again, so that is the read that
    // fails here — the person acted, and the answer never arrived.
    stories: 'HU-005 · the account could not be refreshed',
    path: '/account',
    fixture: () => {
      // Tied to the retirement rather than to a request count: the screen reads
      // the account more than once while it mounts, and failing the second read
      // would break the load instead of the refresh that follows the command.
      let retired = false
      return createStudioApiFixture({
        me: {
          profile: { ...professionalProfile, credentials: [professionalCredential] },
          memberships: [activeMembership],
        },
        memberships: [activeMembership],
        intercept: (request) => {
          if (request.method === 'POST' && request.path.endsWith('/retirement')) {
            retired = true
            return undefined
          }
          return retired && request.method === 'GET' && request.path === '/studio/v1/me'
            ? { status: 503, body: error('upstream-unavailable') }
            : undefined
        },
      })
    },
    reveal: async (page) => {
      await page.getByRole('tab', { name: 'Perfil' }).click()
      await page.getByRole('button', { name: 'Retirar', exact: true }).click()
      await page.getByRole('button', { name: 'Retirar credencial' }).click()
      await expect(page.getByText('No pudimos actualizar tu cuenta')).toBeVisible()
    },
  },
  {
    // The only failure the product shows inside a dialog: the draft stays, so
    // the person does not lose what they typed.
    stories: 'HU-005 · the credential revision could not be saved',
    path: '/account',
    fixture: () =>
      createStudioApiFixture({
        me: {
          profile: { ...professionalProfile, credentials: [professionalCredential] },
          memberships: [activeMembership],
        },
        memberships: [activeMembership],
        intercept: (request) =>
          request.method === 'POST' && request.path.endsWith('/revisions')
            ? { status: 503, body: error('upstream-unavailable') }
            : undefined,
      }),
    reveal: async (page) => {
      await page.getByRole('tab', { name: 'Perfil' }).click()
      await page.getByRole('button', { name: 'Crear revisión' }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('button', { name: 'Crear revisión' }).click()
      await expect(dialog.getByText('No pudimos guardar')).toBeVisible()
    },
  },
  {
    // Retiring is the one credential action that cannot be undone from the
    // screen, so it asks first. The dialog is also where issue #42's question
    // about `AlertDialogHeader` spacing becomes answerable.
    stories: 'HU-005 · confirming a credential retirement',
    path: '/account',
    fixture: withProfile,
    reveal: async (page) => {
      await page.getByRole('tab', { name: 'Perfil' }).click()
      await page.getByRole('button', { name: 'Retirar', exact: true }).click()
      await expect(page.getByText('¿Retirar esta credencial?')).toBeVisible()
    },
  },
  {
    stories: 'HU-005 · no credentials declared yet',
    path: '/account',
    fixture: withProfileAndNoCredentials,
    reveal: async (page) => {
      await page.getByRole('tab', { name: 'Perfil' }).click()
      await expect(page.getByText('Aún no has declarado credenciales')).toBeVisible()
    },
  },
  {
    stories: 'HU-006 · no memberships left',
    path: '/account',
    fixture: withoutActiveSpaces,
    reveal: async (page) => {
      await page.getByRole('tab', { name: 'Vinculaciones' }).click()
      await expect(page.getByText('Aún no tienes vinculaciones')).toBeVisible()
    },
  },
  {
    // HU-005 keeps professional setup dormant until the person opts in.
    stories: 'HU-005 · professional setup is dormant',
    path: '/account',
    fixture: withoutProfile,
  },
  {
    stories: 'HU-005 · configure the professional profile',
    path: '/account',
    fixture: withoutProfile,
    reveal: async (page) => {
      // The invitation lives in the profile tab now, and the form replaces it
      // inside that same tab: the page keeps its one heading throughout.
      await page.getByRole('tab', { name: 'Perfil' }).click()
      await page.getByRole('button', { name: 'Crear mi perfil profesional' }).click()
      await expect(page.getByRole('heading', { name: 'Tu presentación' })).toBeVisible()
    },
  },
  // The two waits on this route. Neither was in the inventory, so neither had
  // been swept or looked at, and production showed them as a bare spinner and a
  // paragraph against the left edge.
  {
    stories: 'HU-005 · opening the account',
    path: '/account',
    fixture: stall('/studio/v1/me'),
    hasHeading: false,
    settled: async (page) => {
      await expect(page.getByText('Reuniendo tus espacios y opciones personales…')).toBeVisible()
    },
  },
  {
    stories: 'HU-005 · gathering the professional catalogues',
    path: '/account',
    fixture: () =>
      createStudioApiFixture({
        me: { profile: null, memberships: [activeMembership] },
        memberships: [activeMembership],
        intercept: async (request) => {
          if (request.path === '/studio/v1/professional-specialties') {
            await new Promise((resolve) => setTimeout(resolve, 15_000))
          }
          return undefined
        },
      }),
    hasHeading: false,
    reveal: async (page) => {
      await page.getByRole('tab', { name: 'Perfil' }).click()
      await page.getByRole('button', { name: 'Crear mi perfil profesional' }).click()
      await expect(page.getByText('Reuniendo especialidades y tipos de credencial…')).toBeVisible()
      // One status at a time: the refresh line fired during the first load too.
      await expect(page.getByText('Actualizando tu cuenta…')).toBeHidden()
    },
  },

  // --- the team section -------------------------------------------------------
  { stories: 'HU-017 · team directory', path: `${workspace}/team`, fixture: memberOfTwo },
  {
    // HU-019. The dialog open, which is the state worth looking at: the
    // sentence under the picker is the only place that says a role gives
    // access to nobody's data.
    stories: 'HU-019 · the warning before giving somebody a role',
    path: `${workspace}/team`,
    fixture: memberOfTwo,
    reveal: async (page) => {
      // Two clicks since `STUDIO-85`: the grant moved into the row's action
      // menu when revoking arrived beside it.
      await page
        .getByRole('button', { name: /^Acciones sobre/ })
        .first()
        .click()
      await page.getByRole('menuitem', { name: 'Añadir rol' }).click()
      await expect(page.getByText(/Un rol no da acceso a los datos de nadie/)).toBeVisible()
    },
  },
  {
    /*
     * HU-020. The state worth sweeping is the dialog with **coach** picked,
     * because that is the one that carries the consequence nobody guesses: the
     * clients go, what they authorized stays, and giving the role back does not
     * bring them. Any other role shows the opposite sentence and a shorter box.
     */
    stories: 'HU-020 · the warning before taking a role back',
    path: `${workspace}/team`,
    fixture: teamWithARevocableRole,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Acciones sobre Camilo Restrepo' }).click()
      await page.getByRole('menuitem', { name: 'Retirar rol' }).click()
      await page.getByRole('combobox', { name: 'Rol' }).click()
      await page.getByRole('option', { name: 'Coach' }).click()
      await expect(page.getByText(/dejan de estar a su cargo/)).toBeVisible()
    },
  },
  {
    /*
     * HU-021. A coach is the state worth sweeping: only a coach leaves clients
     * without anybody attending them, so only this one draws the long warning.
     * Ending a staff member's membership shows a single short line.
     */
    stories: 'HU-021 · the warning before ending a membership',
    path: `${workspace}/team`,
    fixture: teamWithARevocableRole,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Acciones sobre Camilo Restrepo' }).click()
      await page.getByRole('menuitem', { name: 'Dar de baja' }).click()
      await expect(page.getByText(/sin profesional responsable/)).toBeVisible()
    },
  },
  {
    // A register renders a card list instead of its table when its own
    // container has no room for one, which a phone never does. The two are
    // separate markup rather than one behind a CSS toggle.
    stories: 'HU-017 · team directory as cards',
    path: `${workspace}/team`,
    fixture: memberOfTwo,
    viewport: MOBILE,
  },
  {
    // A coach keeps the section and is told why it is shut, rather than losing
    // the link and finding the same label lead somewhere else.
    stories: 'HU-017 · team directory a coach may not read',
    path: `/organizations/${secondActiveMembership.organization_id}/team`,
    fixture: asCoach,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No tienes acceso a este directorio')).toBeVisible()
    },
  },
  {
    // Reached by opening either invitation URL: `/new` redirects here, because
    // there is no form to show a role that cannot propose one.
    stories: 'HU-015 · invitations a coach may not read',
    path: `/organizations/${secondActiveMembership.organization_id}/team?tab=invitations`,
    fixture: asCoach,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No puedes consultar las invitaciones')).toBeVisible()
    },
  },
  {
    stories: 'HU-017 · the team directory while it loads',
    path: `${workspace}/team`,
    fixture: stallingFor([activeMembership], /\/organizations\/[^/]+\/memberships$/),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Cargando integrantes')).toBeVisible()
    },
  },
  {
    stories: 'HU-015 · the invitation register while it loads',
    path: `${workspace}/team?tab=invitations`,
    fixture: stallingFor([activeMembership], /\/organizations\/[^/]+\/invitations$/),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Cargando invitaciones')).toBeVisible()
    },
  },
  {
    stories: 'HU-017 · the team directory could not be read',
    path: `${workspace}/team`,
    fixture: failingFor([activeMembership], /\/organizations\/[^/]+\/memberships$/),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No pudimos cargar el equipo')).toBeVisible()
    },
  },
  { stories: 'HU-018 · role catalog', path: `${workspace}/team?tab=roles`, fixture: memberOfTwo },
  {
    stories: 'HU-018 · the role catalog could not be read',
    path: `${workspace}/team?tab=roles`,
    fixture: failingFor([activeMembership], /\/organizations\/[^/]+\/roles$/),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No pudimos cargar los roles')).toBeVisible()
    },
  },
  {
    stories: 'HU-016 · confirming an invitation revocation',
    path: `${workspace}/team?tab=invitations`,
    fixture: withIssuedInvitations,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Revocar' }).first().click()
      await expect(page.getByText('¿Revocar esta invitación?')).toBeVisible()
    },
  },
  {
    stories: 'HU-015 · the invitation register could not be read',
    path: `${workspace}/team?tab=invitations`,
    fixture: failingFor([activeMembership], /\/organizations\/[^/]+\/invitations$/),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No pudimos cargar las invitaciones')).toBeVisible()
    },
  },
  {
    stories: 'HU-018 · the role catalog was refused',
    path: `${workspace}/team?tab=roles`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        intercept: (request) =>
          request.path.endsWith('/roles') ? { status: 403, body: error('forbidden') } : undefined,
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No puedes consultar estos roles')).toBeVisible()
    },
  },
  {
    stories: 'HU-015 / HU-016 · issued invitations',
    path: `${workspace}/team?tab=invitations`,
    fixture: withIssuedInvitations,
  },
  {
    // Six columns never fit a phone, so the register renders as cards —
    // separate markup, like the directory's, not one behind a toggle.
    stories: 'HU-015 / HU-016 · issued invitations as cards',
    path: `${workspace}/team?tab=invitations`,
    fixture: withIssuedInvitations,
    viewport: MOBILE,
  },
  {
    // A dialog over the invitations since the form's two fields stopped
    // earning a screen; the old address redirects here and opens it.
    stories: 'HU-014 · invite a teammate',
    path: `${workspace}/team?tab=invitations&new=1`,
    fixture: memberOfTwo,
    settled: async (page) => {
      await expect(page.getByRole('dialog', { name: 'Nueva invitación' })).toBeVisible()
    },
  },

  // --- the two screens the framework used to answer for us -------------------
  {
    // Reachable by a typo, a stale bookmark or an old link. Until this screen
    // existed Next answered with its own unstyled English page.
    stories: 'entry · an address that matches no screen',
    path: '/una-direccion-que-no-existe',
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    settled: async (page) => {
      await expect(
        page.getByRole('heading', { level: 1, name: 'Esta página no existe' }),
      ).toBeVisible()
    },
  },
  {
    // A payload the screen dereferences while rendering, which is what an error
    // boundary is for. Without one the framework answered here too.
    stories: 'entry · a screen that failed while rendering',
    path: invitationWithToken,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        intercept: (request) =>
          request.path === '/studio/v1/invitations/resolve'
            ? { status: 200, body: { id: 'x', status: 'pending', organization: null, intents: [] } }
            : undefined,
      }),
    settled: async (page) => {
      await expect(
        page.getByRole('heading', { level: 1, name: 'No pudimos mostrar esta página' }),
      ).toBeVisible()
    },
  },

  // --- HU-002 · the screens the session guard puts in front of the app --------
  // `session-logout.spec.ts` proves all five behave correctly, but none of them
  // had ever gone through the three sweeps. One entry per rendering: the end
  // reason swaps a single sentence and nothing else a sweep can measure, and
  // that wording is already asserted per reason in the spec.
  {
    stories: 'HU-002 · the remote logout could not be confirmed',
    path: '/es?logout=partial',
    fixture: () => createStudioApiFixture({ signedOut: true }),
    settled: async (page) => {
      await expect(page.getByText('La sesión se cerró en este equipo')).toBeVisible()
    },
  },
  {
    stories: 'HU-002 · a sign-in that outlived its ten-minute state',
    path: '/es?access=expired',
    fixture: () => createStudioApiFixture({ signedOut: true }),
    settled: async (page) => {
      await expect(page.getByText('El acceso tardó demasiado')).toBeVisible()
    },
  },
  {
    stories: 'HU-002 · closing your session in this tab',
    path: workspace,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    // The workspace keeps its heading but goes `inert`, which withdraws it from
    // the accessibility tree on purpose. Demanding a heading here would be
    // demanding the screen expose what it is deliberately hiding; the live
    // region carrying "Cerrando tu sesión…" is what speaks for this state.
    hasHeading: false,
    reveal: async (page) => {
      // The logout POST *is* the navigation away, so neutralising the submit is
      // what holds this state on screen long enough to measure it.
      await page.evaluate(() => {
        HTMLFormElement.prototype.submit = function holdLogout() {
          document.documentElement.dataset.logoutPending = 'true'
        }
      })
      // Below the sidebar's breakpoint the control lives inside the collapsed
      // navigation, so reaching it is one click further on a phone.
      const logout = page.getByRole('button', { name: 'Cerrar sesión' })
      if (!(await logout.isVisible())) {
        await page.getByRole('button', { name: 'Abrir o cerrar navegación' }).click()
        await expect(logout).toBeVisible()
      }
      await logout.click()
      await expect(page.getByRole('status')).toHaveText('Cerrando tu sesión…')
    },
  },
  {
    stories: 'HU-002 · the session was closed in another tab',
    path: workspace,
    fixture: withStalledVerification,
    reveal: async (page) => {
      await page.evaluate((key) => {
        localStorage.setItem(
          key,
          JSON.stringify({ version: 1, status: 'ended', endedAt: Date.now(), reason: 'manual' }),
        )
      }, SESSION_STORAGE_KEY)
      /*
       * Writing storage from the tab that owns it fires no event, so the guard's
       * cross-tab listener has to be handed the one the browser sends elsewhere
       * — and it is sent until it lands. The server already renders the
       * heading, so `settled` says nothing about whether React has attached
       * that listener, and an event sent before it exists is lost for good.
       */
      await expect(async () => {
        await page.evaluate(
          (key) => window.dispatchEvent(new StorageEvent('storage', { key })),
          SESSION_STORAGE_KEY,
        )
        await expect(page.locator('[data-session-closing]')).toBeVisible({ timeout: 250 })
      }).toPass({ timeout: 10_000 })
    },
  },
  {
    stories: 'HU-002 · complete the close before signing in again',
    path: workspace,
    fixture: () => createStudioApiFixture({ memberships: [activeMembership] }),
    setup: endedSession('manual'),
    settled: async (page) => {
      await expect(page.getByRole('heading', { name: 'Tu sesión está protegida' })).toBeVisible()
    },
  },
  {
    stories: 'HU-002 · the close could not be verified',
    path: workspace,
    fixture: failing('/studio/v1/session', 503, 'upstream-unavailable'),
    setup: endedSession('inactivity'),
    settled: async (page) => {
      await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible()
    },
  },
  // --- `/organizations/[id]/historical-access-cases` · HU-061 ---
  {
    stories: 'HU-061 · the cases, open, expired and closed',
    path: `${workspace}/historical-access-cases`,
    fixture: withEveryCaseState,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-historical-case]')).toHaveCount(3)
    },
  },
  {
    stories: 'HU-061 · the cases, on a phone',
    path: `${workspace}/historical-access-cases`,
    fixture: withEveryCaseState,
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-historical-case]')).toHaveCount(3)
    },
  },
  {
    stories: 'HU-061 · no case opened yet',
    path: `${workspace}/historical-access-cases`,
    fixture: withEndedRelationship,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('Todavía no se ha abierto ningún caso')).toBeVisible()
    },
  },
  {
    stories: 'HU-061 · a coach no case names',
    path: `${workspace}/historical-access-cases`,
    fixture: () =>
      createStudioApiFixture({ memberships: [{ ...activeMembership, roles: ['coach'] }] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No tienes casos')).toBeVisible()
    },
  },
  {
    stories: 'HU-061 · the cases could not be read',
    path: `${workspace}/historical-access-cases`,
    fixture: failingFor([activeMembership], /\/historical-access-cases$/),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No pudimos cargar los casos')).toBeVisible()
    },
  },
  {
    stories: 'HU-061 · opening a case',
    path: `${workspace}/historical-access-cases/new`,
    fixture: withEndedRelationship,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Elegir a Bruno Bello' }).click()
      await expect(page.getByRole('radio', { name: 'Diana Entrante' })).toBeVisible()
    },
  },
  {
    stories: 'HU-061 · opening a case, on a phone',
    path: `${workspace}/historical-access-cases/new`,
    fixture: withEndedRelationship,
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-historical-case-picker-results] li')).toHaveCount(1)
    },
  },
  {
    stories: 'HU-061 · what the form still needs',
    path: `${workspace}/historical-access-cases/new`,
    fixture: withEndedRelationship,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Abrir el caso' }).click()
      await expect(page.getByText('Elige cuántas horas dura el caso.')).toBeVisible()
    },
  },
  {
    stories: 'HU-061 · a case refused, with both causes',
    path: `${workspace}/historical-access-cases/new`,
    fixture: () => {
      const fixture = withEndedRelationship()
      fixture.historicalOpenOutcome = 'conflict'
      return fixture
    },
    reveal: fillAndOpenCase('[data-historical-case-error]'),
  },
  {
    stories: 'HU-061 · signing in again before opening',
    path: `${workspace}/historical-access-cases/new`,
    fixture: () => {
      const fixture = withEndedRelationship()
      fixture.historicalOpenOutcome = 'reauthenticate'
      return fixture
    },
    viewport: MOBILE,
    reveal: fillAndOpenCase('[data-historical-case-reauthenticate]'),
  },
  {
    stories: 'HU-061 · the form brought back after signing in again',
    path: `${workspace}/historical-access-cases/new`,
    fixture: withEndedRelationship,
    setup: async (page) => {
      await page.addInitScript((organizationId) => {
        sessionStorage.setItem(
          'allfit-historical-case-draft:v1',
          JSON.stringify({
            organizationId,
            savedAt: Date.now(),
            draft: {
              relationship: {
                id: '01991600-7000-7000-8000-000000000102',
                name: 'Bruno Bello',
                endedAt: '2025-06-30T22:41:19.204Z',
              },
              authorized: null,
              purpose: 'legal_or_regulatory_obligation',
              reference: 'OF-2026-0042',
              justification: 'Requerimiento de la Superintendencia.',
              hours: 6,
            },
          }),
        )
      }, activeMembership.organization_id)
    },
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-historical-case-restored]')).toBeVisible()
    },
  },
  {
    stories: 'HU-061 · a role that opens no case',
    path: `${workspace}/historical-access-cases/new`,
    fixture: () =>
      createStudioApiFixture({ memberships: [{ ...activeMembership, roles: ['coach'] }] }),
    settled: async (page) => {
      await expect(page.getByText('Tu rol no abre casos')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/historical-access-cases/[caseId]` · HU-062 ---
  {
    stories: 'HU-062 · her history up to the cut',
    path: readingPath(openHistoricalCase.id),
    fixture: withEveryCaseState,
    settled: settledReading(3),
  },
  {
    stories: 'HU-062 · her history, on a phone',
    path: readingPath(openHistoricalCase.id),
    fixture: withEveryCaseState,
    viewport: MOBILE,
    settled: settledReading(3),
  },
  {
    stories: 'HU-062 · a refused read, drawn as nothing',
    path: readingPath(openHistoricalCase.id),
    fixture: () => {
      const fixture = withEveryCaseState()
      fixture.frozenRefused = ['body-progress']
      fixture.frozenGoalVersions = []
      return fixture
    },
    settled: async (page) => {
      await settledReading(3)(page)
      await expect(page.locator('[data-historical-reading-nothing]')).toHaveCount(2)
    },
  },
  {
    stories: 'HU-062 · signing in again before reading',
    path: readingPath(openHistoricalCase.id),
    fixture: () => {
      const fixture = withEveryCaseState()
      fixture.historicalReadOutcome = 'reauthenticate'
      return fixture
    },
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-historical-reading-reauthenticate]')).toBeVisible()
    },
  },
  {
    stories: 'HU-062 · a case that no longer serves',
    path: readingPath(expiredHistoricalCase.id),
    fixture: withEveryCaseState,
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-historical-reading-gone]')).toBeVisible()
    },
  },
  {
    stories: 'HU-062 · the history could not be opened',
    path: readingPath(openHistoricalCase.id),
    fixture: () => {
      const fixture = withEveryCaseState()
      fixture.intercept = (request) =>
        /\/historical-relationships\/[^/]+$/.test(request.path)
          ? { status: 503, body: problem('upstream-unavailable', 503) }
          : undefined
      return fixture
    },
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No pudimos abrir el historial')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/historical-access-cases`, closing · HU-063 ---
  {
    stories: 'HU-063 · closing a case: what stays, and that it never reopens',
    path: `${workspace}/historical-access-cases`,
    fixture: withEveryCaseState,
    reveal: openCloseDialog,
  },
  {
    stories: 'HU-063 · closing a case, on a phone',
    path: `${workspace}/historical-access-cases`,
    fixture: withEveryCaseState,
    viewport: MOBILE,
    reveal: openCloseDialog,
  },
  {
    stories: 'HU-063 · a close refused inside the dialog',
    path: `${workspace}/historical-access-cases`,
    fixture: () => {
      const fixture = withEveryCaseState()
      fixture.historicalCloseOutcome = 'forbidden'
      return fixture
    },
    reveal: async (page) => {
      await openCloseDialog(page)
      await page.getByRole('button', { name: 'Cerrar ahora' }).click()
      await expect(page.locator('[data-historical-case-close-error]')).toBeVisible()
    },
  },
  {
    stories: 'HU-063 · a case just closed',
    path: `${workspace}/historical-access-cases`,
    fixture: withEveryCaseState,
    reveal: async (page) => {
      await openCloseDialog(page)
      await page.getByRole('button', { name: 'Cerrar ahora' }).click()
      await expect(page.locator('[data-historical-cases-outcome]')).toContainText('Cerraste')
    },
  },
  {
    stories: 'HU-063 · closed for her, or for the member it named',
    path: `${workspace}/historical-access-cases`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [activeMembership],
        historicalCases: [
          { ...closedHistoricalCase, closed_reason: 'grant_revoked', closed_by: null },
          {
            ...closedHistoricalCase,
            id: '01991600-7000-7000-8000-0000000000c4',
            closed_reason: 'membership_ineligible',
            closed_by: null,
          },
        ],
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('dejó de poder recibirlo')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/clients/people/[personId]/health-context` · HU-053 ---
  {
    // Every section at once: what affects her today, a recovery and what ended.
    stories: 'HU-053 · her health context, sorted by what holds today',
    path: `${clientCardPath}/health-context`,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-health-section]')).toHaveCount(3)
    },
  },
  {
    // A version that carries the type and the dates only: shorter rows, nothing filled in.
    stories: 'HU-053 · a version that leaves out her words, the area and the origin',
    path: `${clientCardPath}/health-context`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientHealthContext: narrowHealthContext,
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-health-claim]')).toHaveCount(4)
    },
  },
  {
    stories: 'HU-053 · the category shared with nothing in it',
    path: `${clientCardPath}/health-context`,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], clientHealthContext: [] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No hay nada de su contexto de salud')).toBeVisible()
    },
  },
  {
    stories: 'HU-053 · without the health permission in force',
    path: `${clientCardPath}/health-context`,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], clientHealthContext: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No te autorizó su contexto de salud')).toBeVisible()
    },
  },
  {
    stories: 'HU-053 · a health context the caller does not attend',
    path: `${clientCardPath}/health-context`,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership], clientCard: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos este contexto de salud')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/clients/people/[personId]/body-progress` · HU-052 ---
  {
    // Three days of measurements and two photos, none of them open yet.
    stories: 'HU-052 · her measurements by day, and the photos she shows',
    path: `${clientCardPath}/body-progress`,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-body-photo]')).toHaveCount(2)
    },
  },
  {
    stories: 'HU-052 · one photo open',
    path: `${clientCardPath}/body-progress`,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Ver la foto' }).first().click()
      await expect(page.locator('[data-authorized-photo-image]')).toBeVisible()
    },
  },
  {
    // The one answer for a photo gone, a revoked permission or an ended relationship.
    stories: 'HU-052 · a photo it cannot show',
    path: `${clientCardPath}/body-progress`,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], bodyPhotoOutcome: 'unavailable' }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Ver la foto' }).first().click()
      await expect(page.getByText('No podemos mostrar esta foto')).toBeVisible()
    },
  },
  {
    stories: 'HU-052 · the category shared with nothing in it',
    path: `${clientCardPath}/body-progress`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientBodyProgress: [],
        clientBodyPhotos: [],
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No hay nada de su progreso corporal')).toBeVisible()
    },
  },
  {
    stories: 'HU-052 · without the body permission in force',
    path: `${clientCardPath}/body-progress`,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], clientBodyProgress: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No te autorizó su progreso corporal')).toBeVisible()
    },
  },
  {
    stories: 'HU-052 · a body progress the caller does not attend',
    path: `${clientCardPath}/body-progress`,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership], clientCard: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos este progreso corporal')).toBeVisible()
    },
  },
  // --- `/organizations/[id]/clients/people/[personId]/nutrition` · HU-068 ---
  {
    // Her last seven days, pinned so they hold the fixture's meals: two days, four meals.
    stories: 'HU-068 · her meals of the last seven days, by her day',
    path: `${clientCardPath}/nutrition`,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    setup: pinNutritionClock,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-nutrition-meal]')).toHaveCount(4)
    },
  },
  {
    stories: 'HU-068 · her meals, on a phone',
    path: `${clientCardPath}/nutrition`,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    viewport: MOBILE,
    setup: pinNutritionClock,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-nutrition-meal]')).toHaveCount(4)
    },
  },
  {
    // The day and the foods' names only: shorter meals, nothing filled in.
    stories: 'HU-068 · a version that leaves out the type, the hour and the amounts',
    path: `${clientCardPath}/nutrition`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientNutritionMeals: narrowNutritionMeals,
      }),
    setup: pinNutritionClock,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-nutrition-meal]')).toHaveCount(4)
    },
  },
  {
    stories: 'HU-068 · a range the form refuses before reading',
    path: `${clientCardPath}/nutrition`,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    setup: pinNutritionClock,
    reveal: async (page) => {
      await page.getByLabel('Desde').fill(typed('2026-06-01'))
      await page.getByRole('button', { name: 'Consultar' }).click()
      await expect(page.getByText('Puedes consultar hasta 31 días seguidos.')).toBeVisible()
    },
  },
  {
    stories: 'HU-068 · days with nothing to show',
    path: `${clientCardPath}/nutrition`,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], clientNutritionMeals: [] }),
    setup: pinNutritionClock,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No hay comidas suyas que podamos mostrarte')).toBeVisible()
    },
  },
  {
    stories: 'HU-068 · without the meals permission in force',
    path: `${clientCardPath}/nutrition`,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], clientNutritionMeals: null }),
    setup: pinNutritionClock,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No te autorizó su registro de comidas')).toBeVisible()
    },
  },
  {
    stories: 'HU-068 · meals the caller does not attend',
    path: `${clientCardPath}/nutrition`,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership], clientCard: null }),
    setup: pinNutritionClock,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos este registro de comidas')).toBeVisible()
    },
  },
  // --- the same screen, its days added up · HU-069 ---
  {
    // A version without nutrients: each day keeps its count, and no total is drawn.
    stories: 'HU-069 · her days counted, with the totals withheld',
    path: `${clientCardPath}/nutrition`,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], nutritionTotalsShared: false }),
    setup: pinNutritionClock,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-nutrition-summary-day]')).toHaveCount(2)
    },
  },
  {
    stories: 'HU-069 · totals that could not be added up, above her meals',
    path: `${clientCardPath}/nutrition`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [holderMembership] })
      fixture.intercept = (request) =>
        request.path.endsWith('/nutrition/daily-summaries')
          ? { status: 503, body: problem('upstream-unavailable', 503) }
          : undefined
      return fixture
    },
    setup: pinNutritionClock,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-nutrition-summary-failure]')).toBeVisible()
    },
  },
  // --- the same screen, the photo of a meal · HU-072 ---
  {
    stories: 'HU-072 · one meal photo open',
    path: `${clientCardPath}/nutrition`,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership] }),
    setup: pinNutritionClock,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Ver la foto' }).first().click()
      await expect(page.locator('[data-authorized-photo-image]')).toBeVisible()
    },
  },
  {
    // The one answer for a photo gone, a revoked permission or an ended relationship.
    stories: 'HU-072 · a meal photo it cannot show',
    path: `${clientCardPath}/nutrition`,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], mealPhotoOutcome: 'unavailable' }),
    viewport: MOBILE,
    setup: pinNutritionClock,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Ver la foto' }).first().click()
      await expect(page.getByText('No podemos mostrar esta foto')).toBeVisible()
    },
  },
  // --- the goals this relationship proposed her · HU-070 ---
  {
    stories: 'HU-070 · what this relationship proposed, and the goal she follows',
    path: `${clientCardPath}/nutrition-goals`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientCard: goalSharingClientCard,
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-nutrition-goal]')).toHaveCount(3)
    },
  },
  {
    stories: 'HU-070 · what this relationship proposed, on a phone',
    path: `${clientCardPath}/nutrition-goals`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientCard: goalSharingClientCard,
      }),
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-nutrition-goal]')).toHaveCount(3)
    },
  },
  {
    stories: 'HU-070 · nothing proposed yet',
    path: `${clientCardPath}/nutrition-goals`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientCard: goalSharingClientCard,
        clientNutritionGoals: [],
        clientActiveNutritionGoal: null,
      }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-nutrition-goals-nothing]')).toBeVisible()
    },
  },
  {
    stories: 'HU-070 · goals she does not share',
    path: `${clientCardPath}/nutrition-goals`,
    fixture: () =>
      createStudioApiFixture({ memberships: [holderMembership], clientNutritionGoals: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No te autorizó sus objetivos nutricionales')).toBeVisible()
    },
  },
  {
    stories: 'HU-070 · goals of a client the caller does not attend',
    path: `${clientCardPath}/nutrition-goals`,
    fixture: () => createStudioApiFixture({ memberships: [holderMembership], clientCard: null }),
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.getByText('No encontramos sus objetivos nutricionales')).toBeVisible()
    },
  },
  {
    stories: 'HU-070 · goals that could not be read',
    path: `${clientCardPath}/nutrition-goals`,
    fixture: () => {
      const fixture = createStudioApiFixture({ memberships: [holderMembership] })
      fixture.intercept = (request) =>
        request.path.endsWith('/nutrition/goals/versions')
          ? { status: 503, body: problem('upstream-unavailable', 503) }
          : undefined
      return fixture
    },
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-nutrition-goals-failure]')).toBeVisible()
    },
  },
  // --- the same screen, proposing her goals · HU-071 ---
  {
    stories: 'HU-071 · what proposing still needs',
    path: `${clientCardPath}/nutrition-goals`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientCard: goalSharingClientCard,
      }),
    viewport: MOBILE,
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-nutrition-goal-blockers]')).toBeVisible()
    },
  },
  {
    stories: 'HU-071 · the proposal, replacing the one still waiting',
    path: `${clientCardPath}/nutrition-goals`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientCard: goalSharingClientCard,
        me: nutritionProfessionalMe,
      }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Proponer objetivos' }).click()
      await expect(page.locator('[data-goal-proposal-replaces]')).toBeVisible()
    },
  },
  {
    stories: 'HU-071 · a proposal the form refuses, on a phone',
    path: `${clientCardPath}/nutrition-goals`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientCard: goalSharingClientCard,
        me: nutritionProfessionalMe,
      }),
    viewport: MOBILE,
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Proponer objetivos' }).click()
      await page.getByRole('combobox', { name: 'Energía', exact: true }).click()
      await page.getByRole('option', { name: 'Entre', exact: true }).click()
      await page.getByLabel('Energía: desde (kcal)').fill('2400')
      await page.getByLabel('Energía: hasta (kcal)').fill('2100')
      await page.getByRole('button', { name: 'Enviar la propuesta' }).click()
      await expect(page.getByText('«Hasta» no puede ser menor que «Desde».')).toBeVisible()
    },
  },
  {
    // The refusal the screen cannot prevent: no read tells a coach her service is paused.
    stories: 'HU-071 · a proposal refused for a paused service',
    path: `${clientCardPath}/nutrition-goals`,
    fixture: () =>
      createStudioApiFixture({
        memberships: [holderMembership],
        clientCard: goalSharingClientCard,
        me: nutritionProfessionalMe,
        goalProposalOutcome: 'service-paused',
      }),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Proponer objetivos' }).click()
      await page.getByRole('combobox', { name: 'Proteína', exact: true }).click()
      await page.getByRole('option', { name: 'Al menos', exact: true }).click()
      await page.getByLabel('Proteína: al menos (g)').fill('150')
      await page.getByLabel('Por qué se lo propones').fill('Para sostener el bloque de fuerza.')
      await page.getByRole('button', { name: 'Enviar la propuesta' }).click()
      await expect(page.locator('[data-goal-proposal-refusal]')).toBeVisible()
    },
  },
  // --- what the assistant left a professional · HU-089 to HU-094 ---
  {
    // Every state the screen tells apart at once: two that wait, a notice not
    // yet seen, three decided (one already measured), one seen and one mute.
    stories: 'HU-089 · what the assistant left about one client',
    path: assistantPath,
    fixture: withAssistant,
    settled: settledByAssistant,
  },
  {
    // The two cards that wait sit side by side on a desk and stack here.
    stories: 'HU-089 · what the assistant left about one client, on a phone',
    path: assistantPath,
    fixture: withAssistant,
    viewport: MOBILE,
    settled: settledByAssistant,
  },
  {
    stories: 'HU-090 · why the assistant says nothing of a client',
    path: assistantPath,
    fixture: () => {
      const watched = watchedClientAssistant()
      return createStudioApiFixture({
        memberships: [holderMembership],
        clientAssistant: { ...watched, state: 'no_consent', proposals: watched.proposals.slice(2) },
      })
    },
    settled: async (page) => {
      await settledByHeading(page)
      await expect(page.locator('[data-client-assistant-state]')).toBeVisible()
    },
  },
  {
    stories: 'HU-093 · his own values before a change enters her plan',
    path: assistantPath,
    fixture: withAssistant,
    settled: settledByAssistant,
    reveal: async (page) => {
      await assistantProposal(page, ASSISTANT_PRESCRIPTION_ID)
        .locator('[data-client-assistant-adjust-open]')
        .click()
      await expect(page.locator('[data-client-assistant-dialog]')).toBeVisible()
    },
  },
  {
    stories: 'HU-094 · his own words before an observation is sent',
    path: assistantPath,
    fixture: withAssistant,
    settled: settledByAssistant,
    reveal: async (page) => {
      await assistantProposal(page, ASSISTANT_OBSERVATION_ID)
        .locator('[data-client-assistant-adjust-open]')
        .click()
      await expect(page.locator('[data-client-assistant-dialog]')).toBeVisible()
    },
  },
  {
    stories: 'HU-093 · a dismissal sent without its reason',
    path: assistantPath,
    fixture: withAssistant,
    settled: settledByAssistant,
    reveal: async (page) => {
      await assistantProposal(page, ASSISTANT_PRESCRIPTION_ID)
        .locator('[data-client-assistant-dismiss-open]')
        .click()
      await page.getByRole('button', { name: 'Descartar propuesta' }).click()
      await expect(page.getByText('Elige un motivo.')).toBeVisible()
    },
  },
  {
    // The one 409 stands for several facts, so the card says so where it was pressed.
    stories: 'HU-093 · a decision the server refused',
    path: assistantPath,
    fixture: () => ({ ...withAssistant(), assistantDecisionOutcome: 'conflict' as const }),
    settled: settledByAssistant,
    reveal: async (page) => {
      await assistantProposal(page, ASSISTANT_PRESCRIPTION_ID)
        .locator('[data-client-assistant-confirm]')
        .click()
      await expect(page.locator('[data-client-assistant-failure]')).toBeVisible()
    },
  },
  {
    stories: 'HU-089 · the home names who the assistant left something about',
    path: workspace,
    fixture: withTodayAssistant,
    settled: settledByTodayAssistant,
  },
  {
    stories: 'HU-089 · the home names who the assistant left something about, on a phone',
    path: workspace,
    fixture: withTodayAssistant,
    viewport: MOBILE,
    settled: settledByTodayAssistant,
  },
  {
    // Two gyms, the second holding its team under what he chose: a level that
    // is not offered, and the sentence that says whose decision that is.
    stories: 'HU-091 · how much the assistant does for him, gym by gym',
    path: '/account?tab=preferences',
    fixture: withAssistantLevels,
    settled: settledByAssistantLevels,
  },
  {
    stories: 'HU-091 · how much the assistant does for him, on a phone',
    path: '/account?tab=preferences',
    fixture: withAssistantLevels,
    viewport: MOBILE,
    settled: settledByAssistantLevels,
  },
]

/** The nutrition screens read the last seven days, so the sweep pins which days those are. */
async function pinNutritionClock(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date(NUTRITION_TODAY))
}
