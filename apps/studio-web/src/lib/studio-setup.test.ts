import { describe, expect, test } from 'bun:test'

import { StudioApiError, type CommandHeaders } from './studio-api'
import {
  createSetupCommands,
  emptySetupDraft,
  firstInvitationError,
  personErrors,
  setupFailure,
  setupSteps,
  spaceErrors,
  type SetupDraft,
} from './studio-setup'

const NOW = Date.parse('2026-12-31T15:00:00.000Z')
const attempt = { id: 'attempt-1', expires_at: '2026-12-31T15:30:00.000Z' }
const space = {
  id: 'organization-1',
  display_name: 'Fuerza Norte',
  type_code: 'professional_practice' as const,
  membership_id: 'membership-1',
  roles: ['owner' as const, 'coach' as const],
}
const solo: SetupDraft = {
  ...emptySetupDraft,
  spaceName: ' Fuerza Norte ',
  givenName: 'Laura ',
  familyName: ' Gómez',
  adult: true,
  terms: true,
  privacy: true,
}
const team: SetupDraft = { ...solo, kind: 'team' }

type Call = { name: string; args: unknown[] }
type Api = Parameters<typeof createSetupCommands>[0]

/** Every call answers what the API would; `fail` makes one of them fail the first time. */
function fakeApi(fail: Partial<Record<keyof Api, number[]>> = {}) {
  const calls: Call[] = []
  const pending = structuredClone(fail)
  const answers: Record<keyof Api, unknown> = {
    startAttempt: { id: 'attempt-2', expires_at: '2026-12-31T16:30:00.000Z' },
    recordAdultEligibility: {},
    completeOnboarding: {},
    createOrganization: space,
    offerableScopes: {
      items: [
        {
          scope_code: 'relationship_training',
          version_number: 1,
          display_name: 'Entrenamiento',
          description: 'Lo que entrenas.',
          default_purpose: 'Acompañar tu entrenamiento.',
        },
        {
          scope_code: 'health_context',
          version_number: 1,
          display_name: 'Salud',
          description: 'Tu salud.',
          default_purpose: 'Cuidarte.',
        },
      ],
    },
    holdClientInvitation: { contact_hint: 'c***@correo.com' },
    createClientInvitation: { contact_hint: 'c***@correo.com' },
    createTeamInvitation: { contact_hint: 'd***@correo.com' },
    grantMembershipRole: {},
  }
  const api = Object.fromEntries(
    (Object.keys(answers) as (keyof Api)[]).map((name) => [
      name,
      async (...args: unknown[]) => {
        calls.push({ name, args })
        const status = pending[name]?.shift()
        if (status) throw new StudioApiError(status, 'refused')
        return answers[name]
      },
    ]),
  ) as unknown as Api
  return { api, calls, names: () => calls.map((call) => call.name) }
}

function commands(api: Api, started: unknown = attempt) {
  let made = 0
  const newCommand = () => ({ key: ++made }) as unknown as CommandHeaders
  return createSetupCommands(api, newCommand, started as never, () => NOW)
}

describe('the questions', () => {
  test('whoever activated their account is not asked who they are', () => {
    expect(setupSteps(false)).toEqual(['work', 'name', 'person', 'invitation'])
    expect(setupSteps(true)).toEqual(['work', 'name', 'invitation'])
  })

  test('a space needs a name, and a company its legal one', () => {
    expect(spaceErrors(emptySetupDraft)).toEqual({ spaceName: 'Escribe un nombre para seguir.' })
    expect(spaceErrors({ ...team, company: true })).toEqual({
      legalName: 'Escribe el nombre legal de la empresa.',
    })
    // Ticked for a team and then changed to working alone: nobody asks for it.
    expect(spaceErrors({ ...solo, company: true })).toEqual({})
  })

  test('a person confirms the three things, and writes a name only when none is known', () => {
    expect(personErrors(emptySetupDraft, null)).toEqual({
      givenName: 'Escribe tu nombre.',
      familyName: 'Escribe tu apellido.',
      confirmations: 'Marca las tres para seguir.',
    })
    expect(personErrors({ ...emptySetupDraft, adult: true, terms: true }, 'Laura Gómez')).toEqual({
      confirmations: 'Marca las tres para seguir.',
    })
    expect(personErrors(solo, null)).toEqual({})
  })

  test('an address cut short is refused with an example', () => {
    expect(firstInvitationError('camila@')).toContain('nombre@correo.com')
    expect(firstInvitationError(' camila@correo.com ')).toBeUndefined()
  })
})

