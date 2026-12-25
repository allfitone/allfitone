/**
 * «Cambios en tu plan» (HU-SP-131): what the assistant proposed to her professional and
 * he confirmed, each with its short explanation and, three weeks later, how it went; and
 * the observations he confirmed, which are his words to her.
 *
 * **Only what he confirmed.** What still waits for him, what he dismissed and what
 * expired never reaches this list, and a change he made by hand reads as it always did,
 * with no explanation of the assistant.
 *
 * **Adjusted values have no explanation.** The explanation was written for the values
 * that were proposed, so when he changed them the card says that he did, beside what
 * entered her plan.
 */

import { AssistantCard } from '@allfitone/react-native/assistant-card'
import { Empty } from '@allfitone/react-native/empty'
import { IconButton } from '@allfitone/react-native/icon-button'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  professionalChangeView,
  type ProfessionalChange,
} from '../../src/client/assistant-proposals'
import { assistant } from '../../src/client/assistant-transport'
import { ChangeRows, OutcomeBox, useReader } from '../../src/components/assistant-ui'
import { RetryAlert } from '../../src/components/retry-alert'
import { useRetry } from '../../src/components/use-retry'

export default function AssistantChanges() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const theme = useTheme()
  const reader = useReader()
  const text = reader.text
  const words = text.assistant.change
  const [changes, setChanges] = useState<readonly ProfessionalChange[] | undefined>(undefined)
  const [loadFailed, setLoadFailed] = useState(false)
  const { attempt, retrying, retry, settled } = useRetry()

  useFocusEffect(
    useCallback(() => {
      let active = true
      assistant
        .changes()
        .then((list) => {
          if (!active) return
          setChanges(list)
          setLoadFailed(false)
        })
        .catch(() => {
          if (active) setLoadFailed(true)
        })
        .finally(settled)
      return () => {
        active = false
      }
      // `attempt` is only here so that «Reintentar» reads again.
    }, [attempt, settled]),
  )

  return (
    <Screen edges={['top']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={text.common.back}
          onPress={() => router.back()}
        />
        <Text role="control" size="xl" accessibilityRole="header">
          {words.screen}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        {loadFailed ? (
          <RetryAlert message={words.unreadable} onRetry={retry} retrying={retrying} />
        ) : null}
        {changes === undefined && !loadFailed ? <ActivityIndicator /> : null}
        {changes?.length === 0 ? (
          <Empty icon="edit" title={words.empty.title} body={words.empty.body} />
        ) : null}

        {(changes ?? []).map((change) => {
          const shown = professionalChangeView(change, reader)
          if (shown.kind === 'observation') {
            return (
              <View
                key={shown.id}
                style={[
                  styles.observation,
                  {
                    backgroundColor: theme.color.background.surface,
                    borderColor: theme.color.border.subtle,
                  },
                ]}
                testID={`assistant-observation-${shown.id}`}
              >
                <Text role="label" size="sm" color="secondary" uppercase>
                  {shown.label}
                </Text>
                <Text role="body" size="md">
                  {shown.content}
                </Text>
                <Text role="body" size="xs" color="muted">
                  {shown.day}
                </Text>
              </View>
            )
          }
          return (
            <AssistantCard
              key={shown.id}
              label={words.card}
              title={shown.title}
              testID={`assistant-change-${shown.id}`}
            >
              <View style={styles.under}>
                <ChangeRows lines={shown.changes} />
                <Text role="body" size="xs" color="muted">
                  {shown.confirmed}
                </Text>
                <OutcomeBox outcome={shown.outcome} />
              </View>
            </AssistantCard>
          )
        })}
      </ScrollView>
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
  under: { gap: 12 },
  observation: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 8 },
})
