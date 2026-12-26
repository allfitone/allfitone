/**
 * The pieces of «Progreso» that more than one screen draws.
 *
 * The tab is the summary and `app/progress/analysis.tsx` the whole reading. Both show
 * the same period with the same picker, the same tiles, the same volume card and the
 * same list of loads, so a figure never reads two ways depending on where it is met.
 *
 * The volume card is the Comida hero in another key — a big figure, what changed, and a
 * line underneath — because both say «where you stand» and should read alike. The line
 * adds the volume up day by day, this period over the last one dashed, so a Thursday
 * reads against last Thursday and not against a whole week still to come.
 *
 * `samplePeriods` is the fixed sample both veils draw behind their offer. It is never
 * shown sharp: blurred enough that no figure can be read, so it promises the shape of
 * what Pro shows and never passes the sample off as the person's own week.
 */

import { Button } from '@allfitone/react-native/button'
import { ContentGroup, ContentRow } from '@allfitone/react-native/content-row'
import { IconButton } from '@allfitone/react-native/icon-button'
import { FoundationIcon } from '@allfitone/react-native/icons'
import { SegmentedControl } from '@allfitone/react-native/segmented-control'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useEffect, useState } from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import Animated, {
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg'

import {
  cumulativeVolume,
  formatMass,
  percentChange,
  periodLabel,
  periodStart,
  previousStart,
  type liftedUp,
  type Period,
  type PeriodKind,
} from '../client/progress'
import { useLocale, useText } from '../i18n/use-text'
import { useUnits } from '../units/use-units'
import { CardGlow, FIGURE_TRACKING, Ring } from './nutrition-ui'

/** Six periods: the two compared, and four more so a movement's trend has a shape. */
export const PERIODS = 6
export const CHART_HEIGHT = 104

const AnimatedPath = Animated.createAnimatedComponent(Path)

/** Week or month, and which one: the two controls every reading of a period starts with. */
export function PeriodPicker({
  kind,
  start,
  before,
  oldest,
  newest,
  onKind,
  onOlder,
  onNewer,
}: {
  readonly kind: PeriodKind
  /** The first day of the period shown, and of the one it is read against. */
  readonly start: string
  readonly before: string
  readonly oldest: boolean
  readonly newest: boolean
  readonly onKind: (kind: PeriodKind) => void
  readonly onOlder: () => void
  readonly onNewer: () => void
}) {
  const text = useText()
  const words = text.progress.screen
  return (
    <>
      <SegmentedControl
        items={[
          { value: 'week', label: words.week },
          { value: 'month', label: words.month },
        ]}
        value={kind}
        onChange={onKind}
        accessibilityLabel={words.compareBy}
      />
      <View style={styles.period}>
        <IconButton
          icon="back"
          variant="plain"
          size="sm"
          accessibilityLabel={words.previous[kind]}
          disabled={oldest}
          onPress={onOlder}
          style={oldest ? styles.off : null}
        />
        <View style={styles.periodText}>
          <Text role="control" size="md">
            {periodLabel(start, kind, text)}
          </Text>
          <Text role="body" size="xs" color="muted">
            {words.against(periodLabel(before, kind, text))}
          </Text>
        </View>
        <IconButton
          icon="forward"
          variant="plain"
          size="sm"
          accessibilityLabel={words.next[kind]}
          disabled={newest}
          onPress={onNewer}
          style={newest ? styles.off : null}
        />
      </View>
    </>
  )
}

/** Sessions, minutes and sets of the period, each against the one before. */
export function PeriodTiles({
  current,
  previous,
}: {
  readonly current: Period
  readonly previous: Period | undefined
}) {
  const words = useText().progress.screen
  return (
    <View style={styles.tiles}>
      <Tile
        value={String(current.sessions)}
        label={words.sessions}
        detail={current.planned > 0 ? words.plannedOf(current.planned) : words.noPlan}
        share={current.planned > 0 ? current.fulfilled / current.planned : 0}
        tone="strength"
      />
      <Tile
        value={String(Math.round(current.trained_seconds / 60))}
        label={words.minutes}
        detail={changeLine(
          current.trained_seconds / 60,
          previous ? previous.trained_seconds / 60 : null,
          words.minutesAmount,
          words.same,
        )}
        share={
          previous && previous.trained_seconds > 0
            ? current.trained_seconds / previous.trained_seconds
            : 0
        }
        tone="highIntensity"
      />
      <Tile
        value={String(current.work_sets)}
        label={words.sets}
        detail={changeLine(
          current.work_sets,
          previous?.work_sets ?? null,
          words.setsAmount,
          words.same,
        )}
        share={previous && previous.work_sets > 0 ? current.work_sets / previous.work_sets : 0}
        tone="rhythm"
      />
    </View>
  )
}

/** «25 min más», «6 series menos», or how much there was when nothing came before. */
function changeLine(
  current: number,
  previous: number | null,
  amount: (count: number, direction: 'first' | 'more' | 'less') => string,
  same: string,
): string {
  if (previous === null) return amount(Math.round(current), 'first')
  const change = Math.round(current - previous)
  if (change === 0) return same
  return amount(Math.abs(change), change > 0 ? 'more' : 'less')
}

export function VolumeCard({
  kind,
  today,
  current,
  previous,
}: {
  readonly kind: PeriodKind
  readonly today: string
  readonly current: Period
  readonly previous: Period | undefined
}) {
  const theme = useTheme()
  const text = useText()
  const words = text.progress.screen
  const locale = useLocale()
  const { mass } = useUnits()
  const [width, setWidth] = useState(0)
  const days = [...(previous?.days ?? []), ...current.days]
  const change = percentChange(current.volume_kg, previous?.volume_kg ?? null)
  const now = cumulativeVolume(days, current.starts_on, kind, today)
  const before = previous ? cumulativeVolume(days, previous.starts_on, kind, today) : []

  return (
    <View
      style={[
        styles.hero,
        { backgroundColor: theme.color.background.surface, borderColor: theme.color.border.subtle },
      ]}
    >
      <CardGlow />
      <View style={styles.heroTop}>
        <Text role="control" size="2xs" color="muted" uppercase tracking={0.12}>
          {words.volume}
        </Text>
        <View style={styles.legend}>
          <Legend label={words.legendThis} color={theme.color.icon.accent} />
          <Legend label={words.legendBefore} color={theme.color.text.muted} />
        </View>
      </View>
      <View style={styles.figure}>
        <Text role="display" tracking={FIGURE_TRACKING} size="6xl">
          {/* Nothing lifted is 0, like the tiles beside it: «—» in the display face drew a
              solid bar, read as «▬ kg» (TECH-407). */}
          {formatMass(current.volume_kg ?? 0, mass, locale)}
        </Text>
        <Text role="control" size="lg" color="secondary" style={styles.unit}>
          {mass}
        </Text>
      </View>
      {change !== null ? (
        <View style={styles.change}>
          <FoundationIcon name="progress" size="sm" color={theme.color.icon.accent} decorative />
          <Text role="control" size="xs" color="accent">
            {words.versus[kind](`${change > 0 ? '+' : ''}${String(change)}`)}
          </Text>
        </View>
      ) : null}
      <View onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}>
        {width > 0 ? <CumulativeChart width={width} now={now} before={before} /> : null}
        <View style={styles.axis}>
          {axisLabels(kind, now.length, text.progress.weekdays).map((label, index) => (
            <Text
              key={`${label}-${String(index)}`}
              role="control"
              size="2xs"
              color="muted"
              style={styles.axisLabel}
            >
              {label}
            </Text>
          ))}
        </View>
      </View>
    </View>
  )
}

