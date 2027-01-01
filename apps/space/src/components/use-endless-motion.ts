/**
 * A motion with no end, running only while its screen is the one being looked at.
 *
 * The tabs stay mounted and only turn transparent, and on Android each frame of an
 * animation commits the whole tree of screens again: one wave around the «+» of Comida,
 * unseen behind the other tabs, kept the app above a full core with nobody touching it.
 *
 * So the motion is cancelled when another tab is chosen or a screen covers this one, goes
 * back to rest (0), and begins again from there. With the app in the background it is the
 * library that stops. Reduced motion never starts it.
 *
 * It is the only place in Space that repeats without end; `endless-motion.test.ts` holds
 * that.
 */

import { useIsFocused } from 'expo-router'
import { useEffect } from 'react'
import {
  cancelAnimation,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  type SharedValue,
} from 'react-native-reanimated'

export function useEndlessMotion(
  /** One pass, from 0. Kept outside the component, or it starts over on every render. */
  pass: () => number,
  {
    running = true,
    andBack = false,
  }: {
    readonly running?: boolean
    /** Every second pass returns to 0 instead of jumping to it. */
    readonly andBack?: boolean
  } = {},
): SharedValue<number> {
  const focused = useIsFocused()
  const reduced = useReducedMotion()
  const moving = running && focused && !reduced
  const value = useSharedValue(0)

  useEffect(() => {
    if (!moving) return
    value.set(withRepeat(pass(), -1, andBack))
    return () => {
      cancelAnimation(value)
      value.set(0)
    }
  }, [moving, andBack, pass, value])

  return value
}
