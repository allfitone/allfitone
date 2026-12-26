/**
 * Bringing a history from another app (ADR-044): the words and the figures, apart from
 * the wire so they can be tested.
 *
 * **Nothing is asked before importing.** A file of 357 sessions has about a hundred
 * exercise names in it. The ones the catalogue knows enter as its movements; the rest
 * enter with the name they had in the other app and lose nothing. So the summary says
 * how many are of each kind and offers one button, and saying what a name is waits for
 * afterwards, for whoever wants to (`names` below).
 *
 * **A suggestion is never taken as her word.** The server offers a likeness for some
 * names, and the person's word is what makes it a movement (ADR-044 §3). Nobody is
 * shown the suggestions before importing any more, so none is sent as a choice: those
 * names are counted with the ones that keep their name.
 *
 * **Committing is a loop**, and it lives in `history-import-runner.ts`, outside any
 * screen: each call brings in at most 25 sessions and answers how many are pending.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import { intlLocale, type Dictionary, type Locale } from '../i18n'
import { massIn, type MassUnit } from '../units/units'
import type { ApiIssue } from './api-error'

export type HistoryImport = AllfitV1Schemas['HistoryImport']
export type HistoryImportPreview = AllfitV1Schemas['HistoryImportPreview']
export type HistoryImportExercise = AllfitV1Schemas['HistoryImportExercise']
export type HistoryImportIssue = AllfitV1Schemas['HistoryImportIssue']
export type HistoryImportHighlight = AllfitV1Schemas['HistoryImportHighlight']
export type ImportedName = AllfitV1Schemas['ImportedExerciseName']
export type ImportedNameChoice = AllfitV1Schemas['ImportedExerciseNameChoice']

type Words = Dictionary['historyImport']
type Common = Dictionary['common']

export interface PickedMovement {
  readonly id: string
  readonly name: string
}

/**
 * The reader's own ceiling (`MAX_HISTORY_CHARACTERS` in `@allfitone/history-import`),
 * repeated here so a file past it is refused on the phone instead of after uploading it.
 */
export const MAX_FILE_CHARACTERS = 4_000_000

const SOURCES: Record<HistoryImport['source'], string> = { hevy_csv: 'Hevy' }

/** «Hevy», or null for a session trained here. */
export function sourceName(source: string | null | undefined): string | null {
  if (source === null || source === undefined) return null
  return source in SOURCES ? SOURCES[source as HistoryImport['source']] : null
}

/** «Legs I · De Hevy»: where a session in the history was brought from. */
export function broughtLine(title: string, source: string, words: Words): string {
  const named = sourceName(source)
  return named ? words.broughtFrom(title, named) : words.broughtFromElsewhere(title)
}

const figure = (value: number, locale: Locale): string => value.toLocaleString(intlLocale(locale))

export interface Refusal {
  readonly title: string
  readonly body: string
}

/** The row a refusal's path points at: `/content/37` is row 37. */
function rowOf(issue: ApiIssue): number | null {
  const match = /^\/content\/(\d+)$/.exec(issue.path)
  return match ? Number(match[1]) : null
}

/** What the person is told when the file cannot be read, and what to do about it. */
export function refusalFor(issue: ApiIssue | undefined, words: Words): Refusal {
  const said = words.refusal
  if (!issue) return said.unreadable
  const row = rowOf(issue)
  switch (issue.code) {
    case 'empty':
      return said.empty
    case 'too_large':
      return said.tooLarge
    case 'unknown_format':
      return said.unknownFormat
    case 'malformed_csv':
      return {
        title: said.malformed.title,
        body: row === null ? said.malformed.body : said.malformed.bodyAt(row),
      }
    case 'unreadable_date':
      return {
        title: said.date.title,
        body: row === null ? said.date.body : said.date.bodyAt(row),
      }
    default:
      return said.unreadable
  }
}

/** «908 KB», «1,2 MB»: decimal, as a phone's file manager counts. */
export function fileSize(bytes: number, words: Words, locale: Locale): string {
  if (bytes < 1_000_000) {
    return words.file.kilobytes(figure(Math.max(1, Math.round(bytes / 1000)), locale))
  }
  return words.file.megabytes(
    (bytes / 1_000_000).toLocaleString(intlLocale(locale), { maximumFractionDigits: 1 }),
  )
}

/** «357 sesiones · 7.590 series». */
export function countsLine(
  document: Pick<HistoryImport, 'session_count' | 'set_count'>,
  words: Words,
  locale: Locale,
): string {
  const said = words.summary
  return said.counts(
    said.sessions(document.session_count, figure(document.session_count, locale)),
    said.sets(document.set_count, figure(document.set_count, locale)),
  )
}

/** «4 ago 2026», from a local date as the file wrote it. */
function localDay(local: string, common: Common): string {
  const [year, month, day] = local.slice(0, 10).split('-').map(Number)
  return common.date(day ?? 1, common.months[(month ?? 1) - 1] ?? '', year ?? 0)
}

/** «Del 2 ene 2023 al 4 ago 2026», or null when nothing was read. */
export function rangeLine(
  preview: HistoryImportPreview | null,
  words: Words,
  common: Common,
): string | null {
  if (!preview?.first_started_local || !preview.last_started_local) return null
  const first = localDay(preview.first_started_local, common)
  const last = localDay(preview.last_started_local, common)
  return first === last ? words.summary.oneDay(first) : words.summary.range(first, last)
}

export function duplicatesLine(
  preview: HistoryImportPreview,
  words: Words,
  locale: Locale,
): string | null {
  if (preview.duplicate_sessions === 0) return null
  if (preview.new_sessions === 0) return words.summary.allHere
  return words.summary.someHere(
    preview.duplicate_sessions,
    figure(preview.duplicate_sessions, locale),
  )
}

