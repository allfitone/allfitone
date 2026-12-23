/**
 * When a request says the account is gone, the phone forgets her (TECH-410).
 *
 * The account was erased from another phone, or signed in again in the minute before the
 * identity provider deleted its user. Either way the API answers «account closed» to
 * everything, and nothing on this phone belongs to anyone any more. So it does what erasing
 * from this phone does: forget the session and what it held, and say so on Welcome, with
 * the words for an account closed on every device.
 *
 * Mounted once at the root, beside the navigator, so it hears it from whatever screen.
 */

import { useRouter } from 'expo-router'
import { useEffect, useSyncExternalStore } from 'react'

import type { ErasedParams } from '../client/erasure'
import { forgetExerciseLibrary } from '../client/exercise-library'
import { openAlone } from '../client/navigation'
import { accountErased } from '../client/session-ended'
import { forgetThisPhone } from '../client/sign-out-transport'

const CLOSED_EVERYWHERE: ErasedParams = { erased: 'done' }

export function ErasedAccountWatcher(): null {
  const router = useRouter()
  const erased = useSyncExternalStore(accountErased.subscribe, accountErased.get)

  useEffect(() => {
    if (!erased) return
    void forgetThisPhone().then(() => {
      forgetExerciseLibrary()
      // Every screen beneath belonged to the account; none of them may be gone back to.
      openAlone(router, { pathname: '/welcome', params: { ...CLOSED_EVERYWHERE } })
    })
  }, [erased, router])

  return null
}
