/**
 * How the account behind a provider user is asked of PostgreSQL (TECH-410).
 *
 * `identity.resolve_or_create_access_account` refuses the provider user of an erased
 * account with AF432 (T-PRV-ERASE-01); here that refusal must reach the use cases as the
 * domain's error, and nothing else may be mistaken for it.
 */

import { afterEach, describe, expect, test } from 'bun:test'
import type postgres from 'postgres'

import { setDatabase } from '../../../platform/db/index.js'
import { ErasedAccountError } from '../domain/index.js'
import { createIdentitySessionDatabase } from './index.js'

function refusingDatabase(code: string): ReturnType<typeof postgres> {
  const client = Object.assign(
    () => Promise.reject(Object.assign(new Error('refused'), { code })),
    { end: () => Promise.resolve() },
  )
  return client as unknown as ReturnType<typeof postgres>
}

afterEach(async () => {
  await setDatabase(undefined)
})

describe('resolving the account behind a provider user', () => {
  test('T-IDN-UNIT-12 an erased account refused by the database is the domain error', async () => {
    await setDatabase(refusingDatabase('AF432'))

    await expect(
      createIdentitySessionDatabase().resolveOrCreateAccount('https://issuer.test', 'user_erased'),
    ).rejects.toBeInstanceOf(ErasedAccountError)
  })

  test('T-IDN-UNIT-13 any other refusal travels untouched', async () => {
    await setDatabase(refusingDatabase('22023'))

    await expect(
      createIdentitySessionDatabase().resolveOrCreateAccount('https://issuer.test', ' '),
    ).rejects.toMatchObject({ code: '22023' })
  })
})
