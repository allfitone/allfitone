/**
 * Comida: the day's line (N-1e, HU-SP-068, HU-SP-071, ADR-040).
 *
 * **What is left, before what was eaten.** The card leads with the kcal the day still has
 * room for against the goal, and the eaten share as a ring; the three macro cards say the
 * same of protein, carbohydrates and fat, and slide on to fibre and water. Without a goal
 * the card says what was eaten and offers to set one: a remainder against nothing is not
 * a number.
 *
 * **The day is a line in time**: meals at their hour, the day's workouts among them, a
 * mark at now, and the meal the hour is asking for with what is left for it. Every
 * figure here is the server's sum of what was written; nothing missing becomes a zero.
 *
 * **Under the macros, the assistant's line** (HU-SP-135): on today, when her protein is
 * still to reach, it offers a meal from what she usually eats. It is silent otherwise.
 *
 * The week above it picks the day. The header stays put; the day scrolls.
 */

import { IconButton } from '@allfitone/react-native/icon-button'
import { FoundationIcon } from '@allfitone/react-native/icons'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { PageDots } from '@allfitone/react-native/page-dots'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { withAlpha } from '@allfitone/react-native/tokens'
import * as Haptics from 'expo-haptics'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import Animated, {
  FadeInDown,
  FadeOut,
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useSharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { HistoryItem } from '../../src/client/history'
import { mondayOf } from '../../src/client/history'
import { createSpaceExecutionFlow } from '../../src/client/execution-transport'
import {
  dayTitle,
  eatenFor,
  deletionHeldNote,
  goalFigure,
  mealPrompt,
  mealTotals,
  goalLine,
  rangeProgress,
  remainingFor,
  type DailySummary,
  type GoalTarget,
  type Goals,
  type NutrientCode,
  type NutritionMeal,
} from '../../src/client/nutrition'
import { createSpaceNutritionFlow } from '../../src/client/nutrition-transport'
import { keepIfSame } from '../../src/client/same-answer'
import { twelveHour } from '../../src/client/finished'
import { takeSavedMeal, type SavedMeal } from '../../src/client/saved-meal'
import { deviceTimezone } from '../../src/client/timezone'
import { trainedLabel } from '../../src/client/week'
import {
  FIGURE_TRACKING,
  macroColor,
  CardGlow,
  MacroDots,
  MealThumb,
  PulsingPlus,
  Ring,
} from '../../src/components/nutrition-ui'
import { aboveDock, contentAboveDock } from '../../src/client/dock'
import { AssistantMealLine } from '../../src/components/assistant-meal-line'
import { mealPhotos } from '../../src/client/meal-photos'
import { FoodLoading } from '../../src/components/loading-shapes'
import { RetryAlert } from '../../src/components/retry-alert'
import { RangeEnergyCard } from '../../src/components/range-energy-card'
import { useMealPhoto } from '../../src/components/use-meal-photo'
import { useLocale, useText } from '../../src/i18n/use-text'
import { intlLocale, type Locale } from '../../src/i18n'
import { plusDays } from '../../src/client/local-day'

const localDay = (timeZone: string, at = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone }).format(at)
const clock = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso))
const kcal = (value: number, locale: Locale) => Math.round(value).toLocaleString(intlLocale(locale))

type LineEntry =
  | { readonly kind: 'meal'; readonly at: string; readonly meal: NutritionMeal }
  | { readonly kind: 'workout'; readonly at: string; readonly workout: HistoryItem }

