/**
 * The training line of Inicio (TECH-455).
 *
 * Inicio is the summary of the whole day, so training is one line of it, beside food. The
 * day itself is decided in `home-day.ts`; this module says how it reads in a line: which
 * session it is about, the one thing worth saying of it, what opens when it is touched,
 * and whether there is a button that starts something. The screen only draws the answer.
 *
 * **A session left open comes before everything**, with or without a programme and before
 * the week has answered: it is the one thing that keeps running, and Inicio is where the
 * app opens. The way to discard it is in Entrenamiento, above the bar.
 *
 * **The button only appears when pressing it trains.** A session the gym holds back, one
 * already done and a rest day are read and opened, never started from here.
 */

import { textFor, type Locale } from '../i18n'
import type { Today } from './execution'
import { capitalized, type HistoryItem } from './history'
import { dayAhead, type HomeDay } from './home-day'
import { routineFigures } from './library'
import { utcDay } from './local-day'
import { openFor } from './session-form'
import { startable, startLabel, type RoutineCard } from './week-plan'

export type HomeLineAction =
  | { readonly kind: 'start'; readonly card: RoutineCard }
  | { readonly kind: 'resume'; readonly executionId: string }

export interface HomeLine {
  /** What its picture is: a photograph of the routine or the programme, or a glyph. */
  readonly mark: 'routine' | 'programme' | 'free' | 'rest' | 'choose' | 'finished'
  /** The routine whose picture it wears, by version; null when it is not a routine's. */
  readonly version: string | null
  /** The picture the session itself brought, used when the routine's is not at hand. */
  readonly coverUrl: string | null
  readonly title: string
  /** Null when there is nothing to add, or when `openSince` says it with a clock. */
  readonly caption: string | null
  readonly tone: 'plain' | 'done' | 'live'
  /** When the open session started: the caption is `openCaption`, and it moves. */
  readonly openSince: string | null
  readonly opens:
    { readonly kind: 'training' } | { readonly kind: 'summary'; readonly executionId: string }
  readonly action: HomeLineAction | null
}

export interface HomeLineInput {
  readonly day: HomeDay
  readonly cards: readonly RoutineCard[]
  /** From Today and not from the week: it may be of another programme, or of none. */
  readonly open: Today['open_session']
  readonly todayIso: string
  readonly programTitle: string | undefined
}

const PLAIN = {
  version: null,
  coverUrl: null,
  caption: null,
  tone: 'plain',
  openSince: null,
  opens: { kind: 'training' },
  action: null,
} as const satisfies Partial<HomeLine>

const DAY_MS = 86_400_000
const DAY_MINUTES = 1_440

/** Undefined while the day is on its way: the line is not drawn before it is known. */
export function homeLine(input: HomeLineInput, locale: Locale): HomeLine | undefined {
  const text = textFor(locale).training
  const words = text.today
  const { cards, day, open, todayIso } = input

  if (open) {
    const executionId = open.executed_session_id
    const card = cards.find((one) => one.routine.open_execution_id === executionId)
    return {
      ...PLAIN,
      mark: open.title === null ? 'free' : 'routine',
      version: card?.routine.template_version_id ?? null,
      title: open.title ?? words.free,
      tone: 'live',
      openSince: open.started_at,
      action: { kind: 'resume', executionId },
    }
  }

  switch (day.kind) {
    case 'loading':
      return undefined
    case 'none':
      return { ...PLAIN, mark: 'choose', title: words.chooseProgram, caption: words.chooseFits }
    case 'upcoming':
      return {
        ...PLAIN,
        mark: 'programme',
        title: input.programTitle ?? words.chooseProgram,
        caption: words.startsOn(dayAhead(day.startsOn, todayIso, words)),
      }
    case 'free':
      return { ...PLAIN, mark: 'rest', title: words.freeWeek, caption: words.freeWeekNote }
    case 'finished':
      return finishedLine(input.programTitle ?? '', locale)
    case 'rest':
      return {
        ...PLAIN,
        mark: 'rest',
        title: words.restToday,
        caption: day.next
          ? `${whenNext(day.next.scheduled_on, todayIso, locale)}, ${day.next.title}`
          : null,
      }
    case 'done':
      return doneLine(day.trained, day.card, cards, locale)
    case 'session':
      return sessionLine(cards, todayIso, locale)
  }
}

