/**
 * What Inicio draws: today in two lines, and the week in two tracks (TECH-455).
 *
 * **Training and food have the same shape because they weigh the same.** Inicio used to
 * give training a photograph the height of the screen and food a row under it, and the
 * person who opened it to log a meal had to scroll past a session. Two lines of one card
 * answer «what is left of today» for both, and each keeps one round button for the act
 * people come for.
 *
 * **A line without its button has a chevron.** It opens something and starts nothing,
 * and the difference has to be seen before pressing.
 *
 * `home-line.ts` and `home-food.ts` decide what every line says; this file only draws it.
 */

import { IconButton } from '@allfitone/react-native/icon-button'
import { FoundationIcon, type IconName } from '@allfitone/react-native/icons'
import { ProgressRing } from '@allfitone/react-native/progress-ring'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { Image } from 'expo-image'
import { Children, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import type { HomeFood, HomeFoodWeek } from '../client/home-food'
import type { HomeWeek } from '../client/home-day'
import { openCaption, type HomeLine } from '../client/home-line'
import { startLabel } from '../client/week-plan'
import { useLocale, useText } from '../i18n/use-text'
import { LoadingBlock } from './loading-block'
import { useNow } from './use-now'
import { WeekBar } from './week-bar'

/** The picture and the ring share a side, so both lines start their words together. */
const MARK = 52

const GLYPH: Record<HomeLine['mark'], IconName> = {
  routine: 'training',
  programme: 'checklist',
  free: 'freestyle',
  rest: 'rest',
  choose: 'checklist',
  finished: 'record',
}

/** The card of today: its lines, with a hairline between them. */
export function TodayCard({ children }: { readonly children: ReactNode }) {
  const theme = useTheme()
  return (
    <View
      style={[
        styles.card,
        styles.today,
        { backgroundColor: theme.color.background.surface, borderColor: theme.color.border.subtle },
      ]}
    >
      {Children.toArray(children).map((line, index) => (
        <View key={index}>
          {index > 0 ? (
            <View style={[styles.hairline, { backgroundColor: theme.color.border.subtle }]} />
          ) : null}
          {line}
        </View>
      ))}
    </View>
  )
}

/** Today's training: what it is, one thing to say about it, and the button when it trains. */
export function TrainingLine({
  line,
  coverUrl,
  starting,
  onOpen,
  onAct,
}: {
  readonly line: HomeLine
  readonly coverUrl: string | null
  /** A session is on its way: the button takes no second press. */
  readonly starting: boolean
  readonly onOpen: () => void
  readonly onAct: () => void
}) {
  const theme = useTheme()
  const text = useText().training
  const { action } = line

  return (
    <View style={styles.line}>
      <Pressable accessibilityRole="button" onPress={onOpen} style={styles.lineMain}>
        <Mark mark={line.mark} coverUrl={coverUrl} />
        <View style={styles.lineText}>
          <Text role="control" size="md" numberOfLines={2}>
            {line.title}
          </Text>
          {line.openSince !== null ? (
            <OpenCaption startedAt={line.openSince} />
          ) : line.caption === null ? null : line.tone === 'live' ? (
            <LiveCaption caption={line.caption} />
          ) : (
            <Text
              role={line.tone === 'done' ? 'control' : 'body'}
              size="sm"
              color={line.tone === 'done' ? 'success' : 'secondary'}
              numberOfLines={2}
            >
              {line.caption}
            </Text>
          )}
        </View>
        {action === null ? (
          <View style={styles.chevron}>
            <FoundationIcon name="next" size="sm" color={theme.color.icon.secondary} decorative />
          </View>
        ) : null}
      </Pressable>
      {action === null ? null : (
        <IconButton
          icon="start"
          variant="solid"
          disabled={starting}
          accessibilityLabel={
            action.kind === 'resume'
              ? text.today.resume(line.title)
              : `${startLabel(action.card.state, text.week)} ${line.title}`
          }
          onPress={onAct}
        />
      )}
    </View>
  )
}

/** The routine's photograph, or a glyph on a quiet tile when there is none. */
function Mark({
  mark,
  coverUrl,
}: {
  readonly mark: HomeLine['mark']
  readonly coverUrl: string | null
}) {
  const theme = useTheme()
  // The two that ask her for the next step wear the accent.
  const chooses = mark === 'choose' || mark === 'finished'
  return (
    <View
      style={[
        styles.mark,
        {
          backgroundColor: chooses ? theme.color.accent.tonal : theme.color.background.surfaceMuted,
        },
      ]}
    >
      {coverUrl === null ? (
        <FoundationIcon
          name={GLYPH[mark]}
          size="md"
          color={chooses ? theme.color.icon.accent : theme.color.icon.secondary}
          decorative
        />
      ) : (
        <Image
          source={coverUrl}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition="top"
          transition={200}
        />
      )}
    </View>
  )
}

/** «En curso · 24 min». It holds the clock itself, so a tick redraws this line and no more. */
function OpenCaption({ startedAt }: { readonly startedAt: string }) {
  const locale = useLocale()
  return <LiveCaption caption={openCaption(startedAt, useNow(), locale)} />
}

function LiveCaption({ caption }: { readonly caption: string }) {
  const theme = useTheme()
  return (
    <View style={styles.live}>
      <View style={[styles.liveDot, { backgroundColor: theme.color.icon.accent }]} />
      <Text role="control" size="sm" color="accent" numberOfLines={1} style={styles.liveText}>
        {caption}
      </Text>
    </View>
  )
}

/** Today's food: the figure Comida leads with, and the way to log a meal. */
export function FoodLine({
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
    <View style={styles.line}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={words.open(food.figure, line)}
        onPress={food.setGoal ? onSetGoal : onOpen}
        style={styles.lineMain}
      >
        {/* An empty ring is a plain track: an arc of nothing still draws its round cap. */}
        {food.share !== null && food.share > 0 ? (
          <ProgressRing
            size={MARK}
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
        <View style={styles.lineText}>
          <Text role="data" size="3xl" numberOfLines={1}>
            {food.figure}
            <Text role="control" size="sm" color="secondary">
              {' kcal'}
            </Text>
          </Text>
          <Text role="body" size="sm" color="secondary" numberOfLines={2}>
            {food.setGoal ? `${food.line} · ` : food.line}
            {food.setGoal ? (
              <Text role="control" size="sm" color="accent">
                {text.nutrition.food.setGoal}
              </Text>
            ) : null}
          </Text>
        </View>
      </Pressable>
      <IconButton icon="add" variant="solid" accessibilityLabel={words.log} onPress={onLog} />
    </View>
  )
}

/** A line whose answer is on its way, with the height it will have. */
export function LineLoading({ label }: { readonly label: string }) {
  return (
    <View accessible accessibilityLabel={label} style={styles.line}>
      <LoadingBlock shape="block" width={MARK} height={MARK} />
      <View style={styles.loadingText}>
        <LoadingBlock width="70%" height={16} />
        <LoadingBlock width="45%" height={12} />
      </View>
    </View>
  )
}

/**
 * Her week, training and food over the same seven days.
 *
 * It is what neither tab can say on its own: Entrenamiento has the week she trained and
 * Comida the week she ate, and only here is Thursday seen whole. The figures of the week
 * stay in Entrenamiento and Progreso.
 */
export function HomeWeekCard({
  training,
  sessions,
  food,
}: {
  readonly training: HomeWeek
  /** «1 de 3», or nothing for somebody who has neither a plan nor a session. */
  readonly sessions: string | null
  /** Undefined when the food did not answer: the track is left out, never drawn empty. */
  readonly food: HomeFoodWeek | undefined
}) {
  const theme = useTheme()
  const text = useText()
  const initials = text.session.calendar.initials

  return (
    <View
      style={[
        styles.card,
        styles.week,
        { backgroundColor: theme.color.background.surface, borderColor: theme.color.border.subtle },
      ]}
    >
      <Track
        name={text.training.tabs.train}
        count={sessions}
        days={training.days.map((day) => ({ ...day, lit: day.trained }))}
      />
      {food ? (
        <Track
          name={text.training.tabs.food}
          count={food.count > 0 ? text.training.library.dayCount(food.count) : null}
          days={food.days}
        />
      ) : null}
      {/* The letters serve both tracks, so they stand once, under the last. */}
      <View
        style={styles.letters}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        {training.days.map((day) => (
          <Text
            key={day.day}
            role="body"
            size="xs"
            color={day.today ? 'accent' : 'muted'}
            style={styles.letter}
          >
            {initials[day.day - 1] ?? ''}
          </Text>
        ))}
      </View>
    </View>
  )
}

function Track({
  name,
  count,
  days,
}: {
  readonly name: string
  readonly count: string | null
  readonly days: readonly {
    readonly day: number
    readonly lit: boolean
    readonly planned?: boolean
    readonly today: boolean
  }[]
}) {
  return (
    <View style={styles.track}>
      <View style={styles.trackHead}>
        <Text role="control" size="sm">
          {name}
        </Text>
        {count === null ? null : (
          <Text role="body" size="sm" color="secondary">
            {count}
          </Text>
        )}
      </View>
      <View style={styles.bars} accessible={false} importantForAccessibility="no-hide-descendants">
        {days.map((day) => (
          <View key={day.day} style={styles.bar}>
            <WeekBar lit={day.lit} planned={day.planned === true} today={day.today} />
          </View>
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, borderWidth: 1 },
  today: { paddingLeft: 16, paddingRight: 14 },
  hairline: { height: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 88 },
  // The whole height is the target, not only the words.
  lineMain: {
    flex: 1,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 15,
  },
  lineText: { flex: 1, gap: 3 },
  loadingText: { flex: 1, gap: 8 },
  mark: {
    width: MARK,
    height: MARK,
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // As wide as the round button of the other line, so both right edges line up.
  chevron: { width: 44, alignItems: 'center' },
  live: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  liveDot: { width: 7, height: 7, borderRadius: 3.5 },
  liveText: { flexShrink: 1 },
  emptyRing: {
    width: MARK,
    height: MARK,
    borderRadius: MARK / 2,
    borderWidth: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },

  week: { padding: 16, gap: 14 },
  track: { gap: 9 },
  trackHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  bars: { flexDirection: 'row', gap: 6 },
  bar: { flex: 1 },
  letters: { flexDirection: 'row', gap: 6, marginTop: -6 },
  letter: { flex: 1, textAlign: 'center' },
})
