/**
 * What the assistant noted last, on a screen that is about something else.
 *
 * The assistant has no screen in the bar: it speaks where the person already is. Inicio
 * shows its newest note and Progreso the newest one about her training, each as one
 * line that opens the place where all of them are read and answered.
 *
 * **Silent when there is nothing**, like every other place the assistant speaks in: a
 * read that fails, a person without the consent and a week with no note all draw
 * nothing, and the screen never waits for it.
 *
 * `pick` must be a stable function — one declared at module level — because the read
 * depends on it and an inline one would ask again on every draw.
 */

import { AssistantMark } from '@allfitone/react-native/assistant-mark'
import { FoundationIcon } from '@allfitone/react-native/icons'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'

import { noteView, type AssistantNote } from '../client/assistant-said'
import { assistant } from '../client/assistant-transport'
import { useReader } from './assistant-ui'

export function AssistantNoteLine({
  pick,
  testID,
  style,
}: {
  /** Which of her notes this screen shows; they come newest first. */
  readonly pick: (notes: readonly AssistantNote[], now: number) => AssistantNote | undefined
  readonly testID: string
  readonly style?: StyleProp<ViewStyle>
}) {
  const router = useRouter()
  const theme = useTheme()
  const reader = useReader()
  const [note, setNote] = useState<AssistantNote | undefined>(undefined)

  useFocusEffect(
    useCallback(() => {
      let active = true
      assistant
        .notes()
        .then((notes) => active && setNote(pick(notes, Date.now())))
        .catch(() => undefined)
      return () => {
        active = false
      }
    }, [pick]),
  )

  if (note === undefined) return null
  const shown = noteView(note, reader)

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${shown.label}. ${shown.title}`}
      accessibilityHint={reader.text.training.today.openNote}
      onPress={() => router.push('/assistant')}
      testID={testID}
      style={[
        styles.note,
        {
          backgroundColor: theme.color.background.surface,
          borderColor: theme.color.accent.tonalBorder,
        },
        style,
      ]}
    >
      <AssistantMark size={24} state={shown.state} />
      <View style={styles.text}>
        <Text role="eyebrow" size="2xs" color="accent">
          {shown.label}
        </Text>
        <Text role="control" size="sm" numberOfLines={3}>
          {shown.title}
        </Text>
      </View>
      <FoundationIcon name="forward" size="sm" color={theme.color.icon.secondary} decorative />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingLeft: 16,
    paddingRight: 12,
    borderRadius: 20,
    borderWidth: 1,
  },
  text: { flex: 1, gap: 3 },
})
