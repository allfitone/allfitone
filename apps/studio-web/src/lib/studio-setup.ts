/**
 * What the setup of a new space decides before it draws anything: which questions a
 * person is asked, when an answer is enough, and the commands their answers become.
 *
 * A step left with «Atrás» and sent again repeats nothing: each command keeps its key
 * while its data stays the same, and an account already activated is not activated twice.
 */
import { contactError, invitationBody } from './client-invitations'
import { createCommandIntentManager } from './command-intent'
import { TRAINING_SCOPE } from './invitation-program'
import type {
  CommandHeaders,
  OfferableScope,
  OnboardingAttempt,
  OrganizationCreated,
  StudioApiError,
  studioApi,
} from './studio-api'

export type SpaceKind = 'solo' | 'team'
export type SetupStep = 'work' | 'name' | 'person' | 'invitation'

export interface SetupDraft {
  kind: SpaceKind
  spaceName: string
  /** The space belongs to a company, which then answers for it instead of the person. */
  company: boolean
  legalName: string
  givenName: string
  familyName: string
  adult: boolean
  terms: boolean
  privacy: boolean
}

export const emptySetupDraft: SetupDraft = {
  kind: 'solo',
  spaceName: '',
  company: false,
  legalName: '',
  givenName: '',
  familyName: '',
  adult: false,
  terms: false,
  privacy: false,
}

export const SETUP_STEP_LABELS: Record<SetupStep, string> = {
  work: 'Tu trabajo',
  name: 'Nombre',
  person: 'Tú',
  invitation: 'Invitación',
}

/** Whoever already activated their account is not asked who they are again. */
export function setupSteps(activated: boolean): readonly SetupStep[] {
  return activated ? ['work', 'name', 'invitation'] : ['work', 'name', 'person', 'invitation']
}

const belongsToCompany = (draft: SetupDraft) => draft.kind === 'team' && draft.company

export function setupPersonName(draft: SetupDraft, knownName: string | null): string {
  return knownName ?? `${draft.givenName.trim()} ${draft.familyName.trim()}`.trim()
}

export type SetupErrors = Partial<
  Record<'spaceName' | 'legalName' | 'givenName' | 'familyName' | 'confirmations', string>
>

export function spaceErrors(draft: SetupDraft): SetupErrors {
  return {
    ...(draft.spaceName.trim() ? {} : { spaceName: 'Escribe un nombre para seguir.' }),
    ...(belongsToCompany(draft) && !draft.legalName.trim()
      ? { legalName: 'Escribe el nombre legal de la empresa.' }
      : {}),
  }
}

export function personErrors(draft: SetupDraft, knownName: string | null): SetupErrors {
  return {
    ...(knownName || draft.givenName.trim() ? {} : { givenName: 'Escribe tu nombre.' }),
    ...(knownName || draft.familyName.trim() ? {} : { familyName: 'Escribe tu apellido.' }),
    ...(draft.adult && draft.terms && draft.privacy
      ? {}
      : { confirmations: 'Marca las tres para seguir.' }),
  }
}

/** One sentence for an address missing or cut short: here there is a single field. */
export function firstInvitationError(contact: string): string | undefined {
  return contactError(contact) ? 'Escribe un correo completo, como nombre@correo.com.' : undefined
}

type SetupApi = Pick<
  typeof studioApi,
  | 'startAttempt'
  | 'recordAdultEligibility'
  | 'completeOnboarding'
  | 'createOrganization'
  | 'offerableScopes'
  | 'holdClientInvitation'
  | 'createClientInvitation'
  | 'createTeamInvitation'
  | 'grantMembershipRole'
>

export interface SetupCommands {
  /** Activates the account if it still needs it, and creates the space. */
  openSpace: (draft: SetupDraft, knownName: string | null) => Promise<OrganizationCreated>
  /** The address as the server shows it back: the first letter and the domain. */
  inviteFirst: (space: OrganizationCreated, kind: SpaceKind, contact: string) => Promise<string>
  /** A team's owner who also trains clients; it is a role of their own membership. */
  trainClients: (space: OrganizationCreated) => Promise<void>
}

