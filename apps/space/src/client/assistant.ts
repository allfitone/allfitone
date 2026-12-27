/**
 * The assistant in Space: whether she authorized it (HU-SP-124, HU-SP-125) and the
 * summary of a week (HU-SP-126, HU-SP-127). The rules a screen branches on, apart from
 * the transport so the test runner can load them.
 *
 * **A consent version is a text.** The API says which version is in force; the words
 * live in the dictionary, keyed by version. A build that does not hold the words of the
 * version in force shows nothing of the assistant: asking somebody to agree to a text
 * she cannot read is not consent, and offering a summary she cannot authorize is noise.
 *
 * **Asking waits on a model**, so three things an ordinary command never needs are told
 * apart here: the answer is still being written (the same command sent twice, or no
 * answer in time), the try failed and did not count, and a ceiling that says when it
 * lifts. A try after a failure is a new command, never the old one sent again.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

import type { Dictionary } from '../i18n'
import type { ConsentWords } from '../i18n/es/assistant'
import { ApiError } from './api-error'
import { mondayOf } from './history'

export type AssistantConsent = AllfitV1Schemas['IntelligenceConsent']
export type WeeklySummary = AllfitV1Schemas['WeeklySummary']
export type WeeklySummaryAnswer = AllfitV1Schemas['WeeklySummaryAnswer']
export type WeeklySummaryPage = AllfitV1Schemas['WeeklySummaryPage']

// ———————————————————————————————————————— the consent

export type ConsentStanding =
  /** No text in force, or one this build has no words for: the section does not exist. */
  | { readonly kind: 'hidden' }
  | {
      readonly kind: 'invite'
      readonly version: string
      readonly text: ConsentWords
      readonly reason: 'never' | 'withdrawn' | 'text-changed'
      readonly withdrawnAt: string | null
    }
  | {
      readonly kind: 'granted'
      readonly version: string
      readonly text: ConsentWords
      readonly acceptedAt: string | null
    }

export function consentStanding(
  consent: AssistantConsent,
  texts: Readonly<Record<string, ConsentWords>>,
): ConsentStanding {
  const version = consent.current_version
  const text = version !== null && Object.hasOwn(texts, version) ? texts[version] : undefined
  if (version === null || text === undefined) return { kind: 'hidden' }
  if (consent.accepted_version === version) {
    return { kind: 'granted', version, text, acceptedAt: consent.accepted_at }
  }
  const reason =
    consent.accepted_version !== null
      ? 'text-changed'
      : consent.withdrawn_at === null
        ? 'never'
        : 'withdrawn'
  return { kind: 'invite', version, text, reason, withdrawnAt: consent.withdrawn_at }
}

/** A version is named by its date: «23 dic 2026», never the stored «2026-12-23». */
export function versionDay(version: string, text: Dictionary): string {
  const [year = 0, month = 1, day = 1] = version.split('-').map(Number)
  return text.common.date(day, text.common.months[month - 1] ?? '', year)
}

/** «24 dic 2026», in the phone's own day: when she gave it, or took it back. */
export function fullDay(instant: string, text: Dictionary): string {
  const date = new Date(instant)
  return text.common.date(
    date.getDate(),
    text.common.months[date.getMonth()] ?? '',
    date.getFullYear(),
  )
}

// ———————————————————————————————————————— the weeks

const DAY = 86_400_000

const utcDay = (iso: string) => new Date(`${iso}T00:00:00.000Z`)

/** The two weeks a summary may be asked for (OP-ITL-004): this one, then the one before. */
export function askableWeeks(today: string): readonly [string, string] {
  const monday = mondayOf(today)
  const before = new Date(utcDay(monday).getTime() - 7 * DAY).toISOString().slice(0, 10)
  return [monday, before]
}

/** «21 – 27 dic», and «28 dic – 3 ene» when the week crosses a month. */
export function weekRange(monday: string, text: Dictionary): string {
  const start = utcDay(monday)
  const end = new Date(start.getTime() + 6 * DAY)
  const month = (date: Date) => text.common.months[date.getUTCMonth()] ?? ''
  return start.getUTCMonth() === end.getUTCMonth()
    ? text.assistant.week.rangeIn(start.getUTCDate(), end.getUTCDate(), month(end))
    : text.assistant.week.rangeAcross(
        start.getUTCDate(),
        month(start),
        end.getUTCDate(),
        month(end),
      )
}

export type WeekStanding =
  { readonly kind: 'written'; readonly summary: WeeklySummary } | { readonly kind: 'askable' }

export function weekStanding(week: string, summaries: readonly WeeklySummary[]): WeekStanding {
  const summary = summaries.find((one) => one.week_starts_on === week)
  return summary ? { kind: 'written', summary } : { kind: 'askable' }
}

/** Every summary but the week's own card, the latest week first. */
export function earlierSummaries(
  summaries: readonly WeeklySummary[],
  week: string,
): WeeklySummary[] {
  return summaries
    .filter((one) => one.week_starts_on !== week)
    .sort((a, b) => b.week_starts_on.localeCompare(a.week_starts_on))
}

// ———————————————————————————————————————— asking

