/** Studio session use cases. No HTTP and no direct SQL. */

import {
  AuthError,
  type AuthProvider,
  type AuthResult,
  type SessionTokens,
} from '@allfitone/auth-provider'
import {
  analyticsIdentityForSurfaceFromEnvironment,
  type AnalyticsIdentity,
} from '@allfitone/telemetry/node'
import { measureStudioRequestPhase } from '../../../platform/observability/index.js'

import type {
  IdentitySessionDatabase,
  IdentityProfessionalDatabase,
  CommandContext,
  ProfessionalCredentialInput,
  ProfessionalProfileInput,
  RegistrationStatus,
  SessionCipherContext,
  SessionTokenVault,
  StoredSessionSecret,
  StoredAccessSession,
  StudioAccountIdentity,
  AccountActor,
} from '../domain/index.js'
import { ErasedAccountError } from '../domain/index.js'

const REFRESH_WINDOW_MS = 30_000

export {
  createOnboardingService,
  createSpaceOnboardingService,
  type OnboardingService,
  type SpaceOnboardingService,
} from './onboarding.js'

export type StudioSessionErrorCode =
  | 'unauthenticated'
  | 'account-closed'
  | 'upstream-unavailable'
  | 'weak-password'
  | 'invalid-request'

export class StudioSessionError extends Error {
  constructor(readonly code: StudioSessionErrorCode) {
    super(code)
    this.name = 'StudioSessionError'
  }
}

export interface StudioSessionService {
  completeCode(code: string): Promise<{ opaqueToken: string }>
  /** ADR-055: email and password on Studio's own screen; same session as the callback. */
  signInWithPassword(email: string, password: string): Promise<{ opaqueToken: string }>
  /** Creates the credential and sends the code. Resolves the same whether or not it existed. */
  register(email: string, password: string): Promise<void>
  /** Redeems the six-digit code, then signs in and opens the first session. */
  verifyRegistration(
    email: string,
    password: string,
    code: string,
  ): Promise<{ opaqueToken: string }>
  /** WorkOS sends the link; the caller answers the same whatever happens. */
  requestPasswordReset(email: string): Promise<void>
  readSession(opaqueToken: string): Promise<{
    authenticated: true
    registration_status: RegistrationStatus
    identity: { given_name: string | null; family_name: string | null }
    /** Optional only for injected test seams, like analytics; the handler answers null. */
    recent_authentication_expires_at?: string | null
    analytics?: AnalyticsIdentity
  }>
  resolveActor(opaqueToken: string): Promise<AccountActor>
  resolveAccountIdentity(opaqueToken: string): Promise<StudioAccountIdentity>
  logout(opaqueToken: string | undefined): Promise<StudioLogoutResult>
}

export type StudioLogoutOutcome = 'already-absent' | 'partial' | 'revoked'

export interface StudioLogoutResult {
  redirectUrl: string
  outcome: StudioLogoutOutcome
}

export class StudioProfessionalError extends Error {
  constructor(readonly code: 'registration-incomplete') {
    super(code)
    this.name = 'StudioProfessionalError'
  }
}

export interface StudioProfessionalService {
  getMe(actor: AccountActor, requestId: string): ReturnType<IdentityProfessionalDatabase['getMe']>
  putProfile(
    actor: AccountActor,
    input: CommandContext & ProfessionalProfileInput,
  ): ReturnType<IdentityProfessionalDatabase['putProfile']>
  declareCredential(
    actor: AccountActor,
    input: CommandContext & ProfessionalCredentialInput,
  ): ReturnType<IdentityProfessionalDatabase['declareCredential']>
  reviseCredential(
    actor: AccountActor,
    credentialId: string,
    input: CommandContext & ProfessionalCredentialInput,
  ): ReturnType<IdentityProfessionalDatabase['reviseCredential']>
  retireCredential(
    actor: AccountActor,
    credentialId: string,
    command: CommandContext,
  ): ReturnType<IdentityProfessionalDatabase['retireCredential']>
}

export interface StudioSessionDependencies {
  authProvider: AuthProvider
  database: IdentitySessionDatabase
  tokenVault: SessionTokenVault
  issuer: string
  studioWebUrl: string
  now?: () => Date
}