export function createSetupCommands(
  api: SetupApi,
  newCommand: () => CommandHeaders,
  attempt: OnboardingAttempt | undefined,
  now: () => number = Date.now,
): SetupCommands {
  let pending = attempt
  const intents = new Map<string, ReturnType<typeof createCommandIntentManager>>()

  function commandFor(operation: string, resourceId: string | null, payload: object) {
    const intent = intents.get(operation) ?? createCommandIntentManager(newCommand)
    intents.set(operation, intent)
    return intent.commandFor({ operation, resourceId, payload })
  }

  async function activate(draft: SetupDraft, knownName: string | null): Promise<void> {
    if (!pending) return
    const names = knownName
      ? {}
      : { given_name: draft.givenName.trim(), family_name: draft.familyName.trim() }
    const completion = {
      ...names,
      terms_accepted: true as const,
      privacy_notice_accepted: true as const,
    }
    // An attempt lasts minutes and the questions may take longer: a new one replaces it.
    for (let renewed = false; ; renewed = true) {
      if (renewed || new Date(pending.expires_at).getTime() <= now()) {
        pending = await api.startAttempt(newCommand())
      }
      const { id } = pending
      try {
        await api.recordAdultEligibility(
          id,
          true,
          commandFor('onboarding:eligibility-evidence', id, { declared_adult: true }),
        )
        await api.completeOnboarding(
          id,
          completion,
          commandFor('onboarding:complete', id, completion),
        )
        break
      } catch (caught) {
        const status = statusOf(caught)
        // Already activated: another tab, or an answer that never arrived.
        if (status === 409) break
        if (status !== 400 || renewed) throw caught
      }
    }
    pending = undefined
  }

  return {
    async openSpace(draft, knownName) {
      await activate(draft, knownName)
      const body = {
        display_name: draft.spaceName.trim(),
        type_code: draft.kind === 'solo' ? ('professional_practice' as const) : ('gym' as const),
        responsible_party: belongsToCompany(draft)
          ? { kind: 'legal_entity' as const, name: draft.legalName.trim() }
          : {
              kind: 'natural_person' as const,
              name: setupPersonName(draft, knownName) || 'Titular autenticado',
            },
      }
      return api.createOrganization(body, commandFor('organization:create', null, body))
    },

    async inviteFirst(space, kind, contact) {
      if (kind === 'team') {
        const body = {
          channel: 'email' as const,
          contact: contact.trim().toLowerCase(),
          intents: [{ kind: 'membership' as const, proposed_role_code: 'coach' as const }],
        }
        const sent = await api.createTeamInvitation(
          space.id,
          body,
          commandFor('invitation:team', space.id, body),
        )
        return sent.contact_hint
      }
      return leaveClientInvitation(api, space.id, contact, (operation, body) =>
        commandFor(operation, space.id, body),
      )
    },

    async trainClients(space) {
      const body = { role_code: 'coach' as const }
      await api.grantMembershipRole(
        space.id,
        space.membership_id,
        body,
        commandFor('membership:coach', space.membership_id, body),
      )
    },
  }
}

/**
 * The first client's invitation, asking for training and nothing else. It waits for
 * Allfit One to activate the space; if that already happened, it goes out right now.
 */
export async function leaveClientInvitation(
  api: Pick<SetupApi, 'offerableScopes' | 'holdClientInvitation' | 'createClientInvitation'>,
  organizationId: string,
  contact: string,
  commandFor: (operation: string, body: object) => CommandHeaders,
): Promise<string> {
  const catalog: readonly OfferableScope[] = (await api.offerableScopes()).items
  const body = invitationBody({ contact, scopeCodes: [TRAINING_SCOPE] }, catalog)
  if (body.scopes.length === 0) throw new Error('the training scope is not on offer')
  try {
    const held = await api.holdClientInvitation(
      organizationId,
      { channel: 'email', contact: body.contact, scopes: body.scopes },
      commandFor('invitation:client:hold', body),
    )
    return held.contact_hint
  } catch (caught) {
    if (statusOf(caught) !== 409) throw caught
    const sent = await api.createClientInvitation(
      organizationId,
      body,
      commandFor('invitation:client', body),
    )
    return sent.contact_hint
  }
}

function statusOf(error: unknown): number | undefined {
  return (error as Partial<StudioApiError> | undefined)?.status
}

/** What a step says when its command did not go through. The answers stay written. */
export function setupFailure(step: SetupStep, error: unknown): string {
  const status = statusOf(error)
  if (step !== 'invitation') {
    return status === 503
      ? 'No pudimos crear tu espacio: el servicio no responde. Inténtalo de nuevo; lo que escribiste sigue aquí.'
      : 'No pudimos crear tu espacio. Revisa los datos e inténtalo de nuevo.'
  }
  if (status === 422) return 'Ese correo no sirve para una invitación. Revísalo.'
  if (status === 429) return 'Enviaste varias invitaciones seguidas. Inténtalo más tarde.'
  return 'No pudimos guardar la invitación. Inténtalo de nuevo, o hazlo después desde Inicio.'
}
