/** Identity module composition. */

import { randomUUID } from 'node:crypto'
import { createPasswordChangeIdentityFromEnv } from '@allfitone/auth-provider'
import { createObjectStoreFromEnv } from '@allfitone/object-store'

import { authProvider } from '../../platform/auth/index.js'
import { createSharpSanitizer } from '../../platform/media/photo.js'
import { createBodyPhotoService, type BodyPhotoService } from './application/body-photos.js'
import { createAccountErasureService, type AccountErasureService } from './application/erasure.js'
import {
  createPasswordChangeService,
  type PasswordChangeService,
} from './application/password-change.js'
import { createPasswordChangeDatabase } from './infrastructure/password-change.js'
import { createBodyPhotoDatabase } from './infrastructure/body-photos.js'
import { createAccountErasureDatabase } from './infrastructure/erasure.js'
import {
  createStudioClientDataService,
  type StudioClientDataService,
} from './application/studio-client-data.js'
import { createStudioClientDataDatabase } from './infrastructure/studio-client-data.js'
import {
  createStudioPreferencesService,
  type StudioPreferencesService,
} from './application/studio-preferences.js'
import { createStudioPreferencesDatabase } from './infrastructure/studio-preferences.js'
import {
  createBackofficeAuthenticationService,
  type BackofficeAuthenticationService,
} from './application/backoffice.js'
import { createSpaceActorResolver, type SpaceActorResolver } from './application/space-actor.js'
import {
  createStudioInvitationService,
  type StudioInvitationService,
} from './application/invitations.js'
import {
  createOnboardingService,
  createStudioProfessionalService,
  createStudioSessionService,
  type OnboardingService,
  type StudioProfessionalService,
  type StudioSessionService,
} from './application/index.js'
import {
  createIdentityWebhookService,
  type IdentityWebhookService,
} from './application/webhooks.js'
import {
  createSpaceOnboardingService,
  type SpaceOnboardingService,
} from './application/onboarding.js'
import {
  createSpaceRegistrationService,
  type SpaceRegistrationService,
} from './application/registration.js'
import {
  createCredentialVerificationService,
  type CredentialVerificationService,
} from './application/credential-verification.js'
import {
  createIdentityOnboardingDatabase,
  createIdentityProfessionalDatabase,
  createIdentitySessionDatabase,
  createIdentityWebhookDatabase,
  createIdentityInvitationDatabase,
  createBackofficeAuthenticationDatabase,
  createSessionTokenVaultFromEnv,
} from './infrastructure/index.js'
import { createCredentialVerificationDatabase } from './infrastructure/credential-verification.js'
import { createClientInvitationDatabase } from './infrastructure/client-invitations.js'
import {
  createClientInvitationService,
  type ClientInvitationService,
} from './application/client-invitations.js'
import {
  createStudioOwnershipInvitationService,
  type StudioOwnershipInvitationService,
} from './application/ownership-invitations.js'
import { createOwnershipInvitationDatabase } from './infrastructure/ownership-invitations.js'
import {
  createTeamInvitationResendService,
  type TeamInvitationResendService,
} from './application/team-invitation-resends.js'
import { createTeamInvitationResendDatabase } from './infrastructure/team-invitation-resends.js'
import {
  createClientInvitationResendService,
  type ClientInvitationResendService,
} from './application/client-invitation-resends.js'
import { createClientInvitationResendDatabase } from './infrastructure/client-invitation-resends.js'
import {
  createAccountRecoveryService,
  type AccountRecoveryService,
} from './application/account-recovery.js'
import { createAccountRecoveryDatabase } from './infrastructure/account-recovery.js'
import { createBodyProgressService, type BodyProgressService } from './application/body-progress.js'
import { createBodyProgressDatabase } from './infrastructure/body-progress.js'
import {
  createHealthContextService,
  type HealthContextService,
} from './application/health-context.js'
import { createHealthContextDatabase } from './infrastructure/health-context.js'
import { createOwnProfileService, type OwnProfileService } from './application/own-profile.js'
import { createOwnProfileDatabase } from './infrastructure/own-profile.js'
import {
  createSpacePreferencesService,
  type SpacePreferencesService,
} from './application/space-preferences.js'
import { createSpacePreferencesDatabase } from './infrastructure/space-preferences.js'
import { createSpaceNoticesService, type SpaceNoticesService } from './application/space-notices.js'
import { createSpaceNoticesDatabase } from './infrastructure/space-notices.js'