export type AskOutcome =
  | { readonly kind: 'written'; readonly summary: WeeklySummary }
  | { readonly kind: 'nothing-logged' }
  | { readonly kind: 'needs-consent' }
  | { readonly kind: 'needs-plan'; readonly feature: string }
  | { readonly kind: 'ceiling'; readonly renewsAt: string | null }
  /** Somebody is still writing it: read the list again instead of asking again. */
  | { readonly kind: 'still-writing' }
  /** Nothing was kept and the try did not count. The next one is a new command. */
  | { readonly kind: 'failed' }

export function askOutcome(answer: WeeklySummaryAnswer): AskOutcome {
  if (answer.outcome === 'nothing-logged') return { kind: 'nothing-logged' }
  return answer.summary ? { kind: 'written', summary: answer.summary } : { kind: 'failed' }
}

export function askFailure(cause: unknown): AskOutcome {
  if (!(cause instanceof ApiError)) return { kind: 'failed' }
  if (cause.failure === 'consent-required') return { kind: 'needs-consent' }
  if (cause.failure === 'plan-limit' && cause.feature !== undefined) {
    return { kind: 'needs-plan', feature: cause.feature }
  }
  if (cause.failure === 'rate-limited') {
    return { kind: 'ceiling', renewsAt: cause.renewsAt ?? null }
  }
  if (cause.failure === 'in-progress' || cause.failure === 'no-answer') {
    return { kind: 'still-writing' }
  }
  return { kind: 'failed' }
}

/** «Puedes pedir otro desde el lunes 28 dic.», in the phone's own day. */
export function ceilingLine(renewsAt: string | null, text: Dictionary): string {
  const words = text.assistant.week.ceiling
  const date = renewsAt === null ? null : new Date(renewsAt)
  if (date === null || Number.isNaN(date.getTime())) return words.later
  const weekday = text.session.calendar.weekdaysLong[date.getDay()] ?? ''
  const month = text.common.months[date.getMonth()] ?? ''
  return words.from(words.day(weekday, date.getDate(), month))
}

// ———————————————————————————————————————— the card of a week

export type WeekAction = 'ask' | 'read' | 'ask-again' | 'retry' | 'check' | 'upgrade'

export interface WeekView {
  /** The state the assistant's mark is drawn in; none is its rest. */
  readonly mark: 'thinking' | 'alert' | undefined
  readonly title: string
  readonly body: string | null
  readonly actions: readonly WeekAction[]
  /** The plan closes it: the card carries the «Pro» mark. */
  readonly locked: boolean
}

export interface WeekInput {
  readonly standing: WeekStanding
  /** This week is being asked for right now. */
  readonly asking: boolean
  /** What the last try for this week answered, when it was not a summary. */
  readonly outcome: AskOutcome | undefined
  /** The plan declares the summary closed. */
  readonly locked: boolean
}

/** One sentence, what supports it and what to do: every state of a week (HU-SP-126). */
export function weekView(input: WeekInput, text: Dictionary): WeekView {
  const words = text.assistant.week
  const plain = { mark: undefined, body: null, locked: false } as const
  if (input.asking) {
    return { ...plain, mark: 'thinking', ...words.writing, actions: [] }
  }
  const outcome = input.outcome
  if (outcome?.kind === 'nothing-logged') return { ...plain, ...words.nothing, actions: ['ask'] }
  if (outcome?.kind === 'ceiling') {
    const body = ceilingLine(outcome.renewsAt, text)
    return { ...plain, title: words.ceiling.title, body, actions: [] }
  }
  if (outcome?.kind === 'still-writing') {
    const { title, body } = words.stillWriting
    return { ...plain, mark: 'thinking', title, body, actions: ['check'] }
  }
  if (outcome?.kind === 'failed') {
    const { title, body } = words.failed
    return { ...plain, mark: 'alert', title, body, actions: ['retry'] }
  }
  const closed = input.locked || outcome?.kind === 'needs-plan'
  if (input.standing.kind === 'written') {
    const title = input.standing.summary.overview
    return { ...plain, title, actions: closed ? ['read'] : ['read', 'ask-again'] }
  }
  if (closed) {
    const { title, body } = words.locked
    return { ...plain, title, body, actions: ['upgrade'], locked: true }
  }
  return { ...plain, ...pick(words.ask), actions: ['ask'] }
}

const pick = ({ title, body }: { title: string; body: string }) => ({ title, body })

// ———————————————————————————————————————— reading

const SECTIONS = ['training', 'nutrition', 'changes'] as const

export interface SummarySection {
  readonly key: (typeof SECTIONS)[number]
  readonly title: string
  readonly body: string
}

/** A part she logged nothing for was never written, and is not shown empty. */
export function summarySections(summary: WeeklySummary, text: Dictionary): SummarySection[] {
  return SECTIONS.flatMap((key) => {
    const body = summary[key]
    return body ? [{ key, title: text.assistant.summary.sections[key], body }] : []
  })
}

/** «9 oct», in the phone's own day. */
export function shortDay(instant: string, text: Dictionary): string {
  const date = new Date(instant)
  return text.plans.dayMonth(date.getDate(), text.common.months[date.getMonth()] ?? '')
}

/** That it was generated, when, and from which of her data (HU-SP-126). */
export function writtenLine(summary: WeeklySummary, text: Dictionary): string {
  const words = text.assistant.summary
  const named = summary.sources.map((source) => words.sources[source])
  const last = named[named.length - 1] ?? ''
  const sources = named.length < 2 ? last : `${named.slice(0, -1).join(', ')} ${words.and} ${last}`
  return words.written(shortDay(summary.generated_at, text), sources)
}
