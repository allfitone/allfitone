import { describe, expect, test } from 'bun:test'
import { AuthError, type AuthProvider } from '@allfitone/auth-provider'

import type {
  ActorRegistration,
  IdentitySessionDatabase,
  SessionTokenVault,
  StoredAccessSession,
} from '../domain/index.js'
import { ErasedAccountError } from '../domain/index.js'
import { createStudioSessionService, StudioSessionError } from './index.js'

const NOW = new Date('2026-08-06T12:00:00.000Z')
const CURRENT = { accessToken: 'access-current', refreshToken: 'refresh-current', expiresIn: 300 }
const ROTATED = { accessToken: 'access-rotated', refreshToken: 'refresh-rotated', expiresIn: 300 }
const IDENTITY = {
  givenName: 'Ada',
  familyName: 'Lovelace',
  verifiedEmail: 'ada@example.test',
}

function provider(overrides: Partial<AuthProvider> = {}): AuthProvider {
  return {
    getAuthorizationUrl: () => 'https://workos.test/authorize',
    getLogoutUrl: ({ sessionId, returnTo }) =>
      `https://workos.test/logout?sid=${sessionId}&return_to=${encodeURIComponent(returnTo)}`,
    authenticateWithCode: async () => ({ subject: 'user_1', identity: IDENTITY, tokens: CURRENT }),
    authenticateWithPassword: async () => ({
      subject: 'user_1',
      identity: IDENTITY,
      tokens: CURRENT,
    }),
    refresh: async () => ROTATED,
    verifyAccessToken: async () => ({
      subject: 'user_1',
      sessionId: 'provider_session_1',
      surface: 'studio',
      authenticatedAt: null,
    }),
    verifyWebhookEvent: async () => null,
    register: async () => {
      throw new Error('not used')
    },
    verifyEmail: async () => {
      throw new Error('not used')
    },
    updateEmail: async () => undefined,
    identityFor: async () => ({ givenName: null, familyName: null, verifiedEmail: null }),
    enrollTotp: async () => {
      throw new Error('not used')
    },
    challengeTotp: async () => {
      throw new Error('not used')
    },
    verifyTotp: async () => {
      throw new Error('not used')
    },
    deleteAuthenticationFactor: async () => undefined,
    requestPasswordReset: async () => undefined,
    revokeSession: async () => undefined,
    revokeSessions: async () => undefined,
    ...overrides,
  }
}

class MemoryDatabase implements IdentitySessionDatabase {
  session: StoredAccessSession | undefined
  registration: ActorRegistration | undefined = {}
  revoked = false
  rotations = 0
  accountResolutions = 0
  failLoad = false
  failRevoke = false
  erased = false
  authenticatedAt: Date | null | undefined

  async resolveOrCreateAccount() {
    this.accountResolutions += 1
    if (this.erased) throw new ErasedAccountError()
    return { accountId: 'account_1' }
  }

  async createSession(input: {
    accountId: string
    providerSessionId: string
    tokenHash: Uint8Array
    tokenCiphertext: string
    accessTokenExpiresAt: Date
    authenticatedAt: Date | null
  }) {
    this.authenticatedAt = input.authenticatedAt
    this.session = {
      sessionId: 'session_1',
      accountId: input.accountId,
      externalSubject: 'user_1',
      providerSessionId: input.providerSessionId,
      tokenCiphertext: input.tokenCiphertext,
      accessTokenExpiresAt: input.accessTokenExpiresAt,
      tokenVersion: 1,
      recentAuthenticationExpiresAt: null,
    }
    return 'session_1'
  }

  async loadSession() {
    if (this.failLoad) throw new Error('database unavailable')
    return this.revoked ? undefined : this.session
  }

  async rotateSession(input: {
    sessionId: string
    expectedTokenVersion: number
    tokenCiphertext: string
    accessTokenExpiresAt: Date
  }) {
    this.rotations += 1
    if (!this.session || this.session.tokenVersion !== input.expectedTokenVersion) return false
    this.session = {
      ...this.session,
      tokenCiphertext: input.tokenCiphertext,
      accessTokenExpiresAt: input.accessTokenExpiresAt,
      tokenVersion: this.session.tokenVersion + 1,
    }
    return true
  }