function axisLabels(
  kind: PeriodKind,
  days: number,
  weekdays: readonly string[],
): readonly string[] {
  if (kind === 'week') return weekdays
  return ['1', '8', '15', '22', String(days)]
}

function Legend({ label, color }: { readonly label: string; readonly color: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, { backgroundColor: color }]} />
      <Text role="body" size="2xs" color="secondary">
        {label}
      </Text>
    </View>
  )
}

/** The two cumulative lines; this period's draws itself in once it is shown. */
export function CumulativeChart({
  width,
  now,
  before,
}: {
  readonly width: number
  readonly now: readonly (number | null)[]
  readonly before: readonly (number | null)[]
}) {
  const theme = useTheme()
  const reduced = useReducedMotion()
  const drawn = useSharedValue(reduced ? 1 : 0)
  const top = Math.max(1, ...now.map((value) => value ?? 0), ...before.map((value) => value ?? 0))
  const step = width / Math.max(1, now.length - 1)
  const at = (value: number, index: number) =>
    [index * step, CHART_HEIGHT - (value / top) * (CHART_HEIGHT - 10) - 2] as const

  const line = (values: readonly (number | null)[]) =>
    values
      .flatMap((value, index) => (value === null ? [] : [at(value, index)]))
      .map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
      .join(' ')

  const shown = now.flatMap((value, index) => (value === null ? [] : [at(value, index)]))
  const last = shown.at(-1)
  const length = shown.reduce((sum, point, index) => {
    const prior = shown[index - 1]
    return prior ? sum + Math.hypot(point[0] - prior[0], point[1] - prior[1]) : sum
  }, 0)
  const nowPath = line(now)
  const area = last
    ? `${nowPath} L${last[0].toFixed(1)} ${String(CHART_HEIGHT)} L0 ${String(CHART_HEIGHT)} Z`
    : ''

  useEffect(() => {
    drawn.set(reduced ? 1 : withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) }))
  }, [drawn, reduced])
  const draw = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - drawn.get()) }))

  return (
    <Svg width={width} height={CHART_HEIGHT} accessibilityElementsHidden>
      <Defs>
        <LinearGradient id="progressArea" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={theme.color.icon.accent} stopOpacity={0.24} />
          <Stop offset="1" stopColor={theme.color.icon.accent} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      {[0.25, 0.5, 0.75].map((guide) => (
        <Path
          key={guide}
          d={`M0 ${String(CHART_HEIGHT * guide)} H${String(width)}`}
          stroke={theme.color.border.subtle}
          strokeWidth={1}
        />
      ))}
      <Path
        d={line(before)}
        stroke={theme.color.text.muted}
        strokeWidth={2}
        strokeDasharray="4 5"
        strokeLinecap="round"
        fill="none"
      />
      {area ? <Path d={area} fill="url(#progressArea)" /> : null}
      <AnimatedPath
        d={nowPath}
        stroke={theme.color.icon.accent}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        strokeDasharray={length}
        animatedProps={draw}
      />
      {last ? (
        <>
          <Path
            d={`M${String(last[0] - 0.1)} ${String(last[1])} h0.2`}
            stroke={theme.color.accent.tonal}
            strokeWidth={22}
            strokeLinecap="round"
          />
          <Path
            d={`M${String(last[0] - 0.1)} ${String(last[1])} h0.2`}
            stroke={theme.color.icon.accent}
            strokeWidth={10}
            strokeLinecap="round"
          />
        </>
      ) : null}
    </Svg>
  )
}

