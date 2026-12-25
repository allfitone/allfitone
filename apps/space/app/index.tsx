/**
 * Opening screen.
 *
 * The fill lives in the design system as `BrandEntrance`, because clipping to
 * the mark needs the logo geometry and products are kept out of the brand
 * package. A first version clipped to a rectangle instead and the fill edge ran
 * visibly past the silhouette.
 *
 * Timings are deliberate: the fill lands at 1.1s and the sequence ends by 2s.
 * At 2.8s, TestFlight testers read it as a slow app on every launch. Anything
 * longer is charming once and irritating from the second launch.
 *
 * Where it goes next is not this screen's decision. An earlier version always
 * replaced with the welcome screen, which asked somebody who had just signed in
 * to create an account again — HU-SP-002 criterion 4. Reading the stored session
 * and checking it happens here; choosing the destination lives in `session-gate`,
 * where it can be tested without launching the app.
 *
 * The check is not optional. Deciding from storage alone landed a credential the
 * provider had already refused on the onboarding, and the person only found out
 * after filling a form and pressing a button that could never work. One
 * authenticated read settles it, and it fits inside the animation rather than
 * delaying it.
 *
 * When the API does not answer, there is nowhere honest to go, so the opening stays
 * and offers to check again (TECH-396).
 */

import { BrandEntrance } from '@allfitone/react-native/brand-entrance'
import { Button } from '@allfitone/react-native/button'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native'

import { ApiError } from '../src/client'
import { openAlone } from '../src/client/navigation'
import { createSpaceOnboardingFlow } from '../src/client/onboarding-transport'
import { startPersonSession } from '../src/client/person-start-transport'
import { introLeftMs, resolveEntryRoute, type EntryRoute } from '../src/client/session-gate'
import { clearSession, readSession } from '../src/client/session'
import { useText } from '../src/i18n/use-text'

const FILL_MS = 1100
const POWERED_DELAY_MS = 1350

export default function Opening() {
  const theme = useTheme()
  const router = useRouter()
  const text = useText()
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null)
  const [route, setRoute] = useState<EntryRoute | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [introOver, setIntroOver] = useState(false)
  const launchedAt = useRef(Date.now()).current

  useEffect(() => {
    let active = true

    const decide = async () => {
      const session = await readSession().catch(() => null)
      if (!session) return resolveEntryRoute({ session: null })

      // A stored token is not a session until the API accepts it. `resume` is
      // the cheapest authenticated read, and it renews before giving up.
      try {
        const onboarding = await createSpaceOnboardingFlow().resume()
        startPersonSession()
        return resolveEntryRoute({ session, onboarding })
      } catch (cause) {
        const rejected = cause instanceof ApiError && cause.failure === 'unauthenticated'
        // A refused credential is not a session. Keeping it would land the next
        // launch on the same dead end.
        if (rejected) await clearSession().catch(() => undefined)
        return resolveEntryRoute({ session, rejected, unreachable: !rejected })
      }
    }

    void decide().then((next) => {
      if (active) setRoute(next)
    })

    return () => {
      active = false
    }
  }, [attempt])

  const name = useRef(new Animated.Value(0)).current
  const powered = useRef(new Animated.Value(0)).current

  useEffect(() => {
    let active = true
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) setReduceMotion(enabled)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (reduceMotion === null) return
    if (reduceMotion) {
      name.setValue(1)
      powered.setValue(1)
    } else {
      Animated.parallel([
        Animated.timing(name, {
          toValue: 1,
          duration: 700,
          delay: FILL_MS - 150,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(powered, {
          toValue: 1,
          duration: 650,
          delay: POWERED_DELAY_MS,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start()
    }
  }, [reduceMotion, name, powered])

  useEffect(() => {
    if (reduceMotion === null) return
    const timer = setTimeout(
      () => setIntroOver(true),
      introLeftMs(Date.now() - launchedAt, reduceMotion),
    )
    return () => clearTimeout(timer)
  }, [reduceMotion, launchedAt])

  useEffect(() => {
    if (!introOver || route === null || route === 'unreachable') return
    openAlone(router, route)
  }, [introOver, route, router])

  const retrying = attempt > 0 && route === null
  const offline = introOver && (route === 'unreachable' || retrying)

  return (
    <View style={[styles.root, { backgroundColor: theme.color.background.canvas }]}>
      <View style={styles.core}>
        <BrandEntrance
          width={64}
          height={182}
          durationMs={FILL_MS}
          reduceMotion={reduceMotion === true}
          accessibilityLabel="Allfit Space"
        />

        <Animated.View
          style={{
            opacity: name,
            transform: [
              { translateY: name.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
            ],
          }}
        >
          <Text role="display" size="4xl" uppercase style={styles.wordmark}>
            Space
          </Text>
        </Animated.View>
      </View>

      {offline ? (
        <View style={styles.offline}>
          <Text role="body" size="sm" color="secondary" align="center">
            {text.access.unreachable}
          </Text>
          <Button
            label={text.common.retry}
            loading={retrying}
            onPress={() => {
              setRoute(null)
              setAttempt((count) => count + 1)
            }}
          />
        </View>
      ) : null}

      <Animated.View style={[styles.powered, { opacity: powered }]}>
        <Text role="body" size="xs" color="muted" align="center">
          Powered by Allfit One
        </Text>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  core: {
    alignItems: 'center',
    gap: 14,
    marginTop: -30,
  },
  wordmark: {
    // Wide tracking so the product name reads as a companion to the mark rather
    // than competing with it.
    letterSpacing: 9,
  },
  // Out of the flow, so the mark does not jump up when the message appears.
  offline: {
    position: 'absolute',
    left: 32,
    right: 32,
    bottom: 150,
    alignItems: 'center',
    gap: 16,
  },
  powered: {
    position: 'absolute',
    bottom: 50,
    left: 0,
    right: 0,
  },
})