export default function FoodScreen() {
  const locale = useLocale()
  const text = useText()
  const router = useRouter()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const timeZone = useMemo(() => deviceTimezone(), [])
  const nutrition = useMemo(() => createSpaceNutritionFlow(), [])
  const training = useMemo(() => createSpaceExecutionFlow(), [])
  const today = localDay(timeZone)

  const [day, setDay] = useState(today)
  const [week, setWeek] = useState<readonly DailySummary[]>([])
  const [streak, setStreak] = useState(0)
  const [meals, setMeals] = useState<readonly NutritionMeal[]>([])
  const [workouts, setWorkouts] = useState<readonly HistoryItem[]>([])
  const [goals, setGoals] = useState<Goals>({ active: null, proposals: [] })
  /** What an action left to say (an undo that failed, or was held): an event, so it goes. */
  const [failure, setFailure] = useState<string | undefined>(undefined)
  // Apart from `failure`: a read that failed is the state of the screen, and it retries.
  const [readFailed, setReadFailed] = useState(false)
  const [retrying, setRetrying] = useState(false)
  /** The day whose answer is drawn. Any other day is still on its way, not empty. */
  const [drawn, setDrawn] = useState<string | undefined>(undefined)
  // R-F5 / R-A5: the meal just saved, offered back for a few seconds.
  const [saved, setSaved] = useState<SavedMeal | null>(null)
  const [version, setVersion] = useState(0)

  const monday = mondayOf(day)

  useEffect(() => {
    if (!saved) return
    const timer = setTimeout(() => setSaved(null), 6000)
    return () => clearTimeout(timer)
  }, [saved])

  useFocusEffect(
    useCallback(() => {
      let active = true
      const handed = takeSavedMeal()
      if (handed) setSaved(handed)
      // Asked again on every visit; an answer equal to what is drawn redraws nothing.
      Promise.all([
        nutrition.readDays(monday, plusDays(monday, 6), timeZone),
        nutrition.listMeals(day, day),
        nutrition.readGoals(),
        training.listHistory({ timezone: timeZone, day, limit: 20 }).catch(() => undefined),
      ])
        .then(([days, page, goalsRead, history]) => {
          if (!active) return
          setWeek((held) => keepIfSame(held, days.data))
          setStreak(days.streak_days)
          setMeals((held) => keepIfSame(held, page.data))
          setGoals((held) => keepIfSame(held, goalsRead))
          setWorkouts((held) => keepIfSame(held, history?.data ?? []))
          setDrawn(day)
          setReadFailed(false)
        })
        .catch(() => active && setReadFailed(true))
        .finally(() => active && setRetrying(false))
      return () => {
        active = false
      }
    }, [nutrition, training, monday, day, timeZone, version, text]),
  )

  // A photo that finished going up, or gave up, changes what the line should show.
  useEffect(() => mealPhotos.subscribe(() => setVersion((current) => current + 1)), [])

  const undo = (meal: SavedMeal) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    setSaved(null)
    nutrition
      .deleteMeal(meal.id)
      .then((held) => {
        if (held) setFailure(deletionHeldNote(held, locale))
        setVersion((current) => current + 1)
      })
      .catch(() => setFailure(text.nutrition.food.undoFailed))
  }

  const retry = () => {
    if (retrying) return
    setRetrying(true)
    setVersion((current) => current + 1)
  }

  const summary = week.find((one) => one.local_date === day)
  const target = (code: NutrientCode) =>
    goals.active?.targets.find((one) => one.nutrient_code === code)
  const energy = target('energy')
  const eatenEnergy = eatenFor(summary, 'energy')
  const left = (code: NutrientCode) => {
    const goal = target(code)
    return goal ? remainingFor(goal, eatenFor(summary, code)).left : null
  }

  const line: readonly LineEntry[] = [
    ...meals.map((meal) => ({ kind: 'meal' as const, at: meal.occurred_at, meal })),
    ...workouts.map((workout) => ({ kind: 'workout' as const, at: workout.started_at, workout })),
  ].sort((one, other) => one.at.localeCompare(other.at))
  const pending = goals.proposals.find((one) => one.status === 'proposed')
  const prompt = mealPrompt(
    new Date().toISOString(),
    timeZone,
    { energy: left('energy'), protein: left('protein') },
    meals.map((meal) => meal.meal_type),
    locale,
  )

  // R-0: the camera is the way in, beside the catalogue search.
  const log = (type?: string) =>
    router.push({ pathname: '/nutrition/capture', params: { day, ...(type ? { type } : {}) } })

  return (
    <Screen edges={['top']} padded={false}>
      <View style={styles.header}>
        <Text role="control" size="2xl" style={styles.headerTitle} accessibilityRole="header">
          {text.training.tabs.food}
        </Text>
        {/* Kept in place but unseen until read: «0» would be an answer nobody gave yet. */}
        <View
          style={[
            styles.streak,
            { backgroundColor: theme.color.background.surfaceMuted },
            drawn === undefined ? styles.unread : null,
          ]}
        >
          <FoundationIcon name="burn" size="xs" color={theme.color.icon.accent} decorative />
          <Text
            role="control"
            size="sm"
            color="accent"
            accessibilityLabel={text.nutrition.food.streak(streak)}
          >
            {String(streak)}
          </Text>
        </View>
        <IconButton
          icon="history"
          accessibilityLabel={text.nutrition.food.history}
          onPress={() => router.push('/nutrition/history')}
        />
        <IconButton
          icon="target"
          accessibilityLabel={text.nutrition.food.myGoal}
          onPress={() => router.push('/nutrition/goal')}
        />
      </View>

      {/* The day the strip has picked, over it: the title is the tab's, like in the others. */}
      <Text role="control" size="lg" style={styles.day} accessibilityRole="header">
        {dayTitle(day, today, locale)}
      </Text>

      <View style={styles.week}>
        {Array.from({ length: 7 }, (_, index) => {
          const date = plusDays(monday, index)
          const logged = (week.find((one) => one.local_date === date)?.meal_count ?? 0) > 0
          const picked = date === day
          const future = date > today
          return (
            <Pressable
              key={date}
              accessibilityRole="button"
              accessibilityState={{ selected: picked, disabled: future }}
              accessibilityLabel={dayTitle(date, today, locale)}
              disabled={future}
              onPress={() => setDay(date)}
              style={styles.weekDay}
            >
              <Text role="eyebrow" size="2xs" color="muted">
                {text.nutrition.weekdayLetters[(index + 1) % 7]}
              </Text>
              <View
                style={[
                  styles.weekNumber,
                  {
                    backgroundColor: picked ? theme.color.icon.accent : 'transparent',
                    borderColor: picked ? 'transparent' : theme.color.border.subtle,
                    opacity: future ? 0.4 : 1,
                  },
                ]}
              >
                <Text role="control" size="sm" color={picked ? 'inverse' : 'primary'}>
                  {String(Number(date.slice(8)))}
                </Text>
              </View>
              <View
                style={[
                  styles.weekDot,
                  { backgroundColor: logged ? theme.color.icon.accent : 'transparent' },
                ]}
              />
            </Pressable>
          )
        })}
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: contentAboveDock(insets.bottom, Platform.OS) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {readFailed ? (
          <RetryAlert
            message={text.nutrition.food.readFailed}
            onRetry={retry}
            retrying={retrying}
          />
        ) : null}
        {failure ? <InlineAlert message={failure} onDismiss={() => setFailure(undefined)} /> : null}

        {pending ? (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({ pathname: '/nutrition/proposal/[id]', params: { id: pending.id } })
            }
            style={[
              styles.proposal,
              {
                backgroundColor: theme.color.background.surface,
                borderColor: theme.color.border.accent,
              },
            ]}
          >
            <FoundationIcon name="target" size="sm" color={theme.color.icon.accent} decorative />
            <Text role="body" size="sm" style={styles.grow}>
              {text.nutrition.food.proposes(
                proposerOf(pending.author, text.nutrition.food.yourProfessional),
              )}
            </Text>
            <FoundationIcon name="next" size="xs" color={theme.color.icon.secondary} decorative />
          </Pressable>
        ) : null}

        {drawn === day ? (
          <>
            <EnergyCard
              goal={energy}
              eaten={eatenEnergy}
              onToday={day === today}
              onSetGoal={() => router.push('/nutrition/goal')}
            />

            <MacroCards summary={summary} target={target} />

            <AssistantMealLine
              day={{
                onToday: day === today,
                goal: {
                  protein: target('protein'),
                  energy,
                  carbohydrates: target('carbohydrates'),
                  fat: target('fat'),
                },
                eaten: {
                  protein: eatenFor(summary, 'protein'),
                  energy: eatenEnergy,
                  carbohydrates: eatenFor(summary, 'carbohydrates'),
                  fat: eatenFor(summary, 'fat'),
                },
                type: prompt.type,
              }}
            />

            <View style={styles.line}>
              {line.map((entry) =>
                entry.kind === 'meal' ? (
                  <LineRow key={entry.meal.id} time={clock(entry.at, timeZone)}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        router.push({
                          pathname: '/nutrition/[mealId]',
                          params: { mealId: entry.meal.id },
                        })
                      }
                      style={[
                        styles.mealCard,
                        {
                          backgroundColor: theme.color.background.surface,
                          borderColor: theme.color.border.subtle,
                        },
                      ]}
                    >
                      <MealThumb meal={entry.meal} size={64} />
                      <View style={styles.grow}>
                        <View style={styles.mealHead}>
                          <Text role="control" size="lg">
                            {text.nutrition.meals[entry.meal.meal_type]}
                          </Text>
                          {mealTotals(entry.meal.items).energy !== undefined ? (
                            <Text role="poster" tracking={FIGURE_TRACKING} size="lg">
                              {kcal(mealTotals(entry.meal.items).energy ?? 0, locale)}
                              <Text role="body" size="xs" color="muted">
                                {' kcal'}
                              </Text>
                            </Text>
                          ) : null}
                        </View>
                        <MacroDots totals={mealTotals(entry.meal.items)} />
                        <Text role="body" size="xs" color="muted">
                          {text.nutrition.food.foods(entry.meal.items.length)}
                        </Text>
                        <PhotoRetry mealId={entry.meal.id} />
                      </View>
                    </Pressable>
                  </LineRow>
                ) : (
                  <LineRow
                    key={entry.workout.executed_session_id}
                    time={clock(entry.at, timeZone)}
                    accent
                  >
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        router.push({
                          pathname: '/history/[executionId]',
                          params: { executionId: entry.workout.executed_session_id },
                        })
                      }
                      style={[
                        styles.workout,
                        {
                          backgroundColor: withAlpha(theme.color.icon.accent, 0.08),
                          borderColor: withAlpha(theme.color.icon.accent, 0.25),
                        },
                      ]}
                    >
                      <View style={styles.grow}>
                        <Text role="control" size="md">
                          {entry.workout.title ?? text.nutrition.food.freeWorkout}
                        </Text>
                        <Text role="body" size="sm" color="accent">
                          {text.nutrition.food.workoutLine(
                            trainedLabel(entry.workout.duration_seconds),
                            entry.workout.work_sets,
                          )}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.workoutTag,
                          { borderColor: withAlpha(theme.color.icon.accent, 1 / 3) },
                        ]}
                      >
                        <FoundationIcon
                          name="training"
                          size="xs"
                          color={theme.color.icon.accent}
                          decorative
                        />
                        <Text role="control" size="xs" color="accent">
                          {text.nutrition.food.workout}
                        </Text>
                      </View>
                    </Pressable>
                  </LineRow>
                ),
              )}

              <LineRow
                time={
                  day === today
                    ? clock(new Date().toISOString(), timeZone)
                    : text.nutrition.food.add
                }
                accent={day === today}
              >
                <Pressable
                  accessibilityRole="button"
                  onPress={() => log(day === today ? prompt.type : undefined)}
                  style={[
                    styles.prompt,
                    // Lighter than a logged meal: a card still waiting to be filled (R-0).
                    {
                      backgroundColor: withAlpha(theme.color.text.primary, 0.03),
                      borderColor: withAlpha(theme.color.text.primary, 0.18),
                    },
                  ]}
                >
                  <View style={styles.grow}>
                    <Text role="control" size="md">
                      {day === today ? prompt.title : text.nutrition.food.logMeal}
                    </Text>
                    {day === today && prompt.detail ? (
                      <Text role="body" size="sm" color="secondary">
                        {prompt.detail}
                      </Text>
                    ) : null}
                  </View>
                  {day === today ? (
                    <PulsingPlus>
                      <FoundationIcon
                        name="add"
                        size="md"
                        color={theme.color.text.inverse}
                        decorative
                      />
                    </PulsingPlus>
                  ) : (
                    <View style={[styles.plus, { backgroundColor: theme.color.icon.accent }]}>
                      <FoundationIcon
                        name="add"
                        size="md"
                        color={theme.color.text.inverse}
                        decorative
                      />
                    </View>
                  )}
                </Pressable>
              </LineRow>
            </View>
          </>
        ) : readFailed ? null : (
          <FoodLoading label={text.nutrition.food.loading} />
        )}
      </ScrollView>
      {saved ? (
        <Animated.View
          entering={FadeInDown.duration(240).reduceMotion(ReduceMotion.System)}
          exiting={FadeOut.duration(160)}
          style={[
            styles.saved,
            // Above the bar, never behind it: the bar stands on the safe area, so must this.
            {
              bottom: aboveDock(insets.bottom, Platform.OS),
              backgroundColor: theme.color.status.success,
            },
          ]}
          accessibilityLiveRegion="polite"
        >
          <FoundationIcon name="success" size="sm" color={theme.color.text.inverse} decorative />
          <Text role="control" size="md" color="inverse" style={styles.grow}>
            {`${text.nutrition.mealSaved(saved.type)}${saved.kcal === null ? '' : ` · ${String(Math.round(saved.kcal))} kcal`}`}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={text.nutrition.undoMeal(saved.type)}
            onPress={() => undo(saved)}
            hitSlop={10}
          >
            <Text role="control" size="md" color="inverse">
              {text.nutrition.food.undo}
            </Text>
          </Pressable>
        </Animated.View>
      ) : null}
    </Screen>
  )
}

