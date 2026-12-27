/**
 * «Lo que Spot sabe de ti» (HU-SP-133): everything the assistant keeps or reads about
 * her, laid out as the rows a screen draws.
 *
 * **It is read as the assistant reads it.** What she declared arrives one stored value
 * per line, and a discomfort with its kind and area and never her words; this module
 * only names them, with the words her profile and «Dolor y limitaciones» already use.
 *
 * **Nothing is left out for lacking words.** The screen says this is everything, so an
 * answer this build cannot name is still listed, as «another answer», without its value:
 * a stored code is never shown, and neither is a silence about something that is kept.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import type { Dictionary } from '../i18n'
import { shortDay } from './assistant'
import { changeLines, cardReader, proposalStatus } from './assistant-proposals'
import {
  movementName,
  noteAnswerLine,
  noteView,
  signalName,
  type AssistantMute,
  type AssistantNote,
  type Reader,
  type SignalKind,
} from './assistant-said'
import { valueLine } from './fitness-profile'

export type AssistantMemory = AllfitV1Schemas['IntelligenceMemory']

export interface DeclaredRow {
  readonly code: string
  readonly name: string
  /** Undefined for an answer this build has no words for. */
  readonly value: string | undefined
  readonly since: string
}

/** One row per answer, in the order her profile lists them and then as they came. */
export function declaredRows(
  declared: AssistantMemory['declared'],
  text: Dictionary,
): DeclaredRow[] {
  const titles: Readonly<Record<string, string>> = text.fitness.rows
  const order = Object.keys(titles)
  const codes = [...new Set(declared.map((one) => one.attribute_code))]
  const rank = (code: string) => (order.includes(code) ? order.indexOf(code) : order.length)
  return codes
    .map((code, index) => ({ code, index }))
    .sort((a, b) => rank(a.code) - rank(b.code) || a.index - b.index)
    .map(({ code }) => {
      const mine = declared.filter((one) => one.attribute_code === code)
      const newest = mine.reduce((latest, one) =>
        Date.parse(one.declared_at) > Date.parse(latest.declared_at) ? one : latest,
      )
      const value = valueLine(
        code,
        mine.map((one) => one.value),
        text.fitness,
      )
      const known = Object.hasOwn(titles, code) && value !== undefined
      return {
        code,
        name: known ? (titles[code] ?? '') : text.assistant.memory.declared.other,
        value: known ? value : undefined,
        since: text.assistant.memory.since(shortDay(newest.declared_at, text)),
      }
    })
}

export interface LimitationRow {
  readonly id: string
  readonly name: string
  readonly since: string
}

/** «Dolor · Hombro», or the kind alone for one with no area. */
export function limitationRows(
  limitations: AssistantMemory['limitations'],
  text: Dictionary,
): LimitationRow[] {
  const words = text.assistant.memory
  return limitations.map((one) => {
    const type = text.health.types[one.type].label
    return {
      id: one.id,
      name: one.area === null ? type : words.limitations.name(type, text.health.areas[one.area]),
      since: words.since(shortDay(one.since, text)),
    }
  })
}

export interface MuteRow {
  readonly kind: SignalKind
  readonly name: string
  readonly since: string
}

export function muteRows(mutes: readonly AssistantMute[], text: Dictionary): MuteRow[] {
  return mutes.map((mute) => ({
    kind: mute.signal_kind,
    name: signalName(mute.signal_kind, text),
    since: text.assistant.memory.mutes.since(shortDay(mute.muted_at, text)),
  }))
}

export interface MemoryNoteRow {
  readonly id: string
  readonly title: string
  readonly caption: string
}

export function memoryNoteRows(notes: readonly AssistantNote[], reader: Reader): MemoryNoteRow[] {
  return notes.map((note) => ({
    id: note.id,
    title: noteView(note, reader).title,
    caption: reader.text.assistant.memory.notes.caption(
      shortDay(note.created_at, reader.text),
      noteAnswerLine(note, reader.text),
    ),
  }))
}

export interface MemoryProposalRow {
  readonly id: string
  readonly name: string
  readonly caption: string
  /** One that waits is decided first: it cannot be forgotten yet. */
  readonly waiting: boolean
  /** Forgetting one she applied keeps the change it made to her routine. */
  readonly applied: boolean
}

export function memoryProposalRows(
  proposals: AssistantMemory['proposals'],
  reader: Reader,
): MemoryProposalRow[] {
  return proposals.map((proposal) => {
    const card = cardReader(proposal.changes, reader)
    const words = card.text.assistant
    const [line] = changeLines(proposal.changes, movementName(proposal.movement, card.text), card)
    return {
      id: proposal.id,
      name:
        line === undefined
          ? words.proposal.emptied
          : `${line.label} ${words.figures.arrow(line.from, line.to)}`,
      caption: proposalStatus(proposal, card.text),
      waiting: proposal.status === 'pending',
      applied: proposal.status === 'confirmed',
    }
  })
}
