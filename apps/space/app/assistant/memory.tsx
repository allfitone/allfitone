/**
 * «Lo que Spot sabe de ti» (HU-SP-133): what she told it, what she muted and what it
 * wrote for her, in one place, each thing with its date and with the way to correct or
 * delete it.
 *
 * **It does not promise to be everything.** With her authorization the assistant also
 * reads her workouts, plans, nutrition and measurements, which have screens of their own,
 * so the lead names them as the consent does.
 *
 * **Each thing is corrected where it lives.** What she declared opens her fitness
 * profile and a discomfort its own screen, because the assistant reads them from there
 * and the next note already counts the correction. What only the assistant holds is
 * governed here: a mute is lifted, a note deleted, a decided proposal forgotten.
 *
 * **It asks for neither the consent nor a plan.** What she declared and what she muted
 * stay hers after she withdraws, so this screen opens without the authorization.
 *
 * **Forgetting does not undo.** A proposal she applied keeps the change it made to her
 * routine; only what it said goes. The sheet says which of the two she is about to do.
 */

import { Button } from '@allfitone/react-native/button'
import { ContentGroup, ContentRow } from '@allfitone/react-native/content-row'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Note } from '@allfitone/react-native/note'
import { Screen } from '@allfitone/react-native/screen'
import { Sheet } from '@allfitone/react-native/sheet'
import { Text } from '@allfitone/react-native/text'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState, type ReactNode } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  declaredRows,
  limitationRows,
  memoryNoteRows,
  memoryProposalRows,
  muteRows,
  type AssistantMemory,
} from '../../src/client/assistant-memory'
import type { SignalKind } from '../../src/client/assistant-said'
import { assistant } from '../../src/client/assistant-transport'
import { useReader } from '../../src/components/assistant-ui'
import { RetryAlert } from '../../src/components/retry-alert'
import { useRetry } from '../../src/components/use-retry'

/** What a sheet is about to take away. */
type Asking =
  | { readonly kind: 'note'; readonly id: string }
  | { readonly kind: 'proposal'; readonly id: string; readonly applied: boolean }

