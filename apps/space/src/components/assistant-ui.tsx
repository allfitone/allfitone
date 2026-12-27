/**
 * What the assistant's screens share: the words of a consent version, a note with its
 * answers, and the three pieces every change is read with (what changes, what it rests
 * on, how it went).
 *
 * **A note answers itself.** Its card sends «me sirve», «no me sirve» and «no me avises
 * de esto» and tells the screen what came back, so the list above it and the memory
 * screen stay one read behind nothing. A kind already muted has no button to mute it.
 *
 * **The design system's card carries the voice.** `AssistantCard` draws the mark, the
 * label and the words; this file only fills it and lays out what goes under them.
 */

import { AssistantCard } from '@allfitone/react-native/assistant-card'
import { Badge, type BadgeTone } from '@allfitone/react-native/badge'
import { Button } from '@allfitone/react-native/button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { ChangeLine, OutcomeView, SessionLine } from '../client/assistant-proposals'
import {
  mutedLine,
  noteView,
  type AssistantNote,
  type NoteAnswer,
  type NoteReaction,
  type Reader,
  type SignalKind,
} from '../client/assistant-said'
import { assistant } from '../client/assistant-transport'
import type { ConsentWords } from '../i18n/es/assistant'
import { useLocale, useText } from '../i18n/use-text'
import { useUnits } from '../units/use-units'
import { DataCareLink } from './data-care-link'

/** Who reads: her words, her language's numbers and her unit of weight. */
export function useReader(): Reader {
  const text = useText()
  const locale = useLocale()
  const { mass } = useUnits()
  return useMemo(() => ({ text, locale, mass }), [text, locale, mass])
}

/** The whole text, in its order: a heading said once, then each part under its name. */
export function ConsentText({ text }: { readonly text: ConsentWords }) {
  return (
    <View style={styles.text} testID="assistant-consent-text">
      <Text role="control" size="lg" accessibilityRole="header">
        {text.title}
      </Text>
      <Text role="body" size="sm" color="secondary">
        {text.intro}
      </Text>
      {text.sections.map((section) => (
        <Text key={section.heading} role="body" size="sm" color="secondary">
          <Text role="control" size="sm">
            {section.heading}
          </Text>{' '}
          {section.body}
        </Text>
      ))}
      <DataCareLink />
    </View>
  )
}

/** What changes: each value the plan asked, struck, beside the one it asks now. */
export function ChangeRows({ lines }: { readonly lines: readonly ChangeLine[] }) {
  const theme = useTheme()
  const text = useText()
  if (lines.length === 0) return null
  return (
    <View style={[styles.box, { backgroundColor: theme.color.background.surfaceSubtle }]}>
      {lines.map((line) => (
        <View
          key={line.kind}
          style={styles.row}
          accessible
          accessibilityLabel={`${line.label}. ${text.assistant.figures.arrow(line.from, line.to)}`}
        >
          <Text role="body" size="sm" color="secondary" style={styles.grow}>
            {line.label}
          </Text>
          <Text role="body" size="sm" color="muted" style={styles.struck}>
            {line.from}
          </Text>
          <Text role="body" size="sm" color="muted">
            →
          </Text>
          <Text role="control" size="sm">
            {line.to}
          </Text>
        </View>
      ))}
    </View>
  )
}

/** The sessions a proposal rests on: the day, and the best set of that day. */
export function EvidenceRows({
  title,
  lines,
}: {
  readonly title: string | undefined
  readonly lines: readonly SessionLine[]
}) {
  if (title === undefined) return null
  return (
    <View style={styles.evidence}>
      <Text role="body" size="xs" color="muted">
        {title}
      </Text>
      {lines.map((line) => (
        <View key={line.id} style={styles.row}>
          <Text role="body" size="sm" color="secondary" style={styles.grow}>
            {line.day}
          </Text>
          <Text role="control" size="sm">
            {line.best}
          </Text>
        </View>
      ))}
    </View>
  )
}

const OUTCOME_TONE: Readonly<Record<OutcomeView['result'], BadgeTone>> = {
  improved: 'success',
  flat: 'neutral',
  declined: 'warning',
  unknown: 'neutral',
}

