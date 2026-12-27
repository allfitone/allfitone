/**
 * Every link the system opens the app with passes through here (Expo Router).
 *
 * One rule: a file shared into the app (ADR-044) goes to the route that notes it. Every
 * other link — the emailed invitation, a tab — is returned exactly as it came.
 */

import { routeForSystemPath } from '../src/client/share-link'

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return routeForSystemPath(path)
}
