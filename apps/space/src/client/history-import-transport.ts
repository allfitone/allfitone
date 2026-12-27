/**
 * The native half of «Importar historial»: the stored session, the bearer header,
 * `expo-crypto`, the document picker and the one import the app keeps going. Split from
 * `history-import.ts` and `history-import-runner.ts` so those stay loadable by the test
 * runner.
 *
 * Staging takes a new command each time: the server recognises the same file by its
 * hash and answers the import already alive, so a second upload cannot make a second
 * import. Each part of a commit is a new command too: a part is short, and if its answer
 * is lost the next call simply goes on from where the server stopped. Undoing and naming
 * hold one command each until answered, so a retry replays instead of conflicting.
 *
 * **The import under way is remembered on the phone.** Its identifier is kept while it
 * runs, so an app that was closed half way picks it up the next time it opens
 * (`resumeImport`) without asking the server anything on every other start.
 */

import { newCommand, type CommandHeaders } from '@allfitone/contracts/commands'
import * as Crypto from 'expo-crypto'
import * as DocumentPicker from 'expo-document-picker'
import * as SecureStore from 'expo-secure-store'
import { AppState } from 'react-native'

import { ApiError, authorizedGet, authorizedPost } from './index'
import { unreachable } from './api-error'
import type {
  HistoryImport,
  ImportedName,
  ImportedNameChoice,
  PickedMovement,
} from './history-import'
import { nameKey } from './history-import'
import { createImportRunner } from './history-import-runner'
import { authenticated } from './session'

// A heavy history is megabytes to send, which a slow connection takes a while to carry.
const STAGE_TIMEOUT_MS = 60_000

const UNDER_WAY_KEY = 'allfit.history-import.under-way'

const pending = new Map<string, CommandHeaders>()

const command = () =>
  newCommand(
    { randomBytes: (length) => Crypto.getRandomValues(new Uint8Array(length)) },
    Date.now(),
  )

function held(key: string): CommandHeaders {
  const existing = pending.get(key) ?? command()
  pending.set(key, existing)
  return existing
}

export interface HistoryFile {
  readonly name: string | null
  /** In bytes, when the phone says; the text's length is close enough otherwise. */
  readonly size: number
  readonly content: string
}

/** A file's text: a local URI on a device and a blob URL on the web, `fetch` reads both. */
export async function readHistoryFile(
  uri: string,
  name: string | null,
  size: number | null,
): Promise<HistoryFile> {
  const content = await (await fetch(uri)).text()
  return { name, size: size ?? content.length, content }
}

/** The chosen file, or null when the person backed out of the picker. */
export async function pickHistoryFile(): Promise<HistoryFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    // Android names a CSV in several ways, and some file managers call it plain text.
    type: ['text/csv', 'text/comma-separated-values', 'application/csv', 'text/plain'],
    copyToCacheDirectory: true,
    multiple: false,
  })
  if (result.canceled) return null
  const [asset] = result.assets
  if (!asset) return null
  return readHistoryFile(asset.uri, asset.name, asset.size ?? null)
}

export const historyImports = {
  stage: (content: string, timezone: string): Promise<HistoryImport> =>
    authenticated((token) =>
      authorizedPost<HistoryImport>(
        '/space/v1/history-imports',
        command(),
        { timezone, content },
        token,
        undefined,
        STAGE_TIMEOUT_MS,
      ),
    ),

  read: (importId: string): Promise<HistoryImport> =>
    authenticated((token) =>
      authorizedGet<HistoryImport>(`/space/v1/history-imports/${importId}`, token),
    ),

  list: async (): Promise<readonly HistoryImport[]> =>
    (
      await authenticated((token) =>
        authorizedGet<{ data: HistoryImport[] }>('/space/v1/history-imports', token),
      )
    ).data,

  /** One part: at most 25 sessions. The runner repeats it until nothing is pending. */
  commit: (importId: string, timezone: string): Promise<HistoryImport> =>
    authenticated((token) =>
      authorizedPost<HistoryImport>(
        `/space/v1/history-imports/${importId}/commit`,
        command(),
        { timezone, choices: [] },
        token,
      ),
    ),

  async undo(importId: string): Promise<HistoryImport> {
    const key = `undo:${importId}`
    const result = await authenticated((token) =>
      authorizedPost<HistoryImport>(
        `/space/v1/history-imports/${importId}/undo`,
        held(key),
        undefined,
        token,
      ),
    )
    pending.delete(key)
    return result
  },

  /** The names that entered without a movement, the most trained first. */
  names: async (): Promise<readonly ImportedName[]> =>
    (
      await authenticated((token) =>
        authorizedGet<{ data: ImportedName[] }>('/space/v1/imported-exercise-names', token),
      )
    ).data,

  /** Says what a name is, for every session that carries it; null takes it back. */
  async assignName(
    name: Pick<ImportedName, 'source' | 'external_name'>,
    movement: PickedMovement | null,
  ): Promise<ImportedNameChoice> {
    const key = `name:${nameKey(name)}:${movement?.id ?? 'none'}`
    const result = await authenticated((token) =>
      authorizedPost<ImportedNameChoice>(
        '/space/v1/imported-exercise-names/assign',
        held(key),
        {
          source: name.source,
          external_name: name.external_name,
          movement_id: movement?.id ?? null,
        },
        token,
      ),
    )
    pending.delete(key)
    return result
  },
}

/** The one import the app keeps going, whatever screen is up. */
export const importRunner = createImportRunner({
  commit: (importId, timezone) => historyImports.commit(importId, timezone),
  retryable: (error) =>
    error instanceof ApiError && (unreachable(error) || error.failure === 'in-progress'),
  onSettled: () => {
    SecureStore.deleteItemAsync(UNDER_WAY_KEY).catch(() => undefined)
  },
})

let watchingApp = false

/** Starts or wakes the import, and remembers it in case the app is closed half way. */
export function runImport(document: HistoryImport): void {
  SecureStore.setItemAsync(UNDER_WAY_KEY, document.id).catch(() => undefined)
  if (!watchingApp) {
    watchingApp = true
    // Back at the front is the moment a connection usually returns.
    AppState.addEventListener('change', (state) => {
      if (state === 'active') importRunner.hurry()
    })
  }
  importRunner.start(document.id, document.timezone, document)
}

/** Forgets the import under way: it was undone, or somebody else signed in. */
export function forgetImport(): void {
  importRunner.forget()
}

/** At start: goes on with an import the app was closed in the middle of, if there is one. */
export async function resumeImport(): Promise<void> {
  const run = importRunner.current()
  if (run?.phase === 'running' || run?.phase === 'waiting') return
  const importId = await SecureStore.getItemAsync(UNDER_WAY_KEY).catch(() => null)
  if (!importId) {
    // A run that ended under an earlier session is nobody's to look at now.
    if (run) importRunner.forget()
    return
  }
  try {
    const document = await historyImports.read(importId)
    if (document.status === 'committing') runImport(document)
    else await SecureStore.deleteItemAsync(UNDER_WAY_KEY)
  } catch (error) {
    // Not hers any more, or gone: nothing to go on with. Anything else waits for next time.
    if (error instanceof ApiError && error.failure === 'not-found') {
      await SecureStore.deleteItemAsync(UNDER_WAY_KEY).catch(() => undefined)
    }
  }
}