/** The programme is over, said with the way on; it stands beside a session done today too. */
export function finishedLine(programTitle: string, locale: Locale): HomeLine {
  const words = textFor(locale).training.today.finished
  return {
    ...PLAIN,
    mark: 'finished',
    title: words.line(programTitle),
    caption: words.lineNext,
  }
}

function doneLine(
  trained: HistoryItem,
  closed: string | null,
  cards: readonly RoutineCard[],
  locale: Locale,
): HomeLine {
  const text = textFor(locale).training
  const card = cards.find((one) => one.routine.planned_session_id === closed)
  // A minute is the floor: forty seconds lasted something, «0 min» says it did not.
  const minutes = Math.max(1, Math.round(trained.duration_seconds / 60))
  return {
    ...PLAIN,
    mark: trained.is_free ? 'free' : 'routine',
    version: card?.routine.template_version_id ?? null,
    coverUrl: trained.thumbnail_url,
    // A free session has no title of its own.
    title: trained.title ?? text.today.free,
    caption: `${text.train.done} · ${String(minutes)} min`,
    tone: 'done',
    opens: { kind: 'summary', executionId: trained.executed_session_id },
  }
}

/** The session the week asks for today: the one to start, or the one it says is closed. */
function sessionLine(
  cards: readonly RoutineCard[],
  todayIso: string,
  locale: Locale,
): HomeLine | undefined {
  const text = textFor(locale).training
  const todays = cards.filter((one) => one.routine.scheduled_on === todayIso)
  const card =
    cards.find((one) => one.state === 'open') ??
    todays.find((one) => !one.routine.done) ??
    todays[0]
  if (!card) return undefined

  const { routine, state } = card
  const shown = {
    ...PLAIN,
    mark: 'routine',
    version: routine.template_version_id,
    title: routine.title,
  } as const
  if (routine.open_execution_id !== null) {
    return {
      ...shown,
      caption: text.train.current,
      tone: 'live',
      action: { kind: 'resume', executionId: routine.open_execution_id },
    }
  }
  if (routine.done) return { ...shown, caption: text.train.done, tone: 'done' }
  if (!startable(state)) return { ...shown, caption: startLabel(state, text.week) }
  return {
    ...shown,
    caption: routineFigures(routine, text.library),
    action: { kind: 'start', card },
  }
}

/** «Mañana», or «Viernes 1» once it is further away. */
function whenNext(iso: string, todayIso: string, locale: Locale): string {
  const words = textFor(locale).training.today
  const away = Math.round((utcDay(iso).getTime() - utcDay(todayIso).getTime()) / DAY_MS)
  return away === 1 ? words.tomorrow : capitalized(dayAhead(iso, todayIso, words))
}

/** «En curso · 24 min»; past a day a count of hours is no help, so it says since when. */
export function openCaption(startedAt: string, now: number, locale: Locale): string {
  const minutes = Math.max(1, Math.floor((now - Date.parse(startedAt)) / 60_000))
  const time =
    minutes < 60
      ? `${String(minutes)} min`
      : minutes < DAY_MINUTES
        ? `${String(Math.floor(minutes / 60))} h ${String(minutes % 60)} min`
        : openFor(startedAt, now, locale).shown
  return `${textFor(locale).training.train.current} · ${time}`
}

/** «1 de 3» against the plan, «2 sesiones» without one, and nothing for nobody yet. */
export function sessionCount(
  week: Pick<Today['week'], 'sessions_planned' | 'sessions_completed'>,
  sessions: number,
  locale: Locale,
): string | null {
  const words = textFor(locale).training.today
  if (week.sessions_planned > 0) return words.of(week.sessions_completed, week.sessions_planned)
  return sessions > 0 ? words.sessions(sessions) : null
}
