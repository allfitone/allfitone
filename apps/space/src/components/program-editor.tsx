/**
 * `PR-1`, `PR-3` and `PR-4` — the base week, and what goes on a day.
 *
 * **The week is the unit and the day is a suggestion**, which is the decision the whole
 * planning slice turned on. So a programme is authored as *one week* plus how many
 * times it repeats, not as a calendar somebody fills in week by week. `PR-1` draws
 * exactly that, and `expandBaseWeek` is what turns it into the sessions a version
 * stores.
 *
 * A programme is composed of **published** routines only. A draft has no version to
 * point at, so `PR-4`'s empty state is not "you have no routines" but "none of yours
 * is publishable yet" — the footnote says which.
 *
 * The notice at the bottom is the promise `PR-1` makes in its own words: editing this
 * does not touch anybody who already started it. That is not a hope about the code —
 * `self_assign_program` forks the version, so a later version is a different object.
 *
 * **Saving a new one starts it, so it asks like taking one does** (TECH-429). A full plan
 * is said before she builds the week, and whatever she answers, or the plan refuses, the
 * draft is already saved. Saving an edit starts nothing and never asks.
 */

import { Button } from '@allfitone/react-native/button'
import { ContentRow } from '@allfitone/react-native/content-row'
import { IconButton } from '@allfitone/react-native/icon-button'
import { FoundationIcon } from '@allfitone/react-native/icons'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Note } from '@allfitone/react-native/note'
import { Screen } from '@allfitone/react-native/screen'
import { Sheet } from '@allfitone/react-native/sheet'
import { Text } from '@allfitone/react-native/text'
import { TextField } from '@allfitone/react-native/text-field'
import { Monogram } from '@allfitone/react-native/monogram'
import { useTheme } from '@allfitone/react-native/theme'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'

import { ApiError } from '../../src/client'
import { RoutineMark } from './routine-mark'
import { createSpaceContentFlow } from '../client/content-transport'
import { forgetPublishedRoutine, takePublishedRoutine } from '../client/routine-handoff'
import { limitOf } from '../client/plan'
import { canFollowBoth, programmeInTheWay } from '../client/programme-change'
import type { MyProgram } from '../client/programs'
import { createQueue } from '../client/queue'
import { saveFailure } from '../client/save-failure'
import { deviceTimezone } from '../client/timezone'
import { askForWeek } from '../client/train-visit'
import {
  collapseBaseWeek,
  expandBaseWeek,
  programLoad,
  revisedWeek,
  summarizeBaseWeek,
  weeksLabel,
  type BaseWeekDay,
  type MuscleTerm,
  type MyRoutine,
} from '../client/content'
import { routineOfVersion } from '../client/library'
import { ScreenHeader } from './screen-header'
import { readMuscleTerms } from '../client/exercise-library'
import { DayRoutinesBody, FirstRoutineBody, ProgrammeChangeBody } from './program-sheets'
import { useText } from '../i18n/use-text'
import { RetryAlert } from './retry-alert'
import { usePlan } from './upgrade-sheet'
import { useProgrammeChange } from './use-programme-change'
import { useRetry } from './use-retry'

/** El lado del azulejo mediano del sistema de diseño. El arte dibuja dentro de él. */

/** Monday first, because the week the plan lands on is the calendar week. */
const DAYS = [1, 2, 3, 4, 5, 6, 7] as const

/** Keeps the button off the very bottom edge, the same amount as every other footer. */
const FOOTER_LIFT = 16

const MIN_WEEKS = 1
const MAX_WEEKS = 52
const SAVE_DELAY_MS = 700

/** Days are written as a sentence needs them, lower case in Spanish; a list starts upper. */
function named(day: string): string {
  return day === '' ? '' : `${day[0]?.toUpperCase() ?? ''}${day.slice(1)}`
}

/**
 * The base-week editor, for a programme being written and for one being reopened.
 *
 * One component and not two: the screens would be the same screen with a different
 * first render, and the second copy is where they drift. Given a `programId` it opens
 * what is there; given none it starts empty and creates on the first save.
 */
