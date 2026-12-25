/**
 * What the assistant left, shown where it is about: the note of a session under that
 * session, and a change her professional confirmed above the plan it changed.
 *
 * **Both are silent when there is nothing.** They are a second place to read something
 * that already has its own screen, so a read that fails, a person without the consent
 * and a session nothing was said about all draw the same: nothing. The plan and the
 * session never wait for them.
 *
 * **A note names no session.** It is matched by time: the training note written in the
 * hours after this session ended, among her latest ones. A note about an older session
 * is read where all of them are, in what the assistant knows of her.
 */

import { AssistantCard } from '@allfitone/react-native/assistant-card'
import { Button } from '@allfitone/react-native/button'
import { Text } from '@allfitone/react-native/text'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import {
  professionalChangeView,
  recentChange,
  type ProfessionalChange,
} from '../client/assistant-proposals'
import {
  mutedKinds,
  noteAfterSession,
  withAnswer,
  type AssistantNote,
  type SignalKind,
} from '../client/assistant-said'
import { assistant } from '../client/assistant-transport'
import { ChangeRows, NoteCard, OutcomeBox, useReader } from './assistant-ui'

/** Under a finished session: what the assistant noted after it, with her three answers. */
export function SessionNote({ endedAt }: { readonly endedAt: string | null }) {
  const [note, setNote] = useState<AssistantNote | undefined>(undefined)
  const [muted, setMuted] = useState<readonly SignalKind[]>([])

  useFocusEffect(
    useCallback(() => {
      let active = true
      assistant
        .notes()
        .then(async (notes) => {
          const mine = noteAfterSession(notes, endedAt)
          // Her mutes are only asked for when there is a note to draw them on.
          const quiet = mine ? mutedKinds(await assistant.mutes()) : []
          if (!active) return
          setNote(mine)
          setMuted(quiet)
        })
        .catch(() => undefined)
      return () => {
        active = false
      }
    }, [endedAt]),
  )

  if (note === undefined) return null
  return (
    <NoteCard
      note={note}
      muted={muted.includes(note.signal_kind)}
      onAnswer={(answer) => setNote((held) => (held ? withAnswer([held], answer)[0] : held))}
      onMuted={(kind) => setMuted((held) => (held.includes(kind) ? held : [...held, kind]))}
    />
  )
}

/** Above her plans: the newest change her professional confirmed in one of them. */
export function RecentPlanChange({
  assignmentIds,
}: {
  /** The plans she holds: a change of a plan she no longer has is not announced here. */
  readonly assignmentIds: readonly string[]
}) {
  const router = useRouter()
  const reader = useReader()
  const words = reader.text.assistant.change
  const [changes, setChanges] = useState<readonly ProfessionalChange[]>([])

  useFocusEffect(
    useCallback(() => {
      let active = true
      assistant
        .changes()
        .then((list) => active && setChanges(list))
        .catch(() => undefined)
      return () => {
        active = false
      }
    }, []),
  )

  const change = recentChange(changes, assignmentIds, new Date())
  if (change === undefined) return null
  const shown = professionalChangeView(change, reader)
  if (shown.kind !== 'prescription') return null

  return (
    <AssistantCard
      label={words.card}
      title={shown.title}
      testID="assistant-recent-change"
      actions={
        <Button
          label={words.see}
          size="sm"
          variant="secondary"
          onPress={() => router.push('/assistant/changes')}
        />
      }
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
}

const styles = StyleSheet.create({
  under: { gap: 12 },
})
