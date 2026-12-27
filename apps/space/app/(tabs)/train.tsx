/**
 * FIN-6 · Entrenar — la biblioteca de lo que puedes entrenar.
 *
 * **Esta pestaña dejó de ser la semana y pasó a ser la biblioteca.** Antes mostraba las
 * rutinas de esta semana con un botón «Empezar» en cada fila; ahora muestra lo que la
 * persona tiene —sus programas y sus rutinas— con el programa en curso abierto encima.
 * El arranque no desapareció: lo hace el chevron de la fila, que es la misma distancia
 * con una palabra menos.
 *
 * **La etiqueta «Sigue esta» se queda.** Es lo único que dice cuál toca de las tres que
 * hay esta semana, y el botón que se fue no la llevaba: la llevaba la fila. Marca la de
 * hoy o la del próximo día pendiente, la misma en la que abre Hoy.
 *
 * **Un segmentado de verdad.** «Rutinas» era un enlace que llevaba a crear una rutina
 * nueva —un control que prometía una vista y abría otra cosa—; ahora es la otra mitad de
 * esta pantalla, con sus filtros y su dato: en qué programas está cada rutina, que
 * `OP-PLN-025` responde porque el cliente no podía deducirlo.
 *
 * **El programa en curso sale siempre**, también la semana en la que no pide nada: dice
 * qué día empieza, o que esta semana no toca, y lleva a su contenido.
 *
 * **Sin programa no se dibuja un vacío.** La primera mitad se queda con las dos maneras
 * de llenarla —tomar uno de Allfit o crear el tuyo—, que es lo que un estante vacío
 * tiene que ofrecer. El catálogo entero sigue en su ruta y no se incrusta aquí.
 */

import { Badge } from '@allfitone/react-native/badge'
import { Button } from '@allfitone/react-native/button'
import { Chip } from '@allfitone/react-native/chip'
import { ContentRow } from '@allfitone/react-native/content-row'
import { FoundationIcon } from '@allfitone/react-native/icons'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Monogram } from '@allfitone/react-native/monogram'
import { Scrim } from '@allfitone/react-native/gradient'
import { Screen } from '@allfitone/react-native/screen'
import { SegmentedControl } from '@allfitone/react-native/segmented-control'
import { Sheet } from '@allfitone/react-native/sheet'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { Image } from 'expo-image'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import { ApiError } from '../../src/client'
import { discardFailure } from '../../src/client/save-failure'
import { keepIfSame } from '../../src/client/same-answer'
import { dayAhead } from '../../src/client/home-day'
import { knownEmpty } from '../../src/client/list-state'
import { createSpaceContentFlow } from '../../src/client/content-transport'
import { createSpaceExecutionFlow } from '../../src/client/execution-transport'
import { createSpaceProgramFlow } from '../../src/client/programs-transport'
import { readMuscleTerms } from '../../src/client/exercise-library'
import type { MuscleTerm, MyRoutine } from '../../src/client/content'
import type { MyProgram, WeekPlan } from '../../src/client/programs'
import {
  dayName,
  discardWarning,
  emptyReason,
  filteredRoutines,
  programCaption,
  routineCounts,
  routineFigures,
  shelfOf,
  whereUsed,
  type RoutineFilter,
} from '../../src/client/library'
import {
  cardsFor,
  heldNotice,
  programDayOf,
  startLabel,
  weekPlanFailure,
  type RoutineCard,
} from '../../src/client/week-plan'
import { deviceTimezone } from '../../src/client/timezone'
import { ActionRow } from '../../src/components/action-row'
import { RecentPlanChange } from '../../src/components/assistant-in-place'
import { RoutineMark } from '../../src/components/routine-mark'
import { ProgramMenuBody, ProgramRemovalBody } from '../../src/components/program-sheets'
import { RetryAlert } from '../../src/components/retry-alert'
import { useSessionEnded } from '../../src/components/session-ended-frame'
import { ListLoading, TrainLoading } from '../../src/components/loading-shapes'
import { DOCK_HEIGHT } from '../../src/components/tab-bar'
import { useLocalDay } from '../../src/components/use-local-day'
import { usePlan, useUpgradeSheet } from '../../src/components/upgrade-sheet'
import { opens } from '../../src/client/plan'
import type { Dictionary } from '../../src/i18n'
import { useText } from '../../src/i18n/use-text'

