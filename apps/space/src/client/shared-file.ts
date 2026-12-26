/**
 * A file shared into the app from another one (ADR-044): Hevy's «Export Workouts» ends
 * in the phone's share sheet, and choosing Allfit Space there opens the app with the
 * file in hand.
 *
 * **The file waits while the app decides where to go.** The link a share opens is the
 * same for somebody signed in and somebody who never was, so it lands on a route that
 * only notes it (`app/shared-file.tsx`) and hands over to the opening screen, as the
 * emailed invitation does. Once she is in, «Importar historial» takes the file.
 *
 * **Receiving a share is experimental in `expo-sharing`.** On iOS it rests on a share
 * extension opening the main app, which Apple does not officially support, so the file
 * picker stays on the import screen as the other way in.
 *
 * **On iOS it is switched off in `app.json` for now** (`ios.enabled: false`). The
 * extension needs an identifier, an App Group and a profile of its own in the Apple
 * account, which a build cannot create without signing in to Apple. Until they exist
 * the module has no App Group, asking it throws, and `hasSharedFile` answers no.
 *
 * The copy the system leaves for the app is deleted once read: it is everything she
 * trained, and nothing needs it after the upload.
 */

import { File } from 'expo-file-system'
import * as Sharing from 'expo-sharing'

import type { HistoryFile } from './history-import-transport'

let waiting = false

/** Noted by the route a share opens. */
export function holdSharedFile(): void {
  waiting = true
}

/** Taking empties it: a share is acted on once. */
export function takeSharedFile(): boolean {
  const was = waiting
  waiting = false
  return was
}

/** Whether something shared is still waiting to be read. */
export function hasSharedFile(): boolean {
  try {
    return Sharing.getSharedPayloads().length > 0
  } catch {
    return false
  }
}

/** The shared file's text, or null when what was shared is not a file. */
export async function readSharedFile(): Promise<HistoryFile | null> {
  const payloads = await Sharing.getResolvedSharedPayloadsAsync()
  Sharing.clearSharedPayloads()
  // Android calls a CSV «text» by its MIME type; either way it arrives as a file to open.
  const shared = payloads.find(
    (payload) =>
      payload.contentUri !== null &&
      (payload.contentType === 'file' || payload.contentType === 'text'),
  )
  if (!shared?.contentUri) return null
  const file = new File(shared.contentUri)
  const content = await file.text()
  try {
    file.delete()
  } catch {
    // Its text is already in hand; a copy that will not go is the system's to clear.
  }
  return { name: shared.originalName, size: shared.contentSize ?? content.length, content }
}
