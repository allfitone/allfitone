/**
 * Inicio — HU-SP-100 and HU-SP-089. The centre of the bar and where the app opens.
 *
 * One route, two screens, because it is one question: what am I doing today.
 *
 * **Without a programme it is the first day**: the catalogue, and choosing is the main
 * thing on offer, beside writing her own and training off any plan.
 *
 * **With a programme it answers the day, in one order.** What only she can answer
 * (an invitation, a request to see her data); what the assistant noted; the session;
 * today's food in one row; the week. `home-day.ts` decides what the session block is:
 * the week's carousel when there is something to start or continue, the same card
 * saying «Hecha hoy» once it is done, a programme that has not started with the day it
 * starts, or a rest day that names what follows. The screen used to draw the week and
 * leave the day to be worked out, and a programme starting on Monday read as
 * «Semana libre».
 *
 * **Training off the plan follows the day.** When nothing can be started today it
 * sits right under the session block, because it is then the one way to train; when
 * there is a session, it waits at the end.
 *
 * **The history left for Progreso**, which has its own tab again. Inicio keeps what
 * is about today and this week.
 *
 * **Nothing on this screen is invented.** A figure nobody answered is left out rather
 * than filled with a plausible number: the food row waits for its read, and a server
 * that does not yet name the next session leaves the line unwritten.
 *
 * **Two blurred panels, against the Design System's budget of one.** The dock and the
 * bell both ask for glass on the canvas, and the bell is 42 points across; the cost is
 * a fraction of the dock's and the alternative — a solid chip on a photograph — reads
 * as a sticker. Worth knowing before a third one is added.
 */

import { Button } from '@allfitone/react-native/button'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Screen } from '@allfitone/react-native/screen'
import { Sheet } from '@allfitone/react-native/sheet'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useFocusEffect, useRouter } from 'expo-router'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import Animated, {
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useSharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FoundationIcon } from '@allfitone/react-native/icons'
import { semanticSpacing } from '@allfitone/react-native/tokens'

import { ApiError } from '../../src/client'
import { createSpaceExecutionFlow } from '../../src/client/execution-transport'
import { keepIfSame } from '../../src/client/same-answer'
import { RetryAlert } from '../../src/components/retry-alert'
import { useSessionEnded } from '../../src/components/session-ended-frame'
import { ENTRANCE_MS } from '../../src/components/tab-entrance'
import type { Today as TodayPayload } from '../../src/client/execution'
import { createSpaceProgramFlow } from '../../src/client/programs-transport'
import type { ProgramCatalogue } from '../../src/client/programs'
import {
  catalogueList,
  type ProgramSummary,
  type TrainingProfile,
} from '../../src/client/program-catalogue'
import { noteForHome } from '../../src/client/assistant-said'
import { recordsLine, type HistoryItem } from '../../src/client/history'
import { dayAhead, doneDetail, homeDay, homeWeek } from '../../src/client/home-day'
import { homeFood } from '../../src/client/home-food'
import { eatenFor, type GoalTarget } from '../../src/client/nutrition'
import { createSpaceNutritionFlow } from '../../src/client/nutrition-transport'
import { deviceTimezone } from '../../src/client/timezone'
import { createStartedSessions } from '../../src/client/started-sessions'
import { programmeOf } from '../../src/client/today-programme'
import { createSpaceContentFlow } from '../../src/client/content-transport'
import { readMuscleTerms } from '../../src/client/exercise-library'
import type { MuscleTerm, MyRoutine } from '../../src/client/content'
import type { MyProgram, WeekPlan } from '../../src/client/programs'
import { routineFigures, routineOfVersion } from '../../src/client/library'
import {
  cardsFor as weekCards,
  dayChip,
  firstCardShown,
  heldNotice,
  lastTimeShown,
  startable,
  startLabel,
  type RoutineCard,
} from '../../src/client/week-plan'
import { todayWithout, weekWithout } from '../../src/client/open-session'
import { closeSession } from '../../src/client/session-close'
import { openFor } from '../../src/client/session-form'
import { forgetSessionCopy } from '../../src/client/session-copies'
import { utcDay } from '../../src/client/local-day'
import { AssistantNoteLine } from '../../src/components/assistant-note-line'
import { PendingInvitationCard, PendingScopeRequestCards } from '../../src/components/gym-ui'
import { CARD_SHORT, CARD_TALL, HomeCard } from '../../src/components/home-card'
import {
  DoneCard,
  HomeFoodRow,
  NextLine,
  RestCard,
  UpcomingCard,
  WeekSummary,
} from '../../src/components/home-day'
import { CarouselLoading, TodayLoading } from '../../src/components/loading-shapes'
import { NoticesBell } from '../../src/components/notices-ui'
import { OfferRow } from '../../src/components/offer-row'
import { PHOTO_COVER } from '../../src/client/routine-cover'
import { aboveDock, contentAboveDock } from '../../src/client/dock'
import { PageDots } from '@allfitone/react-native/page-dots'
import { ProgramPoster } from '../../src/components/program-poster'
import { useLocalDay } from '../../src/components/use-local-day'
import { useLocale, useText } from '../../src/i18n/use-text'
import { useUnits } from '../../src/units/use-units'

