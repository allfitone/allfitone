/**
 * Her day of training, read once and shared by the two tabs that speak of it (TECH-455).
 *
 * Inicio says today's session in a line and Entrenamiento shows the whole week, from the
 * same four answers: what is open and assigned, the week, her routines and her latest
 * sessions. Each tab reading them on its own meant two copies that could disagree, and a
 * session started in one still said «Empezar» in the other, where a tap opened a second
 * one (TECH-384). Held above both, starting, finishing or discarding is told once.
 *
 * **Read again every time a tab is looked at, and nothing on screen is cleared first.**
 * The tabs stay mounted, so without it a programme chosen elsewhere went unnoticed; and
 * an empty state in between would be a lie: the data is not gone, it is one request old.
 *
 * **Each answer on its own and not in one `Promise.all`.** The routines and the history
 * only dress the day, and when the routines — the slow read — failed they took the week
 * with them, so somebody following a programme saw no session at all (TECH-395).
 *
 * **Asked together and not one after the other.** Most people have a programme, and
 * waiting for today to say so cost a round trip. Without one, the week goes unused.
 */

import { useFocusEffect } from 'expo-router'
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import { ApiError } from '../client'
import type { MyRoutine } from '../client/content'
import { createSpaceContentFlow } from '../client/content-transport'
import type { Today } from '../client/execution'
import { createSpaceExecutionFlow } from '../client/execution-transport'
import type { HistoryItem } from '../client/history'
import { homeDay, homeWeek, type HomeDay, type HomeWeek } from '../client/home-day'
import type { LocalDay } from '../client/local-day'
import { todayWithout, weekWithout } from '../client/open-session'
import type { WeekPlan } from '../client/programs'
import { createSpaceProgramFlow } from '../client/programs-transport'
import { keepIfSame } from '../client/same-answer'
import { createStartedSessions, type StartedSessions } from '../client/started-sessions'
import { deviceTimezone } from '../client/timezone'
import { programmeOf, type Programme } from '../client/today-programme'
import { cardsFor, type RoutineCard } from '../client/week-plan'
import { ENTRANCE_MS } from './tab-entrance'
import { useLocalDay } from './use-local-day'

/** Her latest sessions, enough to hold a whole week of them: the week's days are lit from these. */
const LATEST_SESSIONS = 14

/** What stops the day from being drawn. The history is not here: the day goes on without it. */
export type TrainingDayFailure = 'today' | 'week'

export interface TrainingDay {
  readonly timezone: string
  /** Kept current: a day worked out once would be yesterday's by the morning. */
  readonly date: LocalDay
  readonly programme: Programme
  readonly today: Today | undefined
  readonly plan: WeekPlan | undefined
  readonly cards: readonly RoutineCard[]
  /** Undefined until read: «nothing yet» and «nothing there» must not look alike. */
  readonly routines: readonly MyRoutine[] | undefined
  readonly routinesFailed: boolean
  readonly day: HomeDay
  /** The seven days of this week, lit by what she trained. */
  readonly week: HomeWeek
  readonly started: StartedSessions
  readonly failure: TrainingDayFailure | undefined
  readonly expired: boolean
  readonly retrying: boolean
  readonly retry: () => void
  readonly refresh: () => void
  /** A tab is being looked at: read again, and stop if it is left before the read is asked. */
  readonly visit: () => () => void
  /** The server closed this session: it leaves the screen now and the reads only confirm it. */
  readonly leave: (executionId: string) => void
  /** Her routines changed on this screen, and the answer already says how. */
  readonly keepRoutines: (change: (held: readonly MyRoutine[]) => readonly MyRoutine[]) => void
}

const TrainingDayContext = createContext<TrainingDay | undefined>(undefined)

const isExpired = (cause: unknown): boolean =>
  cause instanceof ApiError && cause.failure === 'unauthenticated'