export function ProgramEditor({
  programId,
  draftId,
}: {
  /** Uno **publicado** que se edita: la X pregunta por los cambios y no hay autoguardado. */
  readonly programId?: string
  /**
   * Uno que todavía no se publicó y se sigue escribiendo, con autoguardado y con la hoja
   * de «¿guardas esto?» al salir. Es lo que deja duplicar, y sin esta distinción la copia
   * habría abierto en modo edición preguntando por unos cambios que nadie hizo.
   */
  readonly draftId?: string
}) {
  const router = useRouter()
  const theme = useTheme()
  const text = useText()
  const words = text.training.editor
  const flow = useMemo(() => createSpaceContentFlow(), [])
  const saves = useMemo(() => createQueue(), [])

  const [title, setTitle] = useState('')
  /**
   * Cuántas semanas dura, o ninguna.
   *
   * **Nace sin fecha de fin**, que es lo que hace casi todo el mundo: la semana se
   * repite hasta que uno cambia de plan. Ocho semanas por defecto era una promesa que
   * nadie había hecho, y al cabo de ocho la agenda se quedaba vacía sin avisar.
   */
  const [weeks, setWeeks] = useState<number | null>(null)
  // Carried but not drawn: it is not editable here, and hard-coding null on save
  // erased it on the way through and produced a version that changed only that.
  const [notes, setNotes] = useState<string | null>(null)
  // False once opening has failed: this is not a blank programme, it is one that
  // could not be read, and saving would create something nobody asked for.
  const [openable, setOpenable] = useState(true)
  const [week, setWeek] = useState<readonly BaseWeekDay[]>(
    DAYS.map((day) => ({ day, templateVersionId: null })),
  )
  const [routines, setRoutines] = useState<readonly MyRoutine[] | undefined>(undefined)
  // Only the cover art needs it, and only to turn a muscle code into a part of the
  // figure and an equipment id into its picture.
  const [muscles, setMuscles] = useState<readonly MuscleTerm[] | undefined>(undefined)
  // A photograph cover is fetched by `expo-image`, so the rows have to hand it the
  // bearer header: the bytes come through the API and there is no public url.
  const [choosing, setChoosing] = useState<number | undefined>(undefined)
  const [discarding, setDiscarding] = useState(false)
  /**
   * Cómo se ven las rutinas de este programa.
   *
   * Es del programa y no de cada rutina: Entrenamiento abre con la semana en un carrusel, y seis
   * rutinas eligiendo cada una lo suyo mezclarían figuras, iconos y fotografías en la
   * misma fila. Quien arma el programa es quien las ve juntas.
   */
  const [leaving, setLeaving] = useState(false)

  /**
   * Whether this programme already exists as a published version.
   *
   * `/programs/new` writes one and `/programs/edit/[programId]` edits one, and the
   * list that route is reached from only carries programmes that have a version — so
   * the prop is the answer and nothing has to be asked for to know it.
   *
   * It changes what the screen is, the same way it does for a routine: writing saves
   * as it goes, editing holds the changes until the tick and lets the X throw them
   * away.
   */
  const editing = programId !== undefined
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  // The routines that did not load: apart from what saving says, and it retries.
  const [readFailed, setReadFailed] = useState(false)
  const { attempt, retrying, retry, settled } = useRetry()

  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const identity = useRef<string | undefined>(programId ?? draftId)

  // Read through refs so the deferred assignment does not depend on them: naming a
  // programme is typing, and a dependency on the name would re-read the routines on
  // every keystroke.
  const titled = useRef(title)
  const repeated = useRef<number | null>(weeks)
  useEffect(() => {
    titled.current = title
    repeated.current = weeks
  }, [title, weeks])

  /**
   * Opening one that already exists.
   *
   * The etag comes back with it and the flow keeps it, because the first save after
   * opening is refused without one — and that refusal would land long after somebody
   * had typed the change they are about to lose.
   *
   * Only week one is read: the rest are its repeats. A programme whose weeks differ
   * cannot be said as a base week, and the list does not offer to open those.
   */
  useEffect(() => {
    let active = true

    const resume = async () => {
      // Either the programme named in the route, or the one somebody left unpublished.
      // «Programa nuevo» used to mean «start empty», which is what made every saved
      // draft unreachable: it existed, it counted, and nothing could open it.
      const id = programId ?? draftId ?? (await flow.readMyUnpublishedProgram())?.id
      if (!active || !id) return
      identity.current = id
      const draft = await flow.openProgram(id)
      if (!active) return
      return draft
    }

    resume()
      .then((draft) => {
        if (!active || !draft) return
        const { baseWeek, weeks: repeats } = collapseBaseWeek(
          draft.content.sessions,
          draft.content.repeats_forever ?? false,
        )
        setTitle(draft.content.title)
        setNotes(draft.content.notes ?? null)
        setWeek(baseWeek)
        setWeeks(repeats)
        setSaved(true)
      })
      .catch((cause: unknown) => {
        if (!active) return
        if (cause instanceof ApiError && cause.failure === 'unauthenticated') {
          setFailure(text.training.expired)
          return
        }
        // Not found means it is somebody else's, or one taken from Allfit and never
        // given a draft. Staying open would be a create screen wearing an edit
        // screen's URL, and typing into it would quietly make a second programme.
        setOpenable(false)
        setFailure(
          cause instanceof ApiError && cause.failure === 'not-found'
            ? words.notMine
            : words.openFailed,
        )
      })

    return () => {
      active = false
    }
  }, [flow, programId, draftId])

  /**
   * Saves, and says whether it did. It reports a failure through `failure` as well,
   * because the autosave has nobody waiting on it — but publishing does, and a caller
   * that cannot tell a save from a silent failure will navigate away from the message.
   */
  const persist = useCallback(
    async (
      nextTitle: string,
      nextWeek: readonly BaseWeekDay[],
      nextWeeks: number | null,
    ): Promise<boolean> => {
      const trimmed = nextTitle.trim()
      if (trimmed === '' || !openable) return false

      // Queued, never raced. A save answers with the etag the next one has to send, so
      // two in flight means the second carries an etag the first is replacing — which
      // is exactly what pressing «guardar» inside the autosave's delay used to do.
      return saves(async () => {
        setSaving(true)
        try {
          if (!identity.current) {
            const program = await flow.createProgram(trimmed)
            identity.current = program.id
          }
          await flow.saveProgramDraft(identity.current, {
            title: trimmed,
            notes,
            sessions: expandBaseWeek(nextWeek, nextWeeks),
            // Sin fin la composición es una vuelta, así que es esta clave —y no el
            // número de semanas compuestas— la que dice que no termina.
            repeats_forever: nextWeeks === null,
          })
          setSaved(true)
          setFailure(undefined)
          return true
        } catch (cause: unknown) {
          setFailure(saveFailure(cause, text.training.save))
          return false
        } finally {
          setSaving(false)
        }
      })
    },
    [flow, notes, openable, saves],
  )

  /**
   * The autosave, and it belongs to writing rather than to editing.
   *
   * A programme being written has nowhere else to live, so it goes to its draft as it
   * is built. One that is already published has somewhere else to live — the version
   * people are training from — and half an edit written into its draft as it is typed
   * means leaving the screen leaves the edit behind, which is not what cancel means.
   */
  const schedule = useCallback(
    (nextTitle: string, nextWeek: readonly BaseWeekDay[], nextWeeks: number | null) => {
      if (editing) return
      if (pending.current) clearTimeout(pending.current)
      pending.current = setTimeout(
        () => void persist(nextTitle, nextWeek, nextWeeks),
        SAVE_DELAY_MS,
      )
    },
    [persist, editing],
  )

  useEffect(
    () => () => {
      if (pending.current) clearTimeout(pending.current)
    },
    [],
  )

  // The day somebody left this screen to write a routine for. Held in a ref because
  // nothing renders from it.
  const awaiting = useRef<number | undefined>(undefined)
  /**
   * The routine somebody left to go and edit, and the versions it had until then.
   *
   * The week points at **versions**, and republishing mints a new one — so a routine
   * already on a Monday came back as a version this week had never heard of, matched
   * nothing, and vanished from the day and from the list. Remembering which versions were
   * being replaced is what lets it keep its place.
   */
  const revising = useRef<{ templateId: string; versions: readonly string[] } | undefined>(
    undefined,
  )

  /**
   * Puts a newly written routine on the day it was written for.
   *
   * The routine is the one the editor handed back, not one deduced from a list. The
   * deduction was the defect: two routines published in one trip, or an existing one
   * republished — which mints a new version and so looks new — and it either guessed
   * wrong or gave up silently.
   *
   * Taken whether or not a day is waiting, so a routine written from somewhere else
   * never sits in the mailbox waiting to land on an unrelated Monday.
   */
  const fill = useCallback(() => {
    const day = awaiting.current
    awaiting.current = undefined
    const revised = revising.current
    revising.current = undefined
    const written = takePublishedRoutine()
    if (!written) return

    // A routine that was already in the week and has just been republished keeps every
    // day it was on, whichever of its versions the day held.
    if (revised && revised.templateId === written.templateId) {
      setWeek((current) => {
        const next = revisedWeek(current, revised.versions, written.versionId)
        if (next === current) return current
        setSaved(false)
        schedule(titled.current, next, repeated.current)
        return next
      })
      return
    }

    if (day === undefined) return

    setWeek((current) => {
      // Not over something already there: the trip took time, and a day filled in the
      // meantime was filled on purpose.
      if (current.find((one) => one.day === day)?.templateVersionId) return current
      const next = current.map((one) =>
        one.day === day ? { ...one, templateVersionId: written.versionId } : one,
      )
      setSaved(false)
      schedule(titled.current, next, repeated.current)
      return next
    })
    // `schedule` and not nothing: it is rebuilt when the programme finishes opening,
    // and the copy captured at mount would still be the one that refuses to save.
  }, [schedule])

  /**
   * The routines this programme can be built from, re-read every time the screen is
   * looked at again.
   *
   * **On focus and not on mount, which is the defect this replaces.** The screen stays
   * on the stack while the routine editor is pushed over it, so the list was read once
   * and never again: somebody who left to make a routine came back to a programme that
   * had never heard of it. Mounting happens once; returning happens every time.
   *
   * And a routine made *for* a day goes onto that day. Leaving to write one was not a
   * detour — it was the answer to «qué toca el lunes», and coming back to pick it out
   * of a list again is a step that exists only because the app forgot the question.
   */
  useFocusEffect(
    useCallback(() => {
      let active = true

      // The muscles come along because the covers are drawn from them. Only they: the
      // whole library walks four pages of movements, seconds each in production (TECH-394).
      Promise.all([flow.readMyRoutines(), readMuscleTerms(flow)])
        .then(([found, read]) => {
          if (!active) return
          setRoutines(found)
          setMuscles(read)
          setReadFailed(false)
          fill()
        })
        .catch((cause: unknown) => {
          if (!active) return
          if (cause instanceof ApiError && cause.failure === 'unauthenticated') {
            setFailure(text.training.expired)
          } else setReadFailed(true)
        })
        .finally(settled)

      return () => {
        active = false
      }
      // `attempt` is only here so that «Reintentar» asks again.
    }, [flow, fill, attempt, settled]),
  )

  const published = (routines ?? []).filter((routine) => routine.template_version_id !== null)
  const summary = summarizeBaseWeek(week, weeks)
  const publishable = openable && title.trim() !== '' && summary.daysPerWeek > 0

  const routineOn = (day: number) => {
    const filled = week.find((one) => one.day === day)
    if (!filled?.templateVersionId) return undefined
    return routineOfVersion(published, filled.templateVersionId)
  }

  /**
   * Off to write a routine, remembering what it is for.
   *
   * Only the day. Which routine was written is the editor's to say, and it says it
   * when it publishes.
   */
  const leaveToWrite = (day: number | undefined) => {
    awaiting.current = day
    // Nothing left over from an earlier trip: the mailbox is emptied on the way out as
    // well as on the way in, so what lands on this day is what was written for it.
    forgetPublishedRoutine()
    setChoosing(undefined)
    router.push('/routines/new')
  }

  const put = (day: number, templateVersionId: string | null) => {
    const next = week.map((one) => (one.day === day ? { ...one, templateVersionId } : one))
    setWeek(next)
    setSaved(false)
    setChoosing(undefined)
    schedule(title, next, weeks)
  }

  const rename = (next: string) => {
    setTitle(next)
    setSaved(false)
    schedule(next, week, weeks)
  }

  const repeat = (next: number | null) => {
    setWeeks(next)
    setSaved(false)
    schedule(title, week, next)
  }

  const publish = async (replaced: MyProgram | undefined) => {
    if (!identity.current) return
    setFailure(undefined)
    // The server decides what publishing does to the agenda: one already on it moves onto
    // the new version, and a new programme starts today. Taking it from here as well is
    // what left an edit with two assignments, the empty one in front.
    await flow.publishProgram(identity.current, deviceTimezone(), {
      start: !editing,
      ...(replaced ? { replaces_assignment_id: replaced.assignment_id } : {}),
    })
    // To Entrenamiento, where the programme just published is now the week in front.
    askForWeek()
    router.dismissTo('/train')
  }

  const unpublished = (cause: unknown) => setFailure(saveFailure(cause, text.training.save))

  const change = useProgrammeChange({ start: publish, failed: unpublished })
  const features = usePlan()
  const inTheWay = editing ? undefined : programmeInTheWay(change.mine ?? [])
  const planFull = inTheWay !== undefined && !canFollowBoth(change.mine ?? [], features)

  const save = async () => {
    if (!publishable || change.busy) return
    if (pending.current) clearTimeout(pending.current)
    // Stay put when the draft did not land. Leaving took the failure message with it,
    // so a save that never happened looked exactly like one that did.
    if (!(await persist(title, week, weeks))) return
    if (editing) await publish(undefined).catch(unpublished)
    else await change.ask()
  }

  /**
   * The X, and the two screens this one is.
   *
   * Writing, the draft is already on the server and leaving keeps it — there is
   * nothing to decide. Editing, the visit is a set of changes nobody has applied:
   * untouched it is just a way out, touched it asks once.
   */
  const leave = () => {
    if (editing) return saved ? router.back() : setDiscarding(true)
    // Writing: the draft is already on the server, so the question is whether to keep
    // it. Unnamed there is nothing to keep — nothing was ever created.
    if (identity.current === undefined) return router.back()
    setLeaving(true)
  }

  const throwAway = async () => {
    setLeaving(false)
    if (!identity.current) return router.back()
    try {
      await flow.discardProgram(identity.current)
      router.back()
    } catch (cause: unknown) {
      setFailure(saveFailure(cause, text.training.save))
    }
  }

  const subtitle = () => {
    if (saving) return words.status.saving
    // A new one the plan refused is saved all the same, as the draft it still is.
    if (failure && (editing || !saved)) return words.status.unsaved
    // «Draft» would be a lie on a programme that is published and deliberately
    // not being written to until the tick.
    if (editing) return saved ? words.status.published : words.status.changed
    if (saved) return words.status.draft
    return words.status.notYet
  }

  // How many weeks a routine is used counts once per week, because the base week is
  // what repeats: saying "8×" would be counting the repetition twice.
  /** The days a routine falls on, named: «Lunes · Viernes». */
  const daysOf = (routine: MyRoutine) =>
    week
      .filter(
        (one) => one.templateVersionId !== null && routine.versions.includes(one.templateVersionId),
      )
      .map((one) => named(words.days[one.day - 1]?.name ?? ''))
      .join(' · ')

  // Por plantilla y no por versión: una rutina republicada sigue siendo la que está en
  // la semana, aunque la semana guarde la versión anterior.
  const included = published.filter((routine) =>
    week.some(
      (one) => one.templateVersionId !== null && routine.versions.includes(one.templateVersionId),
    ),
  )

  /**
   * Con qué rutina se enseña la previa.
   *
   * La primera que el programa tenga asignada, porque es la que Entrenamiento va a abrir. Sin
   * ninguna todavía, la tarjeta lleva el nombre del programa: enseña la forma y no
   * miente sobre un contenido que aún no existe.
   */

  // A day opened over a question that is still leaving is the day.
  const asked = choosing === undefined ? change.leaving : undefined
  const chosenDay = choosing === undefined ? undefined : words.days[choosing - 1]

  return (
    <Screen edges={['top', 'bottom']}>
      {/* The keyboard moves the scroll inset rather than resizing the container, the
          same as every other screen here that takes typing. */}
      {/* The frame stays put: whose programme this is, what it is called and how much
          of it there is. A frame that scrolls away leaves somebody editing a week with
          no idea what they are editing. */}
      <View style={styles.frame}>
        <ScreenHeader
          title={title.trim() === '' ? words.newProgram : title}
          subtitle={subtitle()}
          onClose={leave}
        />

        {readFailed ? (
          <RetryAlert message={words.readFailed} onRetry={retry} retrying={retrying} />
        ) : null}
        {failure ? <InlineAlert message={failure} onDismiss={() => setFailure(undefined)} /> : null}

        {/* El nombre y nada más. La portada estaba aquí y era una pregunta cuya
            respuesta siempre resultaba la misma: ver `ADR-031`, quinta revisión. */}
        <View style={styles.naming}>
          <View style={styles.namingField}>
            <TextField
              label={text.training.routine.nameLabel}
              placeholder={words.namePlaceholder}
              value={title}
              onChangeText={rename}
              autoCapitalize="sentences"
            />
          </View>
        </View>

        {/* What the programme amounts to, as one sentence rather than three figures in
            a case. The numbers are a consequence of the week below, not a control, and
            a case of them read as something to act on. */}
        <Text role="body" size="sm" color="secondary">
          {programLoad(weeks, summary, text.training.load)}
        </Text>
      </View>

      <ScrollView
        style={styles.scroller}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Before the week, because it is what she would want to know before building it. */}
        {planFull ? (
          <Note size="md" boxed>
            {words.planFull(limitOf(features, 'active_personal_programs') ?? 1, inTheWay.title)}
          </Note>
        ) : null}

        <DurationCard weeks={weeks} onChange={repeat} />

        <View style={styles.section}>
          {/* Sin la frase que iba debajo: decía que la semana se repite, que es lo que
              la tarjeta de duración dice justo encima, y que los días libres son
              descanso, que es lo que pone en cada día libre. */}
          <Text role="control" size="sm" color="secondary">
            {words.baseWeek}
          </Text>

          <View style={styles.days}>
            {DAYS.map((number) => {
              const day = words.days[number - 1] ?? { letter: '', name: '' }
              const routine = routineOn(number)
              const filled = routine !== undefined
              return (
                <Pressable
                  key={number}
                  accessibilityRole="button"
                  accessibilityLabel={
                    filled ? words.dayFilled(day.name, routine.title) : words.dayFree(day.name)
                  }
                  onPress={() => setChoosing(number)}
                  style={({ pressed }) => [
                    styles.dayCell,
                    {
                      backgroundColor: filled
                        ? theme.color.accent.tonal
                        : theme.color.background.surface,
                      borderColor: filled ? theme.color.border.accent : theme.color.border.subtle,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text role="label" size="2xs" color={filled ? 'accent' : 'muted'}>
                    {day.letter}
                  </Text>
                  {filled ? (
                    <Monogram name={routine.title} size="sm" />
                  ) : (
                    <View style={styles.dayFree}>
                      <FoundationIcon
                        name="add"
                        size="sm"
                        color={theme.color.icon.secondary}
                        decorative
                      />
                    </View>
                  )}
                  {/* One word, and it is allowed to be cut: the mark above carries the
                      recognition, and seven names at a seventh of the width never fit. */}
                  <Text
                    role="body"
                    size="2xs"
                    color={filled ? 'primary' : 'muted'}
                    align="center"
                    numberOfLines={1}
                  >
                    {filled ? routine.title : words.free}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text role="control" size="sm" color="secondary">
              {words.included}
            </Text>
            {included.length === 0 ? null : (
              <Text role="control" size="sm" color="accent">
                {String(included.length)}
              </Text>
            )}
          </View>
          {included.length === 0 ? (
            <Text role="body" size="sm" color="muted">
              {words.noneIncluded}
            </Text>
          ) : (
            included.map((routine) => (
              <IncludedRoutine
                key={routine.template_id}
                routine={routine}
                days={daysOf(routine)}
                muscles={muscles}
                onPress={() => {
                  revising.current = {
                    templateId: routine.template_id,
                    versions: routine.versions,
                  }
                  // This programme takes the change on the way back, so the routine's
                  // editor does not ask about it.
                  router.push({
                    pathname: '/routines/[templateId]',
                    params: { templateId: routine.template_id, programId: identity.current },
                  })
                }}
              />
            ))
          )}
        </View>

        {/* Only while the week is empty. It answers «what is this screen» and stops
            answering it the moment somebody has plainly worked it out. */}
        {summary.daysPerWeek > 0 ? null : (
          <Note size="md" boxed>
            {words.whatItIs}
          </Note>
        )}
      </ScrollView>

      {/* Anchored, and it says what it does. The tick in the header is the same act,
          but «Listo» on a screen that has been saving a draft all along says nothing
          about the one press that turns it into weeks of training. */}
      <View style={styles.anchor}>
        <Button
          label={words.save}
          icon="check"
          loading={change.busy}
          disabled={!publishable}
          onPress={() => void save()}
        />
      </View>

      {/* One sheet, not two. A `Sheet` is a real `Modal` that stays mounted through its
          own exit animation, so two of them on one screen present while the other is
          still dismissing — which iOS refuses, leaving nothing on screen and an
          invisible layer eating every touch. */}
      <Sheet
        visible={choosing !== undefined || discarding || leaving || change.asking}
        // Los dos cuerpos del día lo llevan dentro, debajo del chip.
        hideTitle={choosing !== undefined}
        onDismiss={() => {
          setChoosing(undefined)
          setDiscarding(false)
          setLeaving(false)
          if (change.asking) change.cancel()
        }}
        title={
          asked
            ? text.training.change.title
            : discarding
              ? text.training.routine.sheets.discarding
              : leaving
                ? words.keepTitle
                : chosenDay
                  ? words.whatOn(chosenDay.name)
                  : words.whatOnThatDay
        }
      >
        {asked ? (
          <ProgrammeChangeBody
            leaving={asked}
            entering={{
              title: title.trim(),
              caption: programLoad(
                weeks,
                { daysPerWeek: summary.daysPerWeek, sessions: null },
                text.training.load,
              ),
              // Nothing published has a cover yet.
              coverUrl: null,
            }}
            room={canFollowBoth(change.mine ?? [asked], features)}
            onChange={() => change.answer(asked)}
            onBoth={() => change.answer(undefined)}
            onCancel={change.cancel}
          />
        ) : leaving ? (
          <View style={styles.sheetBody}>
            <Text role="body" size="md" color="secondary">
              {words.leaving}
            </Text>
            <Button
              label={text.training.routine.leaving.save}
              onPress={() => {
                setLeaving(false)
                router.back()
              }}
            />
            <Button
              label={words.discardProgram}
              variant="quietDanger"
              onPress={() => void throwAway()}
            />
          </View>
        ) : discarding ? (
          <View style={styles.sheetBody}>
            <Text role="body" size="md" color="secondary">
              {words.discarding}
            </Text>
            <Button
              label={text.training.routine.discarding.discard}
              variant="danger"
              onPress={() => {
                setDiscarding(false)
                router.back()
              }}
            />
            <Button
              label={text.training.routine.discarding.keep}
              variant="secondary"
              onPress={() => setDiscarding(false)}
            />
          </View>
        ) : (
          <View style={styles.sheetBody}>
            {published.length === 0 ? (
              <FirstRoutineBody day={chosenDay?.name} onCreate={() => leaveToWrite(choosing)} />
            ) : (
              <DayRoutinesBody
                day={chosenDay?.name}
                routines={published}
                chosenVersionId={
                  week.find((one) => one.day === choosing)?.templateVersionId ?? null
                }
                hasDrafts={(routines ?? []).some((one) => one.template_version_id === null)}
                onChoose={(versionId) => put(choosing ?? 1, versionId)}
                onRest={() => put(choosing ?? 1, null)}
                onCreate={() => leaveToWrite(choosing)}
              />
            )}
          </View>
        )}
      </Sheet>
    </Screen>
  )
}

/**
 * La duración, que es opcional.
 *
 * **Vive aparte porque tiene dos estados y los dos hay que poder mirar.** Un programa
 * nace sin fecha de fin: la semana se repite hasta que uno cambia de plan.
 *
 * **Y es una fila, no dos.** Quitar el fin es el paso que hay por debajo de «1 semana»,
 * así que lo hace el mismo pulsador que baja el número; un botón aparte para eso
 * habría hecho crecer una tarjeta en una pantalla que ya pide sitio.
 */
export function DurationCard({
  weeks,
  onChange,
}: {
  readonly weeks: number | null
  readonly onChange: (next: number | null) => void
}) {
  const theme = useTheme()
  const text = useText()
  const words = text.training.editor.duration

  return (
    <View
      style={[
        styles.duration,
        {
          borderColor: theme.color.border.subtle,
          backgroundColor: theme.color.background.surface,
        },
      ]}
    >
      <FoundationIcon name="frequency" size="sm" color={theme.color.icon.accent} decorative />
      <View style={styles.rowText}>
        <Text role="body" size="xs" color="muted">
          {words.title}
        </Text>
        <Text role="control" size="md">
          {weeksLabel(weeks, text.training.load)}
        </Text>
      </View>
      {/* Two buttons and no third number. A `Stepper` carries its own value, and
          the card has already said «8 semanas» right there — the same figure twice
          in one row is a row somebody has to read twice to be sure. */}
      <View style={styles.tune}>
        <IconButton
          icon="subtract"
          size="sm"
          accessibilityLabel={
            weeks === MIN_WEEKS
              ? words.removeEnd
              : words.less(weeksLabel(weeks, text.training.load))
          }
          disabled={weeks === null}
          onPress={() => onChange(weeks === MIN_WEEKS ? null : (weeks ?? MIN_WEEKS) - 1)}
        />
        <IconButton
          icon="add"
          size="sm"
          accessibilityLabel={
            weeks === null ? words.addEnd : words.more(weeksLabel(weeks, text.training.load))
          }
          disabled={weeks !== null && weeks >= MAX_WEEKS}
          onPress={() => onChange(weeks === null ? MIN_WEEKS : weeks + 1)}
        />
      </View>
    </View>
  )
}

/**
 * Una de las rutinas que el programa incluye.
 *
 * **La marca es lo que mide la fila**, y por eso va en el azulejo extrapequeño: con el
 * pequeño la lista ocupaba más alto del que su contenido pedía y entraban dos rutinas
 * donde caben tres.
 */
export function IncludedRoutine({
  routine,
  days,
  muscles,
  onPress,
}: {
  readonly routine: MyRoutine
  /** Los días que le tocan, ya compuestos: «Lunes · Viernes». */
  readonly days: string
  readonly muscles: readonly MuscleTerm[] | undefined
  readonly onPress: () => void
}) {
  const words = useText().training.routine
  return (
    <ContentRow
      preview={<RoutineMark routine={routine} muscles={muscles} size="xs" />}
      name={routine.title}
      // Which days, not how many times: «Lunes · Viernes» is what the list is read for.
      caption={days}
      accessibilityLabel={words.open(routine.title)}
      onPress={onPress}
    />
  )
}

const styles = StyleSheet.create({
  // The part that stays and the part that moves.
  frame: { gap: 18, paddingBottom: 16 },
  scroller: { flex: 1 },
  content: { gap: 18, paddingBottom: 16 },
  section: { gap: 10 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  days: { flexDirection: 'row', gap: 4 },
  // One pill per day holding its letter, its mark and its name. Three loose pieces
  // stacked read as three rows of seven things; one box reads as a day.
  dayCell: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 2,
  },
  // The same room the mark takes, so a free day is the same height as a full one.
  dayFree: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  tune: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  duration: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  anchor: { paddingTop: 12, paddingBottom: FOOTER_LIFT },
  rowText: { flex: 1, gap: 2 },
  notice: { flexDirection: 'row', gap: 10, borderRadius: 16, padding: 14 },
  noticeText: { flex: 1 },
  sheetBody: { gap: 12 },
  // El azulejo es un cuadrado fijo y el nombre ocupa lo que quede.
  //
  // **Centrado y no alineado arriba.** El azulejo mide 72 y la columna de al lado —el
  // rótulo, su hueco y el campo— mide 76: alineados por la cabeza, los pies quedaban a
  // cinco puntos y se veía. Centrados, la diferencia se reparte y no se ve ninguna.
  naming: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  namingField: { flex: 1 },
  coverHint: { alignItems: 'center', gap: 4 },
  // `FIN-9`: el contexto, la pregunta, la explicación, la salida y la nota.
})