/**
 * Lo que la hoja puede estar enseñando. Sólo uno a la vez, que es la regla que la
 * convierte en una sola `Sheet`.
 */
type Sheeted =
  | { kind: 'routine'; routine: MyRoutine }
  | { kind: 'program'; program: MyProgram }
  | { kind: 'removing'; program: MyProgram }
  | { kind: 'removingRoutine'; routine: MyRoutine }

type Segment = 'programs' | 'routines'

/** Lo que ocupa la fotografía de un programa. Alta para que la imagen se vea, no se intuya. */
const HERO = 190

const SEGMENTS: readonly Segment[] = ['programs', 'routines']

const FILTERS: readonly RoutineFilter[] = ['all', 'in-program', 'standalone']

/** The reads that can fail on their own and be retried. */
type LoadedPart = 'week' | 'programs' | 'routines'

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
  const training = useMemo(() => createSpaceExecutionFlow(), [])
  const timezone = useMemo(() => deviceTimezone(), [])
  const { iso: todayIso } = useLocalDay(timezone)

  const [segment, setSegment] = useState<Segment>('programs')
  const [filter, setFilter] = useState<RoutineFilter>('all')
  const [plan, setPlan] = useState<WeekPlan | undefined>(undefined)
  /**
   * The week has answered, with a plan or with «no programme». Until it does, nothing
   * can say which programme is current, and listing them all as «otros» was a guess.
   */
  const [weekRead, setWeekRead] = useState(false)
  // Undefined until read: «nothing yet» and «nothing there» must not look alike (TECH-395).
  const [mine, setMine] = useState<readonly MyProgram[] | undefined>(undefined)
  const [routines, setRoutines] = useState<readonly MyRoutine[] | undefined>(undefined)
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
  const [starting, setStarting] = useState<string | undefined>(undefined)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  // Kept apart from `failure`, which the person dismisses: an expired session stops the reads.
  const [expired, setExpired] = useState(false)
  const ended = useSessionEnded()
  /** Which reads failed. Each stays until its own retry succeeds; the rest still draw. */
  const [failed, setFailed] = useState<ReadonlySet<LoadedPart>>(new Set())
  const [retrying, setRetrying] = useState(false)
  // Why a session of a suspended gym does not start. Not a failure, so not shown as one.
  const [held, setHeld] = useState<string | undefined>(undefined)

  /**
   * Cada parte por su lado, porque las dos mitades del segmentado se dibujan de lo mismo
   * y cambiar de solapa no puede costar una espera.
   *
   * **Por separado y no en un `Promise.all`.** Juntas, las rutinas —la lectura lenta—
   * se llevaban los programas cuando fallaban, y el programa que la persona sigue no
   * aparecía en ninguna parte (TECH-395). La biblioteca sólo pone portadas: si falla,
   * las filas se dibujan sin ellas y no hay aviso.
   *
   * La semana falla con 404 cuando no hay programa, y eso no es un error: es el estante
   * vacío.
   */
  const load = useCallback(() => {
    const settle = (part: LoadedPart, ok: boolean) =>
      setFailed((held) => {
        if (held.has(part) !== ok) return held
        const next = new Set(held)
        if (ok) next.delete(part)
        else next.add(part)
        return next
      })
    const expire = () => {
      setExpired(true)
      setFailure(text.training.expired)
    }
    const expiredOr = (part: LoadedPart) => (cause: unknown) => {
      if (cause instanceof ApiError && cause.failure === 'unauthenticated') expire()
      else settle(part, false)
    }
    setExpired(false)
    return Promise.allSettled([
      programs
        .readWeekPlan(timezone)
        .then((week) => {
          setPlan((held) => keepIfSame(held, week))
          setWeekRead(true)
          settle('week', true)
        })
        .catch((cause: unknown) => {
          const meaning = weekPlanFailure(cause instanceof ApiError ? cause.failure : undefined)
          if (meaning === 'unassigned') {
            setPlan(undefined)
            setWeekRead(true)
            settle('week', true)
          } else if (meaning === 'expired') expire()
          else settle('week', false)
        }),
      programs
        .readMyPrograms()
        .then((programmes) => {
          setMine((held) => keepIfSame(held, programmes))
          settle('programs', true)
        })
        .catch(expiredOr('programs')),
      content
        .readMyRoutines()
        .then((list) => {
          setRoutines((held) => keepIfSame(held, list))
          settle('routines', true)
        })
        .catch(expiredOr('routines')),
      readMuscleTerms(content)
        .then(setMuscles)
        .catch(() => undefined),
    ])
  }, [content, programs, timezone, text])

  // En foco y no al montar: la pestaña se queda montada, así que montar ocurre una vez y
  // no vería una rutina escrita ni una sesión cerrada en otro sitio.
  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load]),
  )

  const retry = () => {
    if (retrying) return
    setRetrying(true)
    void load().finally(() => setRetrying(false))
  }

  const cards = cardsFor(plan, programDayOf(new Date()))
  const programmes = mine ?? []
  const { current, startsOn, others } = shelfOf(programmes, plan?.assignment_id, todayIso)
  const counts = routineCounts(routines ?? [])
  const programsPending = (!weekRead || mine === undefined) && !expired
  const routinesPending = routines === undefined && !expired
  const shown = filteredRoutines(routines ?? [], filter)

  const start = (card: RoutineCard) => {
    const notice = heldNotice(card, text.training.week)
    if (notice) {
      setHeld(notice)
      return
    }
    const open = card.routine.open_execution_id
    if (open) {
      router.push(`/session/${open}`)
      return
    }
    setStarting(card.routine.planned_session_id)
    training
      .start(card.routine.planned_session_id, timezone)
      .then((id) => router.push(`/session/${id}`))
      .catch(() => setFailure(words.failure.start))
      .finally(() => setStarting(undefined))
  }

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
        return programs.readWeekPlan(timezone)
      })
      .then(setPlan)
      .catch(() => setFailure(words.failure.order))
  }

  /**
   * Eliminar, que es un estado y no un borrado.
   *
   * La fila se va de la lista al momento porque el servidor ya lo decidió: la asignación
   * termina, y esta pantalla se dibuja de las asignaciones. Lo entrenado no se toca.
   */
  const remove = (program: MyProgram) => {
    setRemoving(true)
    content
      .removeProgram(program.program_id, true)
      .then(() => {
        setSheet(undefined)
        setMine((held) => held?.filter((one) => one.program_id !== program.program_id))
        return programs
          .readWeekPlan(timezone)
          .then(setPlan)
          .catch(() => undefined)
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
  const duplicate = (program: MyProgram) => {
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
        setRoutines((held) => held?.filter((one) => one.template_id !== routine.template_id))
        // Its programmes were republished without it, so the week on screen is an old one.
        if (routine.programs.length > 0) void load()
      })
      .catch((cause: unknown) =>
        setFailure(discardFailure(cause, routine.programs, text.training.save)),
      )
  }

  return (
    <Screen edges={['top', 'bottom']}>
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
        contentContainerStyle={[styles.content, { paddingBottom: DOCK_HEIGHT + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Quiet while the app-wide notice says the session is over: it says the same. */}
        {failure && !(expired && ended) ? (
          <InlineAlert message={failure} onDismiss={() => setFailure(undefined)} />
        ) : null}
        {held ? (
          <InlineAlert tone="info" message={held} onDismiss={() => setHeld(undefined)} />
        ) : null}

        {segment === 'programs' ? (
          <>
            {failed.has('week') || failed.has('programs') ? (
              <RetryAlert message={words.failure.read} onRetry={retry} retrying={retrying} />
            ) : programsPending ? (
              <TrainLoading label={text.training.programs.loading} />
            ) : null}

            {/* A change her professional confirmed in one of these plans, while it is recent. */}
            {mine && mine.length > 0 ? (
              <RecentPlanChange assignmentIds={mine.map((one) => one.assignment_id)} />
            ) : null}

            {current ? (
              <CurrentProgram
                program={current}
                coverUrl={current.cover_url}
                week={plan?.program_week}
                startsOn={
                  startsOn === null
                    ? null
                    : homeWords.startsOn(dayAhead(startsOn, todayIso, homeWords))
                }
                cards={cards}
                starting={starting}
                onStart={start}
                onSee={() => router.push(`/programs/${current.program_version_id}`)}
                onMenu={
                  current.managed_by === null
                    ? () => setSheet({ kind: 'program', program: current })
                    : undefined
                }
              />
            ) : null}

            {weekRead && others.length > 0 ? (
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

            {/* Siempre, y no sólo cuando no hay nada: tomar otro programa es algo que se
                hace con seis ya tomados, y esconderlo entonces es esconderlo justo
                cuando alguien sabe lo que busca. */}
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
          </>
        ) : (
          <>
            {failed.has('routines') ? (
              <RetryAlert message={words.failure.read} onRetry={retry} retrying={retrying} />
            ) : routinesPending ? (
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

            {shown.length === 0 && knownEmpty(routines, failed.has('routines')) ? (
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
            program={sheet.program}
            routines={routines ?? []}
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
 * El programa en curso, abierto.
 *
 * Es la única tarjeta de la pantalla que se despliega, y por eso no lleva chevron: lo
 * que hay dentro ya está a la vista. Las filas de dentro sí lo llevan, porque cada una
 * arranca su sesión.
 */
/**
 * Qué dice la cabecera de la hoja. La confirmación pregunta; las otras dos nombran.
 */
function sheetTitle(sheet: Sheeted | undefined, words: Dictionary['training']['train']): string {
  if (sheet === undefined) return ''
  if (sheet.kind === 'removing') return words.removeTitle(sheet.program.title)
  if (sheet.kind === 'removingRoutine') return words.removeTitle(sheet.routine.title)
  return sheet.kind === 'routine' ? sheet.routine.title : sheet.program.title
}

function CurrentProgram({
  program,
  coverUrl,
  week,
  startsOn,
  cards,
  starting,
  onStart,
  onSee,
  onMenu,
}: {
  readonly program: MyProgram
  readonly coverUrl: string | null
  readonly week: number | undefined
  /** «Empieza el lunes 28», already worded; null once it has started. */
  readonly startsOn: string | null
  readonly cards: readonly RoutineCard[]
  readonly starting: string | undefined
  readonly onStart: (card: RoutineCard) => void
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
            {/* Without sessions the week says nothing: before the start it counts zero. */}
            {programCaption(program, text.training.library, cards.length > 0 ? week : undefined)}
          </Text>
        </View>
      </View>

      {cards.length === 0 ? (
        <View style={styles.quiet}>
          {startsOn === null ? (
            <Text role="body" size="sm" color="secondary">
              {text.training.today.freeWeekNote}
            </Text>
          ) : null}
          <Button
            label={text.training.today.seeProgram}
            icon="checklist"
            variant="secondary"
            onPress={onSee}
          />
        </View>
      ) : (
        <View style={styles.week}>
          {cards.map((card, index) => (
            <View key={card.routine.planned_session_id}>
              {index === 0 ? null : (
                <View style={[styles.hairline, { backgroundColor: theme.color.border.subtle }]} />
              )}
              <WeekRow
                card={card}
                busy={starting === card.routine.planned_session_id}
                onPress={() => onStart(card)}
              />
            </View>
          ))}
        </View>
      )}
    </View>
  )
}

/** Una sesión de la semana. El chevron es el botón que se fue. */
function WeekRow({
  card,
  busy,
  onPress,
}: {
  readonly card: RoutineCard
  readonly busy: boolean
  readonly onPress: () => void
}) {
  const text = useText()
  const words = text.training.train
  const day = dayName(card.routine.program_day, text.training.library)
  const tag =
    card.state === 'suggested'
      ? words.next
      : card.state === 'open'
        ? words.halfway
        : card.state === 'paused' || card.state === 'missed'
          ? startLabel(card.state, text.training.week)
          : card.state === 'done'
            ? words.done
            : undefined

  return (
    <ContentRow
      tone="plain"
      preview={<Monogram name={card.routine.title} size="sm" />}
      name={card.routine.title}
      {...(tag === undefined ? {} : { tag })}
      {...(card.state === 'paused' || card.state === 'missed'
        ? { tagTone: 'neutral' as const }
        : {})}
      {...(card.state === 'done' ? { tagTone: 'success' as const } : { value: day })}
      caption={routineFigures(card.routine, text.training.library)}
      accessibilityLabel={`${startLabel(card.state, text.training.week)} ${card.routine.title}, ${day}`}
      disabled={busy}
      onPress={onPress}
      style={styles.weekRow}
    />
  )
}

const styles = StyleSheet.create({
  frame: { gap: 14, paddingBottom: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  content: { gap: 14 },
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

  week: { paddingHorizontal: 16, paddingBottom: 14 },
  quiet: { gap: 12, paddingHorizontal: 16, paddingBottom: 16 },
  weekRow: { paddingHorizontal: 0, paddingVertical: 8 },
  hairline: { height: 1 },
  thumbnail: { width: '100%', height: '100%' },
})
