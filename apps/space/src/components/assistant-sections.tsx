/**
 * Two sections of the assistant's own screen, each with its own read, so that one
 * failing does not take the week's summary with it.
 *
 * **«Para ti» is what waits and what was said.** The proposals over her own routine that
 * wait for her, and her latest notes. Whoever trains with a professional has no
 * proposal: the list arrives empty, and the section is her notes alone. With nothing to
 * show it is not drawn: silence is not a notice.
 *
 * **«Tú mandas» is where she governs it.** What it knows, how much it does, and what her
 * professional confirmed when there is any. What it knows stays reachable without the
 * consent, because what she declared and what she muted are hers after she withdraws.
 */

import { AssistantCard } from '@allfitone/react-native/assistant-card'
import { Button } from '@allfitone/react-native/button'
import { ContentGroup, ContentRow } from '@allfitone/react-native/content-row'
import { Text } from '@allfitone/react-native/text'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState, type ReactNode } from 'react'

import {
  proposalView,
  waitingProposals,
  type AssistantProposal,
} from '../client/assistant-proposals'
import {
  mutedKinds,
  withAnswer,
  type AssistantLevel,
  type AssistantNote,
  type SignalKind,
} from '../client/assistant-said'
import { assistant } from '../client/assistant-transport'
import { useText } from '../i18n/use-text'
import { ChangeRows, NoteCard, useReader } from './assistant-ui'
import { RetryAlert } from './retry-alert'
import { useRetry } from './use-retry'

/** As many notes as the screen draws before it becomes a list: the rest are in her memory. */
const NOTES_ON_HOME = 3

export function AssistantForYou() {
  const router = useRouter()
  const reader = useReader()
  const words = reader.text.assistant
  const [proposals, setProposals] = useState<readonly AssistantProposal[]>([])
  const [notes, setNotes] = useState<readonly AssistantNote[]>([])
  const [muted, setMuted] = useState<readonly SignalKind[]>([])
  const [failed, setFailed] = useState(false)
  const { attempt, retrying, retry, settled } = useRetry()

  useFocusEffect(
    useCallback(() => {
      let active = true
      Promise.all([assistant.proposals(), assistant.notes(NOTES_ON_HOME), assistant.mutes()])
        .then(([left, said, quiet]) => {
          if (!active) return
          setProposals(waitingProposals(left))
          setNotes(said)
          setMuted(mutedKinds(quiet))
          setFailed(false)
        })
        .catch(() => {
          if (active) setFailed(true)
        })
        .finally(settled)
      return () => {
        active = false
      }
      // `attempt` is only here so that «Reintentar» reads again.
    }, [attempt, settled]),
  )

  if (failed) {
    return <RetryAlert message={words.proposal.unreadable} onRetry={retry} retrying={retrying} />
  }
  if (proposals.length === 0 && notes.length === 0) return null

  return (
    <>
      <Text role="label" size="sm" color="muted">
        {words.forYou.label}
      </Text>
      {proposals.map((proposal) => {
        const shown = proposalView(proposal, reader)
        return (
          <AssistantCard
            key={proposal.id}
            label={words.proposal.card}
            state="proposing"
            title={shown.title}
            testID={`assistant-proposal-${proposal.id}`}
            actions={
              <Button
                label={words.proposal.see}
                size="sm"
                onPress={() =>
                  router.push({
                    pathname: '/assistant/proposals/[proposalId]',
                    params: { proposalId: proposal.id },
                  })
                }
              />
            }
          >
            <ChangeRows lines={shown.changes} />
          </AssistantCard>
        )
      })}
      {notes.map((note) => (
        <NoteCard
          key={note.id}
          note={note}
          muted={muted.includes(note.signal_kind)}
          onAnswer={(answer) => setNotes((held) => withAnswer(held, answer))}
          onMuted={(kind) => setMuted((held) => (held.includes(kind) ? held : [...held, kind]))}
        />
      ))}
    </>
  )
}

export function AssistantControls({
  granted,
  children,
}: {
  /** Without the consent only what it knows is offered: there is nothing to tune. */
  readonly granted: boolean
  /** The row of her authorization, which the screen that read the consent draws. */
  readonly children?: ReactNode
}) {
  const router = useRouter()
  const text = useText()
  const words = text.assistant
  const [level, setLevel] = useState<AssistantLevel | undefined>(undefined)
  const [changed, setChanged] = useState(false)

  useFocusEffect(
    useCallback(() => {
      let active = true
      // Both only caption or reveal a row: a read that fails leaves the rows as they are.
      assistant
        .changes()
        .then((list) => active && setChanged(list.length > 0))
        .catch(() => undefined)
      if (granted) {
        assistant
          .level()
          .then((mine) => active && setLevel(mine))
          .catch(() => undefined)
      }
      return () => {
        active = false
      }
    }, [granted]),
  )

  return (
    <>
      <Text role="label" size="sm" color="muted">
        {words.forYou.controls}
      </Text>
      <ContentGroup>
        {changed ? (
          <ContentRow
            icon="edit"
            iconTone="quiet"
            name={words.change.row.name}
            caption={words.change.row.caption}
            trailing={{ kind: 'chevron' }}
            onPress={() => router.push('/assistant/changes')}
            testID="assistant-changes-row"
          />
        ) : null}
        <ContentRow
          icon="person"
          iconTone="quiet"
          name={words.memory.row.name}
          caption={words.memory.row.caption}
          trailing={{ kind: 'chevron' }}
          onPress={() => router.push('/assistant/memory')}
          testID="assistant-memory-row"
        />
        {granted ? (
          <ContentRow
            icon="target"
            iconTone="quiet"
            name={words.level.screen}
            {...(level === undefined ? {} : { caption: words.level.options[level].name })}
            trailing={{ kind: 'chevron' }}
            onPress={() => router.push('/assistant/level')}
            testID="assistant-level-row"
          />
        ) : null}
        {children}
      </ContentGroup>
    </>
  )
}