const proposerOf = (author: Goals['proposals'][number]['author'], fallback: string) =>
  ('display_name' in author && typeof author.display_name === 'string'
    ? author.display_name
    : null) ?? fallback

function EnergyCard({
  goal,
  eaten,
  onToday,
  onSetGoal,
}: {
  readonly goal: GoalTarget | undefined
  readonly eaten: number
  /** Another day reads «Consumido», never «Consumido hoy». */
  readonly onToday: boolean
  readonly onSetGoal: () => void
}) {
  const locale = useLocale()
  const text = useText().nutrition.food
  const theme = useTheme()
  const remaining = goal ? remainingFor(goal, eaten) : null
  const range = goal ? rangeProgress(goal, eaten) : null
  if (goal && range) return <RangeEnergyCard goal={goal} eaten={eaten} range={range} />
  return (
    <View
      style={[
        styles.energy,
        { backgroundColor: theme.color.background.surface, borderColor: theme.color.border.subtle },
      ]}
    >
      <CardGlow />
      <View style={styles.grow}>
        <View style={styles.energyFigure}>
          <Text role="display" tracking={FIGURE_TRACKING} size="5xl" style={styles.energyNumber}>
            {kcal(remaining ? remaining.left : eaten, locale)}
          </Text>
          <Text role="control" size="md" color="secondary" style={styles.energyUnit}>
            kcal
          </Text>
        </View>
        <Text role="body" size="md">
          {remaining
            ? onToday
              ? text.leftToday
              : text.left
            : onToday
              ? text.eatenToday
              : text.eaten}
        </Text>
        {goal ? (
          <Text role="body" size="sm" color="muted">
            {text.eatenAndGoal(kcal(eaten, locale), goalFigure(goal, locale).label)}
          </Text>
        ) : (
          <Pressable accessibilityRole="button" onPress={onSetGoal} hitSlop={8}>
            <Text role="control" size="sm" color="accent">
              {text.setGoal}
            </Text>
          </Pressable>
        )}
      </View>
      {remaining ? (
        <Ring size={104} stroke={10} share={remaining.share} color={theme.color.icon.accent}>
          <Text role="poster" tracking={FIGURE_TRACKING} size="xl">
            {`${String(Math.round(remaining.share * 100))}%`}
          </Text>
          <Text role="body" size="xs" color="muted">
            {text.eaten}
          </Text>
        </Ring>
      ) : null}
    </View>
  )
}

