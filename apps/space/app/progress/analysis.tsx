/**
 * The full analysis of «Progreso» (`PROG-2`, HU-SP-061): the person's training, this
 * period against the one before, week by week or month by month, and by programme.
 *
 * The Progreso tab is the summary and this is what its «Ver el análisis completo»
 * opens: the same period pieces (`progress-ui.tsx`), plus the muscles and the choice of
 * which programme is being read.
 *
 * It is Pro (`period_analysis`). Without it the screen does not pretend: the cards stay
 * behind a blur with nothing real in them, and the offer says what Pro opens. The
 * database refuses the comparison anyway; the blur is only so nobody meets a refusal.
 *
 * Muscles count each set to the movement's primary muscle, the rule the routine cards
 * already follow, so the same session never reads two ways in two screens.
 */

import { Badge } from '@allfitone/react-native/badge'
import { Button } from '@allfitone/react-native/button'
import { IconButton } from '@allfitone/react-native/icon-button'
import { FoundationIcon } from '@allfitone/react-native/icons'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Note } from '@allfitone/react-native/note'
import { Screen } from '@allfitone/react-native/screen'
import { Sheet } from '@allfitone/react-native/sheet'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { withAlpha } from '@allfitone/react-native/tokens'
import { BlurView } from 'expo-blur'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'

import { createSpaceContentFlow } from '../../src/client/content-transport'
import { readExerciseLibrary } from '../../src/client/exercise-library'
import { litSlugsFor } from '../../src/client/exercise-catalogue'
import { INERT_SLUGS } from '../../src/client/focus-form'
import { opens } from '../../src/client/plan'
import { selectionTick } from '../../src/client/selection-tick'
import {
  liftedUp,
  movementsAt,
  muscleRows,
  periodStart,
  previousStart,
  programOptions,
  untrained,
  type Period,
  type PeriodComparison,
  type PeriodKind,
  type PeriodMovement,
  type ProgramOption,
} from '../../src/client/progress'
import { comparePeriods } from '../../src/client/progress-transport'
import { deviceTimezone } from '../../src/client/timezone'
import { BodyFigure } from '../../src/components/body-figure'
import { LoadingSpinner } from '../../src/components/loading-block'
import { FIGURE_TRACKING } from '../../src/components/nutrition-ui'
import {
  LoadsCard,
  PERIODS,
  PeriodPicker,
  PeriodTiles,
  SectionTitle,
  VolumeCard,
  samplePeriods,
} from '../../src/components/progress-ui'
import { refusedFeature, usePlan, useUpgradeSheet } from '../../src/components/upgrade-sheet'
import { useText } from '../../src/i18n/use-text'
import { RetryAlert } from '../../src/components/retry-alert'
import { useRetry } from '../../src/components/use-retry'

function localToday(timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date())
}

type Muscles = Awaited<ReturnType<typeof readExerciseLibrary>>['muscles']

