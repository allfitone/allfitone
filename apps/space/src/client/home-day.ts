/**
 * What Inicio says about today.
 *
 * Inicio used to draw the week and leave the day to be worked out: a programme that
 * started next Monday read as «Semana libre», and a rest day showed the card of
 * another day. This module decides the one thing the screen is about, so the screen
 * only draws it and every case can be asserted without drawing anything.
 *
 * **The order is the urgency.** An attempt left open and a session the plan asks for
 * today come first; then what she already did today; then a day that asks for nothing,
 * which names what follows. A session left behind earlier in the week is not offered
 * again here: it keeps its place in Entrenamiento, as that tab's rule says.
 *
 * **What follows comes from the server.** `next_session` may fall in another week,
 * and a server one release behind does not answer it: that reads as nothing to name,
 * never as an error.
 *
 * **The week lights the days she trained.** A session closed on Tuesday lights Tuesday
 * whatever day the plan had put it on; the plan's days are drawn as an outline.
 */

import type { Dictionary, Locale } from '../i18n'
import type { MassUnit } from '../units/units'
import { mondayOf, volumeLabel, type HistoryItem, type HistoryWords } from './history'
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
  | { readonly kind: 'done'; readonly trained: HistoryItem; readonly next: NextSession | null }
  | { readonly kind: 'rest'; readonly next: NextSession | null }
  /** The programme asks for nothing this week and names nothing ahead. */
  | { readonly kind: 'free' }

export interface HomeDayInput {
  readonly programme: Programme
  readonly plan: WeekPlan | undefined
  readonly cards: readonly RoutineCard[]
  /** 1 is Monday and 7 Sunday, as the programme counts. */
  readonly today: number
  readonly todayIso: string
  readonly startsOn: string | undefined
  /** Her latest sessions, newest first; undefined until the history answers. */
  readonly trained: readonly HistoryItem[] | undefined
}

export function homeDay(input: HomeDayInput): HomeDay {
  if (input.programme === 'unknown') return { kind: 'loading' }
  if (input.programme === 'none') return { kind: 'none' }
  if (input.plan === undefined) return { kind: 'loading' }

  const next = input.plan.next_session ?? null
  if (input.cards.some((card) => card.state === 'open')) return { kind: 'session' }

  const todays = input.cards.filter((card) => card.routine.program_day === input.today)
  if (todays.some((card) => !card.routine.done)) return { kind: 'session' }

  // Trained here and today: an imported session is her past, not what she did today.
  const trained = input.trained?.find(
    (item) => item.trained_on === input.todayIso && item.source === null,
  )
  if (trained) return { kind: 'done', trained, next }
  if (todays.length > 0) {
    // Today's session is closed and the history has not said how it went.
    return input.trained === undefined ? { kind: 'loading' } : { kind: 'session' }
  }

  if (input.startsOn !== undefined && input.startsOn > input.todayIso) {
    return { kind: 'upcoming', startsOn: input.startsOn, next }
  }
  if (input.cards.length === 0 && next === null) return { kind: 'free' }
  return { kind: 'rest', next }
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

/** A local `YYYY-MM-DD` as UTC midnight, so a weekday never depends on the device's zone. */
function dayOf(iso: string): Date {
  const [year = 1970, month = 1, day = 1] = iso.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

/** Monday is 1 and Sunday 7. */
const weekdayOf = (iso: string) => ((dayOf(iso).getUTCDay() + 6) % 7) + 1

export function homeWeek(
  cards: readonly RoutineCard[],
  trained: readonly HistoryItem[] | undefined,
  todayIso: string,
  today: number,
): HomeWeek {
  const monday = mondayOf(todayIso)
  const thisWeek = trained?.filter((item) => mondayOf(item.trained_on) === monday)
  // Until the history answers, a closed session stands on the day its plan gave it.
  const closed = cards.filter((card) => card.routine.done)
  const trainedDays = new Set(
    thisWeek
      ? thisWeek.map((item) => weekdayOf(item.trained_on))
      : closed.map((card) => card.routine.program_day),
  )
  const plannedDays = new Set(cards.map((card) => card.routine.program_day))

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
  const date = dayOf(iso)
  const daysAhead = Math.round((date.getTime() - dayOf(todayIso).getTime()) / DAY)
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
