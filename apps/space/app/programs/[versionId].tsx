/**
 * `FIN-10b` · Programa de Allfit · detalle y asignación — `HU-SP-100`.
 *
 * Choosing used to happen on the card. It shouldn't: somebody about to hand eight
 * weeks of their life to a program deserves to see every session in it first, and
 * "8 semanas · 3 días" is a summary, not the content.
 *
 * **Y se decide mirando, no leyendo.** La pantalla era una lista de nombres: el
 * programa, sus días y sus ejercicios, todo en texto. Ahora la fotografía del programa
 * encabeza, cada día del reparto lleva la de su rutina —la misma que tendrá en Entrenamiento si
 * se toma, para que abrirlo y vivirlo no sean dos productos— y cada ejercicio su
 * demostración.
 *
 * **Los días son un selector y no una lista apilada.** Los cuatro están a la vista y se
 * abre el que se quiera; antes había que desplazar ocho semanas de texto para saber qué
 * había en el cuarto. `HU-SP-100` criterio 5 pide el contenido completo, y completo no
 * quiere decir todo a la vez: quiere decir que nada queda fuera de alcance.
 *
 * **La demostración no viene con el programa.** Viene del catálogo de movimientos, que
 * es de quien es, y se cruza por identificador — igual que hace el editor de rutina. La
 * biblioteca es una caché de por vida del proceso, así que pedirla aquí no cuesta una
 * espera, y colgarla del paso habría puesto la misma imagen en dos respuestas.
 *
 * **The split, not the calendar.** A twelve-week program composes sixty sessions out
 * of five templates; what is being chosen is the five, so the days shown are the
 * distinct days of the first week.
 *
 * El estimado lleva `~` porque lo es. Nada en el catálogo registra el descanso entre
 * series ni el ritmo al que alguien corre, así que `estimatedMinutes` asume dos
 * coeficientes y los nombra donde están. Un número sin la tilde sería un número que
 * alguien se cree.
 *
 * The footer says where the program goes, because "tomar" is otherwise ambiguous: it
 * lands on the agenda and starts from Entrenamiento.
 *
 * **It also opens the programme she already follows.** Inicio shows one that has not
 * started with «Ver el programa», and that one may be a gym's or her own. The heading
 * says whose it is and the footer leads to Entrenamiento: there is nothing to take.
 *
 * **Taking one while she follows another asks first** (TECH-428): change it, or follow
 * both when her plan has room. Her own programme once it is over is taken again from
 * here, which is where «Repetir» leads.
 */

import { Badge } from '@allfitone/react-native/badge'
import { Button } from '@allfitone/react-native/button'
import { Scrim } from '@allfitone/react-native/gradient'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Screen } from '@allfitone/react-native/screen'
import { Sheet } from '@allfitone/react-native/sheet'
import { Switch } from '@allfitone/react-native/switch'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { semanticMotion } from '@allfitone/react-native/tokens'
import { Image } from 'expo-image'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ApiError } from '../../src/client'
import { createSpaceProgramFlow } from '../../src/client/programs-transport'
import { deviceTimezone } from '../../src/client/timezone'
import { askForWeek } from '../../src/client/train-visit'
import {
  canFollowBoth,
  isProgrammeLimit,
  programmeInTheWay,
} from '../../src/client/programme-change'
import type { MyProgram, ProgramDetail } from '../../src/client/programs'
import {
  programEyebrow,
  sessionMinutes,
  targetLabel,
  totalExercises,
} from '../../src/client/program-catalogue'
import { readExerciseLibrary } from '../../src/client/exercise-library'
import { FROM_PROGRAM } from '../../src/client/exercise-pick'
import { createSpaceContentFlow } from '../../src/client/content-transport'
import { useFloatingBar } from '../../src/components/floating-bar'
import { ProgramLoading } from '../../src/components/loading-shapes'
import { zoneLabel } from '../../src/components/program-card'
import { DayCard, ExerciseCard, Figure } from '../../src/components/program-detail'
import type { Goals } from '../../src/client/nutrition'
import { createSpaceNutritionFlow } from '../../src/client/nutrition-transport'
import { programNutritionCopy, replacesGoal } from '../../src/client/program-nutrition'
import { ProgramNutritionCard } from '../../src/components/program-nutrition-card'
import { ProgrammeChangeBody } from '../../src/components/program-sheets'
import { refusedFeature, usePlan, useUpgradeSheet } from '../../src/components/upgrade-sheet'
import { useLocale, useText } from '../../src/i18n/use-text'
import { useUnits } from '../../src/units/use-units'

