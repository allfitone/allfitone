/**
 * Inicio — HU-SP-089. The centre of the bar and where the app opens.
 *
 * **It is the summary of the whole day, not the training screen** (TECH-455). It opened
 * on a photograph the height of the screen, so somebody who came to log a meal, or whose
 * session was done, met training again. Now today is one card with a line for training
 * and a line for food, the week joins both over the same seven days, and what the
 * assistant noted closes the page. The week's cards, free training, the catalogue and the
 * figures are in Entrenamiento, one touch away on the line.
 *
 * **The order is who has to answer.** What only she can answer goes first (an invitation,
 * a request to see her data), because it expires; then today, the week and the note.
 *
 * **It never opens empty.** Without a programme the line offers to choose one, without a
 * goal the food line offers to set it, and a week with nothing in it is drawn with no
 * count beside it.
 *
 * **Nothing on this screen is invented.** A figure nobody answered is left out rather
 * than filled with a plausible number, and each line waits for its own answer: food that
 * fails to load takes nothing else with it.
 */

import { Button } from '@allfitone/react-native/button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { noteForHome } from '../../src/client/assistant-said'
import { contentAboveDock } from '../../src/client/dock'
import { mondayOf } from '../../src/client/history'
import { foodWeek, homeFood } from '../../src/client/home-food'
import { finishedLine, homeLine, sessionCount } from '../../src/client/home-line'
import { routineOfVersion } from '../../src/client/library'
import { plusDays, utcDay } from '../../src/client/local-day'
import { eatenFor, type DailySummary, type GoalTarget } from '../../src/client/nutrition'
import { createSpaceNutritionFlow } from '../../src/client/nutrition-transport'
import type { MyProgram } from '../../src/client/programs'
import { createSpaceProgramFlow } from '../../src/client/programs-transport'
import { keepIfSame } from '../../src/client/same-answer'
import { askForWeek } from '../../src/client/train-visit'
import { AssistantNoteLine } from '../../src/components/assistant-note-line'
import { PendingInvitationCard, PendingScopeRequestCards } from '../../src/components/gym-ui'
import {
  FoodLine,
  HomeWeekCard,
  LineLoading,
  TodayCard,
  TrainingLine,
} from '../../src/components/home-today'
import { CardLoading } from '../../src/components/loading-shapes'
import { NoticesBell } from '../../src/components/notices-ui'
import { RetryAlert } from '../../src/components/retry-alert'
import { useSessionEnded } from '../../src/components/session-ended-frame'
import { ENTRANCE_MS } from '../../src/components/tab-entrance'
import { useTrainingDay } from '../../src/components/training-day'
import { useSessionStart } from '../../src/components/use-session-start'
import { useLocale, useText } from '../../src/i18n/use-text'

/** Her energy: the days of this week, and the goal today is read against when she has one. */
interface Food {
  readonly days: readonly DailySummary[]
  readonly goal: GoalTarget | undefined
}

/** What the card of the week will stand, with its two tracks. */
const WEEK_HEIGHT = 144

