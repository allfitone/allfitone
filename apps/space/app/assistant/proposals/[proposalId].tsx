/**
 * One proposal over her own routine (HU-SP-130): what would change, why, the sessions it
 * rests on, and her three answers. Only for whoever trains without a professional; a
 * proposal written for one is never listed to her, so it reads here as gone.
 *
 * **Nothing changes until she applies it.** The card says so and when it expires.
 * «Ajustar» opens the same change with its values open; what she does not move enters as
 * proposed, and the server holds the exercise's own limits.
 *
 * **A refusal is read back, not guessed.** If she changed her routine since, or it
 * expired, the list is read again and the card says how it stands: nothing of hers was
 * overwritten.
 *
 * **Once decided, it can be forgotten.** «Olvidar esto» deletes what it said; a change it
 * already made to her routine stays (HU-SP-133).
 */

import { AssistantCard } from '@allfitone/react-native/assistant-card'
import { Button } from '@allfitone/react-native/button'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { NumberField } from '@allfitone/react-native/number-field'
import { Screen } from '@allfitone/react-native/screen'
import { Sheet } from '@allfitone/react-native/sheet'
import { Stepper } from '@allfitone/react-native/stepper'
import { Text } from '@allfitone/react-native/text'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  adjustProblem,
  adjustedChanges,
  decisionFailure,
  proposalView,
  startingValues,
  type AdjustValues,
  type AssistantProposal,
  type ConfirmedChange,
} from '../../../src/client/assistant-proposals'
import { movementName } from '../../../src/client/assistant-said'
import { assistant } from '../../../src/client/assistant-transport'
import {
  ChangeRows,
  EvidenceRows,
  OutcomeBox,
  useReader,
} from '../../../src/components/assistant-ui'
import { RetryAlert } from '../../../src/components/retry-alert'
import { useRetry } from '../../../src/components/use-retry'

type Sending = 'apply' | 'adjusted' | 'dismiss' | 'forget'