let cachedHealthContext: HealthContextService | undefined

export function spaceHealthContextService(): HealthContextService {
  if (cachedHealthContext) return cachedHealthContext
  const issuer = process.env.WORKOS_ISSUER
  if (!issuer) throw new Error('WORKOS_ISSUER is not set')
  cachedHealthContext = createHealthContextService({
    database: createHealthContextDatabase(),
    issuer,
    requestId: () => randomUUID(),
  })
  return cachedHealthContext
}

let cachedSpacePreferences: SpacePreferencesService | undefined

export function spacePreferencesService(): SpacePreferencesService {
  if (cachedSpacePreferences) return cachedSpacePreferences
  const issuer = process.env.WORKOS_ISSUER
  if (!issuer) throw new Error('WORKOS_ISSUER is not set')
  cachedSpacePreferences = createSpacePreferencesService({
    database: createSpacePreferencesDatabase(),
    issuer,
    requestId: () => randomUUID(),
  })
  return cachedSpacePreferences
}

let cachedSpaceNotices: SpaceNoticesService | undefined

export function spaceNoticesService(): SpaceNoticesService {
  if (cachedSpaceNotices) return cachedSpaceNotices
  const issuer = process.env.WORKOS_ISSUER
  if (!issuer) throw new Error('WORKOS_ISSUER is not set')
  cachedSpaceNotices = createSpaceNoticesService({
    database: createSpaceNoticesDatabase(),
    issuer,
    requestId: () => randomUUID(),
  })
  return cachedSpaceNotices
}

let cachedOwnProfile: OwnProfileService | undefined

export function spaceOwnProfileService(): OwnProfileService {
  if (cachedOwnProfile) return cachedOwnProfile
  const issuer = process.env.WORKOS_ISSUER
  if (!issuer) throw new Error('WORKOS_ISSUER is not set')
  cachedOwnProfile = createOwnProfileService({
    database: createOwnProfileDatabase(),
    issuer,
    requestId: () => randomUUID(),
  })
  return cachedOwnProfile
}

let cachedPasswordChange: PasswordChangeService | undefined

export function spacePasswordChangeService(): PasswordChangeService {
  if (cachedPasswordChange) return cachedPasswordChange
  const issuer = process.env.WORKOS_ISSUER
  if (!issuer) throw new Error('WORKOS_ISSUER is not set')
  cachedPasswordChange = createPasswordChangeService({
    database: createPasswordChangeDatabase(),
    identity: createPasswordChangeIdentityFromEnv(),
    issuer,
    requestId: () => randomUUID(),
  })
  return cachedPasswordChange
}

let cachedBodyProgress: BodyProgressService | undefined

export function spaceBodyProgressService(): BodyProgressService {
  if (cachedBodyProgress) return cachedBodyProgress
  const issuer = process.env.WORKOS_ISSUER
  if (!issuer) throw new Error('WORKOS_ISSUER is not set')
  cachedBodyProgress = createBodyProgressService({
    database: createBodyProgressDatabase(),
    issuer,
    requestId: () => randomUUID(),
  })
  return cachedBodyProgress
}

let cachedRecoveries: AccountRecoveryService | undefined

export function accountRecoveryService(): AccountRecoveryService {
  cachedRecoveries ??= createAccountRecoveryService(createAccountRecoveryDatabase())
  return cachedRecoveries
}

let cachedOwnership: StudioOwnershipInvitationService | undefined

export function studioOwnershipInvitationService(): StudioOwnershipInvitationService {
  cachedOwnership ??= createStudioOwnershipInvitationService(createOwnershipInvitationDatabase())
  return cachedOwnership
}

let cachedResends: TeamInvitationResendService | undefined

export function teamInvitationResendService(): TeamInvitationResendService {
  cachedResends ??= createTeamInvitationResendService(createTeamInvitationResendDatabase())
  return cachedResends
}

