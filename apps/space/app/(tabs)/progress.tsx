/**
 * Progreso — the fourth tab: how the training is going, the body and the history.
 *
 * Until now these lived three taps away, as rows of Perfil and a list under Inicio.
 * Here they are one screen in one order, and each block opens the screen that holds the
 * whole of it: the full analysis (`/progress/analysis`), the body (`/body`), the history
 * (`/history`).
 *
 * **The period is the summary of the analysis, not a second one.** Same picker, same
 * tiles, same volume card and same loads, drawn by the same components
 * (`progress-ui.tsx`), read over every programme. Choosing a programme and the muscles
 * stay in the full analysis.
 *
 * **Without Pro the screen is still hers.** The period analysis is Pro
 * (`period_analysis`), so in its place go this week — the figures Inicio shows, which
 * every plan has — and one card saying what Pro opens. The body and the history follow
 * as on any plan, each row behind a plan saying so.
 *
 * **Every block reads on its own.** The body or the history failing leaves that block
 * out and nothing else; only the period says it failed, because it is the one block the
 * screen leads with and the one she can ask for again.
 *
 * **Nothing on this screen is invented.** A block nobody answered is not drawn; the
 * veil's chart is a fixed sample, blurred so no figure of it can be read.
 */

import { IconButton } from '@allfitone/react-native/icon-button'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import { noteForProgress } from '../../src/client/assistant-said'
import type { BodyPhoto, BodyRecord } from '../../src/client/body'
import { readBodyPhotos, readBodyRecords } from '../../src/client/body-transport'
import type { Today } from '../../src/client/execution'
import { createSpaceExecutionFlow } from '../../src/client/execution-transport'
import type { HistoryItem, HistoryMonth } from '../../src/client/history'
import { homeWeek } from '../../src/client/home-day'
import { limitOf, openTo, saidOf, type Refusal } from '../../src/client/plan'
import {
  liftedUp,
  movementsAt,
  periodStart,
  previousStart,
  type PeriodComparison,
  type PeriodKind,
} from '../../src/client/progress'
import { comparePeriods } from '../../src/client/progress-transport'
import type { WeekPlan } from '../../src/client/programs'
import { createSpaceProgramFlow } from '../../src/client/programs-transport'
import { keepIfSame } from '../../src/client/same-answer'
import { deviceTimezone } from '../../src/client/timezone'
import { cardsFor as weekCards } from '../../src/client/week-plan'
import { AssistantNoteLine } from '../../src/components/assistant-note-line'
import { BodyRecordSheet, useBodyRecording } from '../../src/components/body-record-sheet'
import { WeekSummary } from '../../src/components/home-day'
import {
  BodySummary,
  HistorySummary,
  LinkRow,
  PeriodVeil,
} from '../../src/components/progress-tab-ui'
import {
  LoadsCard,
  PERIODS,
  PeriodPicker,
  PeriodTiles,
  SectionTitle,
  VolumeCard,
} from '../../src/components/progress-ui'
import { LoadingSpinner } from '../../src/components/loading-block'
import { RetryAlert } from '../../src/components/retry-alert'
import { DOCK_HEIGHT } from '../../src/components/tab-bar'
import { useLocalDay } from '../../src/components/use-local-day'
import { refusedFeature, usePlan, useUpgradeSheet } from '../../src/components/upgrade-sheet'
import { useRetry } from '../../src/components/use-retry'
import { useText } from '../../src/i18n/use-text'

/** Her latest sessions: two are shown, and a week of them lights the days she trained. */
const RECENT = 14
/** The loads that rose, at most: the rest are in the full analysis. */
const LOADS = 3