export default function Home() {
  const router = useRouter()
  const text = useText()
  const words = text.training.today
  const locale = useLocale()
  const insets = useSafeAreaInsets()
  const training = useTrainingDay()
  const { cards, date, day, expired, failure, plan, routines, timezone, today, week } = training
  const { starting, failed: startFailed, start } = useSessionStart(training)
  const nutrition = useMemo(() => createSpaceNutritionFlow(), [])
  const programs = useMemo(() => createSpaceProgramFlow(), [])
  const ended = useSessionEnded()

  const [food, setFood] = useState<Food | undefined>(undefined)
  const [foodFailed, setFoodFailed] = useState(false)
  /** Bumped by «Reintentar», which asks for the whole screen again and not only for training. */
  const [attempt, setAttempt] = useState(0)
  const readOnce = useRef(false)

  // Re-read on every visit, like the day of training: a meal is logged on another screen.
  useFocusEffect(
    useCallback(() => {
      let active = true
      const monday = mondayOf(date.iso)
      const read = () => {
        readOnce.current = true
        Promise.all([
          nutrition.readDays(monday, plusDays(monday, 6), timezone),
          nutrition.readGoals(),
        ])
          .then(([page, goals]) => {
            if (!active) return
            const goal = goals.active?.targets.find((one) => one.nutrient_code === 'energy')
            setFood((held) => keepIfSame(held, { days: page.data, goal }))
            setFoodFailed(false)
          })
          .catch(() => active && setFoodFailed(true))
      }
      // Coming back, the redraw waits for the screen to finish arriving.
      const timer = setTimeout(read, readOnce.current ? ENTRANCE_MS : 0)
      return () => {
        active = false
        clearTimeout(timer)
      }
      // `attempt` is only here so that «Reintentar» asks again.
    }, [nutrition, timezone, date, attempt]),
  )

  const retry = () => {
    training.retry()
    setAttempt((count) => count + 1)
  }

  // A programme that has not started has no routine of today to show: it wears its own cover.
  const [mine, setMine] = useState<readonly MyProgram[] | undefined>(undefined)
  const upcoming = day.kind === 'upcoming' ? plan?.assignment_id : undefined
  useEffect(() => {
    if (upcoming === undefined) return undefined
    let active = true
    programs
      .readMyPrograms()
      .then((list) => active && setMine(list))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [programs, upcoming])

  // A line on its own under the greeting, so it opens with a capital.
  const dateLine = useMemo(() => {
    const now = utcDay(date.iso)
    return words.date(now.getUTCDay(), now.getUTCDate(), now.getUTCMonth())
  }, [words, date])

  const line = homeLine(
    {
      day,
      cards,
      open: today?.open_session ?? null,
      todayIso: date.iso,
      programTitle: plan?.program_title,
    },
    locale,
  )
  const coverUrl =
    line?.mark === 'programme'
      ? (mine?.find((one) => one.assignment_id === upcoming)?.cover_url ?? null)
      : (routineOfVersion(routines ?? [], line?.version ?? null)?.cover_url ??
        line?.coverUrl ??
        null)
  const openTraining = () => {
    askForWeek()
    router.navigate('/train')
  }
  const openLine = () => {
    if (line?.opens.kind === 'summary') {
      const { executionId } = line.opens
      router.push({ pathname: '/history/[executionId]', params: { executionId } })
    } else openTraining()
  }
  const act = () => {
    if (line?.action?.kind === 'resume') router.push(`/session/${line.action.executionId}`)
    else if (line?.action) start(line.action.card)
  }

  // A read that failed is no longer on its way: what is drawn stays, and nothing else waits.
  const stopped = failure !== undefined || expired
  const trainingLoading = line === undefined && !stopped
  const foodLoading = food === undefined && !foodFailed && !expired
  const eaten = eatenFor(
    food?.days.find((one) => one.local_date === date.iso),
    'energy',
  )

  return (
    <Screen edges={['top']} padded={false}>
      {/* **The greeting does not scroll away.** Who she is and what day it is stay true
          whatever she looks at below. */}
      <View style={styles.header}>
        <View style={styles.greeting}>
          <Text role="control" size="2xl" accessibilityRole="header">
            {words.hello(today?.profile.given_name ?? '')}
          </Text>
          <Text role="body" size="sm" color="muted">
            {dateLine}
          </Text>
        </View>
        <NoticesBell />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          // Clear of the floating bar, which stands on Android's navigation bar (TECH-407).
          { paddingBottom: contentAboveDock(insets.bottom, Platform.OS) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Above everything: only she can answer them, and they expire. */}
        <PendingInvitationCard />
        <PendingScopeRequestCards />

        {failure ? (
          <RetryAlert
            message={failure === 'week' ? words.failure.week : words.failure.read}
            onRetry={retry}
            retrying={training.retrying}
          />
        ) : null}
        {/* The app-wide notice says it when the renewal was refused; this one is for the rest. */}
        {expired && !ended ? (
          <>
            <InlineAlert message={text.training.expired} />
            <Button label={words.signIn} onPress={() => router.replace('/sign-in')} />
          </>
        ) : null}
        {startFailed ? <InlineAlert message={words.failure.start} /> : null}

        {line || trainingLoading || food || foodLoading ? (
          <View style={styles.section}>
            <Text role="control" size="lg" accessibilityRole="header">
              {words.dayHeading}
            </Text>
            <TodayCard>
              {line ? (
                <TrainingLine
                  line={line}
                  coverUrl={coverUrl}
                  starting={starting !== undefined}
                  onOpen={openLine}
                  onAct={act}
                />
              ) : trainingLoading ? (
                <LineLoading label={words.loading} />
              ) : null}
              {/* The session that closed the programme keeps its own line, and this is news. */}
              {plan?.finished && day.kind === 'done' ? (
                <TrainingLine
                  line={finishedLine(plan.program_title, locale)}
                  coverUrl={null}
                  starting={false}
                  onOpen={openTraining}
                  onAct={openTraining}
                />
              ) : null}
              {food ? (
                <FoodLine
                  food={homeFood(food.goal, eaten, locale)}
                  onOpen={() => router.navigate('/food')}
                  onLog={() =>
                    router.push({ pathname: '/nutrition/capture', params: { day: date.iso } })
                  }
                  onSetGoal={() => router.push('/nutrition/goal')}
                />
              ) : foodLoading ? (
                <LineLoading label={text.nutrition.food.loading} />
              ) : null}
            </TodayCard>
          </View>
        ) : null}

        {today || !stopped ? (
          <View style={styles.section}>
            <Text role="control" size="lg" accessibilityRole="header">
              {words.weekHeading}
            </Text>
            {today ? (
              <HomeWeekCard
                training={week}
                sessions={sessionCount(today.week, week.sessions, locale)}
                food={food ? foodWeek(food.days, date.iso) : undefined}
              />
            ) : (
              <CardLoading height={WEEK_HEIGHT} label={words.loading} />
            )}
          </View>
        ) : null}

        {/* Silent when the assistant noted nothing, so most days it is not here. */}
        <AssistantNoteLine pick={noteForHome} testID="assistant-home-note" />
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 24 },
  greeting: { flex: 1, gap: 4 },
  content: { gap: 20, paddingHorizontal: 24, paddingTop: 20 },
  section: { gap: 12 },
})
