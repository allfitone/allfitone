/**
 * What the screens of «Importar historial» share (ADR-044).
 *
 * Three screens draw one import — the file, the importing, what came of it — and they
 * must agree on where the person is: the same header, the same three-part bar, the same
 * summary whether the file was read a second ago or yesterday.
 *
 * **The bar counts stages, not sessions.** File, importing, done: how far along the
 * whole errand is. How many sessions are through is the big number below it, which
 * `ImportProgress` draws.
 */

import { ContentRow } from '@allfitone/react-native/content-row'
import { IconButton } from '@allfitone/react-native/icon-button'
import { FoundationIcon } from '@allfitone/react-native/icons'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useEffect } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'

import {
  commitProgress,
  countsLine,
  duplicatesLine,
  fileSize,
  issueLines,
  nameTally,
  progressFigures,
  rangeLine,
  sourceName,
  type HistoryImport,
} from '../client/history-import'
import { durationFor, easingFor } from '../client/motion'
import { intlLocale } from '../i18n'
import { useLocale, useText } from '../i18n/use-text'
import { RowCard } from './gym-ui'

/** Where the person is in the errand: the file, the importing, or done. */
export type ImportStage = 1 | 2 | 3

export interface ChosenFile {
  readonly name: string | null
  readonly size: number
}

export function ImportHeader({
  title,
  stage,
  onBack,
}: {
  readonly title: string
  /** Absent on a screen that is not one of the three stages. */
  readonly stage?: ImportStage
  readonly onBack: () => void
}) {
  const theme = useTheme()
  const text = useText()
  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        <IconButton icon="back" accessibilityLabel={text.common.back} onPress={onBack} />
        <Text role="control" size="xl" accessibilityRole="header" style={styles.grow}>
          {title}
        </Text>
      </View>
      {stage === undefined ? null : (
        <View
          style={styles.stages}
          accessibilityRole="progressbar"
          accessibilityLabel={text.historyImport.stage(stage)}
          accessibilityValue={{ min: 1, max: 3, now: stage }}
        >
          {([1, 2, 3] as const).map((one) => (
            <View
              key={one}
              style={[
                styles.stage,
                {
                  backgroundColor:
                    one <= stage ? theme.color.border.accent : theme.color.border.subtle,
                },
              ]}
            />
          ))}
        </View>
      )}
    </View>
  )
}

/** How to get the file out of the other app, in the order it is done. */
export function ImportSteps() {
  const words = useText().historyImport
  return (
    <View style={styles.steps}>
      {words.steps.map((step, index) => (
        <ContentRow
          key={step.title}
          tone="plain"
          iconShape="round"
          iconTone="quiet"
          glyph={
            <Text role="control" size="sm">
              {String(index + 1)}
            </Text>
          }
          name={step.title}
          caption={step.caption}
          accessibilityLabel={`${String(index + 1)}. ${step.title}. ${step.caption}`}
          style={styles.step}
        />
      ))}
    </View>
  )
}

/** The file in hand: being read, or read. */
export function FileRow({
  file,
  source,
  reading,
}: {
  readonly file: ChosenFile
  /** The app it turned out to be from, once read. */
  readonly source: string | null
  readonly reading: boolean
}) {
  const theme = useTheme()
  const locale = useLocale()
  const words = useText().historyImport
  const size = fileSize(file.size, words, locale)
  const caption = reading ? words.file.reading : source ? words.file.origin(source, size) : size
  return (
    <View>
      <ContentRow
        icon="operation"
        iconTone="quiet"
        name={file.name ?? words.file.unnamed}
        caption={caption}
        style={styles.fileRow}
      />
      {/* Beside the row, not in it: the row has no end of its own for a state. */}
      <View style={styles.fileState} pointerEvents="none">
        {reading ? (
          <ActivityIndicator color={theme.color.icon.accent} />
        ) : (
          <FoundationIcon name="check" size="sm" color={theme.color.status.success} decorative />
        )}
      </View>
    </View>
  )
}