/** Her latest sessions, enough to hold a whole week of them: the week's days are lit from these. */
const HOME_HISTORY = 14

/** Today's energy: what she ate, and the goal it is read against when she has one. */
interface FoodToday {
  readonly eaten: number
  readonly goal: GoalTarget | undefined
}

type Failure = 'expired' | 'read' | 'week' | 'start'

/** El margen de la pantalla cuando hay programa. El carrusel lo sangra para asomar. */
const GUTTER = 24

/**
 * El margen del propio carrusel y lo que deja ver de la siguiente.
 *
 * Más estrecho que el de la pantalla: la tarjeta es lo que hay que mirar, y ganarle
 * ocho puntos a cada lado se nota. Los treinta de la derecha son lo que dice que hay
 * más semana; con menos, la tarjeta parece una sola y el carrusel se pierde.
 */
const DECK_GUTTER = 16
const PEEK = 30

/** Lo que separa una tarjeta de la siguiente. */
const CARD_GAP = 12
/** What the in-progress session's bar adds above the tab bar. */
const SESSION_BAR = 72

/** Y lo más ancha que se deja, para que en una tableta no se estire sin fin. */
const CARD_MAX = 420

export default function Today() {
  const router = useRouter()
  const text = useText()
  const words = text.training.today
  const insets = useSafeAreaInsets()
  const programs = useMemo(() => createSpaceProgramFlow(), [])
  const content = useMemo(() => createSpaceContentFlow(), [])
  const training = useMemo(() => createSpaceExecutionFlow(), [])
  const nutrition = useMemo(() => createSpaceNutritionFlow(), [])
  const timezone = useMemo(() => deviceTimezone(), [])
  // Kept current: the tab stays mounted, and a day read once would be yesterday's by morning.
  const { iso: todayIso, programDay: todayIs } = useLocalDay(timezone)
  const started = useMemo(() => createStartedSessions(), [])
  const locale = useLocale()
  const { mass } = useUnits()

  const [today, setToday] = useState<TodayPayload | undefined>(undefined)
  /** The latest finished sessions: what was done today and which days were trained. */
  const [recent, setRecent] = useState<readonly HistoryItem[] | undefined>(undefined)
  /** The history did not answer: the day stops waiting for it and falls back to the week. */
  const [historyFailed, setHistoryFailed] = useState(false)
  const [food, setFood] = useState<FoodToday | undefined>(undefined)
  /** Her programmes, read only for one that has not started: it says whose it is and how long. */
  const [mine, setMine] = useState<readonly MyProgram[] | undefined>(undefined)
  const [catalogue, setCatalogue] = useState<ProgramCatalogue | undefined>(undefined)
  // La semana y la biblioteca, que es de donde sale el carrusel: la agenda dice qué
  // sesiones hay y la biblioteca con qué portada se dibuja cada una.
  const [plan, setPlan] = useState<WeekPlan | undefined>(undefined)
  const [routines, setRoutines] = useState<readonly MyRoutine[]>([])
  const [muscles, setMuscles] = useState<readonly MuscleTerm[] | undefined>(undefined)
  const [sessionExpired, setSessionExpired] = useState(false)
  const ended = useSessionEnded()
  const [starting, setStarting] = useState<string | undefined>(undefined)
  const [failure, setFailure] = useState<Failure | undefined>(undefined)
  /** Bumped by «Reintentar»: a new value is a new focus effect, which reads again. */
  const [attempt, setAttempt] = useState(0)
  const [retrying, setRetrying] = useState(false)
  /**
   * Si el catálogo está plegado o extendido, que es lo único que «Ver todos» cambia.
   *
   * Vive aquí y no en otra ruta: llevarse la elección a otra pantalla era hacer empezar
   * de nuevo a quien sólo quería ver dos más.
   */
  const [expanded, setExpanded] = useState(false)
  const readOnce = useRef(false)

  /**
   * Re-read every time this tab is looked at, and **never clear what is on screen
   * first**.
   *
   * The tabs stay mounted now, which is what stopped the content jumping — and it
   * also stopped them noticing that anything changed elsewhere: choosing a different
   * programme in Entrenar left Hoy showing the old one. Reloading on focus fixes that
   * without giving the jump back, because the previous answer stays drawn until the
   * new one lands. An empty state in between would be a lie: the data is not gone,
   * it is one request old.
   */
  useFocusEffect(
    useCallback(() => {
      let active = true

      // Coming back, the screen already shows the last answer: ask once it has finished
      // arriving, so the redraw does not land on top of the transition.
      const timer = setTimeout(read, readOnce.current ? ENTRANCE_MS : 0)
      readOnce.current = true

      function read() {
        // Asked alongside today and not after it: most people have a programme, and
        // waiting for today to say so cost a round trip. Without one, they go unused.
        //
        // Each on its own and not in one `Promise.all`: the routines and the muscles only
        // dress the cards, and when the routines — the slow read — failed, they took the
        // week with them, so a person following a programme saw no session at all
        // (TECH-395). The week alone decides the carousel.
        const weekAskedAt = Date.now()
        const week = programs.readWeekPlan(timezone)
        const mine = content.readMyRoutines()
        // The muscles alone and not the whole library: the cards light them up, and the
        // library's four pages of movements cost seconds each in production (TECH-394).
        const covers = readMuscleTerms(content)
        const history = training.listHistory({ timezone, limit: HOME_HISTORY })
        for (const pending of [week, mine, covers, history]) pending.catch(() => undefined)

        // Whatever the programme: the row is about her day, and it stays silent if this fails.
        Promise.all([nutrition.readDays(todayIso, todayIso, timezone), nutrition.readGoals()])
          .then(([days, goals]) => {
            if (!active) return
            const summary = days.data.find((one) => one.local_date === todayIso)
            const goal = goals.active?.targets.find((one) => one.nutrient_code === 'energy')
            setFood((held) => keepIfSame(held, { eaten: eatenFor(summary, 'energy'), goal }))
          })
          .catch(() => undefined)

        training
          .readToday(timezone)
          .then((current) => {
            if (!active) return
            setToday((held) => keepIfSame(held, current))
            // A fresh answer retires an old failure to read; one about an action stays.
            setFailure((held) => (held === 'read' || held === 'week' ? undefined : held))
            // The catalogue is only read when there is a choice to make: somebody with a
            // program does not need twenty-four of them fetched behind their session.
            if (current.current_assignment === null) return programs.readCatalogue()
            void week
              .then((plan) => {
                if (!active) return
                setPlan((held) => keepIfSame(held, plan))
                started.settle(weekAskedAt)
              })
              .catch((cause: unknown) => {
                if (!active) return
                const expired = cause instanceof ApiError && cause.failure === 'unauthenticated'
                if (expired) setSessionExpired(true)
                setFailure(expired ? 'expired' : 'week')
              })
            void mine
              .then((list) => active && setRoutines((held) => keepIfSame(held, list)))
              .catch(() => undefined)
            void covers.then((read) => active && setMuscles(read)).catch(() => undefined)
            // Apart from the rest: a history that fails to load must not take the week with it.
            // Nor read as empty: what is drawn stays, and the day stops waiting for it.
            void history
              .then((page) => {
                if (!active) return
                setRecent((held) => keepIfSame(held, page.data))
                setHistoryFailed(false)
              })
              .catch(() => active && setHistoryFailed(true))
            return undefined
          })
          .then((available) => {
            if (active && available) setCatalogue((held) => keepIfSame(held, available))
          })
          .catch((cause: unknown) => {
            if (!active) return
            if (cause instanceof ApiError && cause.failure === 'unauthenticated') {
              setSessionExpired(true)
              setFailure('expired')
              return
            }
            setFailure('read')
          })
          .finally(() => {
            if (active) setRetrying(false)
          })
      }

      return () => {
        active = false
        clearTimeout(timer)
      }
      // `attempt` is read by nothing inside: it is here so «Reintentar» runs this again.
      // And the day, so that a new one reads again: every answer here is about today.
    }, [content, nutrition, programs, started, training, timezone, attempt, todayIso]),
  )

  const retry = () => {
    if (retrying) return
    setRetrying(true)
    setAttempt((count) => count + 1)
  }

  const profile: TrainingProfile = today?.profile ??
    catalogue?.profile ?? {
      given_name: '',
      primary_training_goal: null,
      training_experience: null,
      biological_sex: null,
      focus_areas: [],
    }
  const offered = useMemo(
    () => catalogueList(catalogue?.programs ?? [], profile, expanded),
    [catalogue?.programs, profile, expanded],
  )
  // A line on its own under the greeting, so it opens with a capital.
  const date = useMemo(() => {
    const now = utcDay(todayIso)
    return words.date(now.getUTCDay(), now.getUTCDate(), now.getUTCMonth())
  }, [words, todayIso])
  const assigned = today?.current_assignment ?? null
  // Only a read answer can say there is no programme; while it is on its way, there may be.
  const unassigned = programmeOf(today) === 'none'
  /**
   * Las tarjetas del carrusel: la semana, cada una con la rutina que es.
   *
   * **Se emparejan por la versión y no por el nombre.** La agenda dice qué sesión hay y
   * la biblioteca sabe con qué portada se dibuja; dos rutinas pueden llamarse igual, y
   * emparejarlas por el rótulo dibujaría la portada de la otra.
   */
  const week = useMemo(() => weekCards(plan, todayIs), [plan, todayIs])
  const weekly = useMemo(() => homeWeek(week, recent, todayIso), [week, recent, todayIso])
  const day = useMemo(
    () =>
      homeDay({
        programme: programmeOf(today),
        plan,
        cards: week,
        todayIso,
        startsOn: today?.current_assignment?.starts_on,
        trained: historyFailed ? (recent ?? []) : recent,
      }),
    [today, plan, week, todayIso, recent, historyFailed],
  )
  // Whose it is and how long it lasts live in her programmes, read only when it is drawn.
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
  // From Today and not from the week: it may be of another week or programme (TECH-421).
  const openSession = today?.open_session ?? null
  const openFree = today?.open_free_session_id ?? null
  const [startingFree, setStartingFree] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [discardFailed, setDiscardFailed] = useState(false)

  /**
   * The same `abandon` as inside the session, and what was recorded stays. The server's yes
   * takes the bar away; the reads after it only bring the screen up to date (TECH-460).
   */
  const discard = (executionId: string) => {
    setLeaving(true)
    setDiscardFailed(false)
    closeSession(
      'abandoned',
      () => training.abandon(executionId),
      () => training.readExecution(executionId).then((current) => current.execution_status),
    )
      .then(() => {
        forgetSessionCopy(executionId)
        setToday((held) => held && todayWithout(held, executionId))
        setPlan((held) => held && weekWithout(held, executionId))
        setDiscarding(false)
        setAttempt((count) => count + 1)
      })
      .catch(() => setDiscardFailed(true))
      .finally(() => setLeaving(false))
  }

  const keepTraining = () => {
    setDiscarding(false)
    setDiscardFailed(false)
  }

  /** Empezar la rutina de una tarjeta, o volver a la que quedó abierta. */
  const start = useCallback(
    (card: RoutineCard) => {
      if (!startable(card.state) || starting) return
      const open = card.routine.open_execution_id
      if (open) {
        router.push(`/session/${open}`)
        return
      }
      const planned = card.routine.planned_session_id
      setStarting(planned)
      started
        .open(planned, (id) => training.readExecution(id).then((one) => one.execution_status))
        .then(
          (again) =>
            again ??
            training.start(planned, timezone).then((id) => {
              started.remember(planned, id)
              return id
            }),
        )
        .then((id) => router.push(`/session/${id}`))
        .catch(() => setFailure('start'))
        .finally(() => setStarting(undefined))
    },
    [router, started, starting, training, timezone],
  )
  /** Training off the plan: back to the free session left open, or a new empty one. */
  const trainFree = useCallback(() => {
    if (openFree) {
      router.push(`/session/${openFree}`)
      return
    }
    if (startingFree) return
    setStartingFree(true)
    training
      .startFree(timezone)
      .then((id) => router.push(`/session/${id}`))
      .catch(() => setFailure('start'))
      .finally(() => setStartingFree(false))
  }, [openFree, router, startingFree, training, timezone])
  const openRoutine = useCallback(
    (templateId: string) => router.push(`/routines/${templateId}`),
    [router],
  )
  const openSummary = useCallback(
    (executionId: string) =>
      router.push({ pathname: '/history/[executionId]', params: { executionId } }),
    [router],
  )

  // A session done today is drawn on the card of the week it closed, when it closed one.
  const doneToday = day.kind === 'done' ? day.trained : undefined
  const doneCard = day.kind === 'done' ? day.card : null
  const doneInWeek = doneToday !== undefined && doneCard !== null
  const following =
    (day.kind === 'done' || day.kind === 'rest') && day.next
      ? { title: day.next.title, day: dayAhead(day.next.scheduled_on, todayIso, words) }
      : null
  const nextRoutine =
    day.kind === 'rest' && day.next
      ? routineOfVersion(routines, day.next.template_version_id)
      : undefined
  const program =
    day.kind === 'upcoming' && plan
      ? mine?.find((one) => one.assignment_id === plan.assignment_id)
      : undefined
  // Nothing of the plan can be started today, so training off it moves up.
  const freeFirst = day.kind === 'upcoming' || day.kind === 'rest' || day.kind === 'free'
  const freeRow = today ? (
    // Not before today answers: it is what says whether a free session is already
    // open, and without it a tap would start a second one.
    <OfferRow
      icon="freestyle"
      label={words.free}
      caption={openFree ? words.freeWaiting : words.freeOffer}
      captionColor={openFree ? 'accent' : 'muted'}
      tone="quiet"
      onPress={trainFree}
    />
  ) : null

  return (
    <Screen
      edges={unassigned ? ['top', 'bottom'] : []}
      style={unassigned ? undefined : styles.bare}
    >
      {/* Sin la fotografía de fondo que llevaba antes. `FIN-2b` no la tiene, y con el
          carrusel ya no hace falta: la imagen de esta pantalla es la portada de cada
          rutina, que sí dice cuál es. Una encima de otra eran dos fotografías peleando
          por el mismo texto. */}

      {/* **El saludo no se va con el scroll.** Es quién eres y qué día es: lo único de
          la pantalla que sigue siendo verdad mientras miras cualquier otra cosa, y lo
          que dice de quién es la aplicación cuando la abres. Vive fuera del `ScrollView`
          y por eso paga él mismo el área segura. */}
      <View
        style={[
          styles.header,
          unassigned
            ? null
            : { paddingHorizontal: 24, paddingTop: insets.top + semanticSpacing.screenTop },
        ]}
      >
        <View style={styles.greeting}>
          {/* En caja baja y en la cara de texto, no en la condensada en versalitas:
              es un saludo, y `FIN-2b` lo escribe como se escribe un saludo. */}
          <Text role="control" size="xl" accessibilityRole="header">
            {words.hello(profile.given_name)}
          </Text>
          {/* La fecha cuando hay algo que hacer hoy, y qué toca hacer cuando no lo hay:
              el primer día la fecha no dice nada y la frase sí. Y a un cuerpo mayor,
              porque una fecha se comprueba de reojo y una instrucción se lee. */}
          {unassigned ? (
            <Text role="body" size="md" color="secondary">
              {words.choosePlan}
            </Text>
          ) : (
            <Text role="body" size="sm" color="muted">
              {date}
            </Text>
          )}
        </View>
        <NoticesBell />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          unassigned ? null : { paddingHorizontal: 24, paddingTop: 20 },
          // Clear of the floating bar, which stands on Android's navigation bar: without
          // the inset, the last history row stayed under it (TECH-407).
          {
            paddingBottom:
              contentAboveDock(insets.bottom, Platform.OS) + (openSession ? SESSION_BAR : 0),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Above everything: only she can answer it, and it expires. */}
        {/* Without a programme the list starts flush under the greeting, so it gets air. */}
        <PendingInvitationCard style={unassigned ? styles.invitation : null} />
        <PendingScopeRequestCards style={unassigned ? styles.invitation : null} />

        {/* Silent when the assistant noted nothing, so most days it is not here. */}
        <AssistantNoteLine
          pick={noteForHome}
          testID="assistant-home-note"
          style={unassigned ? styles.invitation : null}
        />

        {/* The session block: one of these, as `home-day.ts` reads the day. The carousel
            is the week — a card per session, today's marked — and stays when today's is
            done, with that card saying how it went. */}
        {day.kind === 'session' || doneInWeek ? (
          <Carousel
            week={week}
            routines={routines}
            muscles={muscles}
            today={todayIs}
            starting={starting}
            done={doneInWeek ? doneToday : undefined}
            doneCard={doneCard}
            onOpen={openRoutine}
            onStart={start}
            onSummary={openSummary}
          />
        ) : null}
        {assigned && day.kind === 'loading' && !failure ? (
          <CarouselLoading label={words.loading} />
        ) : null}

        {day.kind === 'upcoming' && plan ? (
          <UpcomingCard
            title={plan.program_title}
            coverUrl={program?.cover_url}
            startsOn={words.startsOn(dayAhead(day.startsOn, todayIso, words))}
            facts={
              program
                ? [
                    ...(program.managed_by ? [words.from(program.managed_by)] : []),
                    ...(program.weeks === null ? [] : [text.training.load.weeks(program.weeks)]),
                    text.training.load.daysPerWeek(program.days_per_week),
                  ]
                : []
            }
            first={day.next?.title ?? null}
            onOpen={() => router.push(`/programs/${plan.program_version_id}`)}
          />
        ) : null}

        {doneToday && !doneInWeek ? (
          <DoneCard
            // A free session has no title of its own.
            title={doneToday.title ?? words.free}
            coverUrl={doneToday.thumbnail_url}
            detail={doneDetail(doneToday, locale, mass, text.session)}
            records={recordsLine(doneToday.record_count, text.session)}
            onOpen={() => openSummary(doneToday.executed_session_id)}
          />
        ) : null}
        {day.kind === 'done' && following ? (
          <NextLine title={following.title} day={following.day} />
        ) : null}

        {day.kind === 'rest' ? (
          <RestCard
            next={following}
            onOpen={nextRoutine ? () => openRoutine(nextRoutine.template_id) : undefined}
          />
        ) : null}

        {day.kind === 'free' ? (
          <View style={styles.heading}>
            <Text role="display" size="2xl" uppercase accessibilityRole="header">
              {words.freeWeek}
            </Text>
            <Text role="body" size="sm" color="secondary">
              {words.freeWeekNote}
            </Text>
          </View>
        ) : null}

        {/* El rótulo y «Ver todos» en la misma línea, que es lo que dice que la lista
            de abajo es lo que se extiende: no hay otra pantalla detrás del enlace. */}
        {unassigned && catalogue ? (
          <View style={styles.heading}>
            <View style={styles.sectionHead}>
              <Text role="display" size="3xl" uppercase accessibilityRole="header">
                {words.chooseProgram}
              </Text>
              {expanded || offered.hidden > 0 ? (
                <Button
                  label={expanded ? words.seeLess : words.seeAll}
                  variant="ghost"
                  size="sm"
                  accessibilityLabel={expanded ? words.seeSuggested : words.seeAllPrograms}
                  onPress={() => setExpanded(!expanded)}
                />
              ) : null}
            </View>
            <Text role="body" size="sm" color="secondary">
              {expanded ? words.catalogueExpanded : words.catalogueFolded}
            </Text>
          </View>
        ) : null}

        {failure === 'read' || failure === 'week' ? (
          <RetryAlert message={words.failure[failure]} onRetry={retry} retrying={retrying} />
        ) : failure === 'expired' && ended ? null : failure ? (
          <InlineAlert
            message={failure === 'expired' ? text.training.expired : words.failure[failure]}
          />
        ) : null}

        {unassigned && offered.cards.length > 0 ? (
          <View style={styles.posters}>
            {offered.cards.map((card) => (
              <ProgramPoster
                key={card.program.program_version_id}
                program={card.program}
                suggested={card.suggested}
                disabled={sessionExpired}
                onPress={() => open(router, card.program)}
              />
            ))}
          </View>
        ) : null}

        {/* The app-wide notice offers it when the renewal was refused; this one is for the rest. */}
        {sessionExpired && !ended ? (
          <Button label={words.signIn} onPress={() => router.replace('/sign-in')} />
        ) : null}

        {today === undefined && !failure ? <TodayLoading label={words.loading} /> : null}

        {/* Sin «Ver catálogo completo»: el catálogo ya está aquí y lo abre «Ver todos».
            Queda la otra salida, que es la que no cabe en ninguna lista de Allfit, y
            lleva la misma forma que «Entrenamiento libre»: las dos son lo mismo —algo
            que se puede hacer ahora, con sitio para decir qué pasa si se hace— y dos
            formas distintas serían dos promesas distintas. */}
        {unassigned ? (
          <OfferRow
            icon="create"
            label={text.training.programs.createMine}
            caption={text.training.programs.createMineCaption}
            tone="quiet"
            onPress={() => router.push('/programs/new')}
          />
        ) : null}

        {/* Entrenar libre es un acto y no una pestaña, así que tiene su sitio. Sin
            programa también: no tener plan no impide entrenar (`HU-SP-089` criterio 4). */}
        {unassigned || freeFirst ? freeRow : null}

        {food ? (
          <HomeFoodRow
            food={homeFood(food.goal, food.eaten, locale)}
            onOpen={() => router.navigate('/food')}
            onLog={() => router.push({ pathname: '/nutrition/capture', params: { day: todayIso } })}
            onSetGoal={() => router.push('/nutrition/goal')}
          />
        ) : null}

        {assigned && today ? <WeekSummary week={today.week} days={weekly} /> : null}

        {unassigned || freeFirst ? null : freeRow}
      </ScrollView>

      {openSession ? (
        <InProgress
          // A free session has no title of its own; a planned one carries its routine's.
          title={openSession.title ?? words.free}
          startedAt={openSession.started_at}
          bottom={aboveDock(insets.bottom, Platform.OS, 10)}
          onResume={() => router.push(`/session/${openSession.executed_session_id}`)}
          onDiscard={() => setDiscarding(true)}
        />
      ) : null}

      <Sheet visible={discarding} onDismiss={keepTraining} title={words.discardTitle}>
        <View style={styles.decisions}>
          <Text role="body" size="md" color="secondary">
            {words.discardBody}
          </Text>
          {/* Inside the sheet: on the screen behind it, nobody could read it. */}
          {discardFailed ? <InlineAlert message={words.failure.discard} /> : null}
          <Button
            label={words.discard}
            variant="danger"
            loading={leaving}
            onPress={() => {
              if (openSession) discard(openSession.executed_session_id)
            }}
          />
          <Button label={words.keepTraining} variant="secondary" onPress={keepTraining} />
        </View>
      </Sheet>
    </Screen>
  )
}