/** Lo que ocupa la fotografía del programa. La del lienzo, sobre un alto de 844. */
const HERO = 252
// The anchored footer stands on the safe area: on Android that is the whole navigation
// bar, and a fixed padding left the caption underneath it. The same lift as other footers.
const FOOTER_LIFT = 14
// How far the list ends above the safe area, so its last day is not left under the footer.
const FOOTER_CLEARANCE = 176
// The footer grows by the nutrition switch; the list ends above it, not under it.
const ADOPT_CLEARANCE = 256

export default function ProgramVersion() {
  const locale = useLocale()
  const text = useText()
  const words = text.training.program
  const units = useUnits()
  const router = useRouter()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { versionId } = useLocalSearchParams<{ versionId: string }>()
  const flow = useMemo(() => createSpaceProgramFlow(), [])

  const content = useMemo(() => createSpaceContentFlow(), [])
  const [detail, setDetail] = useState<ProgramDetail | undefined>(undefined)
  /** Qué día del reparto está abierto. El primero, porque uno tiene que estarlo. */
  const [openDay, setOpenDay] = useState(0)
  /** La demostración de cada movimiento, por identificador. Del catálogo, no del programa. */
  const [previews, setPreviews] = useState<ReadonlyMap<string, string | null>>(new Map())
  const [choosing, setChoosing] = useState(false)
  /** Her programmes, which say whether this one is over and which one it would replace. */
  const [mine, setMine] = useState<readonly MyProgram[] | undefined>(undefined)
  const [leaving, setLeaving] = useState<MyProgram | undefined>(undefined)
  const [adoptNutrition, setAdoptNutrition] = useState(true)
  const [sessionExpired, setSessionExpired] = useState(false)
  const [failure, setFailure] = useState<'expired' | 'read' | 'gone' | 'choose' | undefined>(
    undefined,
  )

  useEffect(() => {
    if (!versionId) return
    let active = true

    // La biblioteca detrás y no delante: la pantalla ya tiene qué dibujar sin las
    // demostraciones, y es una caché de por vida del proceso.
    void readExerciseLibrary(content)
      .then((library) => {
        if (!active) return
        setPreviews(new Map(library.movements.map((one) => [one.id, one.demo_url])))
      })
      .catch(() => undefined)

    void flow
      .readMyPrograms()
      .then((list) => active && setMine(list))
      .catch(() => undefined)

    flow
      .readDetail(versionId)
      .then((current) => {
        if (active) setDetail(current)
      })
      .catch((cause: unknown) => {
        if (!active) return
        if (cause instanceof ApiError && cause.failure === 'unauthenticated') {
          setSessionExpired(true)
          setFailure('expired')
          return
        }
        setFailure(cause instanceof ApiError && cause.failure === 'not-found' ? 'gone' : 'read')
      })

    return () => {
      active = false
    }
  }, [content, flow, versionId])

  const features = usePlan()
  const upgrade = useUpgradeSheet(features)

  const readMine = async (): Promise<readonly MyProgram[]> => {
    const list = await flow.readMyPrograms().catch(() => undefined)
    if (list) setMine(list)
    return list ?? []
  }

  const press = async () => {
    setChoosing(true)
    const other = programmeInTheWay(mine ?? (await readMine()))
    setChoosing(false)
    if (other) setLeaving(other)
    else await take()
  }

  /** After the sheet has left: iOS leaves a closing modal over the one that follows it. */
  const answer = (replaced: MyProgram | undefined) => {
    setLeaving(undefined)
    setTimeout(() => void take(replaced), semanticMotion.exit.duration + 60)
  }

  const take = async (replaced?: MyProgram) => {
    if (!detail) return
    setChoosing(true)
    setFailure(undefined)
    try {
      await flow.choose({
        program_version_id: detail.program_version_id,
        timezone: deviceTimezone(),
        adopt_nutrition: detail.nutrition !== null && adoptNutrition,
        ...(replaced ? { replaces_assignment_id: replaced.assignment_id } : {}),
      })
      askForWeek()
      router.dismissTo('/train')
    } catch (cause: unknown) {
      // The place was taken meanwhile: the question answers it, and Pro does not.
      const limited = isProgrammeLimit(refusedFeature(cause))
      const other = limited ? programmeInTheWay(await readMine()) : undefined
      if (other) {
        setLeaving(other)
        return
      }
      if (upgrade.handled(cause)) return
      // Taken meanwhile, from another screen: the footer says so instead of an error.
      if (cause instanceof ApiError && cause.failure === 'conflict') {
        setDetail({ ...detail, in_force: true })
      } else if (cause instanceof ApiError && cause.failure === 'unauthenticated') {
        setSessionExpired(true)
        setFailure('expired')
      } else {
        setFailure('choose')
      }
    } finally {
      setChoosing(false)
    }
  }

  const nutrition = detail?.nutrition
    ? programNutritionCopy(detail.nutrition, detail.days_per_week, locale, text.training.nutrition)
    : null
  const days = detail?.days ?? []
  const shown = days[Math.min(openDay, Math.max(0, days.length - 1))]
  // A programme the person is already on has nothing to take or adopt (TECH-382).
  const taken = detail?.in_force === true
  const over = mine?.some(
    (one) => one.finished && one.program_version_id === detail?.program_version_id,
  )
  const adopting = nutrition !== null && !taken

  const floating = useFloatingBar()

  // Only to say whether a goal of hers is replaced, so a failed read says nothing.
  const [goals, setGoals] = useState<Goals | undefined>(undefined)
  useEffect(() => {
    if (!adopting) return undefined
    let active = true
    createSpaceNutritionFlow()
      .readGoals()
      .then((read) => active && setGoals(read))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [adopting])

  return (
    <Screen edges={[]} style={styles.bare}>
      <Animated.ScrollView
        onScroll={floating.onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + (adopting ? ADOPT_CLEARANCE : FOOTER_CLEARANCE) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* La fotografía llega hasta el borde superior, así que la pantalla no reserva
            área segura y el héroe paga la suya: el botón de volver cae bajo la hora. */}
        <View style={[styles.hero, { height: HERO }]}>
          {detail?.cover_url ? (
            <>
              <Image
                source={detail.cover_url}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                contentPosition="top"
                transition={200}
              />
              {/* El velo lo pone la pantalla y no el archivo: la portada es la misma
                  que el catálogo sirve sin tratamiento, y hornearlo la apagaría en
                  todos los sitios donde sale. */}
              <Scrim height={HERO} coverage={0.999} onset={0.24} />
            </>
          ) : null}

          {detail ? (
            <View style={styles.heading} onLayout={floating.onFirstText}>
              <Text role="eyebrow" size="2xs" color="accent">
                {programEyebrow(detail, words)}
              </Text>
              <Text role="display" size="3xl" uppercase accessibilityRole="header">
                {detail.title}
              </Text>
            </View>
          ) : null}
        </View>

        {failure ? (
          <InlineAlert
            message={failure === 'expired' ? text.training.expired : words.failure[failure]}
            style={styles.gutter}
          />
        ) : null}

        {detail ? (
          <>
            <View style={[styles.figures, styles.gutter]}>
              <Figure
                value={detail.weeks === null ? '∞' : String(detail.weeks)}
                unit={detail.weeks === null ? words.endless : words.weeks}
              />
              <Figure value={String(detail.days_per_week)} unit={words.daysPerWeek} />
              {sessionMinutes(days) > 0 ? (
                <Figure value={String(sessionMinutes(days))} unit={words.minutesPerSession} />
              ) : null}
            </View>

            {detail.notes ? (
              <Text role="body" size="sm" color="secondary" style={styles.gutter}>
                {detail.notes}
              </Text>
            ) : null}

            <View style={[styles.zones, styles.gutter]}>
              {detail.emphases.map((zone) => (
                <Badge key={zone} label={zoneLabel(zone, text)} variant="quiet" />
              ))}
            </View>

            {nutrition ? (
              <View style={styles.gutter}>
                <ProgramNutritionCard copy={nutrition} />
              </View>
            ) : null}

            <View style={[styles.sectionHead, styles.gutter]}>
              <Text role="eyebrow" size="2xs" color="muted">
                {words.days}
              </Text>
              <Text role="control" size="xs" color="muted">
                {words.exercisesTotal(totalExercises(days))}
              </Text>
            </View>

            {/* Los días se desplazan en horizontal y sangran el margen: el cuarto tiene
                que asomar, o un reparto de cinco parece de tres. */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.deck}
            >
              {days.map((day, index) => (
                <DayCard
                  // A gym may plan two sessions on one day, so the day alone is not a key.
                  key={`${String(day.day)}-${String(index)}`}
                  day={day}
                  ordinal={index + 1}
                  open={index === openDay}
                  onPress={() => setOpenDay(index)}
                />
              ))}
            </ScrollView>

            {shown ? (
              <>
                <View style={[styles.sectionHead, styles.gutter]}>
                  <Text role="eyebrow" size="2xs" color="muted">
                    {`${shown.title.toUpperCase()} · ${words.exercisesCaps(shown.steps.length)}`}
                  </Text>
                  <Text role="eyebrow" size="2xs" color="muted">
                    {words.setsByReps}
                  </Text>
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.deck}
                >
                  {shown.steps.map((step) => {
                    const movementId = step.movement_id
                    return (
                      <ExerciseCard
                        key={step.position}
                        name={step.movement ?? words.exercise}
                        target={targetLabel(
                          step.target,
                          text.training.catalogue,
                          units.distance,
                          locale,
                        )}
                        picture={movementId ? (previews.get(movementId) ?? null) : null}
                        // Push, so volver lands back here with the same day open.
                        onPress={
                          movementId
                            ? () =>
                                router.push({
                                  pathname: '/routines/exercises/[movementId]',
                                  params: { movementId, from: FROM_PROGRAM },
                                })
                            : undefined
                        }
                      />
                    )
                  })}
                </ScrollView>
              </>
            ) : null}
          </>
        ) : null}

        {detail === undefined && !failure ? (
          <View style={styles.gutter}>
            <ProgramLoading label={words.loading} />
          </View>
        ) : null}
      </Animated.ScrollView>

      {floating.bar}

      {/* **Fuera del desplazamiento.** Dentro del héroe se iba con la fotografía, y en
          un programa de doce semanas salir exigía subir hasta arriba del todo. Va
          después del `ScrollView` para quedar encima de él sin pelearse por el orden. */}
      <IconButton
        icon="back"
        accessibilityLabel={text.common.back}
        onPress={() => router.back()}
        style={[styles.back, { top: insets.top + 8 }]}
      />

      {detail ? (
        <View
          style={[
            styles.footer,
            {
              paddingBottom: insets.bottom + FOOTER_LIFT,
              backgroundColor: theme.color.background.canvas,
            },
          ]}
        >
          <View style={[styles.hairline, { backgroundColor: theme.color.border.subtle }]} />
          {/* Encendido por defecto: quien elige un programa suele querer comer para él, y
              apagarlo es un toque. Adoptar reemplaza la meta; la anterior queda en el historial. */}
          {adopting ? (
            <View
              style={[
                styles.adopt,
                {
                  backgroundColor: theme.color.background.surface,
                  borderColor: theme.color.border.subtle,
                },
              ]}
            >
              <Switch label={words.adopt} value={adoptNutrition} onChange={setAdoptNutrition} />
              {replacesGoal(goals) ? (
                <Text role="body" size="xs" color="muted">
                  {words.adoptNote}
                </Text>
              ) : null}
            </View>
          ) : null}
          {taken ? (
            <Button
              label={words.goTrain}
              icon="training"
              // Back to the tab, closing what was opened on top of it: `replace` swapped this
              // screen alone and left the programme list under the tabs, where Android's
              // back button found it again from any tab (TECH-407).
              onPress={() => router.dismissTo('/train')}
            />
          ) : (
            <Button
              label={over ? words.repeat : words.take}
              icon="check"
              loading={choosing}
              disabled={sessionExpired}
              onPress={() => void press()}
            />
          )}
          <Text role="body" size="sm" color="muted" align="center">
            {taken ? words.takenNote : over ? words.repeatNote : words.takeNote}
          </Text>
        </View>
      ) : null}
      <Sheet
        visible={leaving !== undefined}
        onDismiss={() => setLeaving(undefined)}
        title={text.training.change.title}
      >
        {leaving && detail ? (
          <ProgrammeChangeBody
            leaving={leaving}
            entering={{
              title: detail.title,
              caption: [
                detail.weeks === null
                  ? text.training.catalogue.noEndDate
                  : text.training.catalogue.weeks(detail.weeks),
                text.training.catalogue.days(detail.days_per_week),
              ].join(' · '),
              coverUrl: detail.cover_url,
            }}
            room={canFollowBoth(mine ?? [leaving], features)}
            onChange={() => answer(leaving)}
            onBoth={() => answer(undefined)}
            onCancel={() => setLeaving(undefined)}
          />
        ) : null}
      </Sheet>
      {upgrade.sheet}
    </Screen>
  )
}

