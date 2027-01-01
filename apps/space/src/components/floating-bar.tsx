/**
 * The row behind a button that floats over a photograph, from the clock down.
 *
 * Clear while the photograph is there, and the colour of the screen by the time the first
 * text reaches it: the text passed under the button, and behind the time and the battery
 * (TECH-376, TECH-464). It is drawn after the scroll and before the button.
 */

import { useTheme } from '@allfitone/react-native/theme'
import { useState, type ReactElement } from 'react'
import { StyleSheet, type LayoutChangeEvent } from 'react-native'
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { barFade } from '../client/floating-bar'

/** Between the clock and the button, and between the button and the foot of the row. */
const GAP = 8

export function useFloatingBar(): {
  /** For the `Animated.ScrollView` the button floats over. */
  readonly onScroll: ReturnType<typeof useAnimatedScrollHandler>
  /** For the first text, which sits in a block at the very top of the scroll. */
  readonly onFirstText: (event: LayoutChangeEvent) => void
  readonly bar: ReactElement
} {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const height = insets.top + GAP + theme.touchTarget + GAP
  const [textTop, setTextTop] = useState<number | undefined>(undefined)
  const scrolled = useSharedValue(0)
  const onScroll = useAnimatedScrollHandler((event) => {
    scrolled.set(event.contentOffset.y)
  })
  const [from, solid] = barFade(textTop ?? 0, height)
  const shown = textTop !== undefined
  const fading = useAnimatedStyle(() => ({
    opacity: shown ? interpolate(scrolled.get(), [from, solid], [0, 1], Extrapolation.CLAMP) : 0,
  }))

  return {
    onScroll,
    onFirstText: (event) => setTextTop(event.nativeEvent.layout.y),
    bar: (
      <Animated.View
        pointerEvents="none"
        style={[styles.bar, { height, backgroundColor: theme.color.background.canvas }, fading]}
      />
    ),
  }
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', top: 0, left: 0, right: 0 },
})
