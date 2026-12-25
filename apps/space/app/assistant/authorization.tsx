/**
 * «Tu autorización» (HU-SP-125, OP-ITL-002): that she authorized the assistant, since
 * when and with which text, the words she agreed to, and taking it back.
 *
 * **Taking it back is as easy as giving it**: one button, and a sheet that says what
 * stops, what is deleted and what stays, in the words of the text itself. No reason is
 * asked and no plan is needed.
 */

import { Badge } from '@allfitone/react-native/badge'
import { Button } from '@allfitone/react-native/button'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Screen } from '@allfitone/react-native/screen'
import { Sheet } from '@allfitone/react-native/sheet'
import { Text } from '@allfitone/react-native/text'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  consentStanding,
  fullDay,
  versionDay,
  type ConsentStanding,
} from '../../src/client/assistant'
import { assistant } from '../../src/client/assistant-transport'
import { ConsentText } from '../../src/components/assistant-ui'
import { SectionLabel } from '../../src/components/pro-ui'
import { RetryAlert } from '../../src/components/retry-alert'
import { useRetry } from '../../src/components/use-retry'
import { useText } from '../../src/i18n/use-text'

export default function AssistantAuthorization() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const text = useText()
  const words = text.assistant
  const held = words.authorization
  const [standing, setStanding] = useState<ConsentStanding | undefined>(undefined)
  const [loadFailed, setLoadFailed] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const [failed, setFailed] = useState(false)
  const { attempt, retrying, retry, settled } = useRetry()

  useFocusEffect(
    useCallback(() => {
      let active = true
      assistant
        .consent()
        .then((consent) => {
          if (!active) return
          setStanding(consentStanding(consent, words.consent.texts))
          setLoadFailed(false)
        })
        .catch(() => {
          if (active) setLoadFailed(true)
        })
        .finally(settled)
      return () => {
        active = false
      }
      // `attempt` is only here so that «Reintentar» asks again.
    }, [attempt, settled, words.consent.texts]),
  )

  // Nothing is held: this screen has nothing to say, and the one before invites.
  const gone = standing !== undefined && standing.kind !== 'granted'
  useEffect(() => {
    if (gone && router.canGoBack()) router.back()
  }, [gone, router])

  const withdraw = () => {
    if (withdrawing) return
    setWithdrawing(true)
    setFailed(false)
    assistant
      .withdraw()
      .then(() => {
        setConfirming(false)
        router.back()
      })
      .catch(() => {
        setConfirming(false)
        setFailed(true)
      })
      .finally(() => setWithdrawing(false))
  }

  const granted = standing?.kind === 'granted' ? standing : undefined

  return (
    <Screen edges={['top']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={text.common.back}
          onPress={() => router.back()}
        />
        <Text role="control" size="xl" accessibilityRole="header">
          {held.title}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        {loadFailed ? (
          <RetryAlert message={words.unreadable} onRetry={retry} retrying={retrying} />
        ) : null}
        {standing === undefined && !loadFailed ? <ActivityIndicator /> : null}

        {granted ? (
          <>
            <View style={styles.standing}>
              <View style={styles.badge}>
                <Badge label={held.badge} tone="success" />
              </View>
              {granted.acceptedAt ? (
                <Text role="control" size="lg">
                  {held.since(fullDay(granted.acceptedAt, text))}
                </Text>
              ) : null}
              <Text role="body" size="sm" color="secondary">
                {held.version(versionDay(granted.version, text))} {held.scope}
              </Text>
            </View>

            <SectionLabel>{held.words}</SectionLabel>
            <ConsentText text={granted.text} />

            {failed ? <InlineAlert message={held.failed} /> : null}
            <Button
              label={held.withdraw}
              variant="outlineDanger"
              onPress={() => setConfirming(true)}
              testID="assistant-withdraw"
            />
          </>
        ) : null}
      </ScrollView>

      <Sheet visible={confirming} onDismiss={() => setConfirming(false)} title={held.sheet.title}>
        <View style={styles.sheet}>
          {held.sheet.lines.map((line) => (
            <Text key={line} role="body" size="sm" color="secondary">
              {line}
            </Text>
          ))}
          <Button
            label={held.sheet.confirm}
            variant="danger"
            loading={withdrawing}
            onPress={withdraw}
          />
          <Button
            label={held.sheet.keep}
            variant="secondary"
            disabled={withdrawing}
            onPress={() => setConfirming(false)}
          />
        </View>
      </Sheet>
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
  content: { paddingHorizontal: 24, gap: 14 },
  standing: { gap: 8 },
  badge: { alignSelf: 'flex-start' },
  sheet: { gap: 14 },
})
