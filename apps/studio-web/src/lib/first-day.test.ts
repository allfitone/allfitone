import { describe, expect, test } from 'bun:test'

import { onTheWayLines } from './first-day'
import type { OrganizationSetup, StudioToday } from './studio-api'

const alone = {
  organization_id: 'org-1',
  display_name: 'Laura Coach',
  type_code: 'professional_practice' as const,
  roles: ['owner' as const, 'coach' as const],
}
const team = {
  ...alone,
  display_name: 'Box Norte',
  type_code: 'gym' as const,
  roles: ['owner' as const],
}
const waiting: OrganizationSetup = {
  awaiting_activation: true,
  first_day: true,
  held_client_invitation: null,
}
const active = { ...waiting, awaiting_activation: false }

const invitation = (contact: string, state = 'awaiting') => ({
  count: 1,
  items: [{ contact, state, expires_at: '2027-01-07T15:00:00.000Z' }],
})
const notices = (more: object) => more as StudioToday['notices']
const titles = (lines: ReturnType<typeof onTheWayLines>) => lines.map((line) => line.title)

describe('a coach alone', () => {
  test('is offered to leave the first invitation while Allfit One reviews the space', () => {
    const lines = onTheWayLines(alone, waiting, notices({}))

    expect(titles(lines)).toEqual([
      'Invita a tu primer cliente',
      'Allfit One está revisando Laura Coach',
    ])
    expect(lines[0]?.action).toEqual({ kind: 'hold', label: 'Invitar' })
    expect(lines[1]).toMatchObject({ waiting: true, action: null })
  })

  test('reads the invitation they left, and may correct it', () => {
    const setup = { ...waiting, held_client_invitation: { contact_hint: 'c***@example.com' } }
    const [line] = onTheWayLines(alone, setup, notices({}))

    expect(line?.title).toBe('Invitación lista para c***@example.com')
    expect(line?.action).toEqual({ kind: 'hold', label: 'Cambiar' })
  })

  test('invites on the usual page once the space is active', () => {
    expect(onTheWayLines(alone, active, notices({}))).toMatchObject([
      { action: { kind: 'link', href: '/organizations/org-1/clients/invitations/new' } },
    ])
  })

  test('reads the invitation that already went out', () => {
    const [line] = onTheWayLines(
      alone,
      active,
      notices({ client_invitations: invitation('c***@example.com') }),
    )

    expect(line?.title).toBe('Invitaste a c***@example.com')
    expect(line?.note).toBe('Le llegó un correo con tu invitación. Vence el 7 de enero.')
  })
})

describe('a team', () => {
  test('is offered its first coach, not a client', () => {
    expect(titles(onTheWayLines(team, waiting, notices({})))).toEqual([
      'Suma a tu primer coach',
      'Allfit One está revisando Box Norte',
    ])
  })

  test('reads the coach it invited, also when the invitation lapsed', () => {
    const [line] = onTheWayLines(
      team,
      waiting,
      notices({ team_invitations: invitation('d***@example.com', 'lapsed') }),
    )

    expect(line?.title).toBe('Invitaste a d***@example.com')
    expect(line?.note).toEndWith('Venció el 7 de enero.')
  })

  test('does not offer a coach what only its owner can do', () => {
    const coach = { ...team, roles: ['coach' as const] }

    expect(titles(onTheWayLines(coach, waiting, notices({})))).toEqual([
      'Allfit One está revisando Box Norte',
    ])
    expect(onTheWayLines(coach, active, notices({}))).toEqual([])
  })
})