let cachedClientResends: ClientInvitationResendService | undefined

export function clientInvitationResendService(): ClientInvitationResendService {
  cachedClientResends ??= createClientInvitationResendService(
    createClientInvitationResendDatabase(),
  )
  return cachedClientResends
}

let cached: StudioSessionService | undefined
let cachedOnboarding: OnboardingService | undefined
let cachedProfessional: StudioProfessionalService | undefined
let cachedRegistrations: SpaceRegistrationService | undefined
let cachedSpaceOnboarding: SpaceOnboardingService | undefined
let cachedWebhooks: IdentityWebhookService | undefined
let cachedInvitations: StudioInvitationService | undefined
let cachedClientInvitations: ClientInvitationService | undefined
let cachedBackoffice: BackofficeAuthenticationService | undefined
let cachedVerification: CredentialVerificationService | undefined

export function credentialVerificationService(): CredentialVerificationService {
  cachedVerification ??= createCredentialVerificationService(createCredentialVerificationDatabase())
  return cachedVerification
}

export function studioSessionService(): StudioSessionService {
  if (cached) return cached

  const issuer = process.env.WORKOS_ISSUER
  if (!issuer) throw new Error('WORKOS_ISSUER is not set')
  const studioWebUrl = trustedStudioWebUrl()
  cached = createStudioSessionService({
    authProvider: authProvider(),
    database: createIdentitySessionDatabase(),
    tokenVault: createSessionTokenVaultFromEnv(),
    issuer,
    studioWebUrl,
  })
  return cached
}

export function studioOnboardingService(): OnboardingService {
  cachedOnboarding ??= createOnboardingService(createIdentityOnboardingDatabase())
  return cachedOnboarding
}

export function studioProfessionalService(): StudioProfessionalService {
  cachedProfessional ??= createStudioProfessionalService(createIdentityProfessionalDatabase())
  return cachedProfessional
}

/** Test seam. Undefined restores environment-backed construction. */
export function setStudioSessionService(service: StudioSessionService | undefined): void {
  cached = service
}

/**
 * Needs no database and no issuer: account creation touches the provider only.
 */
let cachedSpaceActor: SpaceActorResolver | undefined

export function spaceRegistrationService(): SpaceRegistrationService {
  if (cachedRegistrations) return cachedRegistrations
  const issuer = process.env.WORKOS_ISSUER
  if (!issuer) throw new Error('WORKOS_ISSUER is not set')
  cachedRegistrations = createSpaceRegistrationService({ authProvider: authProvider(), issuer })
  return cachedRegistrations
}

/** Test seam. Undefined restores environment-backed construction. */
export function setSpaceRegistrationService(service: SpaceRegistrationService | undefined): void {
  cachedRegistrations = service
}

export function spaceActorResolver(): SpaceActorResolver {
  const issuer = process.env.WORKOS_ISSUER
  if (!issuer) throw new Error('WORKOS_ISSUER is not set')
  cachedSpaceActor ??= createSpaceActorResolver({
    accounts: createIdentitySessionDatabase(),
    issuer,
  })
  return cachedSpaceActor
}

/** Test seam. Undefined restores environment-backed construction. */
export function setSpaceActorResolver(resolver: SpaceActorResolver | undefined): void {
  cachedSpaceActor = resolver
}

export function spaceOnboardingService(): SpaceOnboardingService {
  if (cachedSpaceOnboarding) return cachedSpaceOnboarding
  const issuer = process.env.WORKOS_ISSUER
  if (!issuer) throw new Error('WORKOS_ISSUER is not set')
  cachedSpaceOnboarding = createSpaceOnboardingService({
    accounts: createIdentitySessionDatabase(),
    onboarding: studioOnboardingService(),
    provider: { identityFor: (subject) => authProvider().identityFor(subject) },
    issuer,
  })
  return cachedSpaceOnboarding
}

/** Test seam. Undefined restores environment-backed construction. */
export function setSpaceOnboardingService(service: SpaceOnboardingService | undefined): void {
  cachedSpaceOnboarding = service
}

