/**
 * Starting a session, from the line of Inicio or from a card of Entrenamiento (TECH-455).
 *
 * One way for both, because the rule that matters is the same: a session just started is
 * remembered until the week knows about it, so a second tap goes back to it instead of
 * opening another one of the same routine (TECH-384).
 */

import { useRouter } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'

import { createSpaceExecutionFlow } from '../client/execution-transport'
import { startable, type RoutineCard } from '../client/week-plan'
import type { TrainingDay } from './training-day'

export interface SessionStart {
  /** The planned session on its way to starting: its button waits. */
  readonly starting: string | undefined
  readonly failed: boolean
  readonly start: (card: RoutineCard) => void
  /** Training off the plan: back to the free session left open, or a new empty one. */
  readonly trainFree: () => void
}

export function useSessionStart({
  started,
  timezone,
  today,
}: Pick<TrainingDay, 'started' | 'timezone' | 'today'>): SessionStart {
  const router = useRouter()
  const training = useMemo(() => createSpaceExecutionFlow(), [])
  const [starting, setStarting] = useState<string | undefined>(undefined)
  const [startingFree, setStartingFree] = useState(false)
  const [failed, setFailed] = useState(false)
  const openFree = today?.open_free_session_id ?? null

  const start = useCallback(
    (card: RoutineCard) => {
      if (!startable(card.state) || starting) return
      const open = card.routine.open_execution_id
      if (open) {
        router.push(`/session/${open}`)
        return
      }
      const planned = card.routine.planned_session_id
      setFailed(false)
      setStarting(planned)
      started
        .open(planned, (id) => training.readExecution(id).then((one) => one.execution_status))
        .then(
          (again) =>
            again ??
            training.start(planned, timezone).then((id) => {
              started.remember(planned, id)
              return id
            }),
        )
        .then((id) => router.push(`/session/${id}`))
        .catch(() => setFailed(true))
        .finally(() => setStarting(undefined))
    },
    [router, started, starting, training, timezone],
  )

  const trainFree = useCallback(() => {
    if (openFree) {
      router.push(`/session/${openFree}`)
      return
    }
    if (startingFree) return
    setFailed(false)
    setStartingFree(true)
    training
      .startFree(timezone)
      .then((id) => router.push(`/session/${id}`))
      .catch(() => setFailed(true))
      .finally(() => setStartingFree(false))
  }, [openFree, router, startingFree, training, timezone])

  return { starting, failed, start, trainFree }
}
