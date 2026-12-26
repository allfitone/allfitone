/**
 * What the assistant told her (HU-SP-129, HU-SP-132): its notes, what she answered to
 * them, what she muted and how much she lets it do. The rules a screen branches on, apart
 * from the transport so the test runner can load them.
 *
 * **A text holds no number.** The model cites a figure by reference, such as `{q1}`, and
 * the app paints it: a load in her unit, a number and a day in her language. A reference
 * nobody knows is left as written, because a made-up number is worse than a visible gap.
 *
 * **A copy of Studio's painter, on purpose.** Studio paints for a coach with `Intl` and
 * keeps the plan's unit; this one converts every load to her unit and writes a day with
 * the dictionary, as the rest of Space does. An app never imports another app, and the
 * package that owns the figures is the server's, with a model behind it.
 *
 * **Which note belongs to a session is read from the clock.** A note names no session.
 * The service writes the one about a session some ten minutes after it ended, so a
 * training note written within the window after it is that session's.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import type { Dictionary } from '../i18n'
import { intlLocale, type Locale } from '../i18n/locale'
import { kilogramsFrom, massLabel, type MassUnit } from '../units/units'

export type AssistantFigure = AllfitV1Schemas['IntelligenceFigure']
export type AssistantNote = AllfitV1Schemas['IntelligenceNote']
export type AssistantNotePage = AllfitV1Schemas['IntelligenceNotePage']
export type NoteAnswer = AllfitV1Schemas['IntelligenceNoteAnswer']
export type NoteReaction = AllfitV1Schemas['IntelligenceNoteReactionName']
export type SignalKind = AllfitV1Schemas['IntelligenceSignalKind']
export type AssistantLevel = AllfitV1Schemas['IntelligenceLevelName']
export type AssistantMute = AllfitV1Schemas['IntelligenceMute']
export type AssistantMuteList = AllfitV1Schemas['IntelligenceMuteList']

/** Who reads: her words, how her language writes a number, and her unit of weight. */
export interface Reader {
  readonly text: Dictionary
  readonly locale: Locale
  readonly mass: MassUnit
}

// ———————————————————————————————————————— painting

/** «16 dic», from its parts so no zone moves it; what is not a day is left as it came. */
export function calendarDay(value: string, text: Dictionary): string {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return value
  return text.plans.dayMonth(day, text.common.months[month - 1] ?? '')
}

/** A weight kept in kilograms, in the unit the card reads in. */
export function loadIn(kilograms: number, reader: Pick<Reader, 'locale' | 'mass'>): string {
  return massLabel(kilograms, reader.mass, reader.locale)
}

function paintFigure(figure: AssistantFigure, reader: Reader): string {
  if (figure.kind === 'date') return calendarDay(figure.value, reader.text)
  if (figure.kind === 'load') return loadIn(kilogramsFrom(figure.value, figure.unit), reader)
  const written = figure.value.toLocaleString(intlLocale(reader.locale), {
    maximumFractionDigits: 2,
    useGrouping: false,
  })
  return figure.kind === 'nutrient' ? `${written} ${figure.unit}` : written
}

/** The text as she reads it. A reference nobody knows is left as it is. */
export function paintText(
  message: string,
  shown: {
    readonly figures: Readonly<Record<string, AssistantFigure>> | null
    readonly movement: string | null
  },
  reader: Reader,
): string {
  return message.replace(/\{([a-z0-9]+)\}/g, (whole, id: string) => {
    if (id === 'm1') return shown.movement ?? whole
    const figure =
      shown.figures !== null && Object.hasOwn(shown.figures, id) ? shown.figures[id] : undefined
    return figure ? paintFigure(figure, reader) : whole
  })
}

/** The movement's name, or the words for one the API could not name; null with none. */
export function movementName(
  movement: { readonly name: string | null } | null,
  text: Dictionary,
): string | null {
  if (movement === null) return null
  return movement.name ?? text.assistant.movement.own
}

