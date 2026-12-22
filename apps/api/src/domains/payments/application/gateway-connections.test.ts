/**
 * `T-PAY-UNIT-05` — connecting a gym's own Mercado Pago account (`OP-PAY-001`, ADR-056).
 *
 * Who may connect and what reconnecting converges on are decided in PostgreSQL
 * (`T-PAY-CONNECT-01/02`). What this layer owns is the order of things: the owner is checked
 * before anybody is sent to the gateway, the tokens are sealed for the connection id the
 * database will store them under, and a lost race (40001) is resealed for the live id once.
 */

import { describe, expect, test } from 'bun:test'
import {
  PaymentGatewayError,
  createFakeGateway,
  createMemoryVault,
  type PaymentGateway,
} from '@allfitone/payment-gateway'

import type {
  GatewayConnectionActor,
  GatewayConnectionDatabase,
} from '../domain/gateway-connections.js'
import { createGatewayConnectionService } from './gateway-connections.js'

const PERSON = '019c3300-0000-7000-8000-000000000001'
const ORGANIZATION = '019c3300-0000-7000-8000-000000000101'
const LIVE = '019c3300-0000-7000-8000-000000000302'
const RACED = '019c3300-0000-7000-8000-000000000303'
const NEW_ID = '019c3300-0000-7000-8000-000000000399'
const REDIRECT = 'https://api.example.test/studio/v1/payment-gateway/callback'
const ACTOR = { organizationId: ORGANIZATION, requestId: 'request' }

type Connect = Parameters<GatewayConnectionDatabase['connect']>[0]

function sqlError(code: string) {
  return Object.assign(new Error(`sql ${code}`), { code })
}

function memoryDatabase(
  options: { live?: (string | null)[]; refuse?: boolean; connectFailures?: string[] } = {},
) {
  const lives = [...(options.live ?? [null])]
  const failures = [...(options.connectFailures ?? [])]
  const reads: GatewayConnectionActor[] = []
  const connects: Connect[] = []
  const disconnects: GatewayConnectionActor[] = []
  let live = lives[0] !== null
  const database: GatewayConnectionDatabase = {
    async liveConnection(input) {
      reads.push(input)
      if (options.refuse) throw sqlError('42501')
      return (lives.length > 1 ? lives.shift() : lives[0]) ?? null
    },
    async connect(input) {
      connects.push(input)
      const failure = failures.shift()
      if (failure) throw sqlError(failure)
      return { connectionId: input.connectionId, created: true }
    },
    async status(input) {
      reads.push(input)
      if (options.refuse) throw sqlError('42501')
      return live
        ? { status: 'connected', connectedAt: new Date('2026-11-01T10:00:00Z') }
        : { status: disconnects.length > 0 ? 'revoked' : 'none', connectedAt: null }
    },
    async disconnect(input) {
      disconnects.push(input)
      if (options.refuse) throw sqlError('42501')
      const revoked = live
      live = false
      return revoked
    },
  }
  return { database, reads, connects, disconnects }
}

function service(
  database: GatewayConnectionDatabase,
  gateway: PaymentGateway = createFakeGateway(),
) {
  const vault = createMemoryVault()
  return {
    vault,
    connections: createGatewayConnectionService({
      database,
      gateway: () => gateway,
      vault: () => vault,
      newConnectionId: () => NEW_ID,
    }),
  }
}

describe('authorize', () => {
  test('checks the owner before naming the gateway page', async () => {
    const calls: string[] = []
    const gateway = createFakeGateway()
    const watched: PaymentGateway = {
      ...gateway,
      authorizationUrl: (request) => {
        calls.push('authorizationUrl')
        return gateway.authorizationUrl(request)
      },
    }
    const { database } = memoryDatabase({ refuse: true })
    const { connections } = service(database, watched)

    await expect(
      connections.authorize(PERSON, {
        ...ACTOR,
        state: 's',
        codeChallenge: 'c',
        redirectUri: REDIRECT,
      }),
    ).rejects.toMatchObject({ code: '42501' })
    expect(calls).toEqual([])
  })

  test('sends the owner to the gateway with the state, the challenge and the callback', async () => {
    const { database, reads } = memoryDatabase()
    const { connections } = service(database)

    const url = new URL(
      await connections.authorize(PERSON, {
        ...ACTOR,
        state: 'the-state',
        codeChallenge: 'the-challenge',
        redirectUri: REDIRECT,
      }),
    )

    expect(reads).toEqual([{ personId: PERSON, ...ACTOR }])
    expect(url.searchParams.get('state')).toBe('the-state')
    expect(url.searchParams.get('code_challenge')).toBe('the-challenge')
    expect(url.searchParams.get('redirect_uri')).toBe(REDIRECT)
  })

  test('an environment with no gateway says so instead of sending anybody anywhere', async () => {
    const { database } = memoryDatabase()
    const refusing: PaymentGateway = {
      ...createFakeGateway(),
      authorizationUrl: () => {
        throw new PaymentGatewayError('not-configured')
      },
    }
    const { connections } = service(database, refusing)

    await expect(
      connections.authorize(PERSON, {
        ...ACTOR,
        state: 's',
        codeChallenge: 'c',
        redirectUri: REDIRECT,
      }),
    ).rejects.toMatchObject({ failure: 'not-configured' })
  })
})