/** «Importar 357 sesiones», or null when there is nothing new to bring. */
export function importButton(
  preview: HistoryImportPreview,
  words: Words,
  locale: Locale,
): string | null {
  if (preview.new_sessions === 0) return null
  return words.summary.confirmCount(preview.new_sessions, figure(preview.new_sessions, locale))
}

export interface NameTally {
  /** Names that enter as a movement of the catalogue. */
  readonly recognised: number
  /** Names that enter as they came, a suggestion included: nobody confirmed it. */
  readonly byName: number
}

export function nameTally(exercises: readonly HistoryImportExercise[]): NameTally {
  const recognised = exercises.filter(
    (exercise) => exercise.resolution === 'chosen' || exercise.resolution === 'catalogue',
  ).length
  return { recognised, byName: exercises.length - recognised }
}

const ISSUE_WORDS: Record<HistoryImportIssue['code'], keyof Words['issues']> = {
  unsupported_set: 'unsupportedSet',
  invalid_number: 'invalidNumber',
  ended_before_start: 'endedBeforeStart',
  empty_session: 'emptySession',
  refused_session: 'refusedSession',
}

/** What was left out, one line per kind, in the order they first appear. */
export function issueLines(
  issues: readonly HistoryImportIssue[],
  words: Words,
  locale: Locale,
): readonly string[] {
  const tally = new Map<HistoryImportIssue['code'], number>()
  for (const issue of issues) tally.set(issue.code, (tally.get(issue.code) ?? 0) + 1)
  return [...tally].map(([code, times]) =>
    words.issues[ISSUE_WORDS[code]](times, figure(times, locale)),
  )
}

export function importStatusLine(document: HistoryImport, words: Words, locale: Locale): string {
  switch (document.status) {
    case 'staged':
      return words.status.staged
    case 'committing':
      return words.status.committing(
        figure(document.imported_count, locale),
        figure(document.pending_count ?? 0, locale),
      )
    case 'committed':
      return words.status.committed(
        document.imported_count,
        figure(document.imported_count, locale),
      )
    case 'undone':
      return words.status.undone
    case 'expired':
      return words.status.expired
  }
}

/** «Hevy · 3 nov 2026»: what the list calls an import, by the day it was made here. */
export function importTitle(document: HistoryImport, words: Words, common: Common): string {
  const made = new Date(document.created_at)
  return words.importTitle(
    sourceName(document.source) ?? words.anotherApp,
    common.date(made.getDate(), common.months[made.getMonth()] ?? '', made.getFullYear()),
  )
}

/** Sessions of the file already gone through, whether they entered or were already here. */
export function processed(document: HistoryImport): number {
  if (document.status === 'committed') return document.session_count
  if (document.status !== 'committing') return 0
  return document.session_count - (document.pending_count ?? 0)
}

/** How much of the file is through, from 0 to 1. */
export function commitProgress(document: HistoryImport): number {
  return document.session_count === 0 ? 0 : processed(document) / document.session_count
}

/** The big «175» and the «DE 357» beside it, and the two read as one phrase. */
export function progressFigures(
  document: HistoryImport,
  words: Words,
  locale: Locale,
): { readonly done: string; readonly of: string; readonly spoken: string } {
  const done = figure(processed(document), locale)
  const total = figure(document.session_count, locale)
  return { done, of: words.progress.of(total), spoken: words.progress.spoken(done, total) }
}

/** «357 sesiones de Hevy, desde enero de 2023. Tus récords y tu racha ya las cuentan.» */
export function doneBody(document: HistoryImport, words: Words, locale: Locale): string {
  if (document.imported_count === 0) return words.done.nothingNew
  const [year, month] = (document.first_session_on ?? '').split('-').map(Number)
  const named = words.monthsLong[(month ?? 0) - 1]
  return words.done.body(
    document.imported_count,
    figure(document.imported_count, locale),
    sourceName(document.source) ?? words.anotherApp,
    year && named ? { month: named, year } : null,
  )
}

/** «130 kg × 7 · feb 2024», in the unit the person reads. */
export function markLine(
  mark: HistoryImportHighlight,
  unit: MassUnit,
  words: Words,
  common: Common,
  locale: Locale,
): string {
  const load = massIn(mark.load_kg, unit).toLocaleString(intlLocale(locale), {
    maximumFractionDigits: 1,
  })
  const [year, month] = mark.performed_on.split('-').map(Number)
  return words.done.mark(
    `${load} ${unit}`,
    mark.reps,
    common.months[(month ?? 1) - 1] ?? '',
    year ?? 0,
  )
}

/** «351 series en 100 sesiones». */
export function trainedLine(name: ImportedName, words: Words, locale: Locale): string {
  return words.names.trained(
    words.summary.sets(name.set_count, figure(name.set_count, locale)),
    words.summary.sessions(name.session_count, figure(name.session_count, locale)),
  )
}

/** What tells one imported name from another: the same words in two apps are two names. */
export const nameKey = (name: Pick<ImportedName, 'source' | 'external_name'>): string =>
  `${name.source}:${name.external_name}`

/** «Hevy» when every name came from it; null when they came from more than one app. */
export function namesSource(names: readonly ImportedName[]): string | null {
  const sources = new Set(names.map((name) => name.source))
  const [only] = [...sources]
  return sources.size === 1 && only !== undefined ? sourceName(only) : null
}

/** «35 ejercicios por revisar», or null when every name has its movement. */
export function toReviewLine(count: number, words: Words, locale: Locale): string | null {
  return count === 0 ? null : words.done.toReview(count, figure(count, locale))
}
