/**
 * What today is, for the two tabs that speak of it: the line of Inicio (`home-line.ts`)
 * and the week of Entrenamiento (TECH-455).
 *
 * Inicio used to draw the week and leave the day to be worked out: a programme that
 * started next Monday read as «Semana libre», and a rest day showed the card of
 * another day. This module decides the one thing the day is about, so the screens
 * only draw it and every case can be asserted without drawing anything.
 *
 * **The order is the urgency.** An attempt left open and a session the plan asks for
 * today come first; then what she already did today; then a day that asks for nothing,
 * which names what follows. A session left behind earlier in the week does not make the
 * day: its card stays in Entrenamiento, where it can still be done.
 *
 * **Today's session is the one the week put today**, which is `scheduled_on` and not
 * the day the programme wrote: the first week waits on the day the programme starts,
 * and a coach can move a session. The server reads «what comes next» from the same
 * day, so a session can be neither today's here nor next there.
 *
 * **A session done today belongs to the card it closed.** The newest session of the
 * day is not it when she trained again afterwards, so the card done today is matched to
 * its own; a session that closes no card of the week stands on a card of its own.
 *
 * **A day that asks for nothing waits for the history**, because a session trained off
 * the plan makes it a day done, and a rest card shown first would be the wrong card.
 *
 * **What follows comes from the server.** `next_session` may fall in another week,
 * and a server one release behind does not answer it: that reads as nothing to name,
 * never as an error.
 *
 * **A programme that is over is not a free week** (TECH-428). Both ask for nothing, and
 * read alike they left somebody who finished eight weeks with «Semana libre» for ever. The
 * server says which one it is; what she trained today still comes first.
 *
 * **The week lights the days she trained.** A session closed on Tuesday lights Tuesday
 * whatever day the plan had put it on; the plan's days are drawn as an outline.
 */

import type { Dictionary, Locale } from '../i18n'
import type { MassUnit } from '../units/units'
import { mondayOf, volumeLabel, type HistoryItem, type HistoryWords } from './history'
import { programDayOn, utcDay } from './local-day'
import type { WeekPlan } from './programs'
import type { Programme } from './today-programme'
import type { RoutineCard } from './week-plan'

type HomeWords = Dictionary['training']['today']

export type NextSession = NonNullable<WeekPlan['next_session']>

export type HomeDay =
  | { readonly kind: 'loading' }
  /** No programme: the catalogue. */
  | { readonly kind: 'none' }
  | { readonly kind: 'upcoming'; readonly startsOn: string; readonly next: NextSession | null }
  /** The week's carousel: something to start, continue or catch up on today. */
  | { readonly kind: 'session' }
  | {
      readonly kind: 'done'
      readonly trained: HistoryItem
      /** The planned session of the week it closed; null when it closed none. */
      readonly card: string | null
      readonly next: NextSession | null
    }
  | { readonly kind: 'rest'; readonly next: NextSession | null }
  /** The programme asks for nothing this week and names nothing ahead. */
  | { readonly kind: 'free' }
  /** The programme is over: nothing of it is left to train. */
  | { readonly kind: 'finished' }

export interface HomeDayInput {
  readonly programme: Programme
  readonly plan: WeekPlan | undefined
  readonly cards: readonly RoutineCard[]
  readonly todayIso: string
  readonly startsOn: string | undefined
  /** Her latest sessions, newest first; undefined until the history answers. */
  readonly trained: readonly HistoryItem[] | undefined
}

