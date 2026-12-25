/**
 * The assistant's own screen (HU-SP-124, HU-SP-126, HU-SP-127, HU-SP-129 to HU-SP-133):
 * the invitation while she has not authorized it, and with the authorization, what
 * waits for her and what it told her, the summary of her week, the earlier ones, and
 * where she governs it.
 *
 * **Nothing new without the consent.** Without it the screen invites and offers no
 * summary; the ones she already asked for stay, because they are hers until she deletes
 * them. With no text in force there is nothing to agree to, so there is no screen.
 *
 * **Asking waits on a model.** While it writes, the card says so and the button is gone;
 * when nobody answers in time the list is read again instead of asking twice, and a try
 * after a failure is a new command (`assistant-transport.ts`).
 */

import { AssistantCard } from '@allfitone/react-native/assistant-card'
import { Badge } from '@allfitone/react-native/badge'
import { Button } from '@allfitone/react-native/button'
import { ContentGroup, ContentRow } from '@allfitone/react-native/content-row'
import { IconButton } from '@allfitone/react-native/icon-button'
import { Note } from '@allfitone/react-native/note'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  askFailure,
  askOutcome,
  askableWeeks,
  consentStanding,
  earlierSummaries,
  fullDay,
  shortDay,
  weekRange,
  weekStanding,
  weekView,
  type AskOutcome,
  type ConsentStanding,
  type WeekAction,
  type WeeklySummary,
} from '../../src/client/assistant'
import { assistant } from '../../src/client/assistant-transport'
import { localDate } from '../../src/client/gym-affiliation'
import { opens } from '../../src/client/plan'
import { deviceTimezone } from '../../src/client/timezone'
import { AssistantControls, AssistantForYou } from '../../src/components/assistant-sections'
import { RetryAlert } from '../../src/components/retry-alert'
import { usePlan } from '../../src/components/upgrade-sheet'
import { useRetry } from '../../src/components/use-retry'
import { useLocale, useText } from '../../src/i18n/use-text'

const FEATURE = 'weekly_summary'

