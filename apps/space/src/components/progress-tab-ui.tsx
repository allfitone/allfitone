/**
 * What the Progreso tab draws around the period: the offer without Pro, the body in
 * three rows, and the month of the history.
 *
 * The tab is a summary, and each of these opens the screen that holds the whole thing:
 * the plans, the body, the history. They are apart from `app/(tabs)/progress.tsx` so
 * the screen reads as its order — the period, the body, the history.
 *
 * **Without Pro the offer is a card, not a wall.** The full analysis blurs a whole
 * sample screen behind its offer; here the body and the history sit right below and are
 * hers on any plan, so the offer takes the room of one card and shows only a ghost of
 * the chart it opens.
 *
 * **A row behind a plan says so twice**: «Pro» beside its name and a lock at its end.
 * It still answers a tap, with what the plan opens, so nobody meets a row that does
 * nothing.
 */

import { Button } from '@allfitone/react-native/button'
import { ContentGroup, ContentRow } from '@allfitone/react-native/content-row'
import { FoundationIcon } from '@allfitone/react-native/icons'
import { Note } from '@allfitone/react-native/note'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { withAlpha } from '@allfitone/react-native/tokens'
import { BlurView } from 'expo-blur'
import { useState } from 'react'
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'

import { shortDay, type BodyPhoto, type BodyRecord } from '../client/body'
import type { HistoryItem, HistoryMonth } from '../client/history'
import { opens } from '../client/plan'
import type { ProFeature } from '../client/pro'
import { cumulativeVolume } from '../client/progress'
import { trendLine, weightSummary } from '../client/progress-tab'
import { useLocale, useText } from '../i18n/use-text'
import { useUnits } from '../units/use-units'
import { MonthCard } from './history-month-card'
import { HistoryPanel, HistoryRow } from './history-row'
import { FIGURE_TRACKING } from './nutrition-ui'
import { CumulativeChart, SectionTitle, samplePeriods } from './progress-ui'

const GHOST_HEIGHT = 96
const TREND_WIDTH = 132
const TREND_HEIGHT = 54
/** The latest sessions shown under the month; the rest is in the history. */
const LATEST = 2

/** What the period analysis is, for whoever does not have it, over a ghost of its chart. */
export function PeriodVeil({
  today,
  onUpgrade,
}: {
  readonly today: string
  readonly onUpgrade: () => void
}) {
  const theme = useTheme()
  const words = useText().progress.screen.veil
  const [width, setWidth] = useState(0)
  const sample = samplePeriods('week', today, words.sampleMuscles)
  const days = [...sample.before.days, ...sample.now.days]

  return (
    <View
      style={[
        styles.card,
        styles.veil,
        { backgroundColor: theme.color.background.surface, borderColor: theme.color.border.subtle },
      ]}
    >
      {/* A fixed sample, never her week: veiled so that no figure of it can be read. */}
      <View
        style={styles.ghost}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
      >
        {width > 0 ? (
          <CumulativeChart
            width={width}
            now={cumulativeVolume(days, sample.now.starts_on, 'week', sample.readOn)}
            before={cumulativeVolume(days, sample.before.starts_on, 'week', sample.readOn)}
          />
        ) : null}
        <BlurView
          intensity={18}
          tint={theme.name === 'dark' ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: withAlpha(theme.color.background.surface, 0.45) },
          ]}
        />
      </View>
      <View style={styles.veilText}>
        <Text role="display" size="4xl" uppercase>
          {words.title}
        </Text>
        <Text role="body" size="sm" color="secondary">
          {words.body}
        </Text>
        <View style={styles.includes}>
          {[words.byPeriod, words.loads, words.muscles].map((label) => (
            <Note key={label} size="md" icon="check" accent>
              {label}
            </Note>
          ))}
        </View>
        <Button label={words.upgrade} onPress={onUpgrade} />
        <Text role="body" size="xs" color="muted" align="center">
          {words.free}
        </Text>
      </View>
    </View>
  )
}

