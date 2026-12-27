/**
 * Today, kept current.
 *
 * The tabs stay mounted, so a day worked out once is yesterday's by the morning: Inicio
 * went on saying «Hecha hoy» of yesterday's session and logged a meal to the day before.
 * The day is read again when the screen is looked at, when the app comes back to the
 * front, and once a minute while it stays there, which is what catches midnight.
 *
 * The answer keeps its identity while the day is the same, so a screen can depend on it
 * and read again only when the day really changes.
 */

import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { AppState } from 'react-native'

import { localDay, type LocalDay } from '../client/local-day'

const CHECK_MS = 60_000

export function useLocalDay(timezone: string): LocalDay {
  const [day, setDay] = useState(() => localDay(new Date(), timezone))

  useFocusEffect(
    useCallback(() => {
      const check = () => {
        const now = localDay(new Date(), timezone)
        setDay((held) => (held.iso === now.iso ? held : now))
      }
      check()
      const timer = setInterval(check, CHECK_MS)
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active') check()
      })
      return () => {
        clearInterval(timer)
        listener.remove()
      }
    }, [timezone]),
  )

  return day
}
