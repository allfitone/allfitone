/**
 * Entrenamiento — FIN-6, HU-SP-089 and HU-SP-100. Everything about training, in one tab.
 *
 * **The week came back to it** (TECH-455). The tab had been the library and the week lived
 * in Inicio; now Inicio is the summary of the whole day and says training in one line,
 * and the week opens this tab: a card per session, today's in front. The programme in
 * course used to list those same sessions under its photograph; one place is enough.
 *
 * **The whole week is there every day.** On a rest day a line says so and names what
 * follows, and the cards stay: a session can be done early, and one left behind earlier
 * in the week can be recovered.
 *
 * **The order is how close each thing is to training now**: the week, training off any
 * plan, how the week goes, the programme it comes from, her other ones, the ones she
 * wrote and is not following, the catalogue.
 *
 * **Two halves behind one control.** «Rutinas» was a link that opened a new routine — it
 * promised a view and did something else. It is the other half of this screen, with its
 * filters and its fact: which programmes use each routine (`OP-PLN-025`).
 *
 * **The programme in course is always drawn**, also in a week it asks nothing of or before
 * it starts: it says which day it begins, or that this week is free, and leads to it. One
 * that is over goes to the top, with the ways on, and is not drawn twice (TECH-428).
 *
 * **Without a programme the first half is the choice of one**, with the other two ways
 * to train beside it: writing her own, and training off any plan.
 */