export default function ProgressScreen() {
  const router = useRouter()
  const theme = useTheme()
  const text = useText()
  const words = text.progress.screen
  const timezone = deviceTimezone()
  const today = localToday(timezone)
  const features = usePlan()
  const upgrade = useUpgradeSheet(features)
  const { offer } = upgrade
  // The plan arrives after the first read; a refusal for this function means Gratis.
  const [refused, setRefused] = useState(false)
  const open = opens(features, 'period_analysis') && !refused

  const [kind, setKind] = useState<PeriodKind>('week')
  const [comparison, setComparison] = useState<PeriodComparison | undefined>(undefined)
  const [muscles, setMuscles] = useState<Muscles>([])
  /** How many periods back from the latest; 0 is this one. */
  const [offset, setOffset] = useState(0)
  /** An assignment id, `free`, or null for everything (PROG-4a). */
  const [program, setProgram] = useState<string | null>(null)
  const [choosing, setChoosing] = useState(false)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const { attempt, retrying, retry, settled } = useRetry()

  useFocusEffect(
    useCallback(() => {
      if (!open) return undefined
      let active = true
      setFailure(undefined)
      Promise.all([
        comparePeriods(kind, PERIODS, timezone, program),
        readExerciseLibrary(createSpaceContentFlow()).catch(() => undefined),
      ])
        .then(([read, library]) => {
          if (!active) return
          setComparison(read)
          setMuscles(library?.muscles ?? [])
        })
        .catch((cause: unknown) => {
          if (!active) return
          if (refusedFeature(cause) === 'period_analysis') setRefused(true)
          else setFailure(words.readFailed)
        })
        .finally(settled)
      return () => {
        active = false
      }
      // `attempt` is only here so that «Reintentar» asks again.
    }, [open, kind, timezone, program, words, attempt, settled]),
  )

  const index = comparison ? comparison.periods.length - 1 - offset : -1
  const current = comparison?.periods[index]
  const previous = comparison?.periods[index - 1]

  const start = current?.starts_on ?? periodStart(today, kind)
  const before = previous?.starts_on ?? previousStart(start, kind)
  const oldest = !comparison || index <= 1
  const options = comparison
    ? programOptions(comparison.programs, comparison.periods, index, text.progress.programs)
    : []
  const chosen = options.find((option) => option.key === program) ?? options[0]

  const share = () => {
    if (!open || !current) {
      offer('period_analysis')
      return
    }
    router.push({
      pathname: '/progress/share',
      params: { kind, offset: String(offset), ...(program ? { program } : {}) },
    })
  }

  return (
    <Screen edges={['top', 'bottom']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={text.common.back}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/progress'))}
        />
        <View style={styles.titles}>
          <Text role="control" size="xl" accessibilityRole="header" align="center">
            {words.title}
          </Text>
          {/* What is being read, under the title, as Apple's Health and Fitness do. */}
          {chosen ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={words.programLabel(chosen.label)}
              hitSlop={10}
              testID="progress-program"
              onPress={() => setChoosing(true)}
              style={styles.program}
            >
              <View
                style={[
                  styles.programDot,
                  {
                    backgroundColor: programColor(
                      theme,
                      chosen.key,
                      options.findIndex((option) => option.key === chosen.key),
                    ),
                  },
                ]}
              />
              <Text role="control" size="xs" color="accent" numberOfLines={1}>
                {chosen.label}
              </Text>
              <FoundationIcon name="expand" size="xs" color={theme.color.icon.accent} decorative />
            </Pressable>
          ) : null}
        </View>
        <IconButton icon="share" accessibilityLabel={words.share} onPress={share} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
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
        {open && comparison && current ? (
          <Comparison
            current={current}
            previous={previous}
            movements={movementsAt(comparison.movements, index)}
            muscles={muscles}
            kind={kind}
            today={today}
          />
        ) : !open ? (
          <ProVeil kind={kind} today={today} onUpgrade={() => router.push('/pro/plans')} />
        ) : failure ? null : (
          <LoadingSpinner
            accessibilityLabel={text.progress.tab.loading}
            color={theme.color.icon.accent}
            style={styles.loading}
          />
        )}
      </ScrollView>
      <Sheet visible={choosing} onDismiss={() => setChoosing(false)} title={words.chooseTitle}>
        <View style={styles.options}>
          {options.map((option, position) => (
            <ProgramChoice
              key={option.key ?? 'all'}
              option={option}
              color={programColor(theme, option.key, position)}
              selected={option.key === (chosen?.key ?? null)}
              onPress={() => {
                selectionTick()
                setProgram(option.key)
                setChoosing(false)
              }}
            />
          ))}
        </View>
      </Sheet>
      {upgrade.sheet}
    </Screen>
  )
}

/** Each programme keeps a colour of its own: the same dot under the title and in the sheet. */
function programColor(
  theme: ReturnType<typeof useTheme>,
  key: string | null,
  position: number,
): string {
  if (key === null) return theme.color.icon.accent
  if (key === 'free') return theme.color.icon.secondary
  const palette = [
    theme.color.icon.accent,
    theme.color.discipline.highIntensity,
    theme.color.discipline.rhythm,
    theme.color.discipline.wellbeing,
  ]
  return palette[(position - 1) % palette.length] ?? theme.color.icon.accent
}

