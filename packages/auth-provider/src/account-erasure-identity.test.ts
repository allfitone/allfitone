/**
 * What Allfit asks WorkOS once a person erased her account (TECH-398, `OP-PRV-008`).
 *
 * The database already closed the account; the worker removes the user from the
 * directory. Delivery is at least once, so a user already gone is the answer a retry
 * expects, not a failure; anything else is worth retrying and says only its status.
 */

import { describe, expect, test } from 'bun:test'

import { AuthError } from './errors.js'
import { createAccountErasureIdentity } from './factory.js'

function fake(failure?: unknown) {
  const deleted: string[] = []
  const userManagement = {
    deleteUser: async (userId: string) => {
      if (failure) throw failure
      deleted.push(userId)
    },
  }
  return { deleted, identity: createAccountErasureIdentity(userManagement) }
}

describe('deleting the user of an erased account', () => {
  test('T-AUTH-ERASE-01 deletes the user the account signed in with', async () => {
    const { deleted, identity } = fake()
    await identity.deleteUser('user_paula')
    expect(deleted).toEqual(['user_paula'])
  })

  test('T-AUTH-ERASE-02 a user already gone is done, and anything else is retried', async () => {
    await expect(fake({ status: 404 }).identity.deleteUser('user_paula')).resolves.toBeUndefined()

    const refused = await fake({ status: 503, message: 'paula@example.test' })
      .identity.deleteUser('user_paula')
      .then(
        () => undefined,
        (error: unknown) => error,
      )
    expect(refused).toBeInstanceOf(AuthError)
    expect((refused as AuthError).retryable).toBe(true)
    expect(String((refused as AuthError).detail)).not.toContain('example.test')
  })
})
