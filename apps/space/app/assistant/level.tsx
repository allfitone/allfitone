/**
 * «Cuánto hace Spot» (HU-SP-132): one of three levels. With «Avisa», what would have
 * been a proposal reaches her as a note; with «Apagado» she is told nothing.
 *
 * **Turning it off takes nothing back.** Her authorization stays, nothing is deleted and
 * what waited for her still waits, which the option itself says so that nobody turns it
 * off to delete or withdraws to make it quiet.
 *
 * **The choice is drawn at once and kept only if it was saved.** One that could not be
 * saved goes back to the level in force, with why. Her professional never learns it.
 */

import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Note } from '@allfitone/react-native/note'
import { Screen } from '@allfitone/react-native/screen'
import { SelectableRow } from '@allfitone/react-native/selectable-row'
import { Text } from '@allfitone/react-native/text'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { LEVELS, type AssistantLevel } from '../../src/client/assistant-said'
import { assistant } from '../../src/client/assistant-transport'
import { RetryAlert } from '../../src/components/retry-alert'
import { useRetry } from '../../src/components/use-retry'
import { useText } from '../../src/i18n/use-text'

export default function AssistantLevelScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const text = useText()
  const words = text.assistant.level
  const [level, setLevel] = useState<AssistantLevel | undefined>(undefined)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState<AssistantLevel | undefined>(undefined)
  const [saveFailed, setSaveFailed] = useState(false)
  const { attempt, retrying, retry, settled } = useRetry()

  useFocusEffect(
    useCallback(() => {
      let active = true
      assistant
        .level()
        .then((mine) => {
          if (!active) return
          setLevel(mine)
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

  const choose = (next: AssistantLevel) => {
    if (saving !== undefined || next === level) return
    setSaving(next)
    setSaveFailed(false)
    assistant
      .setLevel(next)
      .then(setLevel)
      .catch(() => setSaveFailed(true))
      .finally(() => setSaving(undefined))
  }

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
        {level === undefined && !loadFailed ? <ActivityIndicator /> : null}

        {level === undefined
          ? null
          : LEVELS.map((option) => (
              <SelectableRow
                key={option}
                name={words.options[option].name}
                caption={words.options[option].caption}
                selected={(saving ?? level) === option}
                disabled={saving !== undefined}
                onPress={() => choose(option)}
                testID={`assistant-level-${option}`}
              />
            ))}
        {saveFailed ? <InlineAlert message={words.failed} /> : null}
        {level === undefined ? null : <Note icon="locked">{words.note}</Note>}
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
  content: { paddingHorizontal: 24, gap: 12 },
})