describe('complete', () => {
  const input = { ...ACTOR, code: 'abc', codeVerifier: 'verifier', redirectUri: REDIRECT }

  test('a first connection seals the tokens for a new id', async () => {
    const { database, connects } = memoryDatabase()
    const { connections, vault } = service(database)

    const result = await connections.complete(PERSON, input)

    expect(result).toEqual({ connectionId: NEW_ID, created: true })
    expect(connects).toHaveLength(1)
    const [sent] = connects
    expect(sent?.connectionId).toBe(NEW_ID)
    expect(sent?.accountRef).toBe('fake-account-abc')
    expect(sent?.personId).toBe(PERSON)
    const opened = vault.open(sent?.sealedTokens ?? '', {
      connectionId: NEW_ID,
      organizationId: ORGANIZATION,
    })
    expect(opened.accountRef).toBe('fake-account-abc')
    expect(sent?.expiresAt.getTime()).toBe(opened.expiresAt.getTime())
    expect(sent?.sealedTokens).not.toContain(opened.accessToken)
  })

  test('reconnecting seals for the live connection, so the envelope opens on its row', async () => {
    const { database, connects } = memoryDatabase({ live: [LIVE] })
    const { connections, vault } = service(database)

    await connections.complete(PERSON, input)

    const [sent] = connects
    expect(sent?.connectionId).toBe(LIVE)
    expect(() =>
      vault.open(sent?.sealedTokens ?? '', { connectionId: LIVE, organizationId: ORGANIZATION }),
    ).not.toThrow()
  })

  test('a lost race reseals once for the connection that won', async () => {
    const { database, connects } = memoryDatabase({
      live: [null, RACED],
      connectFailures: ['40001'],
    })
    const { connections, vault } = service(database)

    const result = await connections.complete(PERSON, input)

    expect(result.connectionId).toBe(RACED)
    expect(connects.map((sent) => sent.connectionId)).toEqual([NEW_ID, RACED])
    const resealed = connects[1]?.sealedTokens ?? ''
    expect(() =>
      vault.open(resealed, { connectionId: RACED, organizationId: ORGANIZATION }),
    ).not.toThrow()
  })

  test('a second lost race is not retried again', async () => {
    const { database, connects } = memoryDatabase({
      live: [null, RACED],
      connectFailures: ['40001', '40001'],
    })
    const { connections } = service(database)

    await expect(connections.complete(PERSON, input)).rejects.toMatchObject({ code: '40001' })
    expect(connects).toHaveLength(2)
  })

  test('a refusal other than the race is not retried', async () => {
    const { database, connects } = memoryDatabase({ connectFailures: ['P0004'] })
    const { connections } = service(database)

    await expect(connections.complete(PERSON, input)).rejects.toMatchObject({ code: 'P0004' })
    expect(connects).toHaveLength(1)
  })

  test('nothing is written when the gateway refuses the code', async () => {
    const { database, connects } = memoryDatabase()
    const refusing: PaymentGateway = {
      ...createFakeGateway(),
      exchangeCode: () => Promise.reject(new PaymentGatewayError('invalid')),
    }
    const { connections } = service(database, refusing)

    await expect(connections.complete(PERSON, input)).rejects.toMatchObject({ failure: 'invalid' })
    expect(connects).toEqual([])
  })
})

describe('status and disconnect', () => {
  test('the status is read as the acting person, and only the fact comes back', async () => {
    const { database, reads } = memoryDatabase({ live: [LIVE] })
    const { connections } = service(database)

    const state = await connections.status(PERSON, ACTOR)

    expect(reads).toEqual([{ personId: PERSON, ...ACTOR }])
    expect(Object.keys(state).sort()).toEqual(['connectedAt', 'status'])
    expect(state.status).toBe('connected')
  })

  test('IDEM: disconnecting twice revokes once and then converges', async () => {
    const { database, disconnects } = memoryDatabase({ live: [LIVE] })
    const { connections } = service(database)

    expect(await connections.disconnect(PERSON, ACTOR)).toBe(true)
    expect(await connections.disconnect(PERSON, ACTOR)).toBe(false)
    expect(disconnects).toHaveLength(2)
    expect((await connections.status(PERSON, ACTOR)).status).toBe('revoked')
  })

  test('a refusal from PostgreSQL reaches the caller unchanged', async () => {
    const { database } = memoryDatabase({ live: [LIVE], refuse: true })
    const { connections } = service(database)

    await expect(connections.disconnect(PERSON, ACTOR)).rejects.toMatchObject({ code: '42501' })
    await expect(connections.status(PERSON, ACTOR)).rejects.toMatchObject({ code: '42501' })
  })
})