  async revokeSession() {
    if (this.failRevoke) throw new Error('database unavailable')
    this.revoked = true
    return true
  }

  async resolveRegistration() {
    return this.registration
  }
}

function vault(): SessionTokenVault {
  return {
    generateOpaqueToken: () => 'opaque',
    hashOpaqueToken: () => new Uint8Array(32).fill(1),
    deriveOpaqueToken: () => 'derived',
    seal: (secret) =>
      `v1.${secret.tokens.accessToken}.${secret.identity.givenName}.${secret.identity.familyName}`,
    open: (ciphertext) => {
      const [, accessToken, givenName, familyName] = ciphertext.split('.')
      return {
        tokens: accessToken?.includes('rotated') ? ROTATED : CURRENT,
        identity: {
          givenName: givenName ?? null,
          familyName: familyName ?? null,
          verifiedEmail: 'ada@example.test',
        },
      }
    },
    sealBackofficeAttempt: () => 'not-used',
    openBackofficeAttempt: () => {
      throw new Error('not used')
    },
  }
}

function service(
  database: MemoryDatabase,
  authProvider: AuthProvider = provider(),
  tokenVault: SessionTokenVault = vault(),
) {
  return createStudioSessionService({
    authProvider,
    database,
    tokenVault,
    issuer: 'https://issuer.test',
    studioWebUrl: 'https://studio.test',
    now: () => NOW,
  })
}

describe('completeCode', () => {
  test('creates an access account and opaque session without a person', async () => {
    const database = new MemoryDatabase()
    await expect(service(database).completeCode('code')).resolves.toEqual({ opaqueToken: 'opaque' })
    expect(database.accountResolutions).toBe(1)
    expect(database.session?.tokenCiphertext).toBe('v1.access-current.Ada.Lovelace')
    expect(database.session?.accessTokenExpiresAt.toISOString()).toBe('2026-08-06T12:05:00.000Z')
  })

  test('stores when WorkOS says the person last authenticated', async () => {
    const database = new MemoryDatabase()
    const authenticatedAt = new Date('2026-08-06T11:59:30.000Z')
    const authProvider = provider({
      verifyAccessToken: async () => ({
        subject: 'user_1',
        sessionId: 'provider_session_1',
        surface: 'studio',
        authenticatedAt,
      }),
    })
    await service(database, authProvider).completeCode('code')
    expect(database.authenticatedAt).toEqual(authenticatedAt)
  })

  test('stores no instant when the token does not say', async () => {
    const database = new MemoryDatabase()
    await service(database).completeCode('code')
    expect(database.authenticatedAt).toBeNull()
  })

  test('rejects a subject mismatch before touching PostgreSQL', async () => {
    const database = new MemoryDatabase()
    const authProvider = provider({
      verifyAccessToken: async () => ({
        subject: 'different',
        sessionId: 'provider_session_1',
        surface: 'studio',
        authenticatedAt: null,
      }),
    })
    await expect(service(database, authProvider).completeCode('code')).rejects.toEqual(
      new StudioSessionError('unauthenticated'),
    )
    expect(database.accountResolutions).toBe(0)
  })
})

