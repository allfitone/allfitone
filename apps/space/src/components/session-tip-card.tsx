/**
 * What the assistant says between two sets, over the rest it is read in (HU-SP-136).
 *
 * **A change of load is answered; anything else is only read.** The two answers are the
 * load it suggests and the one she was on, so neither is «no». It stays until she answers,
 * reads it or does the next set.
 */

import { AssistantCard } from '@allfitone/react-native/assistant-card'
import { Button } from '@allfitone/react-native/button'
import { StyleSheet } from 'react-native'
import Animated, { FadeInDown, FadeOutDown, ReduceMotion } from 'react-native-reanimated'

import { tipWords, type Advice } from '../client/session-tips'
import { useLocale, useText } from '../i18n/use-text'

const ENTER = FadeInDown.duration(260).reduceMotion(ReduceMotion.System)
const EXIT = FadeOutDown.duration(180).reduceMotion(ReduceMotion.System)

export function SessionTipCard({
  advice,
  onAnswer,
  onRead,
}: {
  readonly advice: Advice
  readonly onAnswer: (answer: 'used' | 'kept') => void
  readonly onRead: () => void
}) {
  const text = useText()
  const words = tipWords(advice, text, useLocale())
  return (
    <Animated.View
      entering={ENTER}
      exiting={EXIT}
      accessibilityLiveRegion="polite"
      style={styles.card}
    >
      <AssistantCard
        label={text.assistant.title}
        title={words.title}
        testID="session-tip"
        actions={
          words.use && words.keep ? (
            <>
              <Button size="sm" label={words.use} onPress={() => onAnswer('used')} />
              <Button
                size="sm"
                variant="secondary"
                label={words.keep}
                onPress={() => onAnswer('kept')}
              />
            </>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              label={text.assistant.tips.read}
              onPress={onRead}
            />
          )
        }
      />
    </Animated.View>
  )
}

const styles = StyleSheet.create({ card: { marginBottom: 8 } })