const GUTTER = 24

const styles = StyleSheet.create({
  // La fotografía llega al borde, así que el margen lo pone cada bloque y no la pantalla.
  bare: { paddingHorizontal: 0 },
  // La barra de acción flota encima, y debajo de la tira de ejercicios va su
  // nombre: con ciento cincuenta, el nombre quedaba detrás del botón.
  content: { gap: 14 },
  gutter: { marginHorizontal: GUTTER },
  hero: { justifyContent: 'flex-end', overflow: 'hidden' },
  // Redondo, que es como vuelve atrás el resto de la aplicación. El lienzo lo dibuja
  // con esquina blanda, pero dos formas para el mismo gesto son dos gestos.
  back: { position: 'absolute', left: GUTTER },
  heading: { gap: 4, paddingHorizontal: GUTTER, paddingBottom: 18 },
  figures: { flexDirection: 'row', gap: 22 },
  zones: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  // Sangra el margen por dentro, para que la primera tarjeta quede alineada con el
  // texto y la última no se pegue al borde.
  deck: { gap: 10, paddingHorizontal: GUTTER },
  hairline: { position: 'absolute', top: 0, left: 0, right: 0, height: 1 },
  // Anclado, porque la decisión tiene que alcanzarse sin llegar al final de doce semanas.
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: GUTTER,
    paddingTop: 14,
    gap: 10,
  },
  adopt: {
    gap: 2,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
})