describe('opening the space', () => {
  test('activates the account and creates the space of whoever works alone', async () => {
    const { api, calls, names } = fakeApi()

    expect(await commands(api).openSpace(solo, null)).toEqual(space)

    expect(names()).toEqual(['recordAdultEligibility', 'completeOnboarding', 'createOrganization'])
    expect(calls[1]?.args[1]).toEqual({
      given_name: 'Laura',
      family_name: 'Gómez',
      terms_accepted: true,
      privacy_notice_accepted: true,
    })
    expect(calls[2]?.args[0]).toEqual({
      display_name: 'Fuerza Norte',
      type_code: 'professional_practice',
      responsible_party: { kind: 'natural_person', name: 'Laura Gómez' },
    })
  })

  test('a team is a gym in the API, and its company answers for it', async () => {
    const { api, calls } = fakeApi()

    await commands(api, null).openSpace(
      { ...team, company: true, legalName: ' Fuerza Norte SAS ' },
      'Laura Gómez',
    )

    expect(calls.map((call) => call.name)).toEqual(['createOrganization'])
    expect(calls[0]?.args[0]).toEqual({
      display_name: 'Fuerza Norte',
      type_code: 'gym',
      responsible_party: { kind: 'legal_entity', name: 'Fuerza Norte SAS' },
    })
  })

  test('sent again after a failure, it activates nobody twice and repeats the same command', async () => {
    const { api, calls, names } = fakeApi({ createOrganization: [503] })
    const setup = commands(api)

    await expect(setup.openSpace(solo, null)).rejects.toMatchObject({ status: 503 })
    await setup.openSpace(solo, null)

    expect(names()).toEqual([
      'recordAdultEligibility',
      'completeOnboarding',
      'createOrganization',
      'createOrganization',
    ])
    expect(calls[2]?.args[1]).toEqual(calls[3]?.args[1])
  })

  test('an attempt that ran out is replaced without asking anything again', async () => {
    const early = fakeApi()
    await commands(early.api, { ...attempt, expires_at: '2026-12-31T14:59:00.000Z' }).openSpace(
      solo,
      null,
    )
    expect(early.names()[0]).toBe('startAttempt')
    expect(early.calls[1]?.args[0]).toBe('attempt-2')

    // It ran out on the way: the server says 400 and the second attempt goes through.
    const late = fakeApi({ completeOnboarding: [400] })
    await commands(late.api).openSpace(solo, null)
    expect(late.names()).toEqual([
      'recordAdultEligibility',
      'completeOnboarding',
      'startAttempt',
      'recordAdultEligibility',
      'completeOnboarding',
      'createOrganization',
    ])

    const stuck = fakeApi({ completeOnboarding: [400, 400] })
    await expect(commands(stuck.api).openSpace(solo, null)).rejects.toMatchObject({ status: 400 })
  })

  test('an account another tab already activated goes on to its space', async () => {
    const { api, names } = fakeApi({ completeOnboarding: [409] })

    await commands(api).openSpace(solo, null)

    expect(names().at(-1)).toBe('createOrganization')
  })
})

describe('the first invitation', () => {
  test('a client waits for the activation, and is asked for training only', async () => {
    const { api, calls, names } = fakeApi()

    expect(await commands(api).inviteFirst(space, 'solo', ' Camila@Correo.com ')).toBe(
      'c***@correo.com',
    )

    expect(names()).toEqual(['offerableScopes', 'holdClientInvitation'])
    expect(calls[1]?.args[1]).toMatchObject({
      channel: 'email',
      contact: 'camila@correo.com',
      scopes: [{ scope_code: 'relationship_training', access_level: 'read' }],
    })
    expect((calls[1]?.args[1] as { scopes: unknown[] }).scopes).toHaveLength(1)
  })

  test('a space already active invites right away', async () => {
    const { api, names } = fakeApi({ holdClientInvitation: [409] })

    await commands(api).inviteFirst(space, 'solo', 'camila@correo.com')

    expect(names()).toEqual(['offerableScopes', 'holdClientInvitation', 'createClientInvitation'])
  })

  test('a coach joins the team now, and the owner may train clients too', async () => {
    const { api, calls, names } = fakeApi()
    const setup = commands(api)

    await setup.trainClients(space)
    await setup.inviteFirst(space, 'team', 'diego@correo.com')

    expect(names()).toEqual(['grantMembershipRole', 'createTeamInvitation'])
    expect(calls[0]?.args.slice(0, 3)).toEqual([
      'organization-1',
      'membership-1',
      { role_code: 'coach' },
    ])
    expect(calls[1]?.args[1]).toEqual({
      channel: 'email',
      contact: 'diego@correo.com',
      intents: [{ kind: 'membership', proposed_role_code: 'coach' }],
    })
  })
})

test('a failure says what to do, and never blames the address for an outage', () => {
  expect(setupFailure('person', new StudioApiError(503, 'unavailable'))).toContain('sigue aquí')
  expect(setupFailure('invitation', new StudioApiError(422, 'invalid'))).toContain('correo')
  expect(setupFailure('invitation', new TypeError('network'))).toContain('después desde Inicio')
})