/** The body in three rows: her weight and how it moved, her measures, her photos. */
export function BodySummary({
  records,
  photos,
  today,
  features,
  onOpen,
  onRecord,
  onRecordWeight,
  onLocked,
}: {
  /** Undefined until read: the weight is then not drawn rather than said to be missing. */
  readonly records: readonly BodyRecord[] | undefined
  readonly photos: readonly BodyPhoto[]
  readonly today: string
  readonly features: readonly ProFeature[]
  /** Opens the body screen, where the whole of each row lives. */
  readonly onOpen: () => void
  /** Opens the choice of what to record. */
  readonly onRecord: () => void
  readonly onRecordWeight: () => void
  readonly onLocked: (feature: string) => void
}) {
  const text = useText()
  const words = text.progress.body
  const tab = text.progress.tab
  const measuresOpen = opens(features, 'body_measurements')
  const photosOpen = opens(features, 'body_photos')
  const lastPhoto = photos[0]

  return (
    <View style={styles.section}>
      <SectionTitle title={words.title} action={{ label: words.record, onPress: onRecord }} />
      {records ? (
        <WeightCard
          records={records}
          today={today}
          onOpen={onOpen}
          onRecordWeight={onRecordWeight}
        />
      ) : null}
      <ContentGroup>
        <ContentRow
          icon="target"
          name={words.measures}
          caption={measuresOpen ? words.measuresCaption : tab.measuresLocked}
          {...(measuresOpen
            ? { onPress: onOpen, trailing: { kind: 'chevron' } as const }
            : {
                tag: 'Pro',
                onPress: () => onLocked('body_measurements'),
                trailing: {
                  kind: 'action',
                  icon: 'locked',
                  accessibilityLabel: words.upgrade,
                  onPress: () => onLocked('body_measurements'),
                } as const,
              })}
        />
        <ContentRow
          icon="camera"
          name={words.photos}
          caption={
            !photosOpen
              ? tab.photosLocked
              : lastPhoto
                ? words.lastPhoto(shortDay(lastPhoto.taken_on, text))
                : words.firstPhoto
          }
          {...(photosOpen
            ? { onPress: onOpen, trailing: { kind: 'chevron' } as const }
            : {
                tag: 'Pro',
                onPress: () => onLocked('body_photos'),
                trailing: {
                  kind: 'action',
                  icon: 'locked',
                  accessibilityLabel: words.upgrade,
                  onPress: () => onLocked('body_photos'),
                } as const,
              })}
        />
      </ContentGroup>
    </View>
  )
}

function WeightCard({
  records,
  today,
  onOpen,
  onRecordWeight,
}: {
  readonly records: readonly BodyRecord[]
  readonly today: string
  readonly onOpen: () => void
  readonly onRecordWeight: () => void
}) {
  const theme = useTheme()
  const locale = useLocale()
  const text = useText()
  const words = text.progress.body
  const { mass } = useUnits()
  const summary = weightSummary(records, today, mass, locale, text)
  const surface = {
    backgroundColor: theme.color.background.surface,
    borderColor: theme.color.border.subtle,
  }

  if (!summary) {
    return (
      <View style={[styles.card, styles.empty, surface]}>
        <Text role="control" size="2xs" color="muted" uppercase tracking={0.12}>
          {words.weight}
        </Text>
        <Text role="body" size="sm" color="secondary">
          {words.noWeight}
        </Text>
        <Button
          label={words.recordWeight}
          variant="secondary"
          size="sm"
          onPress={onRecordWeight}
          style={styles.start}
        />
      </View>
    )
  }

  const drawn = trendLine(summary.trend, TREND_WIDTH, TREND_HEIGHT)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text.progress.tab.weightSpoken(
        `${summary.figure} ${text.progress.massSpoken[mass]}`,
        summary.line,
      )}
      onPress={onOpen}
      testID="progress-weight"
      style={({ pressed }) => [
        styles.card,
        styles.weight,
        surface,
        pressed ? styles.pressed : null,
      ]}
    >
      <View style={styles.weightText}>
        <Text role="control" size="2xs" color="muted" uppercase tracking={0.12}>
          {words.weight}
        </Text>
        <View style={styles.figure}>
          <Text role="display" tracking={FIGURE_TRACKING} size="5xl">
            {summary.figure}
          </Text>
          <Text role="control" size="md" color="secondary" style={styles.unit}>
            {mass}
          </Text>
        </View>
        <Text role="control" size="xs" color={summary.moved ? 'secondary' : 'muted'}>
          {summary.line}
        </Text>
      </View>
      {drawn.last ? (
        <Svg width={TREND_WIDTH} height={TREND_HEIGHT} accessibilityElementsHidden>
          {drawn.path ? (
            <Path
              d={drawn.path}
              stroke={theme.color.icon.accent}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          ) : null}
          <Circle
            cx={drawn.last[0]}
            cy={drawn.last[1]}
            r={4.5}
            fill={theme.color.icon.accent}
            stroke={theme.color.background.surface}
            strokeWidth={2}
          />
        </Svg>
      ) : null}
    </Pressable>
  )
}