describe('readSession', () => {
  test('reports registration incomplete without exposing account identifiers', async () => {
    const database = new MemoryDatabase()
    await service(database).completeCode('code')
    await expect(service(database).readSession('opaque')).resolves.toEqual({
      authenticated: true,
      registration_status: 'registration_incomplete',
      identity: { given_name: 'Ada', family_name: 'Lovelace' },
      recent_authentication_expires_at: null,
      analytics: { distinct_id: null },
    })
  })

  test('says until when the sign-in counts as recent, as PostgreSQL computed it', async () => {
    const database = new MemoryDatabase()
    await service(database).completeCode('code')
    if (!database.session) throw new Error('no session')
    database.session.recentAuthenticationExpiresAt = new Date('2026-08-06T12:09:30.000Z')
    await expect(service(database).readSession('opaque')).resolves.toMatchObject({
      recent_authentication_expires_at: '2026-08-06T12:09:30.000Z',
    })
  })

  test('returns only a versioned pseudonym when analytics is configured', async () => {
    const previousVersion = process.env.ANALYTICS_PSEUDONYM_ACTIVE_VERSION
    const previousKey = process.env.ANALYTICS_PSEUDONYM_KEY_V1
    const previousGate = process.env.ANALYTICS_STUDIO_CLIENT_ENABLED
    const previousNodeEnv = process.env.NODE_ENV
    process.env.ANALYTICS_PSEUDONYM_ACTIVE_VERSION = '1'
    process.env.ANALYTICS_PSEUDONYM_KEY_V1 = Buffer.alloc(32, 7).toString('base64')
    process.env.ANALYTICS_STUDIO_CLIENT_ENABLED = 'true'
    process.env.NODE_ENV = 'production'
    try {
      const database = new MemoryDatabase()
      await service(database).completeCode('code')
      const result = await service(database).readSession('opaque')

      expect(result.analytics?.distinct_id).toMatch(/^a1_[A-Za-z0-9_-]{43}$/)
      expect(JSON.stringify(result.analytics)).not.toContain('user_1')
    } finally {
      if (previousVersion === undefined) delete process.env.ANALYTICS_PSEUDONYM_ACTIVE_VERSION
      else process.env.ANALYTICS_PSEUDONYM_ACTIVE_VERSION = previousVersion
      if (previousKey === undefined) delete process.env.ANALYTICS_PSEUDONYM_KEY_V1
      else process.env.ANALYTICS_PSEUDONYM_KEY_V1 = previousKey
      if (previousGate === undefined) delete process.env.ANALYTICS_STUDIO_CLIENT_ENABLED
      else process.env.ANALYTICS_STUDIO_CLIENT_ENABLED = previousGate
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV
      else process.env.NODE_ENV = previousNodeEnv
    }
  })

  test('reports complete only for an active linked person', async () => {
    const database = new MemoryDatabase()
    database.registration = { personId: 'person_1', personStatus: 'active' }
    await service(database).completeCode('code')
    await expect(service(database).readSession('opaque')).resolves.toMatchObject({
      registration_status: 'complete',
    })
  })

  test('revokes a session linked to a closed person', async () => {
    const database = new MemoryDatabase()
    database.registration = { personId: 'person_1', personStatus: 'closed' }
    await service(database).completeCode('code')
    await expect(service(database).readSession('opaque')).rejects.toEqual(
      new StudioSessionError('account-closed'),
    )
    expect(database.revoked).toBeTrue()
  })

  test('opens no session for the provider user of an erased account (TECH-410)', async () => {
    const database = new MemoryDatabase()
    database.erased = true
    await expect(service(database).completeCode('code')).rejects.toEqual(
      new StudioSessionError('account-closed'),
    )
    expect(database.session).toBeUndefined()
  })

  test('fails closed when a linked person cannot be resolved as active', async () => {
    const database = new MemoryDatabase()
    database.registration = { personId: 'person_1' }
    await service(database).completeCode('code')
    await expect(service(database).readSession('opaque')).rejects.toEqual(
      new StudioSessionError('unauthenticated'),
    )
    expect(database.revoked).toBeTrue()
  })

  test('revokes a session when its account cannot be resolved through RLS', async () => {
    const database = new MemoryDatabase()
    database.registration = undefined
    await service(database).completeCode('code')
    await expect(service(database).readSession('opaque')).rejects.toEqual(
      new StudioSessionError('unauthenticated'),
    )
    expect(database.revoked).toBeTrue()
  })

  test('rotates and persists a refresh token before returning', async () => {
    const database = new MemoryDatabase()
    await service(database).completeCode('code')
    if (database.session) database.session.accessTokenExpiresAt = new Date(NOW.getTime() + 10_000)

    await service(database).readSession('opaque')
    expect(database.rotations).toBe(1)
    expect(database.session?.tokenCiphertext).toBe('v1.access-rotated.Ada.Lovelace')
    expect(database.session?.tokenVersion).toBe(2)
  })

  test('keeps an unexpired session on a transient refresh failure', async () => {
    const database = new MemoryDatabase()
    await service(database).completeCode('code')
    if (database.session) database.session.accessTokenExpiresAt = new Date(NOW.getTime() + 10_000)
    const authProvider = provider({
      refresh: async () => {
        throw new AuthError('provider_unavailable')
      },
    })
    await expect(service(database, authProvider).readSession('opaque')).resolves.toMatchObject({
      authenticated: true,
    })
    expect(database.revoked).toBeFalse()
  })

  test('revokes on a terminal refresh failure', async () => {
    const database = new MemoryDatabase()
    await service(database).completeCode('code')
    if (database.session) database.session.accessTokenExpiresAt = new Date(NOW.getTime() - 1)
    const authProvider = provider({
      refresh: async () => {
        throw new AuthError('invalid_token')
      },
    })
    await expect(service(database, authProvider).readSession('opaque')).rejects.toEqual(
      new StudioSessionError('unauthenticated'),
    )
    expect(database.revoked).toBeTrue()
  })
})