export default function AssistantMemoryScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const reader = useReader()
  const text = reader.text
  const words = text.assistant.memory
  const [memory, setMemory] = useState<AssistantMemory | undefined>(undefined)
  const [loadFailed, setLoadFailed] = useState(false)
  const [asking, setAsking] = useState<Asking | undefined>(undefined)
  const [removing, setRemoving] = useState(false)
  const [lifting, setLifting] = useState<SignalKind | undefined>(undefined)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const { attempt, retrying, retry, settled } = useRetry()

  useFocusEffect(
    useCallback(() => {
      let active = true
      assistant
        .memory()
        .then((held) => {
          if (!active) return
          setMemory(held)
          setLoadFailed(false)
        })
        .catch(() => {
          if (active) setLoadFailed(true)
        })
        .finally(settled)
      return () => {
        active = false
      }
      // `attempt` is only here so that what was deleted or lifted is read again.
    }, [attempt, settled]),
  )

  const lift = (kind: SignalKind) => {
    if (lifting !== undefined) return
    setLifting(kind)
    setFailure(undefined)
    assistant
      .unmute(kind)
      .then((mutes) => setMemory((held) => (held ? { ...held, mutes } : held)))
      .catch(() => setFailure(words.mutes.failed))
      .finally(() => setLifting(undefined))
  }

  const remove = () => {
    if (removing || asking === undefined) return
    const failed =
      asking.kind === 'note'
        ? text.assistant.note.removeFailed
        : text.assistant.proposal.forgetFailed
    setRemoving(true)
    setFailure(undefined)
    const sent =
      asking.kind === 'note' ? assistant.removeNote(asking.id) : assistant.forget(asking.id)
    sent
      .then(retry)
      .catch(() => setFailure(failed))
      .finally(() => {
        setRemoving(false)
        setAsking(undefined)
      })
  }

  const declared = memory ? declaredRows(memory.declared, text) : []
  const limitations = memory ? limitationRows(memory.limitations, text) : []
  const mutes = memory ? muteRows(memory.mutes, text) : []
  const notes = memory ? memoryNoteRows(memory.notes, reader) : []
  const proposals = memory ? memoryProposalRows(memory.proposals, reader) : []
  const sheet =
    asking?.kind === 'note'
      ? {
          title: text.assistant.note.sheet.title,
          lead: text.assistant.note.sheet.lead,
          confirm: text.assistant.note.sheet.confirm,
          keep: text.assistant.note.sheet.keep,
        }
      : {
          title: text.assistant.proposal.forgetSheet.title,
          lead: asking?.applied
            ? text.assistant.proposal.forgetSheet.applied
            : text.assistant.proposal.forgetSheet.other,
          confirm: text.assistant.proposal.forgetSheet.confirm,
          keep: text.assistant.proposal.forgetSheet.keep,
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
        {memory === undefined && !loadFailed ? <ActivityIndicator /> : null}

        {memory ? (
          <>
            <Note icon="locked">{words.lead}</Note>
            {failure ? <InlineAlert message={failure} /> : null}

            <Section label={words.declared.label} empty={words.declared.empty}>
              {declared.map((row) => (
                <ContentRow
                  key={row.code}
                  name={row.name}
                  {...(row.value === undefined ? {} : { caption: row.value })}
                  note={row.since}
                  noteTone="quiet"
                  trailing={{ kind: 'chevron' }}
                  accessibilityLabel={`${row.name}. ${row.value ?? ''} ${row.since}. ${words.declared.change}`}
                  onPress={() => router.push('/me/fitness')}
                />
              ))}
            </Section>

            <Section label={words.limitations.label} empty={words.limitations.empty}>
              {limitations.map((row) => (
                <ContentRow
                  key={row.id}
                  name={row.name}
                  caption={row.since}
                  trailing={{ kind: 'chevron' }}
                  accessibilityLabel={`${row.name}. ${row.since}. ${words.limitations.correct}`}
                  onPress={() =>
                    router.push({ pathname: '/me/health/[id]', params: { id: row.id } })
                  }
                />
              ))}
            </Section>

            <Section label={words.mutes.label} empty={words.mutes.empty}>
              {mutes.map((row) => (
                <ContentRow
                  key={row.kind}
                  name={row.name}
                  caption={row.since}
                  trailing={{
                    kind: 'button',
                    label: words.mutes.lift,
                    variant: 'secondary',
                    onPress: () => lift(row.kind),
                  }}
                />
              ))}
            </Section>

            <Section label={words.notes.label} empty={words.notes.empty}>
              {notes.map((row) => (
                <ContentRow
                  key={row.id}
                  name={row.title}
                  caption={row.caption}
                  trailing={{
                    kind: 'action',
                    icon: 'remove',
                    accessibilityLabel: text.assistant.note.remove,
                    onPress: () => setAsking({ kind: 'note', id: row.id }),
                  }}
                />
              ))}
            </Section>

            <Section label={words.proposals.label} empty={words.proposals.empty}>
              {proposals.map((row) => (
                <ContentRow
                  key={row.id}
                  name={row.name}
                  caption={row.caption}
                  trailing={
                    row.waiting
                      ? { kind: 'chevron' }
                      : {
                          kind: 'button',
                          label: text.assistant.proposal.forget,
                          onPress: () =>
                            setAsking({ kind: 'proposal', id: row.id, applied: row.applied }),
                        }
                  }
                  onPress={() =>
                    router.push({
                      pathname: '/assistant/proposals/[proposalId]',
                      params: { proposalId: row.id },
                    })
                  }
                />
              ))}
            </Section>
          </>
        ) : null}
      </ScrollView>

      <Sheet
        visible={asking !== undefined}
        onDismiss={() => setAsking(undefined)}
        title={sheet.title}
      >
        <View style={styles.sheet}>
          <Text role="body" size="sm" color="secondary">
            {sheet.lead}
          </Text>
          <Button label={sheet.confirm} variant="danger" loading={removing} onPress={remove} />
          <Button
            label={sheet.keep}
            variant="secondary"
            disabled={removing}
            onPress={() => setAsking(undefined)}
          />
        </View>
      </Sheet>
    </Screen>
  )
}

/** A named group of rows, or its sentence when it holds nothing: never a bare label. */
function Section({
  label,
  empty,
  children,
}: {
  readonly label: string
  readonly empty: string
  readonly children: readonly ReactNode[]
}) {
  return (
    <>
      <Text role="control" size="sm" color="muted" accessibilityRole="header">
        {label}
      </Text>
      {children.length === 0 ? (
        <Text role="body" size="sm" color="muted">
          {empty}
        </Text>
      ) : (
        <ContentGroup>{children}</ContentGroup>
      )}
    </>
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
  sheet: { gap: 14 },
})