export function signalName(kind: SignalKind, text: Dictionary): string {
  return text.assistant.signals[kind].name
}

// ———————————————————————————————————————— a note

/** The kinds that ask her to act, drawn as an alert and sent to her phone too. */
const ALERTS: readonly SignalKind[] = ['missed-sessions', 'performance-drop']
/** The kinds a finished session can raise. */
const OF_TRAINING: readonly SignalKind[] = ['progress', 'stalled-progress', 'performance-drop']

export interface NoteView {
  readonly label: string
  readonly state: 'alert' | undefined
  readonly title: string
}

/** A note as the assistant's card draws it. */
export function noteView(note: AssistantNote, reader: Reader): NoteView {
  const words = reader.text.assistant.note
  const alert = ALERTS.includes(note.signal_kind)
  return {
    label: alert ? words.alertCard : words.card,
    state: alert ? 'alert' : undefined,
    title: paintText(
      note.message,
      { figures: note.figures, movement: movementName(note.movement, reader.text) },
      reader,
    ),
  }
}

/** «Te sirvió», «No te sirvió»; nothing while she has not answered. */
export function noteAnswerLine(
  note: Pick<AssistantNote, 'reaction'>,
  text: Dictionary,
): string | undefined {
  return note.reaction === null ? undefined : text.assistant.note.answered[note.reaction]
}

/** The list with her answer kept on the note it was given to. */
export function withAnswer(
  notes: readonly AssistantNote[],
  answer: Pick<NoteAnswer, 'id' | 'reaction'>,
): AssistantNote[] {
  return notes.map((note) =>
    note.id === answer.id ? { ...note, reaction: answer.reaction } : note,
  )
}

/** What a kind going quiet reads as, with where she lifts it. */
export function mutedLine(kind: SignalKind, text: Dictionary): string {
  return text.assistant.note.muted(text.assistant.signals[kind].muted)
}

/** The service writes a session's note some ten minutes after it ends; this is generous. */
export const SESSION_NOTE_WINDOW_MS = 3 * 3_600_000

/** The training note written after a session ended, if one was; `notes` come newest first. */
export function noteAfterSession(
  notes: readonly AssistantNote[],
  endedAt: string | null,
): AssistantNote | undefined {
  if (endedAt === null) return undefined
  const ended = Date.parse(endedAt)
  if (Number.isNaN(ended)) return undefined
  return notes.find((note) => {
    const written = Date.parse(note.created_at)
    return (
      OF_TRAINING.includes(note.signal_kind) &&
      written >= ended &&
      written < ended + SESSION_NOTE_WINDOW_MS
    )
  })
}

/** A note stays on Inicio for a week; after that it is read where all of them are. */
export const HOME_NOTE_WINDOW_MS = 7 * 86_400_000

/** The newest note she has not answered yet, while it is still news; `notes` come newest first. */
export function noteForHome(
  notes: readonly AssistantNote[],
  now: number,
): AssistantNote | undefined {
  return notes.find((note) => {
    const written = Date.parse(note.created_at)
    return note.reaction === null && !Number.isNaN(written) && now - written < HOME_NOTE_WINDOW_MS
  })
}

/** The same week, for the note Progreso shows: only what the assistant says about her training. */
export function noteForProgress(
  notes: readonly AssistantNote[],
  now: number,
): AssistantNote | undefined {
  return noteForHome(
    notes.filter((note) => OF_TRAINING.includes(note.signal_kind)),
    now,
  )
}

// ———————————————————————————————————————— her level and her mutes

/** From the most it does to the least, which is the order the screen offers them in. */
export const LEVELS: readonly AssistantLevel[] = ['proposes', 'flags', 'off']

export function mutedKinds(mutes: readonly AssistantMute[]): SignalKind[] {
  return mutes.map((mute) => mute.signal_kind)
}
