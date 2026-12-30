/**
 * One level to choose from, as a card with its own mark — `HU-SP-012` criterion 2.
 *
 * Outside the route because it is the only part of that screen that can be looked at
 * without a half-finished onboarding, and because the profile edits the level with it too.
 *
 * **It has to look like something to choose.** The three levels used to be stops on one
 * vertical line, each with a hollow 16 pt ring, and people read them as a timeline: a page
 * that informs, with nothing to answer (TECH-458). So every level is its own bordered box,
 * the way the sex question draws its answers, and its ring is big enough to be a control
 * before anything is chosen.
 *
 * **Nothing changes height.** What a level does to the plan keeps its place in every card and
 * is only lit in the chosen one: a drawer that opened would move the cards below under the
 * finger that just tapped. Until then the words sit in the middle of the card, and make
 * room by moving up, which is a transform and lays nothing out again.
 */

import { FoundationIcon } from '@allfitone/react-native/icons'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useEffect, useState } from 'react'
import { Pressable, StyleSheet } from 'react-native'
import Animated, {
  Easing,
  type FadeInDown,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'

import type { LevelChoice } from '../client/experience-form'
import { cssDuration, PRESS_DURATION } from '../client/motion'

/** How long a card takes to light. Time and not a spring: no finger throws it. */
const SHIFT = { duration: 220, easing: Easing.bezier(0.23, 1, 0.32, 1) }

const MARK = 28

const PRESS_TRANSITION = {
  transitionProperty: 'opacity',
  transitionDuration: cssDuration(PRESS_DURATION, false),
  transitionTimingFunction: 'ease-out',
} as const

/** What the card drops to under the finger: enough to be felt, without going out. */
const PRESS_DIM = 0.6

export function LevelCard({
  choice,
  pressable,
  onPress,
  entering,
}: {
  readonly choice: LevelChoice
  readonly pressable: boolean
  readonly onPress: () => void
  readonly entering?: FadeInDown
}) {
  const theme = useTheme()
  const [pressing, setPressing] = useState(false)
  const reduceMotion = useReducedMotion()
  const { entry, chosen } = choice
  const accent = theme.color.border.accent
  const idle = {
    card: theme.color.border.subtle,
    ground: theme.color.background.surfaceSubtle,
    mark: theme.color.border.strong,
  }
  const tonal = theme.color.accent.tonal

  const lit = useSharedValue(chosen ? 1 : 0)
  /** The height the consequence keeps, which grows with the system's text size. */
  const kept = useSharedValue(0)

  useEffect(() => {
    const to = chosen ? 1 : 0
    lit.set(reduceMotion ? to : withTiming(to, SHIFT))
  }, [chosen, reduceMotion, lit])

  const cardStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(lit.get(), [0, 1], [idle.card, accent]),
    backgroundColor: interpolateColor(lit.get(), [0, 1], [idle.ground, tonal]),
  }))
  const markStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(lit.get(), [0, 1], [idle.mark, accent]),
  }))
  const litStyle = useAnimatedStyle(() => ({ opacity: lit.get() }))
  const wordsStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: ((1 - lit.get()) * kept.get()) / 2 }],
  }))

  const consequence = `${entry.outcome.before}${entry.outcome.emphasis}${entry.outcome.after}`

  return (
    <Animated.View style={styles.slot} {...(entering ? { entering } : {})}>
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ selected: chosen, disabled: !pressable }}
        // What it does to the plan is part of the answer, so it is heard with it.
        accessibilityLabel={
          chosen
            ? `${entry.name}. ${entry.description} ${consequence}`
            : `${entry.name}. ${entry.description}`
        }
        disabled={!pressable}
        onPress={onPress}
        onPressIn={() => setPressing(true)}
        onPressOut={() => setPressing(false)}
        pressRetentionOffset={16}
        style={[styles.press, PRESS_TRANSITION, { opacity: pressing ? PRESS_DIM : 1 }]}
      >
        <Animated.View style={[styles.card, cardStyle]}>
          {/* Never colour alone (DT-010): the chosen one fills and carries a check. */}
          <Animated.View style={[styles.mark, markStyle]}>
            <Animated.View style={[styles.filled, { backgroundColor: accent }, litStyle]}>
              <FoundationIcon
                name="check"
                customSize={16}
                strokeScale="compact"
                color={theme.color.accent.onAccent}
                decorative
              />
            </Animated.View>
          </Animated.View>

          <Animated.View style={[styles.words, wordsStyle]}>
            <Text role="display" size="2xl" uppercase>
              {entry.name}
            </Text>
            <Text role="body" size="sm" color="secondary" style={styles.detail}>
              {entry.description}
            </Text>
            <Animated.View
              style={[styles.consequence, litStyle]}
              onLayout={(event) => kept.set(event.nativeEvent.layout.height)}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <Text role="body" size="sm" color="accent">
                {consequence}
              </Text>
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  // The three share what is left of a tall phone. From their own height and not from zero:
  // on a short one, what does not fit makes the screen scroll instead of overlapping.
  slot: { flexGrow: 1, flexBasis: 'auto' },
  press: { flexGrow: 1 },
  card: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderWidth: 2,
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  mark: { width: MARK, height: MARK, borderRadius: MARK / 2, borderWidth: 2 },
  // Over the ring's own border, so the chosen mark is one solid disc.
  filled: {
    position: 'absolute',
    top: -2,
    left: -2,
    width: MARK,
    height: MARK,
    borderRadius: MARK / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  words: { flex: 1 },
  detail: { marginTop: 6 },
  // Padding and not margin: it is part of the height the words make room for.
  consequence: { paddingTop: 4 },
})
