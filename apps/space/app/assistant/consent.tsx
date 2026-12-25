/**
 * The text a person reads before the assistant may use her data (HU-SP-124, OP-ITL-001).
 *
 * The words are the ones of the version in force, whole and in order: nothing here
 * shortens, reorders or rewrites them. Both buttons are the ones the text names. Saying
 * no costs nothing: the rest of the app works the same, which the text itself says.
 */

import { Button } from '@allfitone/react-native/button'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ApiError } from '../../src/client/api-error'
import { consentStanding, type ConsentStanding } from '../../src/client/assistant'
import { assistant } from '../../src/client/assistant-transport'
import { ConsentText } from '../../src/components/assistant-ui'
import { RetryAlert } from '../../src/components/retry-alert'
import { useRetry } from '../../src/components/use-retry'
import { useText } from '../../src/i18n/use-text'

export default function AssistantConsent() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const text = useText()
  const words = text.assistant
  const [standing, setStanding] = useState<ConsentStanding | undefined>(undefined)
  const [failure, setFailure] = useState<'unreadable' | 'failed' | 'replaced' | undefined>(
    undefined,
  )
  const [giving, setGiving] = useState(false)
  const { attempt, retrying, retry, settled } = useRetry()

  useFocusEffect(
    useCallback(() => {
      let active = true
      assistant
        .consent()
        .then((consent) => {
          if (!active) return
          setStanding(consentStanding(consent, words.consent.texts))
          setFailure((held) => (held === 'unreadable' ? undefined : held))
        })
        .catch(() => {
          if (active) setFailure('unreadable')
        })
        .finally(settled)
      return () => {
        active = false
      }
      // `attempt` is only here so that «Reintentar» asks again.
    }, [attempt, settled, words.consent.texts]),
  )

  const give = (version: string) => {
    if (giving) return
    setGiving(true)
    setFailure(undefined)
    assistant
      .give(version)
      .then(() => router.back())
      .catch((cause: unknown) => {
        // Another text came into force while she read this one: show that one instead.
        const replaced = cause instanceof ApiError && cause.failure === 'validation-failed'
        setFailure(replaced ? 'replaced' : 'failed')
        if (replaced) retry()
      })
      .finally(() => setGiving(false))
  }

  const invited = standing?.kind === 'invite' ? standing : undefined

  return (
    <Screen edges={['top']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={text.common.back}
          onPress={() => router.back()}
        />
        <Text role="control" size="xl" accessibilityRole="header">
          {words.consent.screen}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {failure === 'unreadable' ? (
          <RetryAlert message={words.unreadable} onRetry={retry} retrying={retrying} />
        ) : null}
        {standing === undefined && failure !== 'unreadable' ? <ActivityIndicator /> : null}
        {invited ? <ConsentText text={invited.text} /> : null}
        {/* Already given, or no text in force: there is nothing to agree to here. */}
        {standing?.kind === 'granted' ? <ConsentText text={standing.text} /> : null}
      </ScrollView>

      {invited ? (
        <View style={[styles.foot, { paddingBottom: insets.bottom + 16 }]}>
          {failure === 'failed' || failure === 'replaced' ? (
            <InlineAlert message={words.consent[failure]} />
          ) : null}
          <Button
            label={words.consent.accept}
            loading={giving}
            onPress={() => give(invited.version)}
            testID="assistant-consent-accept"
          />
          <Button
            label={words.consent.decline}
            variant="ghost"
            disabled={giving}
            onPress={() => router.back()}
          />
        </View>
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 18,
  },
  content: { paddingHorizontal: 24, paddingBottom: 24, gap: 14 },
  foot: { paddingHorizontal: 24, paddingTop: 12, gap: 10 },
})