/** Under a meal whose photo could not go up: says so, and sends it again. */
function PhotoRetry({ mealId }: { readonly mealId: string }) {
  const text = useText().nutrition.food
  const state = useMealPhoto(mealId)
  if (state?.kind !== 'failed') return null
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text.photoRetryLabel}
      hitSlop={8}
      onPress={() => void mealPhotos.retry(mealId)}
    >
      <Text role="control" size="xs" color="accent">
        {text.photoRetry}
      </Text>
    </Pressable>
  )
}

/** Three cards a page: the macros, then fibre and water. */
function MacroCards({
  summary,
  target,
}: {
  readonly summary: DailySummary | undefined
  readonly target: (code: NutrientCode) => GoalTarget | undefined
}) {
  const locale = useLocale()
  const text = useText()
  const theme = useTheme()
  const { width } = useWindowDimensions()
  const pages: readonly (readonly NutrientCode[])[] = [
    ['protein', 'carbohydrates', 'fat'],
    ['fiber', 'water'],
  ]
  const pageWidth = width - 40
  // The dots follow the finger, as the routine carousel's on Hoy do: tied to the end of
  // the momentum, the mark jumped only once the cards had already stopped.
  const at = useSharedValue(0)
  const follow = useAnimatedScrollHandler((event) => {
    at.set(event.contentOffset.x / pageWidth)
  })
  const [page, setPage] = useState(0)
  useAnimatedReaction(
    () => Math.round(at.get()),
    (now, before) => {
      if (now !== before) scheduleOnRN(setPage, now)
    },
  )
  return (
    <View style={styles.macros}>
      <Animated.ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={follow}
        scrollEventThrottle={16}
        style={{ width: pageWidth }}
      >
        {pages.map((codes) => (
          <View key={codes.join()} style={[styles.macroPage, { width: pageWidth }]}>
            {codes.map((code) => {
              const goal = target(code)
              const eaten = eatenFor(summary, code)
              const unit = code === 'water' ? 'ml' : 'g'
              const remaining = goal ? remainingFor(goal, eaten) : null
              return (
                <View
                  key={code}
                  style={[
                    styles.macro,
                    {
                      backgroundColor: theme.color.background.surface,
                      borderColor: theme.color.border.subtle,
                    },
                  ]}
                >
                  <View style={styles.macroTop}>
                    {/* What was eaten, always: «restante» beside a goal read as the goal itself. */}
                    <Text role="poster" tracking={FIGURE_TRACKING} size="2xl">
                      {String(Math.round(eaten))}
                      <Text role="body" size="xs" color="muted">{` ${unit}`}</Text>
                    </Text>
                    <Ring
                      size={36}
                      stroke={4}
                      share={remaining?.share ?? 0}
                      color={macroColor(theme, code)}
                    />
                  </View>
                  <Text
                    role="control"
                    size="xs"
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                    style={{ color: macroColor(theme, code) }}
                  >
                    {text.nutrition.nutrientsShort[code]}
                  </Text>
                  <Text role="body" size="xs" color="muted">
                    {goalLine(goal, unit, locale)}
                  </Text>
                </View>
              )
            })}
          </View>
        ))}
      </Animated.ScrollView>
      <PageDots
        count={pages.length}
        active={page}
        at={at}
        accessibilityLabel={text.nutrition.food.page(page + 1, pages.length)}
      />
    </View>
  )
}

