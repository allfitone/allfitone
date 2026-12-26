/**
 * What Inicio draws around the session: the day when it is not a session to start,
 * today's food and the week.
 *
 * `home-day.ts` decides which of these the day is; this file only draws them. They are
 * apart from `today.tsx` so the screen reads as its order — notices, the session, food,
 * the week — and each piece can be changed without walking the carousel.
 *
 * **The day's card is the carousel's card in another state.** Same corner, same edge,
 * same photograph under the same veil: a programme that has not started and a session
 * already done are still the place where the session lives, so they must not read as a
 * different kind of object. What changes is what it says and its one action.
 *
 * **A rest day has no photograph.** It is the one state that asks for nothing, and a
 * picture of somebody training would say the opposite.
 */

import { Badge, type BadgeTone } from '@allfitone/react-native/badge'
import { Button } from '@allfitone/react-native/button'
import { Scrim, SignalBlock } from '@allfitone/react-native/gradient'
import { IconButton } from '@allfitone/react-native/icon-button'
import { FoundationIcon, type IconName } from '@allfitone/react-native/icons'
import { ProgressRing } from '@allfitone/react-native/progress-ring'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { Image } from 'expo-image'
import { Fragment, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import type { Today } from '../client/execution'
import type { HomeFood } from '../client/home-food'
import type { HomeWeek } from '../client/home-day'
import { trainedParts, type FigurePart } from '../client/week'
import { tonnageFigure } from '../client/week-plan'
import type { Locale } from '../i18n'
import { useLocale, useText } from '../i18n/use-text'
import type { MassUnit } from '../units/units'
import { useUnits } from '../units/use-units'
import { captionOverPhoto } from './over-photo'

/** The carousel's photographed card is 372 tall; these say less and stand lower. */
const CARD_HEIGHT = 300
const DONE_HEIGHT = 276
const PAD = 16
const RING = 52

export interface DayAction {
  readonly label: string
  readonly icon?: IconName | undefined
  readonly onPress: () => void
}

/** A card of the day that is not a routine to start: one chip, a name, its lines, one action. */
function DayCard({
  coverUrl,
  chip,
  chipTone = 'accent',
  chipIcon,
  title,
  height,
  width,
  dimmed = false,
  action,
  children,
}: {
  readonly coverUrl: string | null | undefined
  readonly chip: string
  readonly chipTone?: BadgeTone
  readonly chipIcon?: IconName | undefined
  readonly title: string
  readonly height: number
  /** What the carousel leaves it; without it, the width of the screen's column. */
  readonly width?: number | undefined
  /** A session already done steps back: its photograph is veiled further. */
  readonly dimmed?: boolean
  readonly action: DayAction
  readonly children: ReactNode
}) {
  const theme = useTheme()

  return (
    <SignalBlock
      variant="surfaceDeep"
      style={[
        styles.card,
        { height, borderColor: theme.color.border.subtle },
        width === undefined ? styles.stretch : { width },
      ]}
    >
      {coverUrl ? (
        <>
          <Image
            source={coverUrl}
            style={[StyleSheet.absoluteFill, dimmed ? styles.dimmed : null]}
            contentFit="cover"
            contentPosition="top"
            transition={200}
          />
          <Scrim height={height} coverage={0.999} onset={0.26} />
        </>
      ) : null}
      <View style={styles.chip}>
        <Badge
          label={chip}
          tone={chipTone}
          variant="quiet"
          uppercase
          {...(chipIcon ? { icon: chipIcon } : {})}
        />
      </View>
      <View style={styles.body}>
        <Text role="display" size="3xl" uppercase numberOfLines={2}>
          {title}
        </Text>
        {children}
        <Button
          label={action.label}
          icon={action.icon}
          variant="secondary"
          style={styles.action}
          onPress={action.onPress}
        />
      </View>
    </SignalBlock>
  )
}

/** A programme that has not started: when it starts, whose it is and what it opens with. */
export function UpcomingCard({
  title,
  coverUrl,
  startsOn,
  facts,
  first,
  onOpen,
}: {
  readonly title: string
  readonly coverUrl: string | null | undefined
  /** «Empieza el lunes 28», already worded. */
  readonly startsOn: string
  /** «De Allfit Gym», «8 semanas», «3 días por semana»: only the ones that are known. */
  readonly facts: readonly string[]
  /** The first session's name, when the server named it. */
  readonly first: string | null
  readonly onOpen: () => void
}) {
  const theme = useTheme()
  const words = useText().training.today
  const caption = captionOverPhoto(theme)

  return (
    <DayCard
      coverUrl={coverUrl}
      chip={startsOn}
      title={title}
      height={CARD_HEIGHT}
      action={{ label: words.seeProgram, icon: 'checklist', onPress: onOpen }}
    >
      {facts.length > 0 ? (
        <Text role="body" size="sm" color={caption}>
          {facts.join(' · ')}
        </Text>
      ) : null}
      {first === null ? null : (
        <Text role="body" size="sm" color={caption}>
          {`${words.firstSession}: `}
          <Text role="control" size="sm">
            {first}
          </Text>
        </Text>
      )}
    </DayCard>
  )
}

/** Today's session, done: how it went, and the way to its summary. */
export function DoneCard({
  title,
  coverUrl,
  detail,
  records,
  width,
  height = DONE_HEIGHT,
  onOpen,
}: {
  readonly title: string
  readonly coverUrl: string | null | undefined
  /** «57 min · 20 series · 6.700 kg». */
  readonly detail: string
  /** «2 récords nuevos», or nothing: no record is not news. */
  readonly records: string | null
  readonly width?: number | undefined
  /** In the carousel it stands as tall as the cards beside it. */
  readonly height?: number | undefined
  readonly onOpen: () => void
}) {
  const theme = useTheme()
  const words = useText().training.today

  return (
    <DayCard
      coverUrl={coverUrl}
      chip={words.doneToday}
      chipTone="success"
      chipIcon="check"
      title={title}
      height={height}
      width={width}
      dimmed
      action={{ label: words.seeSummary, onPress: onOpen }}
    >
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
    </DayCard>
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

/** A day the plan asks nothing of: said in words, with what follows and the way to it. */
export function RestCard({
  next,
  onOpen,
}: {
  /** The next session and its day, when there is one to name. */
  readonly next: { readonly title: string; readonly day: string } | null
  /** Opens the next routine; absent when it is not in her library to open. */
  readonly onOpen: (() => void) | undefined
}) {
  const theme = useTheme()
  const text = useText().training

  return (
    <View
      style={[
        styles.rest,
        { backgroundColor: theme.color.background.surface, borderColor: theme.color.border.subtle },
      ]}
    >
      <View style={styles.restHead}>
        <View style={[styles.restTile, { backgroundColor: theme.color.background.surfaceMuted }]}>
          <FoundationIcon name="rest" size="md" color={theme.color.icon.secondary} decorative />
        </View>
        <Text role="display" size="2xl" uppercase accessibilityRole="header">
          {text.today.restToday}
        </Text>
      </View>
      {next === null ? null : (
        <Text role="body" size="md" color="secondary">
          <NextWords title={next.title} day={next.day} />.
        </Text>
      )}
      {next === null || onOpen === undefined ? null : (
        <Button
          label={text.card.seeRoutine}
          icon="checklist"
          variant="secondary"
          style={styles.restAction}
          onPress={onOpen}
        />
      )}
    </View>
  )
}

/** Today's food in one row: the figure Comida leads with, and the way to log a meal. */
export function HomeFoodRow({
  food,
  onOpen,
  onLog,
  onSetGoal,
}: {
  readonly food: HomeFood
  readonly onOpen: () => void
  readonly onLog: () => void
  readonly onSetGoal: () => void
}) {
  const theme = useTheme()
  const text = useText()
  const words = text.training.today.food
  const line = food.setGoal ? `${food.line} · ${text.nutrition.food.setGoal}` : food.line

  return (
    <View
      style={[
        styles.food,
        { backgroundColor: theme.color.background.surface, borderColor: theme.color.border.subtle },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={words.open(food.figure, line)}
        onPress={food.setGoal ? onSetGoal : onOpen}
        style={styles.foodMain}
      >
        {/* An empty ring is a plain track: an arc of nothing still draws its round cap. */}
        {food.share !== null && food.share > 0 ? (
          <ProgressRing
            size={RING}
            stroke={5}
            share={food.share}
            tone={food.over ? 'warning' : 'accent'}
          >
            <FoundationIcon name="nutrition" size="sm" color={theme.color.icon.accent} decorative />
          </ProgressRing>
        ) : (
          <View style={[styles.emptyRing, { borderColor: theme.color.background.surfaceMuted }]}>
            <FoundationIcon name="nutrition" size="sm" color={theme.color.icon.accent} decorative />
          </View>
        )}
        <View style={styles.foodText}>
          <Text role="data" size="2xl" numberOfLines={1}>
            {food.figure}
            <Text role="control" size="sm" color="secondary">
              {' kcal'}
            </Text>
          </Text>
          <Text role="body" size="sm" color="secondary" numberOfLines={1}>
            {food.setGoal ? `${food.line} · ` : food.line}
            {food.setGoal ? (
              <Text role="control" size="sm" color="accent">
                {text.nutrition.food.setGoal}
              </Text>
            ) : null}
          </Text>
        </View>
      </Pressable>
      <IconButton icon="add" accessibilityLabel={words.log} onPress={onLog} />
    </View>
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
  const theme = useTheme()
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
            <View
              style={[
                styles.bar,
                day.trained
                  ? { backgroundColor: theme.color.icon.accent }
                  : day.planned
                    ? { borderWidth: 1, borderColor: theme.color.border.strong }
                    : { backgroundColor: theme.color.background.surfaceMuted },
                day.today && !day.trained
                  ? { borderWidth: 1, borderColor: theme.color.border.accent }
                  : null,
              ]}
            />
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
  stretch: { alignSelf: 'stretch' },
  dimmed: { opacity: 0.55 },
  chip: { position: 'absolute', top: 14, left: 14 },
  body: { position: 'absolute', left: PAD, right: PAD, bottom: 12, gap: 6 },
  action: { marginTop: 8 },
  records: { flexDirection: 'row', alignItems: 'center', gap: 6 },

  nextLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  nextText: { flexShrink: 1 },

  rest: { borderRadius: 24, borderWidth: 1, padding: 20, gap: 14 },
  restHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  restTile: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restAction: { alignSelf: 'flex-start' },

  food: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 11,
    paddingLeft: 16,
    paddingRight: 14,
    borderRadius: 24,
    borderWidth: 1,
  },
  foodMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14 },
  foodText: { flex: 1, gap: 2 },
  emptyRing: {
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    borderWidth: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },

  section: { gap: 10 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  days: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, alignItems: 'center', gap: 6 },
  bar: { alignSelf: 'stretch', height: 7, borderRadius: 3.5 },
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
