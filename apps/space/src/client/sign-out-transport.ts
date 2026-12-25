/**
 * The native half of signing out: the stored session, and what the phone is holding.
 *
 * Split from `sign-out.ts` for the reason every flow here is split — that file has to
 * stay loadable by the test runner, and none of this does.
 *
 * **Revoking does not renew.** Every other authenticated call goes through the session
 * keeper, which renews a stale token; that one must not. Refreshing in order to
 * revoke would mint a new session on the way out, and a stale token is already a
 * session `OP-IDN-048` concedes closing.
 */

import type { ExecutionFlow } from './execution'
import { createSpaceExecutionFlow } from './execution-transport'
import { readSession, clearSession } from './session'
import { revokeSpaceSession } from './index'
import { forgetPreferences } from './preferences-transport'
import { spacePush } from './push-transport'
import {
  forgetSessionCopies,
  forgetSessionCopy,
  readPendingCopies,
  type PendingCopy,
} from './session-copies'
import { resultsFrom, unsentSets } from './session-form'
import { createSignOutFlow, type SignOutFlow, type UnsentWorkout } from './sign-out'
import { deviceTimezone } from './timezone'

/**
 * What the phone holds of her. The next person on it starts from the phone's language and
 * kilos, and finds no session of the last one's. Erasing the account forgets the same.
 */
export async function forgetThisPhone(): Promise<void> {
  await clearSession()
  forgetPreferences()
  forgetSessionCopies()
}

function unsentWorkout(flow: ExecutionFlow, { executionId, copy }: PendingCopy): UnsentWorkout {
  const { state, confirmed } = copy
  const results = resultsFrom(state.exercises, state.unit)
  return {
    executionId,
    sets: confirmed ? unsentSets(results, resultsFrom(confirmed.exercises, confirmed.unit)) : 0,
    send: async () => {
      const current = await flow.readExecution(executionId)
      // Closed somewhere else, it takes nothing more: there is nothing to go back for.
      if (current.execution_status === 'in_progress')
        await flow.save(executionId, current.revision_number, results)
      forgetSessionCopy(executionId)
    },
  }
}

export function createSpaceSignOutFlow(): SignOutFlow {
  const flow = createSpaceExecutionFlow()
  return createSignOutFlow({
    transport: {
      revoke: async () => {
        const stored = await readSession()
        await revokeSpaceSession(stored?.accessToken)
      },
    },
    clearSession: forgetThisPhone,
    retirePushDevice: () => spacePush.retire(),
    unsentWorkouts: async () =>
      (await readPendingCopies()).map((pending) => unsentWorkout(flow, pending)),
    openExecutionId: async () => {
      const today = await flow.readToday(deviceTimezone())
      return today.open_session?.executed_session_id ?? null
    },
  })
}
