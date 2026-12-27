/**
 * The session in progress, kept on the phone until the server confirms it (TECH-400).
 *
 * One JSON file per session in the app's own documents folder, written whole on every
 * change: Android can close the app between a tick and its save, and this file is what
 * the session reopens with. Signing out erases the folder, because `HU-SP-003` promises
 * that nothing of the person stays readable on the phone.
 *
 * Best effort both ways: a copy that cannot be written leaves the server save as it
 * always was, and one that cannot be read opens the session as the server has it.
 * Native, so the rules that decide what to keep live in `session-sync.ts`.
 */
import { Directory, File, Paths } from 'expo-file-system'

import { isMassUnit, type MassUnit } from '../units/units'
import type { WorkingExercise } from './session-form'
import type { KeptSession } from './session-sync'
import type { SessionTip } from './session-tips'

export interface SessionCopy {
  readonly exercises: readonly WorkingExercise[]
  /** The unit the weights were typed in, which the profile may have changed since. */
  readonly unit: MassUnit
  /** What the assistant said so far, and what she answered. */
  readonly tips?: readonly SessionTip[] | undefined
}

export interface PendingCopy {
  readonly executionId: string
  readonly copy: KeptSession<SessionCopy>
}

const folder = () => new Directory(Paths.document, 'session-copies')
const fileFor = (executionId: string) => new File(folder(), `${executionId}.json`)

export function keepSessionCopy(executionId: string, copy: KeptSession<SessionCopy>): void {
  try {
    folder().create({ intermediates: true, idempotent: true })
    fileFor(executionId).write(JSON.stringify(copy))
  } catch (cause) {
    console.warn('[session] the copy on the phone was not written', cause)
  }
}

export async function readSessionCopy(
  executionId: string,
): Promise<KeptSession<SessionCopy> | undefined> {
  try {
    const file = fileFor(executionId)
    if (!file.exists) return undefined
    return keptFrom(JSON.parse(await file.text()))
  } catch (cause) {
    // A write cut short by the app closing leaves a file that does not parse.
    console.warn('[session] the copy on the phone was not read', cause)
    return undefined
  }
}

/** The sessions with something the server has not confirmed, for signing out. */
export async function readPendingCopies(): Promise<readonly PendingCopy[]> {
  try {
    const all = folder()
    if (!all.exists) return []
    const copies = await Promise.all(
      all.list().map(async (file) => {
        const executionId = file.name.replace(/\.json$/, '')
        return { executionId, copy: await readSessionCopy(executionId) }
      }),
    )
    return copies.flatMap(({ executionId, copy }) => (copy?.pending ? [{ executionId, copy }] : []))
  } catch (cause) {
    console.warn('[session] the copies on the phone were not read', cause)
    return []
  }
}

export function forgetSessionCopy(executionId: string): void {
  try {
    const file = fileFor(executionId)
    if (file.exists) file.delete()
  } catch (cause) {
    console.warn('[session] the copy on the phone was not erased', cause)
  }
}

/** Every session's copy, for signing out. */
export function forgetSessionCopies(): void {
  try {
    const all = folder()
    if (all.exists) all.delete()
  } catch (cause) {
    console.warn('[session] the copies on the phone were not erased', cause)
  }
}

function keptFrom(value: unknown): KeptSession<SessionCopy> | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { revision, pending, state, confirmed } = value as Partial<
    Record<keyof KeptSession<SessionCopy>, unknown>
  >
  if (typeof revision !== 'number' || typeof pending !== 'boolean') return undefined
  const kept = copyFrom(state)
  // A copy an older version wrote has no `confirmed`.
  return kept && { revision, pending, state: kept, confirmed: copyFrom(confirmed) }
}

function copyFrom(value: unknown): SessionCopy | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { exercises, unit, tips } = value as Partial<Record<keyof SessionCopy, unknown>>
  if (!Array.isArray(exercises) || !isMassUnit(unit)) return undefined
  return {
    exercises: exercises as WorkingExercise[],
    unit,
    ...(Array.isArray(tips) ? { tips: tips as SessionTip[] } : {}),
  }
}
