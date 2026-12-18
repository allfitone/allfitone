/**
 * «Reintentar» for a screen's read (TECH-402).
 *
 * Every screen that reads keeps the same two pieces: a counter its read depends on, so
 * pressing asks again, and whether that second ask is still out, so the button shows it
 * and takes no second press. The screen adds `attempt` to its read's dependencies and
 * calls `settled()` when the read answers, either way.
 */

import { useCallback, useState } from 'react'

export function useRetry() {
  const [attempt, setAttempt] = useState(0)
  const [retrying, setRetrying] = useState(false)
  const retry = useCallback(() => {
    setRetrying(true)
    setAttempt((current) => current + 1)
  }, [])
  const settled = useCallback(() => setRetrying(false), [])
  return { attempt, retrying, retry, settled }
}
