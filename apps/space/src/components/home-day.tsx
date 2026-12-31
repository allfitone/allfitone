/**
 * What Entrenamiento draws around the week's cards: the card of a session already done,
 * the line that says what today is when it is not one of those cards, and the week.
 *
 * `home-day.ts` decides which of these the day is; this file only draws them. They were
 * Inicio's until TECH-455, when training moved whole to its own tab. `WeekSummary` is
 * also Progreso's, for whoever does not have the analysis.
 *
 * **The card of a session done is the carousel's card in another state.** Same corner,
 * same edge, same photograph under the same veil: it is still the place where the
 * session lives. What changes is what it says and its one action.
 */

import { Badge } from '@allfitone/react-native/badge'
import { Button } from '@allfitone/react-native/button'
import { Scrim, SignalBlock } from '@allfitone/react-native/gradient'
import { FoundationIcon, type IconName } from '@allfitone/react-native/icons'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { Image } from 'expo-image'
import { Fragment, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import type { Today } from '../client/execution'
import type { HomeWeek } from '../client/home-day'
import { trainedParts, type FigurePart } from '../client/week'
import { tonnageFigure } from '../client/week-plan'
import type { Locale } from '../i18n'
import { useLocale, useText } from '../i18n/use-text'
import type { MassUnit } from '../units/units'
import { useUnits } from '../units/use-units'
import { captionOverPhoto } from './over-photo'
import { WeekBar } from './week-bar'

const PAD = 16

/** Today's session, done: how it went, and the way to its summary. */
export function DoneCard({
  title,
  coverUrl,
  detail,
  records,
  width,
  height,
  onOpen,
}: {
  readonly title: string
  readonly coverUrl: string | null | undefined
  /** «57 min · 20 series · 6.700 kg». */
  readonly detail: string
  /** «2 récords nuevos», or nothing: no record is not news. */
  readonly records: string | null
  readonly width: number
  /** As tall as the cards beside it in the carousel. */
  readonly height: number
  readonly onOpen: () => void
}) {
  const theme = useTheme()
  const words = useText().training.today

  return (
    <SignalBlock
      variant="surfaceDeep"
      style={[styles.card, { height, width, borderColor: theme.color.border.subtle }]}
    >
      {coverUrl ? (
        <>
          {/* A session already done steps back: its photograph is veiled further. */}
          <Image
            source={coverUrl}
            style={[StyleSheet.absoluteFill, styles.dimmed]}
            contentFit="cover"
            contentPosition="top"
            transition={200}
          />
          <Scrim height={height} coverage={0.999} onset={0.26} />
        </>
      ) : null}
      <View style={styles.chip}>
        <Badge label={words.doneToday} tone="success" variant="quiet" uppercase icon="check" />
      </View>
      <View style={styles.body}>
        <Text role="display" size="3xl" uppercase numberOfLines={2}>
          {title}
        </Text>
        <Text role="body" size="sm" color={captionOverPhoto(theme)}>
          {detail}
        </Text>
        {records === null ? null : (
          <View style={styles.records}>
            <FoundationIcon name="record" size="xs" color={theme.color.icon.accent} decorative />
            <Text role="control" size="sm" color="accent">
              {records}
            </Text>
          </View>
        )}
        <Button
          label={words.seeSummary}
          variant="secondary"
          style={styles.action}
          onPress={onOpen}
        />
      </View>
    </SignalBlock>
  )
}

/** «Sigue **Glúteo B**, el viernes 1»: the routine's name stronger than the words around it. */
function NextWords({ title, day }: { readonly title: string; readonly day: string }) {
  const parts = useText().training.today.next(day)
  return (
    <>
      {parts.before}
      <Text role="control" size="sm">
        {title}
      </Text>
      {parts.after}
    </>
  )
}

/** Under a session already done: what the plan asks for next. */
export function NextLine({ title, day }: { readonly title: string; readonly day: string }) {
  const theme = useTheme()
  return (
    <View style={styles.nextLine}>
      <FoundationIcon name="calendar" size="xs" color={theme.color.icon.secondary} decorative />
      <Text role="body" size="sm" color="secondary" style={styles.nextText}>
        <NextWords title={title} day={day} />
      </Text>
    </View>
  )
}

/** One line above the week's cards: a tile, what the day is, and what to add to it. */
function DayRow({
  icon,
  done = false,
  title,
  children,
}: {
  readonly icon: IconName
  /** Something was achieved today, and the glyph says so in the success colour. */
  readonly done?: boolean
  readonly title: string
  readonly children?: ReactNode
}) {
  const theme = useTheme()
  return (
    <>
      <View style={[styles.dayTile, { backgroundColor: theme.color.background.surfaceMuted }]}>
        <FoundationIcon
          name={icon}
          size="md"
          color={done ? theme.color.text.success : theme.color.icon.secondary}
          decorative
        />
      </View>
      <View style={styles.dayText}>
        <Text role="control" size="md" numberOfLines={2}>
          {title}
        </Text>
        {children}
      </View>
    </>
  )
}

/**
 * A day the plan asks nothing of: said in words, with what follows. No button: the card
 * of the next session is right under it, to do early or to leave for its day.
 */
export function RestLine({
  next,
}: {
  /** The next session and its day, when there is one to name. */
  readonly next: { readonly title: string; readonly day: string } | null
}) {
  const words = useText().training.today
  return (
    <View style={styles.dayRow}>
      <DayRow icon="rest" title={words.restToday}>
        {next === null ? null : (
          <Text role="body" size="sm" color="secondary">
            <NextWords title={next.title} day={next.day} />
          </Text>
        )}
      </DayRow>
    </View>
  )
}

/** A session done today that closes no card of the week: said here, or it would be nowhere. */
export function DoneLine({
  title,
  detail,
  records,
  onOpen,
}: {
  readonly title: string
  /** «57 min · 20 series · 6.700 kg». */
  readonly detail: string
  /** «2 récords nuevos», or nothing: no record is not news. */
  readonly records: string | null
  readonly onOpen: () => void
}) {
  const theme = useTheme()
  const words = useText().training.today
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, words.doneToday, detail, records, words.seeSummary]
        .filter((part) => part !== null)
        .join('. ')}
      onPress={onOpen}
      style={styles.dayRow}
    >
      <DayRow icon="check" done title={title}>
        <Text role="body" size="sm" color="secondary">
          <Text role="control" size="sm" color="success">
            {words.doneToday}
          </Text>
          {` · ${detail}`}
        </Text>
        {records === null ? null : (
          <Text role="control" size="sm" color="accent">
            {records}
          </Text>
        )}
      </DayRow>
      <FoundationIcon name="next" size="sm" color={theme.color.icon.secondary} decorative />
    </Pressable>
  )
}