function LineRow({
  time,
  accent = false,
  children,
}: {
  readonly time: string
  readonly accent?: boolean
  readonly children: React.ReactNode
}) {
  const theme = useTheme()
  const periods = useText().session.time
  // A clock reads in twelve hours with its half of the day beneath; «Añadir» reads as it is.
  const shown = /^\d{2}:\d{2}$/.test(time) ? twelveHour(time, periods) : null
  return (
    <View style={styles.lineRow}>
      <View style={styles.lineTime}>
        <View style={styles.lineClock}>
          <Text
            role="poster"
            tracking={FIGURE_TRACKING}
            size="md"
            color={accent ? 'accent' : 'secondary'}
          >
            {shown ? shown.time : time}
          </Text>
          {shown ? (
            <Text role="body" size="2xs" color={accent ? 'accent' : 'muted'}>
              {shown.period}
            </Text>
          ) : null}
        </View>
        <View
          style={[
            styles.node,
            {
              borderColor: accent ? theme.color.icon.accent : theme.color.border.default,
              backgroundColor: accent ? theme.color.icon.accent : theme.color.background.canvas,
            },
          ]}
        />
      </View>
      <View style={styles.grow}>{children}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  saved: {
    position: 'absolute',
    left: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 24,
    paddingTop: 6,
    paddingBottom: 12,
  },
  headerTitle: { flex: 1 },
  day: { paddingHorizontal: 24, paddingBottom: 10 },
  streak: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  unread: { opacity: 0 },
  week: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  weekDay: { alignItems: 'center', gap: 4, minWidth: 40 },
  weekNumber: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekDot: { width: 5, height: 5, borderRadius: 3 },
  content: { paddingHorizontal: 20, gap: 14 },
  proposal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  energy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    overflow: 'hidden',
  },
  energyFigure: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  energyNumber: { paddingRight: 4 },
  energyUnit: { paddingBottom: 8 },
  macros: { gap: 8, alignItems: 'center' },
  macroPage: { flexDirection: 'row', gap: 10 },
  macro: { flex: 1, borderRadius: 18, borderWidth: 1, padding: 12, gap: 4 },
  macroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  line: { gap: 12, paddingTop: 4 },
  lineRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  lineTime: {
    width: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  lineClock: { alignItems: 'flex-end' },
  node: { width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  mealCard: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    padding: 10,
  },
  mealHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  workout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  workoutTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  prompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
  },
  plus: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, gap: 4 },
})
