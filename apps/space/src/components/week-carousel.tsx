/**
 * The carousel of the week: a card per session, today's marked.
 *
 * It lives in Entrenamiento since Inicio became the summary of the whole day (TECH-455).
 * The whole week is here every day, rest days included: any session can be done early,
 * and one left behind earlier in the week can be recovered.
 *
 * **It snaps to positions, not to pages.** A card is narrower than the screen because the
 * next one has to show its edge — it is what says there is more week to the right — and
 * `pagingEnabled` pages by the width of the view, which drifts a little more on every
 * swipe. `snapToInterval` lands where it should.
 *
 * **It bleeds to the edge.** The screen has its margin, but a carousel that stopped at it
 * would hide the next card exactly where it has to be seen.
 */

import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { PageDots } from '@allfitone/react-native/page-dots'
import { useTheme } from '@allfitone/react-native/theme'
import { memo, useMemo, useState } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated, {
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useSharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import type { MuscleTerm, MyRoutine } from '../client/content'
import { recordsLine, type HistoryItem } from '../client/history'
import { doneDetail } from '../client/home-day'
import { routineFigures, routineOfVersion } from '../client/library'
import { PHOTO_COVER } from '../client/routine-cover'
import {
  dayChip,
  firstCardShown,
  heldNotice,
  lastTimeShown,
  startable,
  startLabel,
  type RoutineCard,
} from '../client/week-plan'
import { useLocale, useText } from '../i18n/use-text'
import { useUnits } from '../units/use-units'
import { CARD_SHORT, CARD_TALL, HomeCard } from './home-card'
import { DoneCard } from './home-day'

/** The margin of the screen it sits in, which it bleeds past to reach both edges. */
const GUTTER = 24

/** Its own margin, narrower than the screen's, and what it shows of the next card. */
const DECK_GUTTER = 16
const PEEK = 30

/** What separates one card from the next. */
export const CARD_GAP = 12

/** As wide as a card gets, so that a tablet does not stretch it without end. */
const CARD_MAX = 420

// Memoised: the costliest part of the screen, and its props only change when the week does.
export const WeekCarousel = memo(function WeekCarousel({
  week,
  routines,
  muscles,
  today,
  starting,
  done,
  doneCard,
  onOpen,
  onStart,
  onSummary,
}: {
  readonly week: readonly RoutineCard[]
  readonly routines: readonly MyRoutine[]
  readonly muscles: readonly MuscleTerm[] | undefined
  readonly today: number
  readonly starting: string | undefined
  /** Today's session as it was trained: its card says how it went instead of offering it. */
  readonly done: HistoryItem | undefined
  /** The planned session that card is. */
  readonly doneCard: string | null
  readonly onOpen: (templateId: string) => void
  readonly onStart: (card: RoutineCard) => void
  readonly onSummary: (executionId: string) => void
}) {
  const theme = useTheme()
  const text = useText()
  const locale = useLocale()
  const { mass } = useUnits()
  const { width } = useWindowDimensions()
  const card = Math.min(CARD_MAX, width - DECK_GUTTER - PEEK)
  const step = card + CARD_GAP

  const doneAt = done ? week.findIndex((one) => one.routine.planned_session_id === doneCard) : -1
  // Opens on the card done today, on today's, or on the next day's: moved to, never reordered.
  const opening = useMemo(
    () => (doneAt >= 0 ? doneAt : firstCardShown(week, today)),
    [doneAt, week, today],
  )
  // Where the carousel is, in cards and with decimals. On the UI thread and not in React's
  // state: it changes on every frame of a drag, and a render each was the latency.
  const at = useSharedValue(opening)
  const follow = useAnimatedScrollHandler((event) => {
    at.set(event.contentOffset.x / step)
  })

  // Which card leads: it changes on crossing the middle, not when the inertia ends, and it
  // only crosses to React when the rounded number does, two or three times a gesture.
  const [leadingIndex, setLeadingIndex] = useState(opening)
  useAnimatedReaction(
    () => Math.round(at.get()),
    (now, before) => {
      if (now !== before) scheduleOnRN(setLeadingIndex, now)
    },
  )
  // The card in front says why it does not start; the others say it when they lead.
  const notice = heldNotice(week[leadingIndex], text.training.week)

  return (
    <View style={styles.carousel}>
      <Animated.ScrollView
        style={styles.bleed}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: DECK_GUTTER, gap: CARD_GAP }}
        contentOffset={{ x: opening * step, y: 0 }}
        onScroll={follow}
        scrollEventThrottle={16}
      >
        {week.map((one, index) => {
          const routine = routineOfVersion(routines, one.routine.template_version_id)
          const cover = routine?.cover ?? PHOTO_COVER
          if (done && index === doneAt) {
            return (
              <DoneCard
                key={one.routine.planned_session_id}
                width={card}
                // As tall as the cards beside it, which are all of one programme's kind.
                height={cover.kind === 'photo' && routine?.cover_url ? CARD_TALL : CARD_SHORT}
                title={one.routine.title}
                coverUrl={routine?.cover_url ?? done.thumbnail_url}
                detail={doneDetail(done, locale, mass, text.session)}
                records={recordsLine(done.record_count, text.session)}
                onOpen={() => onSummary(done.executed_session_id)}
              />
            )
          }
          return (
            <HomeCard
              key={one.routine.planned_session_id}
              width={card}
              title={one.routine.title}
              figures={routineFigures(
                {
                  exercise_count: one.routine.exercise_count,
                  set_count: one.routine.set_count,
                },
                text.training.library,
              )}
              chip={dayChip(one.routine.program_day, today, text.training.week)}
              load={routine?.muscle_sets}
              // With no style chosen, the photograph: a routine is recognised by it before its
              // name is read. Without an address the card falls back to the letter by itself.
              cover={cover}
              coverUrl={routine?.cover_url}
              worked={routine?.muscles ?? []}
              muscles={muscles}
              // The back: what was not answered does not travel, and a card without either
              // of its two things does not offer to flip.
              lastTime={lastTimeShown(
                one.routine.last_time,
                new Date(),
                mass,
                locale,
                text.training.week,
              )}
              actions={{
                onOpen: () => routine && onOpen(routine.template_id),
                onStart: () => onStart(one),
                startLabel: startLabel(one.state, text.training.week),
                starting: starting === one.routine.planned_session_id,
                held: !startable(one.state),
              }}
            />
          )
        })}
      </Animated.ScrollView>

      {week.length > 1 ? (
        <PageDots
          count={week.length}
          active={leadingIndex}
          at={at}
          color={theme.color.icon.accent}
          accessibilityLabel={text.training.today.routineOf(leadingIndex + 1, week.length)}
        />
      ) : null}

      {notice ? <InlineAlert tone="info" message={notice} style={styles.held} /> : null}
    </View>
  )
})

const styles = StyleSheet.create({
  carousel: { gap: 14, alignItems: 'center' },
  held: { alignSelf: 'stretch' },
  // Past the screen's margin: the carousel starts at its own, which is narrower.
  bleed: { marginHorizontal: -GUTTER, alignSelf: 'stretch' },
})