/** Three weeks later: the result as a word, never as a colour alone, and both best sets. */
export function OutcomeBox({ outcome }: { readonly outcome: OutcomeView | undefined }) {
  const theme = useTheme()
  const text = useText()
  if (outcome === undefined) return null
  return (
    <View style={[styles.box, { backgroundColor: theme.color.background.surfaceSubtle }]}>
      <View style={styles.row}>
        <Badge label={outcome.badge} tone={OUTCOME_TONE[outcome.result]} variant="tonal" />
        <Text role="body" size="xs" color="muted">
          {text.assistant.outcome.label}
        </Text>
      </View>
      <Text role="body" size="sm" color="secondary">
        {outcome.sentence}
      </Text>
    </View>
  )
}

/** A note with its three answers. What she answers is sent here and told to the screen. */
export function NoteCard({
  note,
  muted,
  onAnswer,
  onMuted,
}: {
  readonly note: AssistantNote
  /** Whether she already mutes its kind: then there is nothing left to mute. */
  readonly muted: boolean
  readonly onAnswer: (answer: NoteAnswer) => void
  readonly onMuted: (kind: SignalKind) => void
}) {
  const reader = useReader()
  const words = reader.text.assistant.note
  const shown = noteView(note, reader)
  const [sending, setSending] = useState<NoteReaction | 'mute' | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const [quiet, setQuiet] = useState(false)

  const answer = (reaction: NoteReaction) => {
    if (sending !== undefined || note.reaction === reaction) return
    setSending(reaction)
    setFailed(false)
    assistant
      .react(note.id, reaction)
      .then((said) => {
        onAnswer(said)
        // The third «no me sirve» in a row mutes the kind: say so, and where it is lifted.
        if (said.muted && !muted) {
          setQuiet(true)
          onMuted(note.signal_kind)
        }
      })
      .catch(() => setFailed(true))
      .finally(() => setSending(undefined))
  }

  const mute = () => {
    if (sending !== undefined) return
    setSending('mute')
    setFailed(false)
    assistant
      .mute(note.signal_kind)
      .then(() => {
        setQuiet(true)
        onMuted(note.signal_kind)
      })
      .catch(() => setFailed(true))
      .finally(() => setSending(undefined))
  }

  const under =
    quiet || failed ? (
      <View style={styles.evidence}>
        {quiet ? (
          <Text role="body" size="xs" color="muted">
            {mutedLine(note.signal_kind, reader.text)}
          </Text>
        ) : null}
        {failed ? <InlineAlert message={words.failed} /> : null}
      </View>
    ) : undefined

  return (
    <AssistantCard
      label={shown.label}
      state={shown.state}
      title={shown.title}
      testID={`assistant-note-${note.id}`}
      actions={
        <>
          <Button
            label={words.useful}
            variant="secondary"
            size="sm"
            {...(note.reaction === 'useful' ? { icon: 'check' as const } : {})}
            loading={sending === 'useful'}
            disabled={sending !== undefined && sending !== 'useful'}
            accessibilityState={{ selected: note.reaction === 'useful' }}
            onPress={() => answer('useful')}
          />
          <Button
            label={words.notUseful}
            variant="secondary"
            size="sm"
            {...(note.reaction === 'not_useful' ? { icon: 'check' as const } : {})}
            loading={sending === 'not_useful'}
            disabled={sending !== undefined && sending !== 'not_useful'}
            accessibilityState={{ selected: note.reaction === 'not_useful' }}
            onPress={() => answer('not_useful')}
          />
          {muted || quiet ? null : (
            <Button
              label={words.mute}
              variant="ghost"
              size="sm"
              loading={sending === 'mute'}
              disabled={sending !== undefined && sending !== 'mute'}
              onPress={mute}
            />
          )}
        </>
      }
    >
      {under}
    </AssistantCard>
  )
}

const styles = StyleSheet.create({
  text: { gap: 12 },
  box: { borderRadius: 14, padding: 12, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1 },
  struck: { textDecorationLine: 'line-through' },
  evidence: { gap: 6 },
})
