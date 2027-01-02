/**
 * One part of a screen that reads on its own: what it holds, and a way to ask again.
 *
 * A screen made of several reads shows what did arrive. Each part fails by itself, and
 * only while it has nothing to show: once read, a refresh that fails keeps what it held
 * instead of taking it away.
 */

import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'

import { useRetry } from './use-retry'

export interface Part<T> {
  readonly value: T | undefined
  readonly failed: boolean
  readonly retrying: boolean
  readonly retry: () => void
}

/** `read` must keep its identity between renders, as the sources of a screen do. */
export function usePart<T>(read: () => Promise<T>): Part<T> {
  const [value, setValue] = useState<T | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const { attempt, retrying, retry, settled } = useRetry()

  useFocusEffect(
    useCallback(() => {
      let active = true
      read()
        .then(
          (answer) => {
            if (!active) return
            setValue(answer)
            setFailed(false)
          },
          () => active && setFailed(true),
        )
        .finally(() => active && settled())
      return () => {
        active = false
      }
      // `attempt` is only here so that «Reintentar» asks again.
    }, [read, attempt, settled]),
  )

  return { value, failed: failed && value === undefined, retrying, retry }
}
