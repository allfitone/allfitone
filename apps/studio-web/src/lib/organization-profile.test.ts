import { describe, expect, test } from 'bun:test'

import {
  canManageOrganization,
  organizationChanges,
  organizationDraftErrors,
  organizationToDraft,
} from './organization-profile.js'
import type { Organization, OrganizationRole } from './studio-api.js'

function role(code: OrganizationRole['code'], capabilities: string[]): OrganizationRole {
  return {
    code,
    name: code,
    capabilities: capabilities.map((capability) => ({ code: capability, name: capability })),
    fitness_data_access_policy: 'not_granted_by_role',
  }
}

const catalog = [
  role('owner', ['manage_organization', 'manage_sites', 'manage_team']),
  role('admin', ['manage_organization', 'manage_sites']),
  role('coach', ['read_directory']),
  role('staff', ['read_directory']),
]

describe('who may change the organization', () => {
  test('a role the catalog grants the capability to may', () => {
    expect(canManageOrganization(['owner'], catalog)).toBe(true)
    expect(canManageOrganization(['admin'], catalog)).toBe(true)
  })

  test('a role without it may not', () => {
    expect(canManageOrganization(['coach'], catalog)).toBe(false)
    expect(canManageOrganization(['staff'], catalog)).toBe(false)
  })

  test('holding several roles takes the widest of them', () => {
    expect(canManageOrganization(['coach', 'admin'], catalog)).toBe(true)
  })

  /*
   * The catalog is the server's answer, so until it arrives the client does not
   * know. Assuming permission would offer a control that fails; assuming none
   * only delays it, so absence denies.
   */
  test('without the catalog it denies rather than guesses', () => {
    expect(canManageOrganization(['owner'], undefined)).toBe(false)
    expect(canManageOrganization(['owner'], [])).toBe(false)
  })

  test('a role missing from the catalog grants nothing', () => {
    expect(canManageOrganization(['ghost'], catalog)).toBe(false)
  })

  /*
   * Managing sites and managing the organization are separate grants. They
   * happen to travel together on owner and admin today, and the screen must not
   * read one as the other.
   */
  test('managing sites alone does not carry the organization', () => {
    expect(canManageOrganization(['staff'], [role('staff', ['manage_sites'])])).toBe(false)
  })
})

describe('what the form refuses to send', () => {
  test('a name is required and blank space is not a name', () => {
    expect(organizationDraftErrors({ displayName: '', legalName: '' }).displayName).toBeDefined()
    expect(organizationDraftErrors({ displayName: '   ', legalName: '' }).displayName).toBeDefined()
  })

  test('a name is enough on its own: the legal name is optional', () => {
    expect(organizationDraftErrors({ displayName: 'Mi gimnasio', legalName: '' })).toEqual({})
  })
})

function organization(overrides: Partial<Organization> = {}): Organization {
  return {
    id: '01991600-1000-7000-8000-000000000001',
    display_name: 'Gimnasio Chapinero',
    legal_name: 'Gimnasio Chapinero S.A.S.',
    type_code: 'gym',
    status: 'active',
    revision_number: 4,
    sites: [],
    ...overrides,
  }
}

describe('what an edit actually sends', () => {
  test('nothing at all when nothing changed', () => {
    expect(organizationChanges(organization(), organizationToDraft(organization()))).toBeNull()
  })

  test('surrounding space is not a change', () => {
    expect(
      organizationChanges(organization(), {
        displayName: '  Gimnasio Chapinero  ',
        legalName: ' Gimnasio Chapinero S.A.S. ',
      }),
    ).toBeNull()
  })

  test('only the field that moved', () => {
    expect(
      organizationChanges(organization(), {
        displayName: 'Gimnasio Chapinero Norte',
        legalName: 'Gimnasio Chapinero S.A.S.',
      }),
    ).toEqual({ display_name: 'Gimnasio Chapinero Norte' })
  })

  /*
   * Clearing the legal name is a real edit, and `null` is how the contract says
   * it: PostgreSQL rejects a present but blank one.
   */
  test('a legal name cleared travels as null, not as an empty string', () => {
    expect(
      organizationChanges(organization(), {
        displayName: 'Gimnasio Chapinero',
        legalName: '   ',
      }),
    ).toEqual({ legal_name: null })
  })

  test('a legal name added where there was none', () => {
    expect(
      organizationChanges(organization({ legal_name: null }), {
        displayName: 'Gimnasio Chapinero',
        legalName: 'Chapinero S.A.S.',
      }),
    ).toEqual({ legal_name: 'Chapinero S.A.S.' })
  })

  test('both at once', () => {
    expect(
      organizationChanges(organization(), {
        displayName: 'Estudio Norte',
        legalName: 'Estudio Norte S.A.S.',
      }),
    ).toEqual({
      display_name: 'Estudio Norte',
      legal_name: 'Estudio Norte S.A.S.',
    })
  })

  test('an absent legal name left alone is not a change', () => {
    expect(
      organizationChanges(organization({ legal_name: null }), {
        displayName: 'Gimnasio Chapinero',
        legalName: '',
      }),
    ).toBeNull()
  })
})
