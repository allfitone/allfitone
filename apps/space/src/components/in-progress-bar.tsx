/**
 * The session set aside: still open, and this bar is the way back to it.
 *
 * **Above the tab bar and outside the scroll**, as something is left at hand: the
 * session's screen goes down when it is minimised, and what brings it back comes up from
 * the same edge.
 *
 * **Only in Entrenamiento** (TECH-455): in Inicio the training line already says it is
 * open. Leaving it for good lives here too, behind a sheet that says what is lost.
 */

import { Button } from '@allfitone/react-native/button'
import { IconButton } from '@allfitone/react-native/icon-button'
import { FoundationIcon } from '@allfitone/react-native/icons'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Sheet } from '@allfitone/react-native/sheet'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import type { Today } from '../client/execution'
import { createSpaceExecutionFlow } from '../client/execution-transport'
import { closeSession } from '../client/session-close'
import { forgetSessionCopy } from '../client/session-copies'
import { openFor } from '../client/session-form'
import { useLocale, useText } from '../i18n/use-text'
import { useNow } from './use-now'

/** What the bar adds above the tab bar: content under it has to clear this much more. */
export const SESSION_BAR = 72

export function InProgressBar({
  session,
  bottom,
  onDiscarded,
}: {
  /** Null when nothing is open: the sheet stays mounted through its own way out. */
  readonly session: Today['open_session']
  readonly bottom: number
  /** The server closed it: the screen takes it away without waiting for a read. */
  readonly onDiscarded: (executionId: string) => void
}) {
  const router = useRouter()
  const words = useText().training.today
  const training = useMemo(() => createSpaceExecutionFlow(), [])
  const [deciding, setDeciding] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [failed, setFailed] = useState(false)

  /**
   * The same `abandon` as inside the session, and what was recorded stays. The server's yes
   * takes the bar away; the reads after it only bring the screen up to date (TECH-460).
   */
  const discard = (executionId: string) => {
    setLeaving(true)
    setFailed(false)
    closeSession(
      'abandoned',
      () => training.abandon(executionId),
      () => training.readExecution(executionId).then((current) => current.execution_status),
    )
      .then(() => {
        forgetSessionCopy(executionId)
        setDeciding(false)
        onDiscarded(executionId)
      })
      .catch(() => setFailed(true))
      .finally(() => setLeaving(false))
  }

  const keepTraining = () => {
    setDeciding(false)
    setFailed(false)
  }

  return (
    <>
      {session ? (
        <Bar
          // A free session has no title of its own; a planned one carries its routine's.
          title={session.title ?? words.free}
          startedAt={session.started_at}
          bottom={bottom}
          onResume={() => router.push(`/session/${session.executed_session_id}`)}
          onDiscard={() => setDeciding(true)}
        />
      ) : null}

      <Sheet visible={deciding} onDismiss={keepTraining} title={words.discardTitle}>
        <View style={styles.decisions}>
          <Text role="body" size="md" color="secondary">
            {words.discardBody}
          </Text>
          {/* Inside the sheet: on the screen behind it, nobody could read it. */}
          {failed ? <InlineAlert message={words.failure.discard} /> : null}
          <Button
            label={words.discard}
            variant="danger"
            loading={leaving}
            onPress={() => {
              if (session) discard(session.executed_session_id)
            }}
          />
          <Button label={words.keepTraining} variant="secondary" onPress={keepTraining} />
        </View>
      </Sheet>
    </>
  )
}

function Bar({
  title,
  startedAt,
  bottom,
  onResume,
  onDiscard,
}: {
  readonly title: string
  readonly startedAt: string
  readonly bottom: number
  readonly onResume: () => void
  readonly onDiscard: () => void
}) {
  const theme = useTheme()
  const words = useText().training.today
  const locale = useLocale()
  const now = useNow()

  // From the start and not a counter, like the session screen: both show the same time.
  const time = openFor(startedAt, now, locale)

  return (
    <View
      style={[
        styles.inProgress,
        {
          bottom,
          backgroundColor: theme.color.background.surface,
          borderColor: theme.color.border.accent,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={words.resume(title)}
        onPress={onResume}
        style={styles.inProgressResume}
      >
        <View style={[styles.live, { backgroundColor: theme.color.icon.accent }]} />
        <View style={styles.inProgressText}>
          <Text role="eyebrow" size="2xs" color="accent">
            {words.inProgress}
          </Text>
          <Text role="control" size="sm" numberOfLines={1}>
            {title}
          </Text>
        </View>
        <Text role="data" size="md" accessibilityLabel={time.spoken}>
          {time.shown}
        </Text>
        <FoundationIcon name="collapse" size="sm" color={theme.color.icon.primary} decorative />
      </Pressable>
      <IconButton icon="remove" size="sm" accessibilityLabel={words.discard} onPress={onDiscard} />
    </View>
  )
}

const styles = StyleSheet.create({
  inProgress: {
    position: 'absolute',
    left: 16,
    right: 16,
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1,
  },
  live: { width: 8, height: 8, borderRadius: 4 },
  inProgressText: { flex: 1, gap: 2 },
  inProgressResume: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  decisions: { gap: 12 },
})