describe('logout', () => {
  test('revokes the local session before returning hosted logout', async () => {
    const database = new MemoryDatabase()
    await service(database).completeCode('code')
    const authProvider = provider({
      getLogoutUrl: ({ sessionId, returnTo }) => {
        expect(database.revoked).toBeTrue()
        return `https://workos.test/logout?sid=${sessionId}&return_to=${encodeURIComponent(returnTo)}`
      },
    })
    const result = await service(database, authProvider).logout('opaque')
    expect(result).toEqual({
      redirectUrl:
        'https://workos.test/logout?sid=provider_session_1&return_to=https%3A%2F%2Fstudio.test',
      outcome: 'revoked',
    })
    expect(database.revoked).toBeTrue()
  })

  test('treats a missing cookie or revoked session as already absent', async () => {
    const database = new MemoryDatabase()
    await expect(service(database).logout(undefined)).resolves.toEqual({
      redirectUrl: 'https://studio.test',
      outcome: 'already-absent',
    })
    await expect(service(database).logout('opaque')).resolves.toEqual({
      redirectUrl: 'https://studio.test',
      outcome: 'already-absent',
    })
  })

  test('returns a local partial destination when the session cannot be loaded', async () => {
    const database = new MemoryDatabase()
    database.failLoad = true
    await expect(service(database).logout('opaque')).resolves.toEqual({
      redirectUrl: 'https://studio.test/?logout=partial',
      outcome: 'partial',
    })
  })

  test('still issues hosted logout with a partial return when local revocation fails', async () => {
    const database = new MemoryDatabase()
    await service(database).completeCode('code')
    database.failRevoke = true

    const result = await service(database).logout('opaque')

    expect(result.outcome).toBe('partial')
    expect(result.redirectUrl).toContain('sid=provider_session_1')
    expect(result.redirectUrl).toContain(encodeURIComponent('https://studio.test/?logout=partial'))
  })
})

describe('resolveActor', () => {
  test('names the access session it resolved, so a step-up can ask about that one', async () => {
    const database = new MemoryDatabase()
    database.registration = { personId: 'person_1', personStatus: 'active' }
    await service(database).completeCode('code')
    await expect(service(database).resolveActor('opaque')).resolves.toEqual({
      accountId: 'account_1',
      personId: 'person_1',
      sessionId: 'session_1',
    })
  })
})

