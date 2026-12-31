/**
 * The rules the organization form needs before it sends anything.
 *
 * Permission is read from the role catalog the server publishes, for the same
 * reason the site form reads it: PostgreSQL grants this through the
 * `manage_organization` capability, and a list of role codes written here is a
 * second source of truth that drifts the day the grant changes.
 */
import type { Organization, OrganizationRole, OrganizationUpdate } from './studio-api'

const MANAGE_ORGANIZATION = 'manage_organization'

export interface OrganizationDraft {
  displayName: string
  legalName: string
}

export type OrganizationDraftErrors = Partial<Record<keyof OrganizationDraft, string>>

export function canManageOrganization(
  roles: readonly string[],
  catalog: readonly OrganizationRole[] | undefined,
): boolean {
  if (!catalog?.length) return false
  return roles.some((role) =>
    catalog
      .find((entry) => entry.code === role)
      ?.capabilities.some((capability) => capability.code === MANAGE_ORGANIZATION),
  )
}

export function organizationDraftErrors(draft: OrganizationDraft): OrganizationDraftErrors {
  return draft.displayName.trim() ? {} : { displayName: 'Escribe el nombre de la organización.' }
}

export function organizationToDraft(organization: Organization): OrganizationDraft {
  return {
    displayName: organization.display_name,
    legalName: organization.legal_name ?? '',
  }
}

/**
 * Only the fields that actually moved, or null when none did.
 *
 * Same two reasons as the site form: the contract requires at least one
 * property, so an untouched form has nothing legal to send; and a PATCH that
 * restated every field would overwrite an edit someone else made to a field
 * this person never touched.
 */
export function organizationChanges(
  organization: Organization,
  draft: OrganizationDraft,
): OrganizationUpdate | null {
  const displayName = draft.displayName.trim()
  const legalName = draft.legalName.trim() ? draft.legalName.trim() : null
  const changes: OrganizationUpdate = {
    ...(displayName !== organization.display_name ? { display_name: displayName } : {}),
    ...(legalName !== organization.legal_name ? { legal_name: legalName } : {}),
  }
  return Object.keys(changes).length > 0 ? changes : null
}
