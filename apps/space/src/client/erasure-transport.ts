/**
 * The native half of erasing her account (`OP-PRV-008`): the stored session, the bearer
 * header and `expo-crypto`. Split from `erasure.ts` so that file stays loadable by the
 * test runner.
 */

import { newCommand } from '@allfitone/contracts/commands'
import * as Crypto from 'expo-crypto'

import { createErasureFlow, type AccountErasure, type ErasureFlow } from './erasure'
import { authorizedPost } from './index'
import { authenticated } from './session'
import { forgetThisPhone } from './sign-out-transport'

export function createSpaceErasureFlow(): ErasureFlow {
  return createErasureFlow({
    transport: {
      erase: (command) =>
        authenticated((token) =>
          authorizedPost<AccountErasure>(
            '/space/v1/erasure-requests',
            command,
            { scope: 'account' },
            token,
          ),
        ),
    },
    newCommand: () =>
      newCommand(
        { randomBytes: (length) => Crypto.getRandomValues(new Uint8Array(length)) },
        Date.now(),
      ),
    forgetThisPhone,
  })
}