type Tone = 'strength' | 'highIntensity' | 'rhythm'

function Tile({
  value,
  label,
  detail,
  share,
  tone,
}: {
  readonly value: string
  readonly label: string
  readonly detail: string
  readonly share: number
  readonly tone: Tone
}) {
  const theme = useTheme()
  const color = theme.color.discipline[tone]
  return (
    <View
      style={[
        styles.tile,
        { backgroundColor: theme.color.background.surface, borderColor: theme.color.border.subtle },
      ]}
    >
      <View style={styles.tileTop}>
        <Text role="poster" tracking={FIGURE_TRACKING} size="2xl" numberOfLines={1}>
          {value}
        </Text>
        <Ring size={32} stroke={4} share={share} color={color} />
      </View>
      <Text role="control" size="xs" style={{ color }}>
        {label}
      </Text>
      <Text role="body" size="xs" color="muted" numberOfLines={1}>
        {detail}
      </Text>
    </View>
  )
}

/** A section's name and, at its end, either a quiet word about it or the way into it. */
export function SectionTitle({
  title,
  extra,
  action,
}: {
  readonly title: string
  readonly extra?: string
  readonly action?: {
    readonly label: string
    readonly accessibilityLabel?: string
    readonly onPress: () => void
  }
}) {
  return (
    <View style={styles.sectionTitle}>
      <Text role="control" size="md" accessibilityRole="header">
        {title}
      </Text>
      {action ? (
        <Button
          label={action.label}
          variant="ghost"
          size="sm"
          {...(action.accessibilityLabel ? { accessibilityLabel: action.accessibilityLabel } : {})}
          onPress={action.onPress}
        />
      ) : extra ? (
        <Text role="control" size="xs" color="muted">
          {extra}
        </Text>
      ) : null}
    </View>
  )
}