export function identityWebhookService(): IdentityWebhookService {
  if (cachedWebhooks) return cachedWebhooks
  const issuer = process.env.WORKOS_ISSUER
  if (!issuer) throw new Error('WORKOS_ISSUER is not set')
  cachedWebhooks = createIdentityWebhookService({
    authProvider: authProvider(),
    database: createIdentityWebhookDatabase(),
    issuer,
  })
  return cachedWebhooks
}

export function studioInvitationService(): StudioInvitationService {
  cachedInvitations ??= createStudioInvitationService(createIdentityInvitationDatabase(), {
    enabled: process.env.STAFF_INVITATION_ISSUANCE_ENABLED === 'true',
  })
  return cachedInvitations
}

export function clientInvitationService(): ClientInvitationService {
  cachedClientInvitations ??= createClientInvitationService(createClientInvitationDatabase(), {
    enabled: process.env.CLIENT_INVITATION_ISSUANCE_ENABLED === 'true',
  })
  return cachedClientInvitations
}

/** Test seam. Undefined restores environment-backed construction. */
export function setClientInvitationService(service: ClientInvitationService | undefined): void {
  cachedClientInvitations = service
}

export function backofficeAuthenticationService(): BackofficeAuthenticationService {
  if (cachedBackoffice) return cachedBackoffice
  const issuer = process.env.WORKOS_ISSUER
  if (!issuer) throw new Error('WORKOS_ISSUER is not set')
  cachedBackoffice = createBackofficeAuthenticationService({
    authProvider: authProvider(),
    database: createBackofficeAuthenticationDatabase(),
    tokenVault: createSessionTokenVaultFromEnv(),
    issuer,
  })
  return cachedBackoffice
}

/** Test seam. Undefined restores environment-backed construction. */
export function setBackofficeAuthenticationService(
  service: BackofficeAuthenticationService | undefined,
): void {
  cachedBackoffice = service
}

export function trustedBackofficeWebUrl(): string {
  const configured = process.env.BACKOFFICE_WEB_URL
  if (!configured) throw new Error('BACKOFFICE_WEB_URL is not set')
  const url = new URL(configured)
  if (url.username || url.password || url.search || url.hash) {
    throw new Error(
      'BACKOFFICE_WEB_URL must be a trusted URL without credentials, query or fragment',
    )
  }
  return url.toString().replace(/\/$/, '')
}

/** Test seam. Undefined restores environment-backed construction. */
export function setStudioInvitationService(service: StudioInvitationService | undefined): void {
  cachedInvitations = service
}

/** Test seam. Undefined restores environment-backed construction. */
export function setIdentityWebhookService(service: IdentityWebhookService | undefined): void {
  cachedWebhooks = service
}

export function trustedStudioWebUrl(): string {
  const configured = process.env.STUDIO_WEB_URL
  if (!configured) throw new Error('STUDIO_WEB_URL is not set')
  const url = new URL(configured)
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('STUDIO_WEB_URL must be a trusted URL without credentials, query or fragment')
  }
  return url.toString().replace(/\/$/, '')
}

let accountErasures: AccountErasureService | undefined

export function spaceErasureService(): AccountErasureService {
  accountErasures ??= createAccountErasureService(createAccountErasureDatabase())
  return accountErasures
}

let bodyPhotos: BodyPhotoService | undefined

/** Body photos: their closed functions, the private store and the shared sanitiser. */
export function spaceBodyPhotoService(): BodyPhotoService {
  bodyPhotos ??= createBodyPhotoService(
    createBodyPhotoDatabase(),
    createObjectStoreFromEnv(process.env),
    createSharpSanitizer(),
  )
  return bodyPhotos
}

let studioClientData: StudioClientDataService | undefined

/** What a client shares with her coach: its closed functions and the private store. */
export function studioClientDataService(): StudioClientDataService {
  studioClientData ??= createStudioClientDataService(
    createStudioClientDataDatabase(),
    createObjectStoreFromEnv(process.env),
  )
  return studioClientData
}

let studioPreferences: StudioPreferencesService | undefined

/** What a person chose for how Studio looks: its two closed functions. */
export function studioPreferencesService(): StudioPreferencesService {
  studioPreferences ??= createStudioPreferencesService(createStudioPreferencesDatabase())
  return studioPreferences
}