export default function ProgressTab() {
  const router = useRouter()
  const theme = useTheme()
  const text = useText()
  const words = text.progress.screen
  const tab = text.progress.tab
  const training = useMemo(() => createSpaceExecutionFlow(), [])
  const programs = useMemo(() => createSpaceProgramFlow(), [])
  const timezone = useMemo(() => deviceTimezone(), [])
  // Kept current: the tab stays mounted, and a day read once would be yesterday's by morning.
  const { iso: today, programDay: todayIs } = useLocalDay(timezone)

  const features = usePlan()
  const upgrade = useUpgradeSheet(features)
  const { offer } = upgrade
  const recording = useBodyRecording(features, offer)
  // The plan arrives after the first read; a refusal for this function means Gratis.
  // It stands only while the plan says the same: the tab stays mounted, and going Pro opens it.
  const said = saidOf(features, 'period_analysis')
  const saidNow = useRef(said)
  useEffect(() => {
    saidNow.current = said
  }, [said])
  const [refusal, setRefusal] = useState<Refusal | undefined>(undefined)
  const open = openTo(said, refusal)

  const [kind, setKind] = useState<PeriodKind>('week')
  /** How many periods back from the latest; 0 is this one. */
  const [offset, setOffset] = useState(0)
  const [comparison, setComparison] = useState<PeriodComparison | undefined>(undefined)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const { attempt, retrying, retry, settled } = useRetry()

  const [records, setRecords] = useState<readonly BodyRecord[] | undefined>(undefined)
  const [photos, setPhotos] = useState<readonly BodyPhoto[]>([])
  const [month, setMonth] = useState<HistoryMonth | undefined>(undefined)
  const [recent, setRecent] = useState<readonly HistoryItem[] | undefined>(undefined)
  /** The plan keeps older sessions out of sight. */
  const [kept, setKept] = useState(false)
  // Without the analysis, this week: what Inicio shows of it.
  const [day, setDay] = useState<Today | undefined>(undefined)
  const [plan, setPlan] = useState<WeekPlan | undefined>(undefined)

  // The period, over every programme. Read again whenever it is looked at.
  useFocusEffect(
    useCallback(() => {
      if (!open) return undefined
      let active = true
      setFailure(undefined)
      comparePeriods(kind, PERIODS, timezone, null)
        .then((read) => active && setComparison((held) => keepIfSame(held, read)))
        .catch((cause: unknown) => {
          if (!active) return
          if (refusedFeature(cause) === 'period_analysis') setRefusal({ under: saidNow.current })
          else setFailure(words.readFailed)
        })
        .finally(settled)
      return () => {
        active = false
      }
      // `attempt` is only here so that «Reintentar» asks again.
    }, [open, kind, timezone, words, attempt, settled]),
  )

  // The body and the history: each on its own, so one failing leaves the other drawn.
  useFocusEffect(
    useCallback(() => {
      let active = true
      const thisMonth = `${today.slice(0, 7)}-01`
      readBodyRecords()
        .then((read) => active && setRecords((held) => keepIfSame(held, read)))
        .catch(() => undefined)
      readBodyPhotos()
        .then((read) => active && setPhotos((held) => keepIfSame(held, read)))
        .catch(() => undefined)
      training
        .readHistoryMonth(thisMonth, timezone)
        .then((read) => {
          // The first days of a month have nothing yet: show the latest one that has.
          const latest = read.months_available[0]
          return read.sessions === 0 && latest && latest !== thisMonth
            ? training.readHistoryMonth(latest, timezone)
            : read
        })
        .then((read) => active && setMonth((held) => keepIfSame(held, read)))
        .catch(() => undefined)
      training
        .listHistory({ timezone, limit: RECENT })
        .then((page) => {
          if (!active) return
          setRecent((held) => keepIfSame(held, page.data))
          setKept(page.window.has_hidden)
        })
        .catch(() => undefined)
      return () => {
        active = false
      }
    }, [training, timezone, today]),
  )

  // This week, only for whoever does not have the analysis in its place.
  useFocusEffect(
    useCallback(() => {
      if (open) return undefined
      let active = true
      training
        .readToday(timezone)
        .then((read) => {
          if (!active) return undefined
          setDay((held) => keepIfSame(held, read))
          // The plan's days are only an outline on the week; without a programme there is none.
          return read.current_assignment === null ? undefined : programs.readWeekPlan(timezone)
        })
        .then((read) => active && setPlan((held) => keepIfSame(held, read)))
        .catch(() => undefined)
      return () => {
        active = false
      }
    }, [open, training, programs, timezone]),
  )

  const index = comparison ? comparison.periods.length - 1 - offset : -1
  const current = comparison?.periods[index]
  const previous = comparison?.periods[index - 1]
  const start = current?.starts_on ?? periodStart(today, kind)
  const before = previous?.starts_on ?? previousStart(start, kind)
  const oldest = !comparison || index <= 1
  const risen = comparison ? liftedUp(movementsAt(comparison.movements, index)).slice(0, LOADS) : []
  const weekly = useMemo(
    () => homeWeek(weekCards(plan, todayIs), recent, today),
    [plan, recent, today, todayIs],
  )

  const share = () => {
    if (!open || !current) {
      offer('period_analysis')
      return
    }
    router.push({ pathname: '/progress/share', params: { kind, offset: String(offset) } })
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Text role="control" size="2xl" accessibilityRole="header">
          {words.title}
        </Text>
        <IconButton icon="share" accessibilityLabel={words.share} onPress={share} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Silent when the assistant noted nothing about her training. */}
        <AssistantNoteLine pick={noteForProgress} testID="assistant-progress-note" />

        {open ? (
          <>
            <PeriodPicker
              kind={kind}
              start={start}
              before={before}
              oldest={oldest}
              newest={offset === 0}
              onKind={(next) => {
                setOffset(0)
                setKind(next)
              }}
              onOlder={() => setOffset(offset + 1)}
              onNewer={() => setOffset(offset - 1)}
            />
            {failure ? <RetryAlert message={failure} onRetry={retry} retrying={retrying} /> : null}
            {comparison && current ? (
              <>
                <PeriodTiles current={current} previous={previous} />
                <VolumeCard kind={kind} today={today} current={current} previous={previous} />
                {risen.length > 0 ? (
                  <View style={styles.section}>
                    <SectionTitle title={words.loadsUp} />
                    <LoadsCard movements={risen} />
                  </View>
                ) : null}
                <LinkRow
                  label={tab.fullAnalysis}
                  onPress={() => router.push('/progress/analysis')}
                />
              </>
            ) : failure ? null : (
              <LoadingSpinner
                accessibilityLabel={tab.loading}
                color={theme.color.icon.accent}
                style={styles.loading}
              />
            )}
          </>
        ) : (
          <>
            {day ? <WeekSummary week={day.week} days={weekly} /> : null}
            <PeriodVeil today={today} onUpgrade={() => router.push('/pro/plans')} />
          </>
        )}

        <BodySummary
          records={records}
          photos={photos}
          today={today}
          features={features}
          onOpen={() => router.push('/body')}
          onRecord={recording.choose}
          onRecordWeight={() => recording.record('/body/weight')}
          onLocked={offer}
        />

        <HistorySummary
          month={month}
          recent={recent}
          today={today}
          keptNote={
            kept
              ? text.plans.upgrade.training_history_months.body(
                  text.plans.upgrade.window(limitOf(features, 'training_history_months')),
                )
              : undefined
          }
          onAll={() => router.push('/history')}
          onSession={(executionId) =>
            router.push({ pathname: '/history/[executionId]', params: { executionId } })
          }
        />
      </ScrollView>

      <BodyRecordSheet
        visible={recording.choosing}
        records={records}
        photos={photos}
        features={features}
        onDismiss={recording.dismiss}
        onRecord={recording.record}
      />
      {upgrade.sheet}
    </Screen>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
    paddingBottom: 12,
  },
  content: { gap: 16, paddingTop: 4, paddingBottom: DOCK_HEIGHT + 40 },
  section: { gap: 12 },
  loading: { marginVertical: 32 },
})