describe('signInWithPassword', () => {
  test('opens a Studio session from a password, as the callback does', async () => {
    const database = new MemoryDatabase()
    const calls: unknown[] = []
    const authProvider = provider({
      authenticateWithPassword: async (credentials, surface) => {
        calls.push({ credentials, surface })
        return { subject: 'user_1', identity: IDENTITY, tokens: CURRENT }
      },
    })
    await expect(
      service(database, authProvider).signInWithPassword('ada@example.test', 'Secret123'),
    ).resolves.toEqual({ opaqueToken: 'opaque' })
    expect(calls).toEqual([
      { credentials: { email: 'ada@example.test', password: 'Secret123' }, surface: 'studio' },
    ])
    expect(database.accountResolutions).toBe(1)
    expect(database.session?.tokenCiphertext).toBe('v1.access-current.Ada.Lovelace')
  })

  test('answers one unauthenticated for every wrong credential', async () => {
    const database = new MemoryDatabase()
    const authProvider = provider({
      authenticateWithPassword: async () => {
        throw new AuthError('invalid_credentials', 'unknown or unverified')
      },
    })
    await expect(
      service(database, authProvider).signInWithPassword('ada@example.test', 'Wrong123'),
    ).rejects.toEqual(new StudioSessionError('unauthenticated'))
    expect(database.accountResolutions).toBe(0)
  })

  test('rejects a subject mismatch before touching PostgreSQL', async () => {
    const database = new MemoryDatabase()
    const authProvider = provider({
      verifyAccessToken: async () => ({
        subject: 'different',
        sessionId: 'provider_session_1',
        surface: 'studio',
        authenticatedAt: null,
      }),
    })
    await expect(
      service(database, authProvider).signInWithPassword('ada@example.test', 'Secret123'),
    ).rejects.toEqual(new StudioSessionError('unauthenticated'))
    expect(database.accountResolutions).toBe(0)
  })

  test('reports a provider outage as upstream-unavailable', async () => {
    const authProvider = provider({
      authenticateWithPassword: async () => {
        throw new AuthError('provider_unavailable', 'down')
      },
    })
    await expect(
      service(new MemoryDatabase(), authProvider).signInWithPassword('a@b.test', 'Secret123'),
    ).rejects.toEqual(new StudioSessionError('upstream-unavailable'))
  })
})

describe('register', () => {
  test('creates the credential and says nothing about whether it already existed', async () => {
    const calls: unknown[] = []
    for (const outcome of [{ created: true }, { created: false, resent: true }]) {
      const authProvider = provider({
        register: async (credentials) => {
          calls.push(credentials)
          return outcome
        },
      })
      await expect(
        service(new MemoryDatabase(), authProvider).register('ada@example.test', 'Secret123'),
      ).resolves.toBeUndefined()
    }
    expect(calls).toHaveLength(2)
  })

  test('reports a weak password precisely, and nothing else', async () => {
    const authProvider = provider({
      register: async () => {
        throw new AuthError('weak_password', 'too common')
      },
    })
    await expect(
      service(new MemoryDatabase(), authProvider).register('ada@example.test', 'Password1'),
    ).rejects.toEqual(new StudioSessionError('weak-password'))
  })

  test('creates no account or session', async () => {
    const database = new MemoryDatabase()
    const authProvider = provider({ register: async () => ({ created: true }) })
    await service(database, authProvider).register('ada@example.test', 'Secret123')
    expect(database.accountResolutions).toBe(0)
    expect(database.session).toBeUndefined()
  })
})

describe('verifyRegistration', () => {
  test('redeems the code for Studio and opens the first session', async () => {
    const database = new MemoryDatabase()
    const calls: unknown[] = []
    const authProvider = provider({
      verifyEmail: async (credentials, code, surface) => {
        calls.push({ credentials, code, surface })
        return { subject: 'user_1', identity: IDENTITY, tokens: CURRENT }
      },
    })
    await expect(
      service(database, authProvider).verifyRegistration('ada@example.test', 'Secret123', '123456'),
    ).resolves.toEqual({ opaqueToken: 'opaque' })
    expect(calls).toEqual([
      {
        credentials: { email: 'ada@example.test', password: 'Secret123' },
        code: '123456',
        surface: 'studio',
      },
    ])
    expect(database.accountResolutions).toBe(1)
  })

  test('answers one unauthenticated for a wrong code, password or address', async () => {
    const database = new MemoryDatabase()
    const authProvider = provider({
      verifyEmail: async () => {
        throw new AuthError('invalid_credentials', 'wrong code')
      },
    })
    await expect(
      service(database, authProvider).verifyRegistration('ada@example.test', 'Secret123', '000000'),
    ).rejects.toEqual(new StudioSessionError('unauthenticated'))
    expect(database.session).toBeUndefined()
  })
})

describe('requestPasswordReset', () => {
  test('asks the provider for the Studio surface with a normalized address', async () => {
    const calls: unknown[] = []
    const authProvider = provider({
      requestPasswordReset: async (email, surface) => {
        calls.push({ email, surface })
      },
    })
    await service(new MemoryDatabase(), authProvider).requestPasswordReset(' Ada@Example.TEST ')
    expect(calls).toEqual([{ email: 'ada@example.test', surface: 'studio' }])
  })
})