/** The month in course on its calendar and her latest sessions, with the way to all of it. */
export function HistorySummary({
  month,
  recent,
  today,
  keptNote,
  onAll,
  onSession,
}: {
  readonly month: HistoryMonth | undefined
  /** Undefined until read, so «nothing yet» is never said before the answer. */
  readonly recent: readonly HistoryItem[] | undefined
  readonly today: string
  /** What the plan keeps out of sight, when it keeps something. */
  readonly keptNote: string | undefined
  readonly onAll: () => void
  readonly onSession: (executionId: string) => void
}) {
  const words = useText().training.today
  const latest = recent?.slice(0, LATEST) ?? []
  const nothing = recent !== undefined && recent.length === 0 && (month?.sessions ?? 0) === 0

  return (
    <View style={styles.section}>
      <SectionTitle
        title={words.history}
        {...(nothing
          ? {}
          : {
              action: {
                label: words.seeEverything,
                accessibilityLabel: words.seeHistory,
                onPress: onAll,
              },
            })}
      />
      {nothing ? (
        <Text role="body" size="sm" color="muted">
          {words.noHistory}
        </Text>
      ) : (
        <>
          {/* A day on the calendar opens the history, where a day can be picked apart. */}
          {month ? <MonthCard summary={month} today={today} picked={null} onPick={onAll} /> : null}
          {keptNote ? (
            <Text role="body" size="xs" color="muted">
              {keptNote}
            </Text>
          ) : null}
          {latest.length > 0 ? (
            <HistoryPanel>
              {latest.map((item) => (
                <HistoryRow
                  key={item.executed_session_id}
                  item={item}
                  onPress={() => onSession(item.executed_session_id)}
                />
              ))}
            </HistoryPanel>
          ) : null}
        </>
      )}
    </View>
  )
}

/** «Ver el análisis completo ›»: the way from the summary to the whole reading. */
export function LinkRow({
  label,
  onPress,
}: {
  readonly label: string
  readonly onPress: () => void
}) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      testID="progress-full-analysis"
      style={({ pressed }) => [styles.link, pressed ? styles.pressed : null]}
    >
      <Text role="control" size="sm" color="accent">
        {label}
      </Text>
      <FoundationIcon name="next" size="xs" color={theme.color.icon.accent} decorative />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  card: { borderRadius: 24, borderWidth: 1 },
  pressed: { opacity: 0.8 },
  veil: { overflow: 'hidden' },
  ghost: { height: GHOST_HEIGHT, marginHorizontal: 20, marginTop: 14, overflow: 'hidden' },
  veilText: { gap: 12, paddingHorizontal: 20, paddingTop: 4, paddingBottom: 20 },
  includes: { gap: 8, marginTop: 2, marginBottom: 6 },
  empty: { padding: 18, gap: 10 },
  start: { alignSelf: 'flex-start' },
  weight: { flexDirection: 'row', alignItems: 'flex-end', gap: 14, padding: 18 },
  weightText: { flex: 1, gap: 4 },
  figure: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  unit: { paddingBottom: 8 },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 4,
  },
})
