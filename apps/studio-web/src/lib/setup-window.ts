/**
 * What the window of the setup shows, and how the questions tell it.
 *
 * The window is a page of its own (`/setup/preview`) running Studio's real screens. It
 * holds no session and reaches no server: every read is answered here, first with a day
 * of «Allfit Gym» and then with the space being created, as empty as it will be.
 */
import type { SpaceKind } from './studio-setup'
import type {
  Membership,
  Organization,
  OrganizationMembership,
  OrganizationRole,
  OrganizationSetup,
  StudioToday,
} from './studio-api'

export const SETUP_WINDOW_PATH = '/setup/preview'

export type SetupWindowScreen = 'sample' | 'organization' | 'team' | 'home'

export interface SetupWindowState {
  screen: SetupWindowScreen
  kind: SpaceKind
  spaceName: string
  legalName: string
  personName: string
  trainsClients: boolean
  /** The first invitation as the server shows it back, or null while there is none. */
  invited: string | null
}

const READY = 'allfit:setup-window:ready'
const STATE = 'allfit:setup-window:state'

export const setupWindowReady = { type: READY } as const

export function setupWindowMessage(state: SetupWindowState) {
  return { type: STATE, state }
}

export function isSetupWindowReady(data: unknown): boolean {
  return (data as { type?: unknown } | null)?.type === READY
}

export function setupWindowState(data: unknown): SetupWindowState | undefined {
  const message = data as { type?: unknown; state?: SetupWindowState } | null
  return message?.type === STATE ? message.state : undefined
}

const SAMPLE_ORGANIZATION_ID = '01991600-0000-7000-8000-000000000001'
const OWN_ORGANIZATION_ID = '01991600-0000-7000-8000-000000000002'
const MEMBERSHIP_ID = '01991600-0000-7000-8000-000000000003'

const NAMELESS_SPACE = 'Tu espacio'
const NAMELESS_PERSON = 'Tú'

export function windowOrganizationId(state: SetupWindowState): string {
  return state.screen === 'sample' ? SAMPLE_ORGANIZATION_ID : OWN_ORGANIZATION_ID
}

export function windowPath(state: SetupWindowState): string {
  const base = `/organizations/${windowOrganizationId(state)}`
  return state.screen === 'organization' || state.screen === 'team'
    ? `${base}/${state.screen}`
    : base
}

/** The words being written right now, which the window lights up where they land. */
export function windowEcho(state: SetupWindowState): string | null {
  if (state.screen === 'organization') return state.spaceName || NAMELESS_SPACE
  if (state.screen === 'team') return state.personName || NAMELESS_PERSON
  return null
}

export function windowMembership(state: SetupWindowState): Membership {
  const sample = state.screen === 'sample'
  return {
    membership_id: MEMBERSHIP_ID,
    organization_id: windowOrganizationId(state),
    display_name: sample ? 'Allfit Gym' : state.spaceName || NAMELESS_SPACE,
    type_code: sample || state.kind === 'team' ? 'gym' : 'professional_practice',
    status: 'active',
    joined_at: new Date().toISOString(),
    ended_at: null,
    roles: sample ? ['owner'] : ownRoles(state),
  }
}

/** Whoever works alone is born a coach too; a team's owner only when they say so. */
function ownRoles(state: SetupWindowState): Membership['roles'] {
  return state.kind === 'solo' || state.trainsClients ? ['owner', 'coach'] : ['owner']
}

export function windowOrganization(state: SetupWindowState): Organization {
  return {
    id: OWN_ORGANIZATION_ID,
    display_name: state.spaceName || NAMELESS_SPACE,
    legal_name: state.legalName || null,
    type_code: state.kind === 'solo' ? 'professional_practice' : 'gym',
    status: 'active',
    revision_number: 1,
    sites: [],
  } as Organization
}

export function windowTeam(state: SetupWindowState): OrganizationMembership[] {
  return [
    {
      membership_id: MEMBERSHIP_ID,
      display_name: state.personName || NAMELESS_PERSON,
      status: 'active',
      joined_at: new Date().toISOString(),
      ended_at: null,
      roles: ownRoles(state),
    } as OrganizationMembership,
  ]
}

/** What an owner may do on the screens the window shows, by the code of the capability. */
const OWNER_ROLE: OrganizationRole = {
  code: 'owner',
  name: 'Propietario',
  capabilities: [
    'manage_organization',
    'manage_sites',
    'manage_roles',
    'invite_clients',
    'manage_content',
    'close_organization',
    'set_assistant_maximum',
  ].map((code) => ({ code, name: code })),
  fitness_data_access_policy: 'not_granted_by_role',
}
const ONLY_PAGE = { next_cursor: null, has_more: false }

const NOT_HERE = { status: 404, body: { code: 'not-found' } }

/**
 * The answer of the API to one read of the window's screens. A read it does not know is
 * a 404, her theme among them: following one would rewrite the choice of this browser.
 */