/**
 * La sesión minimizada: sigue abierta, y esta barra es el camino de vuelta.
 *
 * **Encima del menú y fuera del desplazamiento**, como se deja algo a mano: la pantalla
 * de la sesión baja al minimizarse, y lo que la trae de vuelta sube desde el mismo borde.
 */
function InProgress({
  title,
  startedAt,
  bottom,
  onResume,
  onDiscard,
}: {
  readonly title: string
  readonly startedAt: string
  readonly bottom: number
  readonly onResume: () => void
  readonly onDiscard: () => void
}) {
  const theme = useTheme()
  const words = useText().training.today
  const locale = useLocale()
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000)
    return () => clearInterval(timer)
  }, [])

  // From the start and not a counter, like the session screen: both show the same time.
  const time = openFor(startedAt, now, locale)

  return (
    <View
      style={[
        styles.inProgress,
        {
          bottom,
          backgroundColor: theme.color.background.surface,
          borderColor: theme.color.border.accent,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={words.resume(title)}
        onPress={onResume}
        style={styles.inProgressResume}
      >
        <View style={[styles.live, { backgroundColor: theme.color.icon.accent }]} />
        <View style={styles.inProgressText}>
          <Text role="eyebrow" size="2xs" color="accent">
            {words.inProgress}
          </Text>
          <Text role="control" size="sm" numberOfLines={1}>
            {title}
          </Text>
        </View>
        <Text role="data" size="md" accessibilityLabel={time.spoken}>
          {time.shown}
        </Text>
        <FoundationIcon name="collapse" size="sm" color={theme.color.icon.primary} decorative />
      </Pressable>
      <IconButton icon="remove" size="sm" accessibilityLabel={words.discard} onPress={onDiscard} />
    </View>
  )
}

function open(router: ReturnType<typeof useRouter>, program: ProgramSummary) {
  router.push(`/programs/${program.program_version_id}`)
}

/**
 * El carrusel de la semana: una tarjeta por sesión, la de hoy marcada.
 *
 * **Se desliza por posiciones y no por páginas.** La tarjeta mide menos que la pantalla
 * porque la siguiente tiene que asomar —es lo que dice que hay más semana a la derecha—,
 * y `pagingEnabled` pagina por el ancho de la vista: con una tarjeta más estrecha se
 * desalinea un poco más en cada deslizamiento. `snapToInterval` engancha donde toca.
 *
 * **Y sangra hasta el borde.** La pantalla tiene su margen, pero un carrusel que se
 * detuviera en él escondería la tarjeta siguiente justo cuando hace falta verla.
 */
// Memoised: the costliest part of Hoy, and its props only change when the week does.
const Carousel = memo(function Carousel({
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
  /**
   * Dónde va el carrusel, en tarjetas y con decimales.
   *
   * **Vive en el hilo de la interfaz y no en el estado de React.** Los puntos siguen al
   * dedo, así que el valor cambia en cada fotograma; guardarlo con `useState` sería un
   * render por cuadro justo mientras se arrastra, que es de donde venía la latencia.
   */
  const at = useSharedValue(opening)
  const follow = useAnimatedScrollHandler((event) => {
    at.set(event.contentOffset.x / step)
  })

  /**
   * Cuál va delante: el punto que se enciende y lo que se lee en voz alta.
   *
   * **Cambia al cruzar la mitad, no cuando el carrusel se para.** Estaba atado a
   * `onMomentumScrollEnd`, que no dispara hasta que la inercia termina del todo, así
   * que la marca llegaba segundos después de que la tarjeta ya estuviera en su sitio.
   *
   * Y sigue sin ser un render por fotograma: la reacción vive en el hilo de la
   * interfaz y sólo cruza al de React cuando el número redondeado cambia, que son dos
   * o tres veces por gesto.
   */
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
              // Sin estilo elegido, la fotografía: es la que llena la tarjeta y la que
              // hace que una rutina se reconozca antes de leer su nombre. El servidor
              // responde su dirección para toda rutina que diga qué trabaja; si no la
              // hay, la tarjeta cae sola en la letra. Elegir otra es del programa.
              cover={cover}
              coverUrl={routine?.cover_url}
              worked={routine?.muscles ?? []}
              muscles={muscles}
              // El reverso. Lo que no se respondió no viaja, y la tarjeta que se queda
              // sin las dos cosas tampoco ofrece el botón de girar.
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
  // The photograph runs to the top edge, so the screen keeps no inset of its own and
  // the scroll pays for the status bar instead.
  bare: { paddingHorizontal: 0 },
  carousel: { gap: 14, alignItems: 'center' },
  held: { alignSelf: 'stretch' },
  // Sangra el margen de la pantalla: el carrusel empieza en el suyo, más estrecho.
  bleed: { marginHorizontal: -GUTTER, alignSelf: 'stretch' },
  // Sangra el margen de la pantalla y lo devuelve por dentro: así la primera tarjeta
  // queda alineada con el texto y la última no se pega al borde.
  // The dock floats over the scroll, so the last section has to clear it.
  content: { gap: 20 },
  // The bar's own height and gap, so the history's last row is not left beneath it.
  inProgress: {
    position: 'absolute',
    left: 16,
    right: 16,
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1,
  },
  live: { width: 8, height: 8, borderRadius: 4 },
  inProgressText: { flex: 1, gap: 2 },
  inProgressResume: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  decisions: { gap: 12 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  greeting: { flex: 1, gap: 4 },
  heading: { gap: 8 },
  invitation: { marginTop: 16 },
  // Lo mismo que separa una tarjeta de otra en el carrusel, sólo que en vertical.
  posters: { gap: CARD_GAP },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
})