export default function AssistantProposalScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const reader = useReader()
  const text = reader.text
  const words = text.assistant.proposal
  const { proposalId } = useLocalSearchParams<{ proposalId: string }>()
  // `undefined` while it loads; `null` when her list does not hold it.
  const [proposal, setProposal] = useState<AssistantProposal | null | undefined>(undefined)
  const [loadFailed, setLoadFailed] = useState(false)
  const [sending, setSending] = useState<Sending | undefined>(undefined)
  const [said, setSaid] = useState<{ tone: 'success' | 'danger'; message: string } | undefined>()
  const [adjusting, setAdjusting] = useState(false)
  const [values, setValues] = useState<AdjustValues>({})
  const [forgetting, setForgetting] = useState(false)
  const { attempt, retrying, retry, settled } = useRetry()

  useFocusEffect(
    useCallback(() => {
      let active = true
      assistant
        .proposals()
        .then((list) => {
          if (!active) return
          setProposal(list.find((one) => one.id === proposalId) ?? null)
          setLoadFailed(false)
        })
        .catch(() => {
          if (active) setLoadFailed(true)
        })
        .finally(settled)
      return () => {
        active = false
      }
      // `attempt` is only here so that a refused decision reads how it stands now.
    }, [attempt, proposalId, settled]),
  )

  const decide = (kind: Sending, send: () => Promise<unknown>, done: string) => {
    if (sending !== undefined) return
    setSending(kind)
    setSaid(undefined)
    send()
      .then(() => {
        setAdjusting(false)
        setSaid({ tone: 'success', message: done })
        retry()
      })
      .catch((cause: unknown) => {
        const failure = decisionFailure(cause, text)
        setAdjusting(false)
        setSaid({ tone: 'danger', message: failure.message })
        if (failure.reread) retry()
      })
      .finally(() => setSending(undefined))
  }

  const apply = (changes: readonly ConfirmedChange[], kind: Sending) =>
    decide(kind, () => assistant.confirm(proposalId, changes), words.applied)
  const dismiss = () =>
    decide('dismiss', () => assistant.dismiss(proposalId, 'not_now'), words.dismissed)

  const forget = () => {
    if (sending !== undefined) return
    setSending('forget')
    assistant
      .forget(proposalId)
      .then(() => {
        setForgetting(false)
        router.back()
      })
      .catch(() => {
        setForgetting(false)
        setSaid({ tone: 'danger', message: words.forgetFailed })
      })
      .finally(() => setSending(undefined))
  }

  const shown = proposal ? proposalView(proposal, reader) : undefined
  const waiting = proposal?.status === 'pending'
  const adjusted = proposal ? adjustedChanges(proposal.changes, values) : null
  const movement = proposal ? movementName(proposal.movement, text) : null

  return (
    <Screen edges={['top']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={text.common.back}
          onPress={() => router.back()}
        />
        <Text role="control" size="xl" accessibilityRole="header">
          {text.assistant.title}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        {loadFailed ? (
          <RetryAlert message={words.unreadable} onRetry={retry} retrying={retrying} />
        ) : null}
        {proposal === undefined && !loadFailed ? <ActivityIndicator /> : null}
        {proposal === null ? (
          <Text role="body" size="sm" color="muted">
            {words.failures.gone}
          </Text>
        ) : null}

        {proposal && shown ? (
          <>
            <AssistantCard
              label={words.card}
              state={waiting ? 'proposing' : undefined}
              title={shown.title}
              testID="assistant-proposal"
              actions={
                waiting ? (
                  <>
                    <Button
                      label={words.apply}
                      size="sm"
                      loading={sending === 'apply'}
                      disabled={sending !== undefined && sending !== 'apply'}
                      onPress={() => apply([], 'apply')}
                      testID="assistant-proposal-apply"
                    />
                    <Button
                      label={words.adjust}
                      size="sm"
                      variant="secondary"
                      disabled={sending !== undefined}
                      onPress={() => {
                        setValues(startingValues(proposal.changes))
                        setAdjusting(true)
                      }}
                    />
                    <Button
                      label={words.notNow}
                      size="sm"
                      variant="ghost"
                      loading={sending === 'dismiss'}
                      disabled={sending !== undefined && sending !== 'dismiss'}
                      onPress={dismiss}
                    />
                  </>
                ) : undefined
              }
            >
              <View style={styles.under}>
                <ChangeRows lines={shown.changes} />
                <EvidenceRows title={shown.evidence} lines={shown.sessions} />
                <Text role="body" size="xs" color="muted">
                  {shown.waits ?? shown.status}
                </Text>
                <OutcomeBox outcome={shown.outcome} />
              </View>
            </AssistantCard>

            {said ? <InlineAlert tone={said.tone} message={said.message} /> : null}

            {waiting ? null : (
              <Button
                label={words.forget}
                icon="remove"
                variant="quietDanger"
                onPress={() => setForgetting(true)}
                testID="assistant-proposal-forget"
              />
            )}
          </>
        ) : null}
      </ScrollView>

      <Sheet
        visible={adjusting && proposal !== undefined && proposal !== null}
        onDismiss={() => setAdjusting(false)}
        title={words.adjustSheet.title(movement ?? text.assistant.movement.own)}
      >
        <View style={styles.sheet}>
          <Text role="body" size="sm" color="secondary">
            {words.adjustSheet.lead}
          </Text>
          {(proposal?.changes ?? []).map((change, index) => {
            const line = shown?.changes[index]
            const value = values[change.kind]
            const problem = adjustProblem(change.kind, value)
            const set = (next: number | undefined) =>
              setValues((held) => ({ ...held, [change.kind]: next }))
            return (
              <View key={change.kind} style={styles.field}>
                {change.kind === 'target_load' ? (
                  <View style={styles.typed}>
                    <Text role="control" size="sm" style={styles.grow}>
                      {change.unit === null
                        ? words.kinds[change.kind]
                        : words.adjustSheet.load(change.unit)}
                    </Text>
                    <NumberField
                      accessibilityLabel={words.kinds[change.kind]}
                      value={value}
                      onChange={set}
                      min={0}
                      {...(change.unit === null ? {} : { unit: change.unit })}
                    />
                  </View>
                ) : (
                  <>
                    <Text role="control" size="sm">
                      {words.kinds[change.kind]}
                    </Text>
                    <Stepper
                      accessibilityLabel={words.kinds[change.kind]}
                      value={value ?? change.to}
                      onChange={set}
                      min={1}
                      grow
                    />
                  </>
                )}
                {line ? (
                  <Text role="body" size="xs" color="muted">
                    {words.adjustSheet.hint(line.from, line.to)}
                  </Text>
                ) : null}
                {problem ? (
                  <Text role="body" size="xs" color="danger">
                    {words.adjustSheet.problems[problem]}
                  </Text>
                ) : null}
              </View>
            )
          })}
          <Button
            label={words.adjustSheet.apply}
            loading={sending === 'adjusted'}
            disabled={adjusted === null || (sending !== undefined && sending !== 'adjusted')}
            onPress={() => adjusted && apply(adjusted, 'adjusted')}
          />
          <Button
            label={words.adjustSheet.back}
            variant="secondary"
            disabled={sending !== undefined}
            onPress={() => setAdjusting(false)}
          />
        </View>
      </Sheet>

      <Sheet
        visible={forgetting}
        onDismiss={() => setForgetting(false)}
        title={words.forgetSheet.title}
      >
        <View style={styles.sheet}>
          <Text role="body" size="sm" color="secondary">
            {proposal?.status === 'confirmed' ? words.forgetSheet.applied : words.forgetSheet.other}
          </Text>
          <Button
            label={words.forgetSheet.confirm}
            variant="danger"
            loading={sending === 'forget'}
            onPress={forget}
          />
          <Button
            label={words.forgetSheet.keep}
            variant="secondary"
            disabled={sending === 'forget'}
            onPress={() => setForgetting(false)}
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
  under: { gap: 12 },
  sheet: { gap: 14 },
  field: { gap: 6 },
  typed: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1 },
})
