/**
 * Erasing her account from the phone (`OP-PRV-008`, TECH-398).
 *
 * The claims a screen would get wrong: the phone forgets only once the server has
 * erased, a refusal leaves everything in place, and a press nobody answered is retried
 * with the same command.
 */

import { describe, expect, test } from 'bun:test'

import type { CommandHeaders } from '@allfitone/contracts/commands'

import { ApiError, type ApiFailure } from './api-error'
import {
  createErasureFlow,
  erasedNotice,
  erasedParams,
  storeWarning,
  type AccountErasure,
  type ErasureOutcome,
  type ErasureTransport,
} from './erasure'
import type { ProStatus } from './pro'
import { textFor } from '../i18n'

// Noon UTC is the 18th from UTC-11 to UTC+11, which covers Colombia and CI alike.
const KEPT_UNTIL = '2036-12-18T12:00:00.000Z'

const ERASED: AccountErasure = {
  categories: [
    { category: 'training', action: 'delete', status: 'executed', retained_until: null },
    { category: 'health', action: 'delete', status: 'executed', retained_until: null },
    {
      category: 'operational',
      action: 'retain_restricted',
      status: 'executed',
      retained_until: KEPT_UNTIL,
    },
    {
      category: 'audit',
      action: 'retain_restricted',
      status: 'executed',
      retained_until: '2036-12-18T11:00:00.000Z',
    },
  ],
}

function harness(answers: ReadonlyArray<AccountErasure | ApiFailure>) {
  const sent: CommandHeaders[] = []
  let forgotten = 0
  let minted = 0
  const pending = [...answers]
  const transport: ErasureTransport = {
    erase: async (command) => {
      sent.push(command)
      const answer = pending.shift()
      if (answer === undefined) throw new Error('no answer scripted')
      if (typeof answer === 'string') throw new ApiError(answer)
      return answer
    },
  }
  const flow = createErasureFlow({
    transport,
    newCommand: () => {
      minted += 1
      return { idempotencyKey: `key-${String(minted)}`, commandId: `command-${String(minted)}` }
    },
    forgetThisPhone: async () => {
      forgotten += 1
    },
  })
  return { flow, sent, forgotten: () => forgotten }
}

describe('the phone forgets only what the server erased', () => {
  test('T-SPC-UNIT-816 an erased account forgets the phone and says until when it keeps', async () => {
    const { flow, forgotten } = harness([ERASED])

    expect(await flow.erase()).toEqual({ state: 'erased', keptUntil: KEPT_UNTIL, held: false })
    expect(forgotten()).toBe(1)
  })

  test('T-SPC-UNIT-817 a category under a legal hold is said, and the phone still forgets', async () => {
    const held: AccountErasure = {
      categories: [
        { category: 'health', action: 'delete', status: 'suspended', retained_until: null },
      ],
    }
    const { flow, forgotten } = harness([held])

    expect(await flow.erase()).toEqual({ state: 'erased', keptUntil: undefined, held: true })
    expect(forgotten()).toBe(1)
  })

  test.each([
    ['account-owns-organization', 'owns-organization'],
    ['account-has-platform-role', 'platform-role'],
  ] as const)(
    'T-SPC-UNIT-818 a refusal (%s) keeps the phone as it was',
    async (failure, reason) => {
      const { flow, forgotten } = harness([failure])

      expect(await flow.erase()).toEqual({ state: 'refused', reason })
      expect(forgotten()).toBe(0)
    },
  )
})

describe('a press nobody answered', () => {
  test('T-SPC-UNIT-819 is retried with the same command, and an answer retires it', async () => {
    const { flow, sent } = harness(['unavailable', 'account-owns-organization', ERASED])

    expect(await flow.erase()).toEqual({ state: 'failed' })
    await flow.erase()
    await flow.erase()

    expect(sent.map((command) => command.idempotencyKey)).toEqual(['key-1', 'key-1', 'key-2'])
  })

  test('T-SPC-UNIT-820 refused as signed out after it, is taken as the erasure it most likely was', async () => {
    // The erasure closes every session, so the retry of a lost answer cannot replay it.
    const lost = harness(['unavailable', 'unauthenticated'])
    await lost.flow.erase()

    expect(await lost.flow.erase()).toEqual({ state: 'unconfirmed' })
    expect(lost.forgotten()).toBe(1)

    // Signed out on the first press says nothing about an erasure.
    const first = harness(['unauthenticated'])
    expect(await first.flow.erase()).toEqual({ state: 'failed' })
    expect(first.forgotten()).toBe(0)
  })
})

const plan = (sources: ProStatus['sources']): ProStatus => ({
  generated_at: '2026-12-18T15:00:00.000Z',
  account_token: '019f9000-0000-7000-8000-000000000001',
  effective_source: sources.length > 0 ? 'subscription' : 'free',
  is_pro: sources.length > 0,
  plan: null,
  features: [],
  sources,
})

const subscription = (autoRenews: boolean, store: 'app_store' | 'google_play') =>
  ({
    kind: 'subscription',
    store,
    status: 'active',
    auto_renews: autoRenews,
    current_period_end: '2027-01-18T15:00:00.000Z',
    grace_until: null,
    version_id: '019f9000-0000-7000-8000-000000000002',
  }) as const

test.each([
  ['while the plan loads', undefined, { kind: 'waiting' }],
  ['when the plan could not be read', null, { kind: 'unknown' }],
  ['with no subscription', plan([]), { kind: 'none' }],
  ['with one that will not renew', plan([subscription(false, 'google_play')]), { kind: 'none' }],
  [
    'with one that renews in this phone’s store',
    plan([subscription(true, 'google_play')]),
    { kind: 'charging', store: 'google_play', here: true },
  ],
  [
    'with one that renews in the other store',
    plan([subscription(true, 'app_store')]),
    { kind: 'charging', store: 'app_store', here: false },
  ],
] as const)('T-SPC-UNIT-821 the store warning %s', (_case, status, expected) => {
  expect(storeWarning(status, 'google_play')).toEqual(expected)
})

describe('T-SPC-UNIT-822 what Welcome says after an erasure, carried as route params', () => {
  const text = textFor('es')
  const notice = (outcome: ErasureOutcome) => erasedNotice(erasedParams(outcome), text)

  test('the day kept carries its year; a hold, or no day kept, is said instead', () => {
    expect(notice({ state: 'erased', keptUntil: KEPT_UNTIL, held: false })).toEqual({
      title: 'Eliminamos tu cuenta',
      message: 'Guardamos tus pagos y lo que autorizaste, sin tu nombre, hasta el 18 dic 2036.',
    })
    expect(notice({ state: 'erased', keptUntil: KEPT_UNTIL, held: true })?.message).toBe(
      text.erasure.done.held,
    )
    expect(notice({ state: 'erased', keptUntil: undefined, held: false })?.message).toBe(
      text.erasure.done.closed,
    )
  })

  test('an unconfirmed erasure says so, and anything else says nothing', () => {
    expect(notice({ state: 'unconfirmed' })?.message).toBe(text.erasure.done.unconfirmed)
    expect(notice({ state: 'failed' })).toBeUndefined()
    expect(erasedNotice({}, text)).toBeUndefined()
  })
})