export function createStudioSessionService(
  dependencies: StudioSessionDependencies,
): StudioSessionService {
  const now = dependencies.now ?? (() => new Date())

  /** Whatever proved who she is, the session opens the same way: Studio token, sub and sid only. */
  async function openSession(result: AuthResult): Promise<{ opaqueToken: string }> {
    const verified = await dependencies.authProvider.verifyAccessToken(
      result.tokens.accessToken,
      'studio',
    )
    if (result.subject !== verified.subject) throw new StudioSessionError('unauthenticated')

    const account = await dependencies.database
      .resolveOrCreateAccount(dependencies.issuer, verified.subject)
      .catch((cause) => {
        if (cause instanceof ErasedAccountError) throw new StudioSessionError('account-closed')
        throw cause
      })
    const context = cipherContext(account.accountId, verified.sessionId)
    const opaqueToken = dependencies.tokenVault.generateOpaqueToken()
    await dependencies.database.createSession({
      accountId: account.accountId,
      providerSessionId: verified.sessionId,
      tokenHash: dependencies.tokenVault.hashOpaqueToken(opaqueToken),
      tokenCiphertext: dependencies.tokenVault.seal(
        { tokens: result.tokens, identity: result.identity },
        context,
      ),
      accessTokenExpiresAt: expiresAt(result.tokens, now()),
      authenticatedAt: verified.authenticatedAt,
    })
    return { opaqueToken }
  }

  return {
    async completeCode(code) {
      const result = await dependencies.authProvider.authenticateWithCode(code, 'studio')
      return openSession(result)
    },

    async signInWithPassword(email, password) {
      try {
        const result = await dependencies.authProvider.authenticateWithPassword(
          { email, password },
          'studio',
        )
        return await openSession(result)
      } catch (cause) {
        throw toStudioSessionError(cause)
      }
    },

    async register(email, password) {
      try {
        // The outcome says whether a credential was created. Ignored on purpose:
        // answering on it would reveal who is registered (ADR-055, decision 4).
        await dependencies.authProvider.register({ email, password })
      } catch (cause) {
        throw toStudioSessionError(cause)
      }
    },

    async verifyRegistration(email, password, code) {
      try {
        const result = await dependencies.authProvider.verifyEmail(
          { email, password },
          code,
          'studio',
        )
        return await openSession(result)
      } catch (cause) {
        throw toStudioSessionError(cause)
      }
    },

    async requestPasswordReset(email) {
      try {
        // Lower-cased for the provider, which matches addresses case-sensitively.
        await dependencies.authProvider.requestPasswordReset(email.trim().toLowerCase(), 'studio')
      } catch (cause) {
        throw toStudioSessionError(cause)
      }
    },

    async readSession(opaqueToken) {
      const context = await resolveAccountIdentity(opaqueToken)
      return {
        authenticated: true,
        registration_status: context.actor.personId ? 'complete' : 'registration_incomplete',
        identity: {
          given_name: context.identity.givenName,
          family_name: context.identity.familyName,
        },
        recent_authentication_expires_at:
          context.recentAuthenticationExpiresAt?.toISOString() ?? null,
        analytics: context.analytics ?? { distinct_id: null },
      }
    },

    async resolveActor(opaqueToken) {
      return (await resolveAccountIdentity(opaqueToken)).actor
    },

    resolveAccountIdentity,

    async logout(opaqueToken) {
      if (!opaqueToken) {
        return { redirectUrl: dependencies.studioWebUrl, outcome: 'already-absent' }
      }

      let session: StoredAccessSession | undefined
      try {
        session = await dependencies.database.loadSession(
          dependencies.tokenVault.hashOpaqueToken(opaqueToken),
        )
      } catch {
        return {
          redirectUrl: partialLogoutReturnTo(dependencies.studioWebUrl),
          outcome: 'partial',
        }
      }
      if (!session) {
        return { redirectUrl: dependencies.studioWebUrl, outcome: 'already-absent' }
      }

      try {
        const revoked = await dependencies.database.revokeSession(session.sessionId)
        return {
          redirectUrl: dependencies.authProvider.getLogoutUrl({
            sessionId: session.providerSessionId,
            returnTo: dependencies.studioWebUrl,
          }),
          outcome: revoked ? 'revoked' : 'already-absent',
        }
      } catch {
        const returnTo = partialLogoutReturnTo(dependencies.studioWebUrl)
        try {
          return {
            redirectUrl: dependencies.authProvider.getLogoutUrl({
              sessionId: session.providerSessionId,
              returnTo,
            }),
            outcome: 'partial',
          }
        } catch {
          return { redirectUrl: returnTo, outcome: 'partial' }
        }
      }
    },
  }

  async function resolveAccountIdentity(opaqueToken: string): Promise<StudioAccountIdentity> {
    const { session, secret } = await authenticatedSession(opaqueToken, true)
    const registration = await dependencies.database.resolveRegistration(session.accountId)
    if (!registration) {
      await dependencies.database.revokeSession(session.sessionId)
      throw new StudioSessionError('unauthenticated')
    }
    if (registration.personStatus === 'closed') {
      await dependencies.database.revokeSession(session.sessionId)
      throw new StudioSessionError('account-closed')
    }
    if (registration.personId && registration.personStatus !== 'active') {
      await dependencies.database.revokeSession(session.sessionId)
      throw new StudioSessionError('unauthenticated')
    }
    return {
      actor: {
        accountId: session.accountId,
        ...(registration.personId ? { personId: registration.personId } : {}),
        sessionId: session.sessionId,
      },
      identity: secret.identity,
      recentAuthenticationExpiresAt: session.recentAuthenticationExpiresAt,
      analytics: analyticsIdentityForSurfaceFromEnvironment(
        'studio',
        dependencies.issuer,
        session.externalSubject,
      ),
    }
  }

  async function authenticatedSession(
    opaqueToken: string,
    reloadAfterRace: boolean,
  ): Promise<{ session: StoredAccessSession; secret: StoredSessionSecret }> {
    const session = await dependencies.database.loadSession(
      dependencies.tokenVault.hashOpaqueToken(opaqueToken),
    )
    if (!session) throw new StudioSessionError('unauthenticated')

    const context = cipherContext(session.accountId, session.providerSessionId)
    let secret: StoredSessionSecret
    try {
      secret = dependencies.tokenVault.open(session.tokenCiphertext, context)
    } catch {
      await dependencies.database.revokeSession(session.sessionId)
      throw new StudioSessionError('unauthenticated')
    }

    if (session.accessTokenExpiresAt.getTime() <= now().getTime() + REFRESH_WINDOW_MS) {
      let refreshed: SessionTokens
      try {
        refreshed = await measureStudioRequestPhase('workos-refresh', () =>
          dependencies.authProvider.refresh(secret.tokens.refreshToken, 'studio'),
        )
      } catch (error) {
        if (error instanceof AuthError && error.retryable) {
          if (session.accessTokenExpiresAt.getTime() <= now().getTime()) {
            throw new StudioSessionError('upstream-unavailable')
          }
          await verify(secret.tokens.accessToken, session)
          return { session, secret }
        }
        await dependencies.database.revokeSession(session.sessionId)
        throw new StudioSessionError('unauthenticated')
      }

      await verify(refreshed.accessToken, session)
      const rotated = await dependencies.database.rotateSession({
        sessionId: session.sessionId,
        expectedTokenVersion: session.tokenVersion,
        tokenCiphertext: dependencies.tokenVault.seal(
          { tokens: refreshed, identity: secret.identity },
          context,
        ),
        accessTokenExpiresAt: expiresAt(refreshed, now()),
      })
      if (!rotated) {
        if (!reloadAfterRace) throw new StudioSessionError('upstream-unavailable')
        return authenticatedSession(opaqueToken, false)
      }
      return { session, secret: { tokens: refreshed, identity: secret.identity } }
    }

    await verify(secret.tokens.accessToken, session)
    return { session, secret }
  }

  async function verify(accessToken: string, session: StoredAccessSession): Promise<void> {
    try {
      const verified = await measureStudioRequestPhase('token-local', () =>
        dependencies.authProvider.verifyAccessToken(accessToken, 'studio'),
      )
      if (
        verified.subject !== session.externalSubject ||
        verified.sessionId !== session.providerSessionId ||
        verified.surface !== 'studio'
      ) {
        await dependencies.database.revokeSession(session.sessionId)
        throw new StudioSessionError('unauthenticated')
      }
    } catch (error) {
      if (error instanceof StudioSessionError) throw error
      if (error instanceof AuthError && error.retryable) {
        throw new StudioSessionError('upstream-unavailable')
      }
      await dependencies.database.revokeSession(session.sessionId)
      throw new StudioSessionError('unauthenticated')
    }
  }
}

