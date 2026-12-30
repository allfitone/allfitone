/**
 * What an exercise is, seen by holding its row and gone on letting go (TECH-459).
 *
 * The picker's rows are stills, because hundreds of animations at once would cost more
 * than they tell. Finding out how a movement goes meant opening its detail and coming back,
 * one by one. Held, the row answers there: the demonstration playing, everything the movement
 * works and what it needs. The detail keeps the steps and the variants, and its own button.
 *
 * **Drawn over the screen, not in a modal.** A modal is another window arriving under a
 * finger that is already down, and this lasts exactly as long as that finger. It takes no
 * touches, so letting go always reaches the gesture that opened it.
 *
 * **Holding never chooses.** The pan that waits for a still finger is the one that lifts a row
 * in the routine editor: once it wins, the press under it is cancelled. Before it does, a
 * finger that moves is scrolling, and the list keeps it.
 */

import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { Image } from 'expo-image'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { FadeIn, FadeOut, useReducedMotion, ZoomIn } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import type { Movement, MuscleTerm } from '../client/content'
import { litSlugsFor, PICTURE_SOURCE, type MovementTerms } from '../client/exercise-catalogue'
import { INERT_SLUGS, type BodySide } from '../client/focus-form'
import { BodyFigure } from './body-figure'

/** Longer than a tap, shorter than the system's half second, which feels like waiting. */
const HOLD_MS = 300

/** The source draws at 180 px: larger than this shows its pixels and nothing else. */
const PICTURE = 240

const FIGURE_SCALE = 0.55

const noPress = () => undefined

export function HoldToPeek({
  onHold,
  onRelease,
  children,
}: {
  readonly onHold: () => void
  readonly onRelease: () => void
  readonly children: ReactNode
}) {
  const hold = Gesture.Pan()
    .activateAfterLongPress(HOLD_MS)
    .onStart(() => scheduleOnRN(onHold))
    // Also when the system takes the finger away, so it never stays up on its own.
    .onEnd(() => scheduleOnRN(onRelease))

  return (
    <GestureDetector gesture={hold}>
      <View collapsable={false}>{children}</View>
    </GestureDetector>
  )
}

export function MovementPeek({
  movement,
  terms,
  muscles,
}: {
  readonly movement: Movement
  readonly terms: MovementTerms
  readonly muscles: readonly MuscleTerm[]
}) {
  const theme = useTheme()
  const reduceMotion = useReducedMotion()

  return (
    <Animated.View
      entering={FadeIn.duration(120)}
      exiting={FadeOut.duration(100)}
      pointerEvents="none"
      // The row and its detail button already say this to a screen reader.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.over}
    >
      <View style={[styles.scrim, { backgroundColor: theme.color.background.canvas }]} />
      <Animated.View
        entering={ZoomIn.duration(160).withInitialValues({ transform: [{ scale: 0.94 }] })}
        style={[
          styles.card,
          {
            backgroundColor: theme.color.background.surface,
            borderColor: theme.color.border.subtle,
          },
        ]}
      >
        {movement.demo_url === null ? (
          <View style={styles.figures}>
            {(['front', 'back'] as const).map((side: BodySide) => (
              <BodyFigure
                key={side}
                side={side}
                gender="male"
                scale={FIGURE_SCALE}
                lit={litSlugsFor(muscles, movement.muscles)}
                inert={INERT_SLUGS}
                onPressSlug={noPress}
              />
            ))}
          </View>
        ) : (
          <View style={styles.demo}>
            {/* The row's own picture, so it is already on the phone and plays at once. */}
            <Image
              source={movement.demo_url}
              style={styles.picture}
              contentFit="contain"
              autoplay={!reduceMotion}
              accessible={false}
            />
            <Text role="data" size="xs" color="muted">
              {PICTURE_SOURCE}
            </Text>
          </View>
        )}

        <View style={styles.words}>
          <Text role="display" size="2xl" uppercase>
            {movement.name}
          </Text>
          {terms.works === '' ? null : (
            <Text role="body" size="md" color="secondary">
              {terms.works}
            </Text>
          )}
          {terms.needs === '' ? null : (
            <Text role="body" size="sm" color="muted">
              {terms.needs}
            </Text>
          )}
        </View>
      </Animated.View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  over: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  scrim: { ...StyleSheet.absoluteFill, opacity: 0.8 },
  card: {
    width: '100%',
    maxWidth: 340,
    gap: 14,
    borderWidth: 1,
    borderRadius: 24,
    padding: 18,
  },
  demo: { alignItems: 'center', gap: 8 },
  picture: { width: PICTURE, height: PICTURE, borderRadius: 16 },
  figures: { flexDirection: 'row', justifyContent: 'center', gap: 2 },
  words: { gap: 6 },
})