import { Badge } from '@allfitone/react-native/badge'
import { Button } from '@allfitone/react-native/button'
import { Chip } from '@allfitone/react-native/chip'
import { ContentRow } from '@allfitone/react-native/content-row'
import { FoundationIcon } from '@allfitone/react-native/icons'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Scrim } from '@allfitone/react-native/gradient'
import { Screen } from '@allfitone/react-native/screen'
import { SegmentedControl } from '@allfitone/react-native/segmented-control'
import { Sheet } from '@allfitone/react-native/sheet'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { Image } from 'expo-image'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { Platform, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { discardFailure } from '../../src/client/save-failure'
import { keepIfSame } from '../../src/client/same-answer'
import { aboveDock, contentAboveDock } from '../../src/client/dock'
import { dayAhead, doneDetail, showsWeek } from '../../src/client/home-day'
import { recordsLine } from '../../src/client/history'
import { knownEmpty } from '../../src/client/list-state'
import { createSpaceContentFlow } from '../../src/client/content-transport'
import { createSpaceProgramFlow } from '../../src/client/programs-transport'
import { readMuscleTerms } from '../../src/client/exercise-library'
import type { MuscleTerm, MyRoutine } from '../../src/client/content'
import { programLoad } from '../../src/client/content'
import type { MyProgram, SavedProgram } from '../../src/client/programs'
import {
  discardWarning,
  emptyReason,
  filteredRoutines,
  isFollowed,
  programCaption,
  removalWarning,
  routineCounts,
  routineFigures,
  savedApart,
  shelfOf,
  whereUsed,
  type RoutineFilter,
} from '../../src/client/library'
import { takeWeekAsked } from '../../src/client/train-visit'
import { ActionRow } from '../../src/components/action-row'
import { RecentPlanChange } from '../../src/components/assistant-in-place'
import { FinishedProgramme } from '../../src/components/finished-programme'
import { FirstProgramme } from '../../src/components/first-programme'
import { DoneLine, NextLine, RestLine, WeekSummary } from '../../src/components/home-day'
import { InProgressBar, SESSION_BAR } from '../../src/components/in-progress-bar'
import { OfferRow } from '../../src/components/offer-row'
import { RoutineMark } from '../../src/components/routine-mark'
import {
  ProgramMenuBody,
  ProgrammePicture,
  ProgramRemovalBody,
} from '../../src/components/program-sheets'
import { RetryAlert } from '../../src/components/retry-alert'
import { useSessionEnded } from '../../src/components/session-ended-frame'
import { CardLoading, ListLoading, TrainLoading } from '../../src/components/loading-shapes'
import { useTrainingDay } from '../../src/components/training-day'
import { usePlan, useUpgradeSheet } from '../../src/components/upgrade-sheet'
import { useSessionStart } from '../../src/components/use-session-start'
import { WeekCarousel } from '../../src/components/week-carousel'
import { opens } from '../../src/client/plan'
import type { Dictionary } from '../../src/i18n'
import { useLocale, useText } from '../../src/i18n/use-text'
import { useUnits } from '../../src/units/use-units'

/**
 * Lo que la hoja puede estar enseñando. Sólo uno a la vez, que es la regla que la
 * convierte en una sola `Sheet`.
 */
type Sheeted =
  | { kind: 'routine'; routine: MyRoutine }
  | { kind: 'program'; program: MyProgram | SavedProgram }
  | { kind: 'removing'; program: MyProgram | SavedProgram }
  | { kind: 'removingRoutine'; routine: MyRoutine }

type Segment = 'programs' | 'routines'

/** Lo que ocupa la fotografía de un programa. Alta para que la imagen se vea, no se intuya. */
const HERO = 190

/** One identity for «not read yet», so the memoised carousel is not redrawn for it. */
const NO_ROUTINES: readonly MyRoutine[] = []

const SEGMENTS: readonly Segment[] = ['programs', 'routines']

const FILTERS: readonly RoutineFilter[] = ['all', 'in-program', 'standalone']

export default function Train() {
  const router = useRouter()
  const theme = useTheme()
  const text = useText()
  const words = text.training.train
  const libraryWords = text.training.library
  const homeWords = text.training.today
  const programs = useMemo(() => createSpaceProgramFlow(), [])
  const content = useMemo(() => createSpaceContentFlow(), [])
  const features = usePlan()
  const upgrade = useUpgradeSheet(features)
  const insets = useSafeAreaInsets()
  const locale = useLocale()
  const { mass } = useUnits()
  const training = useTrainingDay()
  const { cards, date, day, expired, plan, programme, refresh, routines, today, week } = training
  const session = useSessionStart(training)
  const openSession = today?.open_session ?? null

  const [segment, setSegment] = useState<Segment>('programs')
  const [filter, setFilter] = useState<RoutineFilter>('all')
  // Undefined until read: «nothing yet» and «nothing there» must not look alike (TECH-395).
  const [mine, setMine] = useState<readonly MyProgram[] | undefined>(undefined)
  const [mineFailed, setMineFailed] = useState(false)
  /** The ones she wrote and does not follow. A failed read says nothing: it is an extra. */
  const [saved, setSaved] = useState<readonly SavedProgram[]>([])
  const [muscles, setMuscles] = useState<readonly MuscleTerm[] | undefined>(undefined)
  /**
   * Qué está enseñando la única hoja de esta pantalla.
   *
   * **Una unión y no tres banderas**, como la del editor de rutina: una `Sheet` es un
   * `Modal` de verdad que sigue montado durante su propia salida, así que dos a la vez
   * dejan la segunda sin presentar y una capa invisible comiéndose los toques.
   *
   * Cada caso guarda la cosa entera y no su id: la hoja escribe su nombre, y buscarla
   * otra vez en una lista que acaba de cambiar es cómo se pregunta «¿eliminar undefined?».
   */
  const [sheet, setSheet] = useState<Sheeted | undefined>(undefined)
  const [removing, setRemoving] = useState(false)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const ended = useSessionEnded()

  /** What only this tab draws; the day, the week and the routines are shared with Inicio. */
  const load = useCallback(() => {
    programs
      .readMyPrograms()
      .then((list) => {
        setMine((held) => keepIfSame(held, list))
        setMineFailed(false)
      })
      .catch(() => setMineFailed(true))
    programs
      .readSavedPrograms()
      .then((list) => setSaved((held) => keepIfSame(held, list)))
      .catch(() => undefined)
    // The muscles alone and not the whole library, whose pages cost seconds (TECH-394).
    readMuscleTerms(content)
      .then(setMuscles)
      .catch(() => undefined)
  }, [content, programs])

  // On focus and not on mount: the tab stays mounted, and would miss what changed elsewhere.
  useFocusEffect(
    useCallback(() => {
      if (takeWeekAsked()) setSegment('programs')
      load()
    }, [load]),
  )

  const retry = () => {
    training.retry()
    load()
  }

  const programmes = mine ?? []
  const { current, startsOn, others } = shelfOf(programmes, plan?.assignment_id, date.iso)
  const kept = savedApart(saved, programmes)
  const counts = routineCounts(routines ?? [])
  const shown = filteredRoutines(routines ?? [], filter)
  // Until the day answers nothing can say which programme is current: listing them all as
  // «otros» was a guess.
  const placed = programme === 'none' || plan !== undefined
  const readFailed = training.failure !== undefined || mineFailed
  const finished = plan?.finished ? current : undefined

  // A session done today is drawn on the card of the week it closed, when it closed one.
  const done = day.kind === 'done' ? day : undefined
  const inWeek = showsWeek(day, today?.current_assignment?.starts_on, date.iso)
  const next =
    (day.kind === 'done' || day.kind === 'rest') && day.next
      ? { title: day.next.title, day: dayAhead(day.next.scheduled_on, date.iso, homeWords) }
      : null
  const openSummary = useCallback(
    (executionId: string) =>
      router.push({ pathname: '/history/[executionId]', params: { executionId } }),
    [router],
  )
  const openRoutine = useCallback(
    (templateId: string) => router.push(`/routines/${templateId}`),
    [router],
  )

  /**
   * Cambiar de programa es ponerlo primero.
   *
   * `OP-PLN-024` dice que la pestaña abre en la primera asignación, así que elegir uno es
   * adelantarlo y dejar el resto como estaba. No hay un «programa actual» aparte que
   * escribir, e inventarlo sería una segunda fuente de verdad para algo que el orden ya
   * responde.
   */
  const select = (assignmentId: string) => {
    const order = [
      assignmentId,
      ...programmes
        .filter((one) => one.assignment_id !== assignmentId)
        .map((one) => one.assignment_id),
    ]
    setMine((held) =>
      order
        .map((id) => held?.find((one) => one.assignment_id === id))
        .filter((one): one is MyProgram => one !== undefined),
    )
    programs
      .reorder(order)
      .then((ordered) => {
        setMine(ordered)
        refresh()
      })
      .catch(() => setFailure(words.failure.order))
  }

  /**
   * Eliminar, que es un estado y no un borrado.
   *
   * La fila se va de la lista al momento porque el servidor ya lo decidió: la asignación
   * termina, y esta pantalla se dibuja de las asignaciones. Lo entrenado no se toca.
   */
  const remove = (program: MyProgram | SavedProgram) => {
    const stays = (one: { readonly program_id: string }) => one.program_id !== program.program_id
    setRemoving(true)
    content
      .removeProgram(program.program_id, isFollowed(program))
      .then(() => {
        setSheet(undefined)
        setMine((held) => held?.filter(stays))
        setSaved((held) => held.filter(stays))
        refresh()
      })
      .catch(() => setFailure(words.failure.remove))
      .finally(() => setRemoving(false))
  }

  /**
   * Duplicar deja un borrador y abre el editor sobre él.
   *
   * **Por `draftId` y no por `programId`**: la copia no se ha publicado, así que se
   * escribe —con autoguardado y con la hoja de «¿guardas esto?» al salir— en vez de
   * editarse. Con el otro camino la X habría preguntado por unos cambios que nadie hizo.
   */
  const duplicate = (program: MyProgram | SavedProgram) => {
    setSheet(undefined)
    content
      .duplicateProgram(program.program_id)
      .then((copy) => router.push(`/programs/new?programId=${copy.id}`))
      .catch(() => setFailure(words.failure.duplicateProgram))
  }

  // Pro opens it; on the free plan the sheet explains instead of a refusal.
  const duplicateRoutine = (routine: MyRoutine) => {
    setSheet(undefined)
    if (!opens(features, 'routine_duplication')) {
      upgrade.offer('routine_duplication')
      return
    }
    content
      .duplicateTemplate(routine.template_id)
      .then((copy) => router.push(`/routines/${copy.id}`))
      .catch((cause: unknown) => {
        if (!upgrade.handled(cause)) setFailure(words.failure.duplicateRoutine)
      })
  }

  const discard = (routine: MyRoutine) => {
    setSheet(undefined)
    content
      .discardTemplate(routine.template_id)
      .then(() => {
        training.keepRoutines((held) =>
          held.filter((one) => one.template_id !== routine.template_id),
        )
        // Its programmes were republished without it, so the week on screen is an old one.
        if (routine.programs.length > 0) {
          refresh()
          load()
        }
      })
      .catch((cause: unknown) =>
        setFailure(discardFailure(cause, routine.programs, text.training.save)),
      )
  }

  return (
    // Unpadded: the week's cards bleed to both edges, and every part keeps its own margin.
    <Screen edges={['top']} padded={false}>
      {/* La cabecera no se va con el desplazamiento: es el sitio donde se cambia de
          mitad, y una que se escapa obliga a subir para volver. */}
      <View style={styles.frame}>
        <View style={styles.header}>
          <Text role="control" size="2xl" accessibilityRole="header">
            {words.title}
          </Text>
          {/* Sin preguntar qué: el segmentado ya lo dijo. Una hoja que vuelve a
              preguntar entre dos cosas, con una de ellas abierta delante, es un paso
              que sólo existe porque la pantalla no se fía de lo que muestra. */}
          <Button
            label={words.create}
            icon="create"
            size="sm"
            variant="secondary"
            accessibilityLabel={segment === 'programs' ? words.createProgram : words.createRoutine}
            onPress={() => router.push(segment === 'programs' ? '/programs/new' : '/routines/new')}
          />
        </View>
        <SegmentedControl
          items={SEGMENTS.map((value) => ({ value, label: words.segments[value] }))}
          value={segment}
          // Cambiar de mitad se lleva el aviso: hablaba de lo que estabas mirando, y
          // dejarlo colgando sobre la otra lista lo convierte en un cartel sin dueño.
          onChange={(next) => {
            setFailure(undefined)
            setSegment(next)
          }}
          accessibilityLabel={words.segmentsLabel}
        />
        {/* Los filtros son cabecera, no lista: filtran lo que hay debajo, y uno que se
            va con el desplazamiento obliga a subir para cambiar de filtro. */}
        {segment === 'routines' ? (
          <View style={styles.filters}>
            {FILTERS.map((one) => (
              <Chip
                key={one}
                label={words.filters[one]}
                // No count until the routines arrive: «0» while loading is a claim.
                {...(routines === undefined ? {} : { count: counts[one] })}
                selected={filter === one}
                onPress={() => setFilter(one)}
              />
            ))}
          </View>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          // Clear of the floating bar, and of the open session's when it stands on it.
          {
            paddingBottom:
              contentAboveDock(insets.bottom, Platform.OS) + (openSession ? SESSION_BAR : 0),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Quiet while the app-wide notice says the session is over: it says the same. */}
        {expired && !ended ? <InlineAlert message={text.training.expired} /> : null}
        {failure ? <InlineAlert message={failure} onDismiss={() => setFailure(undefined)} /> : null}
        {session.failed ? <InlineAlert message={words.failure.start} /> : null}

        {segment === 'programs' ? (
          <>
            {readFailed ? (
              <RetryAlert
                message={training.failure ? homeWords.failure.week : words.failure.read}
                onRetry={retry}
                retrying={training.retrying}
              />
            ) : null}
            {day.kind === 'loading' && !training.failure && !expired ? (
              <TrainLoading label={homeWords.loading} />
            ) : null}

            {/* A change her professional confirmed in one of these plans, while it is recent. */}
            {mine && mine.length > 0 ? (
              <RecentPlanChange assignmentIds={mine.map((one) => one.assignment_id)} />
            ) : null}

            {finished ? (
              <FinishedProgramme
                program={finished}
                onRepeat={() => router.push(`/programs/${finished.program_version_id}`)}
                onChooseAnother={() => router.push('/programs')}
                onMenu={() => setSheet({ kind: 'program', program: finished })}
              />
            ) : null}

            {day.kind === 'rest' ? <RestLine next={next} /> : null}
            {done && done.card === null ? (
              <DoneLine
                // A free session has no title of its own.
                title={done.trained.title ?? homeWords.free}
                detail={doneDetail(done.trained, locale, mass, text.session)}
                records={recordsLine(done.trained.record_count, text.session)}
                onOpen={() => openSummary(done.trained.executed_session_id)}
              />
            ) : null}

            {inWeek && cards.length > 0 ? (
              <WeekCarousel
                week={cards}
                routines={routines ?? NO_ROUTINES}
                muscles={muscles}
                today={date.programDay}
                starting={session.starting}
                done={done && done.card !== null ? done.trained : undefined}
                doneCard={done?.card ?? null}
                onOpen={openRoutine}
                onStart={session.start}
                onSummary={openSummary}
              />
            ) : null}
            {done && next ? <NextLine title={next.title} day={next.day} /> : null}

            {programme === 'none' ? <FirstProgramme disabled={expired} /> : null}
            {programme === 'none' ? (
              <OfferRow
                icon="create"
                label={text.training.programs.createMine}
                caption={text.training.programs.createMineCaption}
                tone="quiet"
                onPress={() => router.push('/programs/new')}
              />
            ) : null}

            {/* Not before the day answers: it is what says whether a free session is already
                open, and without it a tap would start a second one. */}
            {today ? (
              <OfferRow
                icon="freestyle"
                label={homeWords.free}
                caption={today.open_free_session_id ? homeWords.freeWaiting : homeWords.freeOffer}
                captionColor={today.open_free_session_id ? 'accent' : 'muted'}
                tone="quiet"
                onPress={session.trainFree}
              />
            ) : null}

            {today && programme === 'assigned' ? (
              <WeekSummary week={today.week} days={week} />
            ) : null}

            {current && !finished ? (
              <CurrentProgram
                program={current}
                coverUrl={current.cover_url}
                week={cards.length > 0 ? plan?.program_week : undefined}
                note={
                  // Before it starts, what it opens with; in a week it asks nothing of, that.
                  day.kind === 'upcoming' && day.next
                    ? homeWords.firstSession(day.next.title)
                    : cards.length === 0 && startsOn === null
                      ? homeWords.freeWeekNote
                      : null
                }
                startsOn={
                  startsOn === null
                    ? null
                    : homeWords.startsOn(dayAhead(startsOn, date.iso, homeWords))
                }
                onSee={() => router.push(`/programs/${current.program_version_id}`)}
                onMenu={
                  current.managed_by === null
                    ? () => setSheet({ kind: 'program', program: current })
                    : undefined
                }
              />
            ) : plan && mine === undefined && !mineFailed ? (
              <CardLoading height={HERO} label={text.training.programs.loading} />
            ) : null}

            {placed && others.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.sectionHead}>
                  <Text role="control" size="lg">
                    {words.otherPrograms}
                  </Text>
                  <Text role="control" size="sm" color="accent">
                    {String(others.length)}
                  </Text>
                </View>
                {others.map((program) => (
                  <ContentRow
                    key={program.assignment_id}
                    name={program.title}
                    caption={programCaption(program, libraryWords)}
                    {...(program.finished
                      ? { note: homeWords.finished.caption, noteTone: 'quiet' as const }
                      : {})}
                    preview={
                      program.cover_url === null ? (
                        <FoundationIcon
                          name="checklist"
                          size="sm"
                          color={theme.color.icon.secondary}
                          decorative
                        />
                      ) : (
                        <Image
                          source={program.cover_url}
                          style={styles.thumbnail}
                          contentFit="cover"
                          contentPosition="top"
                          transition={200}
                        />
                      )
                    }
                    onPress={() => select(program.assignment_id)}
                    accessibilityLabel={words.trainProgram(program.title)}
                    /* Los tres puntos y no el lápiz: editar es una de las tres cosas
                       que se pueden hacer, y las otras dos no tenían dónde vivir.
                       El de un gimnasio no lleva: no es suyo para copiarlo ni quitarlo. */
                    {...(program.managed_by === null
                      ? {
                          trailing: {
                            kind: 'action' as const,
                            icon: 'more' as const,
                            accessibilityLabel: words.more(program.title),
                            onPress: () => setSheet({ kind: 'program', program }),
                          },
                        }
                      : {})}
                  />
                ))}
              </View>
            ) : null}

            {placed && kept.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.sectionHead}>
                  <Text role="control" size="lg">
                    {words.savedPrograms}
                  </Text>
                  <Text role="control" size="sm" color="accent">
                    {String(kept.length)}
                  </Text>
                </View>
                <Text role="body" size="sm" color="muted">
                  {words.savedNote}
                </Text>
                {kept.map((program) => (
                  <ContentRow
                    key={program.program_id}
                    name={program.title}
                    caption={programLoad(
                      program.weeks,
                      { daysPerWeek: program.days_per_week, sessions: null },
                      text.training.load,
                    )}
                    preview={<ProgrammePicture coverUrl={program.cover_url} />}
                    accessibilityLabel={words.openSaved(program.title)}
                    // A draft has nothing to take yet, so it opens where it is written.
                    onPress={() =>
                      router.push(
                        program.program_version_id === null
                          ? `/programs/new?programId=${program.program_id}`
                          : `/programs/${program.program_version_id}`,
                      )
                    }
                    {...(program.program_version_id === null
                      ? { note: words.savedDraft, noteTone: 'quiet' as const }
                      : {
                          trailing: {
                            kind: 'action' as const,
                            icon: 'more' as const,
                            accessibilityLabel: words.more(program.title),
                            onPress: () => setSheet({ kind: 'program', program }),
                          },
                        })}
                  />
                ))}
              </View>
            ) : null}

            {/* Always with a programme, and not only when there is none: taking another is
                something people do with six already taken. Without one it is drawn above. */}
            {programme === 'assigned' ? (
              <ContentRow
                name={text.training.programs.title}
                caption={text.training.programs.rowCaption}
                tone="plain"
                preview={
                  <FoundationIcon
                    name="checklist"
                    size="sm"
                    color={theme.color.icon.accent}
                    decorative
                  />
                }
                trailing={{ kind: 'chevron', tone: 'accent' }}
                onPress={() => router.push('/programs')}
              />
            ) : null}
          </>
        ) : (
          <>
            {training.routinesFailed ? (
              <RetryAlert
                message={words.failure.read}
                onRetry={retry}
                retrying={training.retrying}
              />
            ) : routines === undefined && !expired ? (
              <ListLoading rows={4} label={words.loadingRoutines} />
            ) : null}

            {shown.map((routine) => {
              const used = whereUsed(routine, libraryWords)
              return (
                <ContentRow
                  key={routine.template_id}
                  name={routine.title}
                  caption={routineFigures(routine, libraryWords)}
                  note={used.text}
                  noteTone={used.loose ? 'quiet' : 'accent'}
                  preview={<RoutineMark routine={routine} muscles={muscles} />}
                  onPress={() => router.push(`/routines/${routine.template_id}`)}
                  trailing={{
                    kind: 'action',
                    icon: 'more',
                    accessibilityLabel: words.more(routine.title),
                    onPress: () => setSheet({ kind: 'routine', routine }),
                  }}
                />
              )
            })}

            {shown.length === 0 && knownEmpty(routines, training.routinesFailed) ? (
              <Text role="body" size="sm" color="muted" style={styles.empty}>
                {emptyReason(filter, libraryWords)}
              </Text>
            ) : null}

            <ContentRow
              name={words.newRoutine}
              caption={words.newRoutineCaption}
              tone="plain"
              preview={
                <FoundationIcon
                  name="create"
                  size="sm"
                  color={theme.color.icon.accent}
                  decorative
                />
              }
              trailing={{ kind: 'chevron', tone: 'accent' }}
              onPress={() => router.push('/routines/new')}
            />
          </>
        )}
      </ScrollView>

      <InProgressBar
        session={openSession}
        bottom={aboveDock(insets.bottom, Platform.OS, 10)}
        onDiscarded={training.leave}
      />

      <Sheet
        visible={sheet !== undefined}
        onDismiss={() => setSheet(undefined)}
        title={sheetTitle(sheet, words)}
      >
        {sheet?.kind === 'routine' ? (
          <View style={styles.sheetActions}>
            <ActionRow
              icon="edit"
              name={words.menu.editRoutine}
              detail={words.menu.editRoutineDetail}
              onPress={() => {
                const chosen = sheet.routine
                setSheet(undefined)
                router.push(`/routines/${chosen.template_id}`)
              }}
            />
            <ActionRow
              icon={opens(features, 'routine_duplication') ? 'duplicate' : 'locked'}
              name={words.menu.duplicateRoutine}
              detail={
                opens(features, 'routine_duplication')
                  ? words.menu.duplicateDetail
                  : words.menu.duplicatePro
              }
              onPress={() => duplicateRoutine(sheet.routine)}
            />
            <ActionRow
              icon="remove"
              name={words.menu.removeRoutine}
              detail={words.menu.removeRoutineDetail}
              danger
              onPress={() => setSheet({ kind: 'removingRoutine', routine: sheet.routine })}
            />
          </View>
        ) : null}

        {sheet?.kind === 'removingRoutine' ? (
          <View style={styles.sheetActions}>
            {/* Lo que se pierde, dicho antes de perderlo: los programas que la usan se
                quedan con la versión que congelaron. */}
            <Text role="body" size="md" color="secondary">
              {discardWarning(sheet.routine, libraryWords)}
            </Text>
            <Button
              label={words.menu.removeRoutine}
              variant="danger"
              icon="remove"
              onPress={() => discard(sheet.routine)}
            />
            <Button
              label={text.common.cancel}
              variant="secondary"
              onPress={() => setSheet({ kind: 'routine', routine: sheet.routine })}
            />
          </View>
        ) : null}

        {sheet?.kind === 'program' ? (
          <ProgramMenuBody
            program={sheet.program}
            onEdit={() => {
              const chosen = sheet.program
              setSheet(undefined)
              router.push(`/programs/edit/${chosen.program_id}`)
            }}
            onDuplicate={() => duplicate(sheet.program)}
            onRemove={() => setSheet({ kind: 'removing', program: sheet.program })}
          />
        ) : null}

        {sheet?.kind === 'removing' ? (
          <ProgramRemovalBody
            warning={removalWarning(sheet.program, routines ?? [], libraryWords)}
            removing={removing}
            onConfirm={() => remove(sheet.program)}
            onCancel={() => setSheet({ kind: 'program', program: sheet.program })}
          />
        ) : null}
      </Sheet>
      {upgrade.sheet}
    </Screen>
  )
}