/** One choice of the sheet, as `PROG-4` draws it: a card, its dot, done of planned. */
function ProgramChoice({
  option,
  color,
  selected,
  onPress,
}: {
  readonly option: ProgramOption
  readonly color: string
  readonly selected: boolean
  readonly onPress: () => void
}) {
  const theme = useTheme()
  const words = useText().progress.screen
  const figure =
    option.planned === null ? String(option.done) : words.doneOf(option.done, option.planned)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${option.label}. ${option.caption}. ${figure}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        selected
          ? { backgroundColor: theme.color.accent.tonal, borderColor: theme.color.border.accent }
          : {
              backgroundColor: theme.color.background.surface,
              borderColor: theme.color.border.subtle,
            },
        pressed ? styles.pressed : null,
      ]}
    >
      {option.key === null ? (
        <FoundationIcon name="overview" size="sm" color={theme.color.icon.accent} decorative />
      ) : (
        <View style={[styles.choiceDot, { backgroundColor: color }]} />
      )}
      <View style={styles.grow}>
        <Text role="control" size="sm" color={selected ? 'accent' : 'primary'}>
          {option.label}
        </Text>
        <Text role="body" size="xs" color="secondary">
          {option.caption}
        </Text>
      </View>
      <Text role="poster" tracking={FIGURE_TRACKING} size="lg" color="secondary">
        {figure}
      </Text>
      {selected ? (
        <FoundationIcon name="check" size="sm" color={theme.color.icon.accent} decorative />
      ) : null}
    </Pressable>
  )
}

function Comparison({
  current,
  previous,
  movements,
  muscles,
  kind,
  today,
}: {
  readonly current: Period
  readonly previous: Period | undefined
  readonly movements: readonly PeriodMovement[]
  readonly muscles: Muscles
  readonly kind: PeriodKind
  readonly today: string
}) {
  const words = useText().progress.screen
  const rows = muscleRows(current)
  const missing = untrained(current, previous)
  const lit = litSlugsFor(
    muscles,
    rows.map((row) => row.code),
  )
  const risen = liftedUp(movements).slice(0, 3)

  return (
    <View style={styles.sections}>
      <VolumeCard kind={kind} today={today} current={current} previous={previous} />
      <PeriodTiles current={current} previous={previous} />

      <SectionTitle title={words.muscles[kind]} extra={words.sets} />
      <MusclesCard rows={rows} lit={lit} missing={missing} />

      {risen.length > 0 ? (
        <>
          <SectionTitle title={words.loadsUp} />
          <LoadsCard movements={risen} />
        </>
      ) : null}
    </View>
  )
}

function MusclesCard({
  rows,
  lit,
  missing,
}: {
  readonly rows: ReturnType<typeof muscleRows>
  readonly lit: readonly string[]
  readonly missing: readonly string[]
}) {
  const theme = useTheme()
  const words = useText().progress.screen
  if (rows.length === 0) {
    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.color.background.surface,
            borderColor: theme.color.border.subtle,
          },
        ]}
      >
        <Text role="body" size="sm" color="secondary">
          {words.noMuscles}
        </Text>
      </View>
    )
  }
  return (
    <View
      style={[
        styles.card,
        styles.muscles,
        { backgroundColor: theme.color.background.surface, borderColor: theme.color.border.subtle },
      ]}
    >
      <View style={styles.figures} accessible={false}>
        {(['front', 'back'] as const).map((side) => (
          <BodyFigure
            key={side}
            side={side}
            gender="male"
            scale={0.4}
            lit={lit}
            inert={INERT_SLUGS}
            onPressSlug={() => undefined}
          />
        ))}
      </View>
      <View style={styles.muscleList}>
        {rows.slice(0, 5).map((row) => (
          <View
            key={row.code}
            accessible
            accessibilityLabel={words.muscleSets(row.name, row.sets)}
            style={styles.muscleRow}
          >
            <View style={styles.muscleTop}>
              <Text role="control" size="xs" numberOfLines={1} style={styles.grow}>
                {row.name}
              </Text>
              <Text role="poster" tracking={FIGURE_TRACKING} size="md">
                {String(row.sets)}
              </Text>
            </View>
            <View style={[styles.track, { backgroundColor: theme.color.background.surfaceMuted }]}>
              <View
                style={[
                  styles.fill,
                  {
                    width: `${Math.round(row.share * 100)}%`,
                    backgroundColor: theme.color.icon.accent,
                  },
                ]}
              />
            </View>
          </View>
        ))}
        {missing.length > 0 ? (
          <InlineAlert tone="warning" message={words.untrained(missing.slice(0, 2).join(', '))} />
        ) : null}
      </View>
    </View>
  )
}

