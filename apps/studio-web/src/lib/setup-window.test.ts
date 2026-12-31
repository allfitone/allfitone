import { describe, expect, test } from 'bun:test'

import {
  isSetupWindowReady,
  setupWindowMessage,
  setupWindowReady,
  setupWindowState,
  windowAnswer,
  windowEcho,
  windowMembership,
  windowOrganizationId,
  windowPath,
  type SetupWindowState,
} from './setup-window'

const now = new Date('2026-12-31T15:00:00.000Z')
const state: SetupWindowState = {
  screen: 'sample',
  kind: 'solo',
  spaceName: 'Laura Coach',
  legalName: '',
  personName: 'Laura Gómez',
  trainsClients: false,
  invited: null,
}
const read = (at: SetupWindowState, resource: string) =>
  windowAnswer(`/studio/v1/organizations/${windowOrganizationId(at)}${resource}`, at, now)

describe('the sample day', () => {
  test('is always «Allfit Gym», whatever is being answered', () => {
    for (const kind of ['solo', 'team'] as const) {
      expect(windowMembership({ ...state, kind }).display_name).toBe('Allfit Gym')
    }
  })

  test('is dated today, so its months never grow old', () => {
    const today = read(state, '/today?x=1').body as {
      indicators: { relationship_changes: { months: { month: string }[] } }
    }

    expect(today.indicators.relationship_changes.months.map(({ month }) => month)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ])
  })
})

describe('the space being created', () => {
  test('is another organization than the sample, so neither reads the other', () => {
    const own = { ...state, screen: 'home' as const }

    expect(windowOrganizationId(own)).not.toBe(windowOrganizationId(state))
    expect(windowMembership(own).roles).toEqual(['owner', 'coach'])
    expect(windowMembership({ ...own, kind: 'team' }).roles).toEqual(['owner'])
    expect(windowMembership({ ...own, kind: 'team', trainsClients: true }).roles).toEqual([
      'owner',
      'coach',
    ])
  })

  test('says what was invited, as the real one will', () => {
    const own = { ...state, screen: 'home' as const, invited: 'c***@example.com' }

    expect(read(own, '/setup').body).toEqual({
      awaiting_activation: true,
      first_day: true,
      held_client_invitation: { contact_hint: 'c***@example.com' },
    })
    expect(read({ ...own, kind: 'team' }, '/setup').body).toMatchObject({
      held_client_invitation: null,
    })
    expect(read({ ...own, kind: 'team' }, '/today').body).toMatchObject({
      notices: { team_invitations: { items: [{ contact: 'c***@example.com' }] } },
    })
  })

  test('lights the name where it is being written, and before there is one', () => {
    const naming = { ...state, screen: 'organization' as const }

    expect(windowEcho(naming)).toBe('Laura Coach')
    expect(windowEcho({ ...naming, spaceName: '' })).toBe('Tu espacio')
    expect(windowEcho({ ...state, screen: 'team' })).toBe('Laura Gómez')
    expect(windowEcho(state)).toBeNull()
    expect(windowPath(naming)).toEndWith('/organization')
  })
})

test('a read the window does not know is a 404, never a request', () => {
  expect(windowAnswer('/studio/v1/me/preferences', state, now).status).toBe(404)
  expect(read(state, '/organization-clients').status).toBe(404)
})

test('the two documents only understand each other', () => {
  expect(isSetupWindowReady(setupWindowReady)).toBe(true)
  expect(isSetupWindowReady({ type: 'other' })).toBe(false)
  expect(setupWindowState(setupWindowMessage(state))).toEqual(state)
  expect(setupWindowState('hello')).toBeUndefined()
})