/**
 * Qué dice la cabecera de la hoja. La confirmación pregunta; las otras dos nombran.
 */
function sheetTitle(sheet: Sheeted | undefined, words: Dictionary['training']['train']): string {
  if (sheet === undefined) return ''
  if (sheet.kind === 'removing') return words.removeTitle(sheet.program.title)
  if (sheet.kind === 'removingRoutine') return words.removeTitle(sheet.routine.title)
  return sheet.kind === 'routine' ? sheet.routine.title : sheet.program.title
}

/**
 * The programme in course: what it is, and the way to all of it. Its sessions of this
 * week are the cards at the top of the tab, so it does not list them again.
 */
function CurrentProgram({
  program,
  coverUrl,
  week,
  note,
  startsOn,
  onSee,
  onMenu,
}: {
  readonly program: MyProgram
  readonly coverUrl: string | null
  /** Undefined when this week has no sessions: before the start it counts zero. */
  readonly week: number | undefined
  /** What it opens with before it starts, or that this week it asks for nothing. */
  readonly note: string | null
  /** «Empieza el lunes 28», already worded; null once it has started. */
  readonly startsOn: string | null
  readonly onSee: () => void
  /** Absent for a gym's programme: copying and removing are for her own. */
  readonly onMenu: (() => void) | undefined
}) {
  const theme = useTheme()
  const text = useText()

  return (
    <View style={[styles.current, { backgroundColor: theme.color.background.surface }]}>
      {/* La fotografía va debajo de todo y atenuada: es el fondo de un nombre, no una
          imagen que mirar. El velo del sistema de diseño la lleva hasta el color de la
          tarjeta, que es lo que deja el texto legible sin una caja detrás. */}
      {/* Una banda de verdad, con el contenido anclado arriba y abajo. Antes la
          fotografía iba detrás del texto y quedaba un filo asomando: se veía que había
          una imagen sin llegar a verse cuál.
          **Y sin velo propio**, que es lo que decía este comentario y llevaba uno igual:
          el tratamiento —desaturar, enfriar, realzar y la caída al pie— ya viene horneado
          en el archivo, así que un `Scrim` encima la ponía azul y la borraba. */}
      <View style={[styles.hero, coverUrl === null ? null : styles.heroTall]}>
        {coverUrl === null ? null : (
          <>
            {/* Anclada arriba y no al centro. La banda es de 361 × 190 y la fotografía
                es 4:3, así que centrarla enseñaba la franja del medio: de una persona
                entrenando salía un torso sin cabeza. Arriba cae donde mira la foto. */}
            <Image
              source={coverUrl}
              style={styles.heroPhoto}
              contentFit="cover"
              contentPosition="top"
              transition={200}
            />
            {/* El velo vuelve porque la portada dejó de traerlo horneado: el archivo es
                ahora la fotografía y nada más, y quien la enseña con texto encima es
                quien tiene que hacerla legible. */}
            <Scrim height={HERO} coverage={0.999} onset={0.42} />
          </>
        )}

        <View style={styles.currentHead}>
          <Badge label={startsOn ?? text.training.train.current} tone="accent" variant="quiet" />
          {/* Se pueda editar o no: el que estás entrenando también se duplica y también
              se elimina, y esconderlo dejaba sin salida justo al que más ocupa la
              pantalla. Salvo el de un gimnasio, que el servidor no deja tocar. */}
          {onMenu === undefined ? null : (
            <IconButton
              icon="more"
              size="sm"
              accessibilityLabel={text.training.train.more(program.title)}
              onPress={onMenu}
            />
          )}
        </View>

        <View style={styles.currentText}>
          <Text role="display" size="2xl" uppercase numberOfLines={1}>
            {program.title}
          </Text>
          <Text role="body" size="sm" color="muted">
            {programCaption(program, text.training.library, week)}
          </Text>
        </View>
      </View>

      <View style={styles.quiet}>
        {note === null ? null : (
          <Text role="body" size="sm" color="secondary">
            {note}
          </Text>
        )}
        <Button
          label={text.training.today.seeProgram}
          icon="checklist"
          variant="secondary"
          onPress={onSee}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  frame: { gap: 14, paddingBottom: 14, paddingHorizontal: 24 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  content: { gap: 14, paddingHorizontal: 24 },
  section: { gap: 10 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  filters: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  empty: { paddingVertical: 24, textAlign: 'center' },
  sheetActions: { gap: 12 },

  current: { borderRadius: 24, overflow: 'hidden' },
  currentHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    paddingBottom: 0,
  },
  currentText: { gap: 3, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14 },
  hero: { justifyContent: 'space-between' },
  heroTall: { height: HERO },
  heroPhoto: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },

  quiet: { gap: 12, paddingHorizontal: 16, paddingBottom: 16 },
  thumbnail: { width: '100%', height: '100%' },
})