/**
 * The week: how many sessions, on which days, and what they added up to.
 *
 * **Seven bars, lit by the days she trained.** The plan's days are an outline, so the
 * shape of the week shows where she trains and where she rests, and a session closed
 * on another day lights the day it was done. Today is the accent edge.
 */
export function WeekSummary({
  week,
  days,
}: {
  readonly week: Today['week']
  readonly days: HomeWeek
}) {
  const text = useText()
  const words = text.training.today
  const locale = useLocale()
  const { mass } = useUnits()
  const planned = week.sessions_planned
  const complete = planned > 0 && week.sessions_completed >= planned
  const initials = text.session.calendar.initials

  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text role="control" size="md" accessibilityRole="header">
          {words.thisWeek}
        </Text>
        {/* Against the plan when it asks for something; a count when it does not. */}
        <Text role="body" size="sm" color={complete ? 'success' : 'secondary'}>
          {planned > 0 ? words.of(week.sessions_completed, planned) : words.sessions(days.sessions)}
        </Text>
      </View>
      <View style={styles.days} accessible={false} importantForAccessibility="no-hide-descendants">
        {days.days.map((day) => (
          <View key={day.day} style={styles.day}>
            <WeekBar lit={day.trained} planned={day.planned} today={day.today} />
            <Text role="body" size="xs" color={day.today ? 'accent' : 'muted'}>
              {initials[day.day - 1] ?? ''}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.figures}>
        <Figure parts={trainedParts(week.trained_seconds)} unit={words.training} />
        <Figure parts={[{ value: String(week.work_sets) }]} unit={words.sets(week.work_sets)} />
        <Figure parts={liftedParts(week.tonnage_kg, mass, locale)} unit={words.lifted} />
      </View>
    </View>
  )
}

/** Above a tonne it reads in tonnes; null is a dash, never a zero: nothing was weighed. */
function liftedParts(kilos: number | null, mass: MassUnit, locale: Locale): readonly FigurePart[] {
  if (kilos === null || kilos <= 0) return [{ value: '—' }]
  const tonnage = tonnageFigure(kilos, mass, locale)
  return [{ value: tonnage.value, unit: tonnage.unit }]
}

/** One figure of the week: what it is, then the number (option D, approved 1 Dec 2026). */
function Figure({ parts, unit }: { readonly parts: readonly FigurePart[]; readonly unit: string }) {
  const theme = useTheme()

  return (
    <View
      style={[
        styles.figure,
        {
          backgroundColor: theme.color.background.surface,
          borderColor: theme.color.border.subtle,
        },
      ]}
    >
      {/* Shrinks before it is cut: «Entrenando» did not fit a third of the row at 1.15×. */}
      <Text
        role="body"
        size="xs"
        color="muted"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {unit}
      </Text>
      <Text
        role="data"
        size="3xl"
        numberOfLines={1}
        accessibilityLabel={parts.map((part) => `${part.value}${part.unit ?? ''}`).join(' ')}
      >
        {parts.map((part, index) => (
          <Fragment key={index}>
            {index > 0 ? ' ' : ''}
            {part.value}
            {part.unit ? (
              <Text role="body" size="sm" color="secondary">
                {`\u2009${part.unit}`}
              </Text>
            ) : null}
          </Fragment>
        ))}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, borderWidth: 1, overflow: 'hidden' },
  dimmed: { opacity: 0.55 },
  chip: { position: 'absolute', top: 14, left: 14 },
  body: { position: 'absolute', left: PAD, right: PAD, bottom: 12, gap: 6 },
  action: { marginTop: 8 },
  records: { flexDirection: 'row', alignItems: 'center', gap: 6 },

  nextLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  nextText: { flexShrink: 1 },

  dayRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dayTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayText: { flex: 1, gap: 2 },

  section: { gap: 10 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  days: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, alignItems: 'center', gap: 6 },
  figures: { flexDirection: 'row', gap: 10 },
  figure: {
    flex: 1,
    gap: 4,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 14,
  },
})
