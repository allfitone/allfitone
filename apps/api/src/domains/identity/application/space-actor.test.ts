import { describe, expect, test } from 'bun:test'

import { ErasedAccountError } from '../domain/index.js'
import { createSpaceActorResolver, SpaceActorError } from './space-actor.js'

function resolver(resolve: () => Promise<{ accountId: string; personId?: string }>) {
  return createSpaceActorResolver({
    accounts: { resolveOrCreateAccount: resolve },
    issuer: 'https://issuer.test',
  })
}

describe('a Space token resolves to its account', () => {
  test('T-IDN-UNIT-10 the token of an erased account answers that the account is closed', async () => {
    // TECH-410: another phone, or a sign-in before the provider deleted the user.
    const actors = resolver(async () => {
      throw new ErasedAccountError()
    })

    await expect(actors.actorFor('user_erased')).rejects.toEqual(
      new SpaceActorError('account-closed'),
    )
    await expect(actors.personFor('user_erased')).rejects.toEqual(
      new SpaceActorError('account-closed'),
    )
  })

  test('T-IDN-UNIT-11 any other failure travels untouched', async () => {
    const outage = new Error('connection refused')
    const actors = resolver(async () => {
      throw outage
    })

    await expect(actors.personFor('user_1')).rejects.toBe(outage)
  })
})