export default function AssistantHome() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const text = useText()
  const locale = useLocale()
  const words = text.assistant
  const features = usePlan()
  const [standing, setStanding] = useState<ConsentStanding | undefined>(undefined)
  const [summaries, setSummaries] = useState<readonly WeeklySummary[]>([])
  const [loadFailed, setLoadFailed] = useState(false)
  /** The week being asked for, and what the last try for each week answered. */
  const [asking, setAsking] = useState<string | undefined>(undefined)
  const [outcomes, setOutcomes] = useState<Readonly<Record<string, AskOutcome>>>({})
  const { attempt, retrying, retry, settled } = useRetry()
  const busy = useRef(false)

  useFocusEffect(
    useCallback(() => {
      let active = true
      Promise.all([assistant.consent(), assistant.summaries()])
        .then(([consent, held]) => {
          if (!active) return
          setStanding(consentStanding(consent, words.consent.texts))
          setSummaries(held)
          // A week that is written now retires whatever its last try had said.
          setOutcomes((kept) =>
            Object.fromEntries(
              Object.entries(kept).filter(
                ([week]) => !held.some((one) => one.week_starts_on === week),
              ),
            ),
          )
          setLoadFailed(false)
        })
        .catch(() => {
          if (active) setLoadFailed(true)
        })
        .finally(settled)
      return () => {
        active = false
      }
      // `attempt` is only here so that «Reintentar» and «Ver si ya está» read again.
    }, [attempt, settled, words.consent.texts]),
  )

  // No text in force: there is nothing to show, and nothing to agree to.
  const hidden = standing?.kind === 'hidden'
  useEffect(() => {
    if (hidden && router.canGoBack()) router.back()
  }, [hidden, router])

  const ask = (week: string) => {
    if (busy.current) return
    busy.current = true
    setAsking(week)
    assistant
      .ask(week, deviceTimezone(), locale)
      .then(askOutcome, askFailure)
      .then((result) => {
        if (result.kind === 'written') {
          setSummaries((held) => [
            result.summary,
            ...held.filter((one) => one.week_starts_on !== week),
          ])
        }
        // The consent went while the screen was open: read it again and invite.
        if (result.kind === 'needs-consent') retry()
        const settled = result.kind === 'written' || result.kind === 'needs-consent'
        setOutcomes((kept) => ({
          ...Object.fromEntries(Object.entries(kept).filter(([other]) => other !== week)),
          ...(settled ? {} : { [week]: result }),
        }))
      })
      .finally(() => {
        busy.current = false
        setAsking(undefined)
      })
  }

  const read = (week: string) =>
    router.push({ pathname: '/assistant/summary/[weekStartsOn]', params: { weekStartsOn: week } })

  const act: Record<WeekAction, (week: string) => void> = {
    ask,
    'ask-again': ask,
    retry: ask,
    read,
    check: retry,
    upgrade: () => router.push('/pro/plans'),
  }
  const labels: Record<WeekAction, string> = {
    ask: words.week.ask.action,
    'ask-again': words.week.written.again,
    retry: words.week.failed.retry,
    read: words.week.written.read,
    check: words.week.stillWriting.check,
    upgrade: words.week.locked.action,
  }

  const [thisWeek, lastWeek] = askableWeeks(localDate())
  const locked = !opens(features, FEATURE)
  const viewOf = (week: string) =>
    weekView(
      {
        standing: weekStanding(week, summaries),
        asking: asking === week,
        outcome: outcomes[week],
        locked,
      },
      text,
    )
  const current = viewOf(thisWeek)
  const before = viewOf(lastWeek)
  const lastAction = before.actions[0]
  const earlier = earlierSummaries(summaries, standing?.kind === 'granted' ? thisWeek : '')

  return (
    <Screen edges={['top']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={text.common.back}
          onPress={() => router.back()}
        />
        <Text role="control" size="xl" accessibilityRole="header">
          {words.title}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        {loadFailed ? (
          <RetryAlert message={words.unreadable} onRetry={retry} retrying={retrying} />
        ) : null}
        {standing === undefined && !loadFailed ? <ActivityIndicator /> : null}

        {standing?.kind === 'invite' ? (
          <>
            <AssistantCard
              label={words.title}
              title={standing.text.title}
              actions={
                <Button
                  label={words.invite.read}
                  onPress={() => router.push('/assistant/consent')}
                />
              }
              testID="assistant-invite"
            >
              <Text role="body" size="sm" color="secondary">
                {standing.text.intro}
              </Text>
            </AssistantCard>
            {standing.reason === 'text-changed' ? <Note>{words.invite.textChanged}</Note> : null}
            {standing.reason === 'withdrawn' && standing.withdrawnAt ? (
              <Note>{words.invite.withdrawn(fullDay(standing.withdrawnAt, text))}</Note>
            ) : null}
            <Note>{words.invite.note}</Note>
          </>
        ) : null}

        {standing?.kind === 'granted' ? (
          <>
            <AssistantForYou />
            <Text role="label" size="sm" color="muted">
              {words.week.label}
            </Text>
            <AssistantCard
              label={words.week.card(weekRange(thisWeek, text))}
              state={current.mark}
              title={current.title}
              actions={
                current.actions.length === 0 ? undefined : (
                  <>
                    {current.actions.map((action, index) => (
                      <Button
                        key={action}
                        label={labels[action]}
                        size="sm"
                        variant={index === 0 ? 'primary' : 'secondary'}
                        onPress={() => act[action](thisWeek)}
                      />
                    ))}
                  </>
                )
              }
              testID="assistant-week"
            >
              {current.locked ? (
                <View style={styles.badge}>
                  <Badge label={words.week.locked.badge} tone="accent" />
                </View>
              ) : null}
              {current.body ? (
                <Text role="body" size="sm" color="secondary">
                  {current.body}
                </Text>
              ) : null}
            </AssistantCard>

            {weekStanding(lastWeek, summaries).kind === 'askable' && !before.locked ? (
              <LastWeek
                name={words.week.lastWeek.name(weekRange(lastWeek, text))}
                caption={
                  asking === lastWeek || outcomes[lastWeek]
                    ? [before.title, before.body].filter(Boolean).join(' ')
                    : words.week.lastWeek.caption
                }
                label={
                  lastAction === 'ask'
                    ? words.week.lastWeek.action
                    : lastAction && labels[lastAction]
                }
                onPress={() => lastAction && act[lastAction](lastWeek)}
              />
            ) : null}
          </>
        ) : null}

        {standing && standing.kind !== 'hidden' && earlier.length > 0 ? (
          <>
            <Text role="label" size="sm" color="muted">
              {words.earlier.label}
            </Text>
            <ContentGroup>
              {earlier.map((one) => (
                <ContentRow
                  key={one.week_starts_on}
                  name={weekRange(one.week_starts_on, text)}
                  caption={one.overview}
                  note={words.earlier.generated(shortDay(one.generated_at, text))}
                  noteTone="quiet"
                  trailing={{ kind: 'chevron' }}
                  onPress={() => read(one.week_starts_on)}
                />
              ))}
            </ContentGroup>
          </>
        ) : null}

        {standing && standing.kind !== 'hidden' ? (
          <AssistantControls granted={standing.kind === 'granted'}>
            {standing.kind === 'granted' ? (
              <ContentRow
                icon="locked"
                iconTone="quiet"
                name={words.authorization.title}
                caption={
                  standing.acceptedAt
                    ? words.authorization.row(fullDay(standing.acceptedAt, text))
                    : words.authorization.badge
                }
                trailing={{ kind: 'chevron' }}
                onPress={() => router.push('/assistant/authorization')}
              />
            ) : null}
          </AssistantControls>
        ) : null}
      </ScrollView>
    </Screen>
  )
}

/** The week before, when she never asked for it: a row, so the card stays this week's. */
function LastWeek({
  name,
  caption,
  label,
  onPress,
}: {
  readonly name: string
  readonly caption: string
  /** Absent while it is being written, or when there is nothing to do about it. */
  readonly label: string | undefined
  readonly onPress: () => void
}) {
  return (
    <ContentRow
      name={name}
      caption={caption}
      {...(label
        ? { trailing: { kind: 'button', label, variant: 'secondary', onPress } as const }
        : {})}
      testID="assistant-last-week"
    />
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
  badge: { alignSelf: 'flex-start', marginBottom: 8 },
})