/**
 * Without `period_analysis`: the real screen, drawn from a fixed sample and blurred.
 * Blurred enough that no figure can be read, so it promises the shape of what Pro shows
 * and never passes the sample off as the person's own week.
 */
function ProVeil({
  kind,
  today,
  onUpgrade,
}: {
  readonly kind: PeriodKind
  readonly today: string
  readonly onUpgrade: () => void
}) {
  const theme = useTheme()
  const words = useText().progress.screen.veil
  const sample = samplePeriods(kind, today, words.sampleMuscles)
  return (
    <View style={styles.veilWrap}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Comparison
          current={sample.now}
          previous={sample.before}
          movements={(
            [
              [80, 92.5],
              [60, 65],
              [50, 55],
            ] as const
          ).map(([from, to], position) => ({
            movement_id: String(position),
            name: words.sampleMovements[position] ?? '',
            best_kg: to,
            previous_best_kg: from,
            change_kg: to - from,
            bests: [from - 5, from, from, to],
          }))}
          muscles={[]}
          kind={kind}
          today={sample.readOn}
        />
      </View>
      <BlurView intensity={24} tint="dark" style={StyleSheet.absoluteFill} />
      <View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: withAlpha(theme.color.background.canvas, 0.4) },
        ]}
      />
      <View style={styles.veil}>
        <View
          style={[
            styles.offer,
            {
              backgroundColor: theme.color.background.surface,
              borderColor: theme.color.border.accent,
            },
          ]}
        >
          <Badge label="Pro" tone="accent" style={styles.centered} />
          <Text role="display" size="4xl" uppercase align="center">
            {words.title}
          </Text>
          <Text role="body" size="sm" color="secondary" align="center">
            {words.body}
          </Text>
          <View style={styles.includes}>
            {(
              [
                ['progress', words.byPeriod],
                ['weight', words.loads],
                ['arms', words.muscles],
              ] as const
            ).map(([icon, label]) => (
              <Note key={label} size="md" icon={icon} accent>
                {label}
              </Note>
            ))}
          </View>
          <Button label={words.upgrade} size="sm" onPress={onUpgrade} style={styles.centered} />
          <Text role="body" size="xs" color="muted" align="center">
            {words.free}
          </Text>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  titles: { flex: 1, alignItems: 'center', gap: 2 },
  program: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: 220 },
  programDot: { width: 7, height: 7, borderRadius: 4 },
  options: { gap: 10 },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 16,
  },
  choiceDot: { width: 9, height: 9, borderRadius: 5, marginHorizontal: 4 },
  pressed: { opacity: 0.8 },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 48, gap: 16 },
  sections: { gap: 16 },
  loading: { marginVertical: 32 },
  centered: { alignSelf: 'center' },
  card: { borderRadius: 24, borderWidth: 1, padding: 16, gap: 10 },
  muscles: { flexDirection: 'row', alignItems: 'center', gap: 8, overflow: 'hidden' },
  figures: { flexDirection: 'row' },
  muscleList: { flex: 1, gap: 10 },
  muscleRow: { gap: 5 },
  muscleTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 5, borderRadius: 3 },
  grow: { flex: 1 },
  veilWrap: { borderRadius: 28, overflow: 'hidden' },
  // Low enough that the top of the volume card shows, blurred, above the offer.
  veil: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, paddingTop: 110 },
  offer: { borderRadius: 28, borderWidth: 1.5, padding: 24, gap: 14, alignItems: 'center' },
  includes: { alignSelf: 'stretch', gap: 9, paddingHorizontal: 8 },
})