export function windowAnswer(
  path: string,
  state: SetupWindowState,
  now: Date,
): { status: number; body: unknown } {
  const [pathname = ''] = path.split('?')
  const [, organizationId, resource = ''] =
    /^\/studio\/v1\/organizations\/([^/]+)(?:\/(.+))?$/.exec(pathname) ?? []
  if (!organizationId) return NOT_HERE
  if (resource === 'roles') return ok({ items: [OWNER_ROLE] })
  if (organizationId === SAMPLE_ORGANIZATION_ID) {
    if (resource === 'today') return ok(sampleToday(now))
    return resource === 'setup' ? ok(settled) : NOT_HERE
  }
  if (resource === '') return ok(windowOrganization(state))
  if (resource === 'memberships') return ok({ data: windowTeam(state), page: ONLY_PAGE })
  if (resource === 'subscriptions') return ok({ data: [], page: ONLY_PAGE })
  if (resource === 'intelligence/maximum-level') return ok({ level: 'proposes' })
  if (resource === 'today') return ok(ownToday(state, now))
  if (resource === 'setup') return ok(ownSetup(state))
  return NOT_HERE
}

function ok(body: unknown) {
  return { status: 200, body }
}

const settled: OrganizationSetup = {
  awaiting_activation: false,
  first_day: false,
  held_client_invitation: null,
}

function ownSetup(state: SetupWindowState): OrganizationSetup {
  return {
    awaiting_activation: true,
    first_day: true,
    held_client_invitation:
      state.kind === 'solo' && state.invited ? { contact_hint: state.invited } : null,
  }
}

const id = (tail: number) => `01991600-0000-7000-8000-0000000001${String(tail).padStart(2, '0')}`

function ownToday(state: SetupWindowState, now: Date): StudioToday {
  const invited = state.kind === 'team' ? state.invited : null
  return {
    organization_id: OWN_ORGANIZATION_ID,
    generated_at: now.toISOString(),
    empty: invited === null,
    notices: {
      team_invitations: {
        count: invited ? 1 : 0,
        awaiting: invited ? 1 : 0,
        lapsed: 0,
        items: invited
          ? [
              {
                invitation_id: id(90),
                contact: invited,
                state: 'awaiting',
                created_at: now.toISOString(),
                expires_at: daysFrom(now, 7).toISOString(),
                proposed_role_code: 'coach',
              },
            ]
          : [],
        link: { operation_id: 'listStudioTeamInvitations', query: {} },
      },
    },
  } as unknown as StudioToday
}

const SAMPLE_WEEKS = [
  [40, 25],
  [42, 28],
  [42, 29],
  [44, 32],
  [44, 33],
  [46, 36],
  [46, 36],
  [48, 41],
] as const
const SAMPLE_MONTHS = [
  [1, 0],
  [2, 0],
  [1, 1],
  [3, 0],
  [2, 1],
  [4, 0],
] as const

/** A good day at «Allfit Gym», dated today so the window never looks old. */
function sampleToday(now: Date): StudioToday {
  const monday = daysFrom(now, -((now.getUTCDay() + 6) % 7))
  const person = (tail: number, display_name: string, more: object) => ({
    person_id: id(tail),
    relationship_id: id(tail + 30),
    display_name,
    ...more,
  })
  const nothingNew = { count: 0, last_ended_at: null }
  return {
    organization_id: SAMPLE_ORGANIZATION_ID,
    generated_at: now.toISOString(),
    empty: false,
    notices: {
      training: {
        count: 5,
        items: [
          person(1, 'Laura Méndez', {
            closed_week: null,
            recent_results: { count: 2, last_ended_at: daysFrom(now, -1).toISOString() },
          }),
          person(2, 'Camilo Rojas', {
            closed_week: { week_starts_on: day(daysFrom(monday, -7)), planned: 4, not_logged: 2 },
            recent_results: nothingNew,
          }),
          person(3, 'Valentina Pardo', {
            closed_week: null,
            recent_results: { count: 1, last_ended_at: daysFrom(now, -1).toISOString() },
          }),
        ],
        link: { operation_id: 'getStudioClientCard', query: {} },
      },
      new_relationships: {
        count: 2,
        items: [
          person(4, 'Andrés Cifuentes', { started_at: daysFrom(now, -2).toISOString() }),
          person(5, 'Mariana Torres', { started_at: daysFrom(now, -4).toISOString() }),
        ],
        link: { operation_id: 'listStudioOrganizationClients', query: { status: 'active' } },
      },
    },
    indicators: {
      training_adherence: {
        clients: 14,
        weeks: SAMPLE_WEEKS.map(([planned, logged], index) => ({
          week_starts_on: day(daysFrom(monday, -7 * (SAMPLE_WEEKS.length - index))),
          planned,
          logged,
        })),
      },
      relationship_changes: {
        months: SAMPLE_MONTHS.map(([started, ended], index) => ({
          month: monthsBefore(now, SAMPLE_MONTHS.length - 1 - index),
          started,
          ended,
        })),
      },
      professional_load: {
        count: 1,
        unassigned: 0,
        items: [{ membership_id: id(80), display_name: 'Laura Gómez', clients: 14 }],
      },
    },
  } as unknown as StudioToday
}

function daysFrom(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000)
}

function day(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function monthsBefore(date: Date, months: number): string {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - months, 1))
    .toISOString()
    .slice(0, 7)
}
