/**
 * How much have you trained — HU-SP-012, criterion 2.
 *
 * **Three cards, least to most.** They were stops on one vertical line for a while, and
 * people read the line as a timeline and the page as one that informs (TECH-458). Each
 * level is its own box with its own mark now, because this is a question.
 *
 * The words carry no rank. `HU-SP-012` asks for simple terms and the reason is behaviour
 * and not style: «avanzado» makes people underrate themselves, choose below their level and
 * end up with a plan that bores them. The order says the scale, and nothing names it.
 *
 * **The chosen card says what changes in the plan.** One that only lit up would leave people
 * guessing what they are choosing; naming the consequence is what lets them answer
 * honestly instead of modestly, which is the whole point of asking. It does not unfold:
 * it has its place from the start, so nothing changes height under the finger.
 *
 * El aviso de debajo es **fijo, no revelado**. Quien teme que lo etiqueten tiene que
 * leer que las cargas se mueven desde la primera semana **antes** de contestar;
 * enseñarlo después es enseñarlo cuando ya no le sirve para elegir.
 *
 * Re-tapping the chosen level leaves it chosen. "No level" is not an answer this
 * question offers — unlike the biological sex, where declining means something. But
 * nothing arrives selected either: a default would write a declaration nobody made.
 *
 * One global level, not one per discipline. The criterion read "in each one", and
 * that was amended: the discipline catalogue holds no production rows and is not
 * readable by the runtime role at all, so there is nothing to hang a per-discipline
 * level on. Were it to become readable, that is a new attribute rather than a wider
 * version of this one.
 *
 * The consequence copy is **not validated**. "Medium volume" and "progressions from
 * the first week" describe what the plan will do, and nothing consumes an experience
 * level today, so they state an intention. Recorded as pending confirmation in
 * `allfitone-docs`; the alternative was to let it look settled because it is written
 * in code.
 */

import { Button } from '@allfitone/react-native/button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useRouter } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import Animated, { Easing, FadeInDown, useReducedMotion } from 'react-native-reanimated'

import { OnboardingHeader } from '../../src/components/onboarding-header'
import {
  durationFor,
  easingFor,
  liftFor,
  shouldPlayEntrance,
  staggerDelays,
} from '../../src/client/motion'
import { ApiError } from '../../src/client'
import { useText } from '../../src/i18n/use-text'
import { createSpaceOnboardingFlow } from '../../src/client/onboarding-transport'
import { guardStep, nextRouteAfter } from '../../src/client/onboarding-steps'
import {
  canSubmitExperience,
  readLevel,
  TRAINING_EXPERIENCE,
  type TrainingExperience,
} from '../../src/client/experience-form'
import { ExperiencePicker } from '../../src/components/experience-picker'

/** Keeps the button off the very bottom edge, the same amount on every step. */
const FOOTER_LIFT = 16

type Failure = 'expired' | 'readFailed' | 'saveFailed'

export default function OnboardingExperience() {
  const router = useRouter()
  const flow = useMemo(() => createSpaceOnboardingFlow(), [])
  const text = useText()
  const words = text.onboarding

  const [level, setLevel] = useState<TrainingExperience | undefined>(undefined)
  const [submitting, setSubmitting] = useState(false)
  const [sessionExpired, setSessionExpired] = useState(false)
  const [failure, setFailure] = useState<Failure | undefined>(undefined)
  const [entering, setEntering] = useState(false)
  const reduceMotion = useReducedMotion()

  // Built outside the JSX: an inline chain rebuilds the builder on every render,
  // and a per-index delay cannot live at module scope.
  const entrances = useMemo(() => {
    const delays = staggerDelays(TRAINING_EXPERIENCE.length + 2, reduceMotion)
    return delays.map((delay) =>
      FadeInDown.duration(durationFor('fast', reduceMotion))
        .delay(delay)
        .easing(Easing.bezier(...easingFor('emphasized')).factory())
        .withInitialValues({ transform: [{ translateY: liftFor(reduceMotion) }] }),
    )
  }, [reduceMotion])

  useEffect(() => {
    let active = true

    flow
      .resume()
      .then((current) => {
        if (!active) return
        // Only backwards: a missing prerequisite cannot be skipped, but an answer
        // already given is editable, which is what the back arrow is for.
        const owed = guardStep('/onboarding/experience', current)
        if (owed) {
          router.replace(owed)
          return
        }
        const declared = readLevel(current.answers.training_experience.value)
        if (declared) setLevel(declared)

        setEntering(shouldPlayEntrance(Boolean(declared)))
      })
      .catch((cause: unknown) => {
        if (!active) return
        if (cause instanceof ApiError && cause.failure === 'unauthenticated') {
          setSessionExpired(true)
          setFailure('expired')
          return
        }
        setFailure('readFailed')
      })

    return () => {
      active = false
    }
  }, [flow, router])

  const pressable = !submitting && !sessionExpired
  const submittable = canSubmitExperience({ level, submitting, sessionExpired })

  const submit = async () => {
    if (level === undefined) return
    setSubmitting(true)
    setFailure(undefined)
    try {
      await flow.declareTrainingExperience(level)
      router.replace(nextRouteAfter('/onboarding/experience'))
    } catch (cause: unknown) {
      if (cause instanceof ApiError && cause.failure === 'unauthenticated') {
        setSessionExpired(true)
        setFailure('expired')
      } else {
        setFailure('saveFailed')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const failures: Record<Failure, string> = {
    expired: words.expired,
    readFailed: words.readFailed,
    saveFailed: words.saveFailed,
  }

  return (
    <Screen edges={['top', 'bottom']} dots>
      <OnboardingHeader step="/onboarding/experience" />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View {...(entering && entrances[0] ? { entering: entrances[0] } : {})}>
          <Text role="display" size="4xl" uppercase accessibilityRole="header">
            {words.experience.title}
          </Text>
          <Text role="body" size="md" color="secondary" style={styles.lede}>
            {text.fitness.experience.pickALevel}
          </Text>
        </Animated.View>

        <ExperiencePicker
          level={level}
          onChoose={setLevel}
          pressable={pressable}
          entering={entering ? entrances.slice(1) : undefined}
        />
      </ScrollView>

      {/* Outside the scroll so the button sits in the same place on every step of
          the onboarding, whatever the content above it does. */}
      <View style={styles.footer}>
        {failure ? <InlineAlert message={failures[failure]} style={styles.alert} /> : null}

        <Button
          label={words.continue}
          disabled={!submittable}
          loading={submitting}
          onPress={submit}
          style={styles.cta}
        />

        {sessionExpired ? (
          <Button
            label={words.signIn}
            variant="secondary"
            onPress={() => router.replace('/sign-in')}
            style={styles.signIn}
          />
        ) : null}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  // Fills the screen when the content is short, and scrolls when the system's text size
  // stretches it: without this the cards would not share what is left.
  scrollContent: { paddingBottom: 4, flexGrow: 1 },
  lede: { marginTop: 9, marginBottom: 18 },
  footer: { paddingTop: 4, paddingBottom: FOOTER_LIFT },
  alert: { marginTop: 12 },
  cta: { marginTop: 10 },
  signIn: { marginTop: 10 },
})
