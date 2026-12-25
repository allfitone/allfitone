/**
 * What stays underneath when the app changes place (TECH-427).
 *
 * `router.replace` changes only the screen on top. Whatever was below stays alive, and
 * Android's back button returns to it: the last person's Hoy after signing out, or the form
 * that created the account after entering it.
 */

import type { useRouter } from 'expo-router'

type AppRouter = ReturnType<typeof useRouter>

/** Opens a screen with nothing under it, so back leaves the app: to enter, to leave, or to start over. */
export function openAlone(
  router: Pick<AppRouter, 'canDismiss' | 'dismissAll' | 'replace'>,
  route: Parameters<AppRouter['replace']>[0],
): void {
  if (router.canDismiss()) router.dismissAll()
  router.replace(route)
}