/** What the file holds and what will happen to it: the one thing read before importing. */
export function ImportSummary({
  document,
  file,
}: {
  readonly document: HistoryImport
  /** Known only on the visit the file was chosen in. */
  readonly file: ChosenFile | null
}) {
  const locale = useLocale()
  const text = useText()
  const words = text.historyImport
  const preview = document.preview
  const source = sourceName(document.source) ?? words.anotherApp
  const names = nameTally(preview?.exercises ?? [])
  const figure = (value: number) => value.toLocaleString(intlLocale(locale))
  const range = rangeLine(preview, words, text.common)
  const duplicates = preview ? duplicatesLine(preview, words, locale) : null

  return (
    <View style={styles.summary}>
      {file ? <FileRow file={file} source={source} reading={false} /> : null}

      <View style={styles.counts}>
        <Text role="control" size="xl" accessibilityRole="header">
          {countsLine(document, words, locale)}
        </Text>
        {range ? (
          <Text role="body" size="sm" color="secondary">
            {range}
          </Text>
        ) : null}
        {duplicates ? (
          <Text role="body" size="sm" color="secondary">
            {duplicates}
          </Text>
        ) : null}
      </View>

      {names.recognised + names.byName > 0 ? (
        <RowCard>
          {names.recognised > 0 ? (
            <ContentRow
              icon="check"
              name={words.summary.recognised(names.recognised, figure(names.recognised))}
              caption={words.summary.recognisedCaption(names.recognised)}
            />
          ) : null}
          {names.byName > 0 ? (
            <ContentRow
              icon="edit"
              iconTone="quiet"
              name={words.summary.byName(names.byName, figure(names.byName), source)}
              caption={words.summary.byNameCaption(names.byName)}
            />
          ) : null}
        </RowCard>
      ) : null}

      <IssueLines document={document} />
    </View>
  )
}

/** What was left out, said quietly: it is worth knowing and it is not an alarm. */
export function IssueLines({ document }: { readonly document: HistoryImport }) {
  const locale = useLocale()
  const words = useText().historyImport
  const lines = issueLines(document.issues, words, locale)
  if (lines.length === 0) return null
  return (
    <View style={styles.issues}>
      {lines.map((line) => (
        <Text key={line} role="body" size="xs" color="muted">
          {line}
        </Text>
      ))}
    </View>
  )
}

/** «175 de 357 sesiones en tu historial», as the figure it is and the bar under it. */
export function ImportProgress({ document }: { readonly document: HistoryImport }) {
  const theme = useTheme()
  const locale = useLocale()
  const reduceMotion = useReducedMotion()
  const words = useText().historyImport
  const figures = progressFigures(document, words, locale)
  const done = commitProgress(document)
  const shown = useSharedValue(done)

  // Each part moves the bar a step; gliding there reads as one import, not as jumps.
  useEffect(() => {
    shown.set(
      withTiming(done, {
        duration: durationFor('normal', reduceMotion),
        easing: Easing.bezier(...easingFor('emphasized')),
      }),
    )
  }, [done, shown, reduceMotion])
  const fillStyle = useAnimatedStyle(() => ({ width: `${shown.get() * 100}%` }))

  return (
    <View style={styles.progress}>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={figures.spoken}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(done * 100) }}
        style={styles.progressFigure}
      >
        <View style={styles.figureRow}>
          <Text role="display" size="7xl">
            {figures.done}
          </Text>
          <Text role="display" size="3xl" color="secondary" uppercase style={styles.figureOf}>
            {figures.of}
          </Text>
        </View>
        <Text role="body" size="md" color="secondary">
          {words.progress.caption}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: theme.color.border.subtle }]}>
        <Animated.View
          style={[styles.fill, { backgroundColor: theme.color.border.accent }, fillStyle]}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 18, gap: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  grow: { flex: 1 },
  stages: { flexDirection: 'row', gap: 6 },
  stage: { flex: 1, height: 3, borderRadius: 999 },
  steps: { gap: 2 },
  step: { paddingHorizontal: 0 },
  fileRow: { paddingRight: 48 },
  fileState: {
    position: 'absolute',
    right: 16,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  summary: { gap: 20 },
  counts: { gap: 4 },
  issues: { gap: 4 },
  progress: { gap: 20 },
  progressFigure: { gap: 2 },
  figureRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  figureOf: { paddingBottom: 2, marginBottom: 0 },
  track: { height: 6, borderRadius: 999, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 999 },
})
