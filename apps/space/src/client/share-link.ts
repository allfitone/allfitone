/**
 * Telling a share apart from any other link the app is opened with.
 *
 * `expo-sharing` opens the app with `<scheme>://expo-sharing` when something is shared
 * into it, on both platforms. Pure and apart from `shared-file.ts`, which needs the
 * native module, so the one rule every incoming link passes through can be tested.
 */

const SHARE_LINK = /^[a-z][a-z0-9+.-]*:\/\/expo-sharing(?:[/?#]|$)/i

/** Where a share lands: a route that only notes the file and lets the app open as usual. */
export const SHARED_FILE_ROUTE = '/shared-file'

export function isShareLink(path: string): boolean {
  return SHARE_LINK.test(path)
}

/** The route for a link the system opened the app with; anything but a share is left alone. */
export function routeForSystemPath(path: string): string {
  return isShareLink(path) ? SHARED_FILE_ROUTE : path
}