function partialLogoutReturnTo(studioWebUrl: string): string {
  const returnTo = new URL(studioWebUrl)
  returnTo.searchParams.set('logout', 'partial')
  return returnTo.toString()
}

export function createStudioProfessionalService(
  professionalDatabase: IdentityProfessionalDatabase,
): StudioProfessionalService {
  const personId = (actor: AccountActor) => {
    if (!actor.personId) throw new StudioProfessionalError('registration-incomplete')
    return actor.personId
  }

  return {
    getMe: (actor, requestId) => professionalDatabase.getMe(personId(actor), requestId),
    putProfile: (actor, input) =>
      professionalDatabase.putProfile({ personId: personId(actor), ...input }),
    declareCredential: (actor, input) =>
      professionalDatabase.declareCredential({ personId: personId(actor), ...input }),
    reviseCredential: (actor, credentialId, input) =>
      professionalDatabase.reviseCredential({
        personId: personId(actor),
        credentialId,
        ...input,
      }),
    retireCredential: (actor, credentialId, command) =>
      professionalDatabase.retireCredential({
        personId: personId(actor),
        credentialId,
        ...command,
      }),
  }
}

function cipherContext(accountId: string, providerSessionId: string): SessionCipherContext {
  return { accountId, providerSessionId, surface: 'studio' }
}

function expiresAt(tokens: SessionTokens, now: Date): Date {
  return new Date(now.getTime() + tokens.expiresIn * 1000)
}

/**
 * One answer for every wrong credential; only a weak password is precise.
 * `detail` stays server-side, like Space's registration errors.
 */
function toStudioSessionError(cause: unknown): StudioSessionError {
  if (cause instanceof StudioSessionError) return cause
  console.warn('[identity] studio sign-in failed', {
    code: cause instanceof AuthError ? cause.code : 'non-auth-error',
  })
  if (!(cause instanceof AuthError)) return new StudioSessionError('upstream-unavailable')
  switch (cause.code) {
    case 'invalid_credentials':
    case 'invalid_token':
      return new StudioSessionError('unauthenticated')
    case 'weak_password':
      return new StudioSessionError('weak-password')
    case 'invalid_email':
      return new StudioSessionError('invalid-request')
    default:
      return new StudioSessionError('upstream-unavailable')
  }
}
