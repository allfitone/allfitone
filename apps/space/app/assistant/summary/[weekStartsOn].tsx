/**
 * One weekly summary, read whole, and deleting it (HU-SP-126, HU-SP-127, OP-ITL-006).
 *
 * It shows only what was written: a part she logged nothing for does not exist, and is
 * not drawn empty. Under it, that it was generated, when, and from which of her data.
 * Deleting takes the summary and nothing else, and the sheet says so before it happens.
 *
 * It needs neither Pro nor the consent: a summary she asked for is hers to read and to
 * delete whatever her plan became.
 */

import { AssistantLine } from '@allfitone/react-native/assistant-line'
import { Button } from '@allfitone/react-native/button'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Screen } from '@allfitone/react-native/screen'
import { Sheet } from '@allfitone/react-native/sheet'
import { Text } from '@allfitone/react-native/text'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  summarySections,
  weekRange,
  writtenLine,
  type WeeklySummary,
} from '../../../src/client/assistant'
import { assistant } from '../../../src/client/assistant-transport'
import { RetryAlert } from '../../../src/components/retry-alert'
import { useRetry } from '../../../src/components/use-retry'
import { useText } from '../../../src/i18n/use-text'

const WEEK = /^\d{4}-\d{2}-\d{2}$/

export default function AssistantSummary() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const text = useText()
  const words = text.assistant.summary
  const { weekStartsOn } = useLocalSearchParams<{ weekStartsOn: string }>()
  const week = WEEK.test(weekStartsOn) ? weekStartsOn : undefined
  // `undefined` while it loads; `null` when the list has no summary for this week.
  const [summary, setSummary] = useState<WeeklySummary | null | undefined>(undefined)
  const [loadFailed, setLoadFailed] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [removeFailed, setRemoveFailed] = useState(false)
  const { attempt, retrying, retry, settled } = useRetry()

  useFocusEffect(
    useCallback(() => {
      let active = true
      assistant
        .summaries()
        .then((held) => {
          if (!active) return
          setSummary(held.find((one) => one.week_starts_on === week) ?? null)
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
    }, [attempt, settled, week]),
  )

  const remove = () => {
    if (removing || !week) return
    setRemoving(true)
    setRemoveFailed(false)
    assistant
      .remove(week)
      .then(() => {
        setConfirming(false)
        router.back()
      })
      .catch(() => {
        setConfirming(false)
        setRemoveFailed(true)
      })
      .finally(() => setRemoving(false))
  }

  const range = week ? weekRange(week, text) : ''

  return (
    <Screen edges={['top']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={text.common.back}
          onPress={() => router.back()}
        />
        <Text role="control" size="xl" accessibilityRole="header">
          {range}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        {loadFailed ? (
          <RetryAlert message={text.assistant.unreadable} onRetry={retry} retrying={retrying} />
        ) : null}
        {summary === undefined && !loadFailed ? <ActivityIndicator /> : null}
        {summary === null ? (
          <Text role="body" size="sm" color="muted">
            {words.gone}
          </Text>
        ) : null}

        {summary ? (
          <>
            <AssistantLine>{words.label}</AssistantLine>
            <Text role="control" size="lg" testID="assistant-summary-overview">
              {summary.overview}
            </Text>
            {summarySections(summary, text).map((section) => (
              <View key={section.key} style={styles.section}>
                <Text role="label" size="sm" color="accent" uppercase>
                  {section.title}
                </Text>
                <Text role="body" size="sm" color="secondary">
                  {section.body}
                </Text>
              </View>
            ))}
            <Text role="body" size="xs" color="muted">
              {writtenLine(summary, text)}
            </Text>

            {removeFailed ? <InlineAlert message={words.removeFailed} /> : null}
            <Button
              label={words.remove}
              icon="remove"
              variant="quietDanger"
              onPress={() => setConfirming(true)}
              testID="assistant-summary-remove"
            />
          </>
        ) : null}
      </ScrollView>

      <Sheet
        visible={confirming}
        onDismiss={() => setConfirming(false)}
        title={words.sheet.title(range)}
      >
        <View style={styles.sheet}>
          <Text role="body" size="sm" color="secondary">
            {words.sheet.lead}
          </Text>
          <Button
            label={words.sheet.confirm}
            variant="danger"
            loading={removing}
            onPress={remove}
          />
          <Button
            label={words.sheet.keep}
            variant="secondary"
            disabled={removing}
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
  section: { gap: 4 },
  sheet: { gap: 14 },
})