export function LoadsCard({ movements }: { readonly movements: ReturnType<typeof liftedUp> }) {
  const locale = useLocale()
  const { mass } = useUnits()
  const figure = (kg: number) => formatMass(kg, mass, locale)
  return (
    <ContentGroup>
      {movements.map((movement) => (
        <ContentRow
          key={movement.movement_id}
          name={movement.name}
          caption={`${figure(movement.previous_best_kg ?? 0)} → ${figure(movement.best_kg)} ${mass}`}
          trailing={{
            kind: 'badge',
            label: `+${figure(movement.change_kg ?? 0)} ${mass}`,
            tone: 'accent',
          }}
        />
      ))}
    </ContentGroup>
  )
}

/** A day `days` after `iso`, as parts so no zone moves it. */
function addDays(iso: string, days: number): string {
  const [year = 1970, month = 1, day = 1] = iso.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

/**
 * The fixed sample a veil draws behind its offer: this period, the one before, and the
 * day the sample is read on — its last, so both lines run to the end.
 */
export function samplePeriods(
  kind: PeriodKind,
  today: string,
  muscles: {
    readonly chest: string
    readonly lats: string
    readonly quadriceps: string
    readonly shoulders: string
  },
): { readonly now: Period; readonly before: Period; readonly readOn: string } {
  const start = periodStart(today, kind)
  const sample = (
    startsOn: string,
    volume: number,
    sessions: number,
    days: Period['days'],
  ): Period => ({
    starts_on: startsOn,
    sessions,
    active_days: sessions,
    trained_seconds: sessions * 3300,
    work_sets: sessions * 10,
    volume_kg: volume,
    planned: 4,
    fulfilled: sessions,
    unplanned: 0,
    days,
    muscles: [
      { code: 'chest', name: muscles.chest, sets: 12 },
      { code: 'lats', name: muscles.lats, sets: 10 },
      { code: 'quadriceps', name: muscles.quadriceps, sets: 8 },
      { code: 'shoulders', name: muscles.shoulders, sets: 6 },
    ],
  })
  const earlier = previousStart(start, kind)
  return {
    before: sample(earlier, 10600, 3, [
      { trained_on: addDays(earlier, 0), volume_kg: 3200 },
      { trained_on: addDays(earlier, 2), volume_kg: 3700 },
      { trained_on: addDays(earlier, 4), volume_kg: 3700 },
    ]),
    now: sample(start, 12480, 4, [
      { trained_on: addDays(start, 0), volume_kg: 3600 },
      { trained_on: addDays(start, 2), volume_kg: 4500 },
      { trained_on: addDays(start, 4), volume_kg: 4380 },
    ]),
    readOn: addDays(start, 6),
  }
}

const styles = StyleSheet.create({
  period: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  periodText: { flex: 1, alignItems: 'center', gap: 2 },
  off: { opacity: 0.3 },
  hero: { borderRadius: 28, borderWidth: 1, padding: 20, gap: 10, overflow: 'hidden' },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  legend: { flexDirection: 'row', gap: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendSwatch: { width: 12, height: 3, borderRadius: 2 },
  figure: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  unit: { paddingBottom: 10 },
  change: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  axisLabel: { minWidth: 14, textAlign: 'center' },
  tiles: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, borderRadius: 20, borderWidth: 1, padding: 12, gap: 4 },
  tileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
})