export function TrainingDayProvider({ children }: { readonly children: ReactNode }) {
  const programs = useMemo(() => createSpaceProgramFlow(), [])
  const content = useMemo(() => createSpaceContentFlow(), [])
  const training = useMemo(() => createSpaceExecutionFlow(), [])
  const timezone = useMemo(() => deviceTimezone(), [])
  const started = useMemo(() => createStartedSessions(), [])
  const date = useLocalDay(timezone)

  const [today, setToday] = useState<Today | undefined>(undefined)
  const [plan, setPlan] = useState<WeekPlan | undefined>(undefined)
  const [routines, setRoutines] = useState<readonly MyRoutine[] | undefined>(undefined)
  const [routinesFailed, setRoutinesFailed] = useState(false)
  const [trained, setTrained] = useState<readonly HistoryItem[] | undefined>(undefined)
  /** The history did not answer: the day stops waiting for it and falls back to the week. */
  const [historyFailed, setHistoryFailed] = useState(false)
  const [failure, setFailure] = useState<TrainingDayFailure | undefined>(undefined)
  const [expired, setExpired] = useState(false)
  const [retrying, setRetrying] = useState(false)
  /** Which read is the last one asked: an earlier one that lands late says nothing. */
  const turn = useRef(0)
  const asked = useRef(false)

  const refresh = useCallback(() => {
    asked.current = true
    const own = ++turn.current
    const latest = () => own === turn.current
    const weekAskedAt = Date.now()
    const week = programs.readWeekPlan(timezone)
    // Without a programme nobody waits for it, and it always refuses.
    week.catch(() => undefined)

    const fail = (part: TrainingDayFailure) => (cause: unknown) => {
      if (!latest()) return
      if (isExpired(cause)) setExpired(true)
      else setFailure(part)
    }

    content
      .readMyRoutines()
      .then((list) => {
        if (!latest()) return
        setRoutines((held) => keepIfSame(held, list))
        setRoutinesFailed(false)
      })
      .catch(() => latest() && setRoutinesFailed(true))

    // A history that fails must not read as empty: what is drawn stays.
    training
      .listHistory({ timezone, limit: LATEST_SESSIONS })
      .then((page) => {
        if (!latest()) return
        setTrained((held) => keepIfSame(held, page.data))
        setHistoryFailed(false)
      })
      .catch(() => latest() && setHistoryFailed(true))

    training
      .readToday(timezone)
      .then((current) => {
        if (!latest()) return undefined
        setToday((held) => keepIfSame(held, current))
        setExpired(false)
        if (current.current_assignment === null) {
          setPlan(undefined)
          setFailure(undefined)
          return undefined
        }
        return week
          .then((read) => {
            if (!latest()) return
            setPlan((held) => keepIfSame(held, read))
            setFailure(undefined)
            started.settle(weekAskedAt)
          })
          .catch(fail('week'))
      })
      .catch(fail('today'))
      .finally(() => latest() && setRetrying(false))
  }, [content, programs, started, timezone, training])

  const visit = useCallback(() => {
    // Coming back, the screen already shows the last answer: ask once it has finished
    // arriving, so the redraw does not land on top of the transition.
    const timer = setTimeout(refresh, asked.current ? ENTRANCE_MS : 0)
    return () => clearTimeout(timer)
  }, [refresh])

  const retry = useCallback(() => {
    setRetrying(true)
    refresh()
  }, [refresh])

  const leave = useCallback(
    (executionId: string) => {
      setToday((held) => held && todayWithout(held, executionId))
      setPlan((held) => held && weekWithout(held, executionId))
      refresh()
    },
    [refresh],
  )

  const keepRoutines = useCallback(
    (change: (held: readonly MyRoutine[]) => readonly MyRoutine[]) =>
      setRoutines((held) => held && change(held)),
    [],
  )

  const cards = useMemo(() => cardsFor(plan, date.programDay), [plan, date])
  const programme = programmeOf(today)
  const startsOn = today?.current_assignment?.starts_on
  const day = useMemo(
    () =>
      homeDay({
        programme,
        plan,
        cards,
        todayIso: date.iso,
        startsOn,
        trained: historyFailed ? (trained ?? []) : trained,
      }),
    [programme, plan, cards, date, startsOn, trained, historyFailed],
  )
  const week = useMemo(() => homeWeek(cards, trained, date.iso), [cards, trained, date])

  const value = useMemo<TrainingDay>(
    () => ({
      timezone,
      date,
      programme,
      today,
      plan,
      cards,
      routines,
      routinesFailed,
      day,
      week,
      started,
      failure,
      expired,
      retrying,
      retry,
      refresh,
      visit,
      leave,
      keepRoutines,
    }),
    [
      timezone,
      date,
      programme,
      today,
      plan,
      cards,
      routines,
      routinesFailed,
      day,
      week,
      started,
      failure,
      expired,
      retrying,
      retry,
      refresh,
      visit,
      leave,
      keepRoutines,
    ],
  )

  return <TrainingDayContext.Provider value={value}>{children}</TrainingDayContext.Provider>
}

/** The day, asked again whenever the tab that calls this is looked at. */
export function useTrainingDay(): TrainingDay {
  const held = useContext(TrainingDayContext)
  if (held === undefined) throw new Error('useTrainingDay needs a TrainingDayProvider above it')
  const { date, visit } = held

  // The day is a dependency so that a new one reads again: every answer is about today.
  useFocusEffect(useCallback(() => visit(), [visit, date]))

  return held
}