export function homeDay(input: HomeDayInput): HomeDay {
  if (input.programme === 'unknown') return { kind: 'loading' }
  if (input.programme === 'none') return { kind: 'none' }
  if (input.plan === undefined) return { kind: 'loading' }

  const { todayIso } = input
  const next = input.plan.next_session ?? null
  if (input.cards.some((card) => card.state === 'open')) return { kind: 'session' }

  // Before the programme starts nothing is today's, whatever its week already holds.
  const startsOn = input.startsOn !== undefined && input.startsOn > todayIso ? input.startsOn : null
  const todays = startsOn
    ? []
    : input.cards.filter((card) => card.routine.scheduled_on === todayIso)
  if (todays.some((card) => !card.routine.done)) return { kind: 'session' }

  // From here the answer depends on what she trained today.
  if (input.trained === undefined) return { kind: 'loading' }
  // Trained here and today: an imported session is her past, not what she did today.
  const trained = input.trained.filter(
    (item) => item.trained_on === todayIso && item.source === null,
  )

  const closed = todays.find((card) => card.routine.last_time?.trained_on === todayIso)
  if (closed) {
    // Newest first, so the first of that routine is the one its card was closed with.
    const own = trained.find((item) => !item.is_free && item.title === closed.routine.title)
    // The history does not hold it: the card of the week still says it is done.
    if (!own) return { kind: 'session' }
    return { kind: 'done', trained: own, card: closed.routine.planned_session_id, next }
  }

  const [latest] = trained
  if (latest) return { kind: 'done', trained: latest, card: null, next }
  if (input.plan.finished) return { kind: 'finished' }
  // Today's session was closed on another day, and the week's card says so.
  if (todays.length > 0) return { kind: 'session' }

  if (startsOn) return { kind: 'upcoming', startsOn, next }
  if (input.cards.length === 0 && next === null) return { kind: 'free' }
  return { kind: 'rest', next }
}

/**
 * Whether the cards of the week are shown: on every day of a programme in course, so that
 * a session can be done early or recovered. Before it starts nothing of it is offered,
 * except the way back to a session already open.
 */
export function showsWeek(day: HomeDay, startsOn: string | undefined, todayIso: string): boolean {
  if (day.kind === 'session') return true
  const begun = startsOn !== undefined && startsOn <= todayIso
  return begun && (day.kind === 'done' || day.kind === 'rest')
}

export interface HomeWeekDay {
  /** 1 is Monday and 7 Sunday. */
  readonly day: number
  readonly trained: boolean
  readonly planned: boolean
  readonly today: boolean
}

export interface HomeWeek {
  readonly days: readonly HomeWeekDay[]
  /** Sessions finished this week, of any programme or none. */
  readonly sessions: number
}

export function homeWeek(
  cards: readonly RoutineCard[],
  trained: readonly HistoryItem[] | undefined,
  todayIso: string,
): HomeWeek {
  const monday = mondayOf(todayIso)
  const today = programDayOn(todayIso)
  const thisWeek = trained?.filter((item) => mondayOf(item.trained_on) === monday)
  // Until the history answers, a closed session stands on the day the week gave it.
  const closed = cards.filter((card) => card.routine.done)
  const trainedDays = new Set(
    thisWeek
      ? thisWeek.map((item) => programDayOn(item.trained_on))
      : closed.map((card) => programDayOn(card.routine.scheduled_on)),
  )
  const plannedDays = new Set(cards.map((card) => programDayOn(card.routine.scheduled_on)))

  return {
    days: [1, 2, 3, 4, 5, 6, 7].map((day) => ({
      day,
      trained: trainedDays.has(day),
      planned: plannedDays.has(day),
      today: day === today,
    })),
    sessions: thisWeek ? thisWeek.length : closed.length,
  }
}

const DAY = 86_400_000

/** «viernes 1» inside the coming week; «lunes 18 de enero» once the weekday is not enough. */
export function dayAhead(iso: string, todayIso: string, words: HomeWords): string {
  const date = utcDay(iso)
  const daysAhead = Math.round((date.getTime() - utcDay(todayIso).getTime()) / DAY)
  return words.dayAhead(
    date.getUTCDay(),
    date.getUTCDate(),
    daysAhead > 6 || daysAhead < 0 ? date.getUTCMonth() : null,
  )
}

/** «57 min · 20 series · 6.700 kg», with only the parts the session has. */
export function doneDetail(
  trained: HistoryItem,
  locale: Locale,
  unit: MassUnit,
  words: HistoryWords,
): string {
  const parts = [
    // A minute is the floor: forty seconds lasted something, «0 min» says it did not.
    `${String(Math.max(1, Math.round(trained.duration_seconds / 60)))} min`,
    trained.work_sets > 0 ? words.history.setsCount(trained.work_sets) : null,
    trained.total_volume_kg === null ? null : volumeLabel(trained.total_volume_kg, unit, locale),
  ]
  return parts.filter((part): part is string => part !== null).join(' · ')
}
