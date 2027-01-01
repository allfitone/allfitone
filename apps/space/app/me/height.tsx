/**
 * Recording height from «Datos fitness» (OP-IDN-006). Always free.
 *
 * TestFlight found the «Estatura» row opening «Cuerpo», which cannot record height, so
 * height could not be changed after the onboarding. This is the screen that row opens.
 *
 * The body outline stands still and a mark sits fixed on its crown; the ruler slides
 * under the mark. Moving the ruler rather than the mark keeps the mark and the head in
 * agreement, and the gesture is the one the onboarding wheel already taught. The outline
 * is the library's own, the one the muscle figure draws, so nothing here is a new
 * drawing of a body. The arithmetic is in `height-ruler.ts`, where it is tested.
 *
 * The ruler is drawn here rather than taken from the Design System: its `WheelPicker`
 * centres its window and turns numbers, and this needs ticks passing under a mark that
 * sits wherever the crown is.
 */

import { Button } from '@allfitone/react-native/button'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Note } from '@allfitone/react-native/note'
import { Screen } from '@allfitone/react-native/screen'
import { SegmentedControl } from '@allfitone/react-native/segmented-control'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native'
import { SvgFemaleWrapper } from 'react-native-body-highlighter/dist/components/SvgFemaleWrapper'
import { SvgMaleWrapper } from 'react-native-body-highlighter/dist/components/SvgMaleWrapper'
import { G, Path } from 'react-native-svg'

import { latestOf, shortDay, type BodyRecord } from '../../src/client/body'
import { readBodyRecords, recordBodyMeasure } from '../../src/client/body-transport'
import {
  figureSex,
  headPaths,
  heightDeclaration,
  markOffset,
  offsetFor,
  rulerLayout,
  TICK_GAP,
  tickFor,
  valueAt,
} from '../../src/client/height-ruler'
import {
  canSubmitMeasure,
  displayIn,
  readingFor,
  RESTING_HEIGHT_CM,
  toCanonical,
  unitFromSaved,
  type LengthUnit,
} from '../../src/client/measures-form'
import { selectionTick } from '../../src/client/selection-tick'
import { deviceTimezone } from '../../src/client/timezone'
import { useText } from '../../src/i18n/use-text'

const FIGURE_SCALE = 0.85
const FIGURE_WIDTH = 200 * FIGURE_SCALE
const FIGURE_HEIGHT = 400 * FIGURE_SCALE
const RULER_WIDTH = 64
const PILL_ROOM = 88
const TICK_LENGTH = { major: 24, mid: 16, minor: 9 } as const

const readingText = (canonical: number, unit: LengthUnit) => {
  const reading = readingFor(canonical, unit)
  return `${reading.text} ${reading.suffix}`.trim()
}

export default function HeightScreen() {
  const router = useRouter()
  const text = useText()
  const words = text.fitness.edit.height
  const theme = useTheme()
  const params = useLocalSearchParams<{ sex?: string }>()
  const sex = figureSex(params.sex)
  const Outline = sex === 'male' ? SvgMaleWrapper : SvgFemaleWrapper
  const mark = markOffset(sex, FIGURE_HEIGHT)
  const ruler = useRef<ScrollView>(null)
  const passing = useRef<number | null>(null)
  const today = useMemo(
    () => new Intl.DateTimeFormat('en-CA', { timeZone: deviceTimezone() }).format(new Date()),
    [],
  )

  const [latest, setLatest] = useState<BodyRecord | undefined>(undefined)
  const [centimetres, setCentimetres] = useState(RESTING_HEIGHT_CM)
  const [unit, setUnit] = useState<LengthUnit>('cm')
  const [live, setLive] = useState<number | null>(null)
  const [touched, setTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState(false)

  useEffect(() => {
    let active = true
    readBodyRecords()
      .then((read) => {
        const last = latestOf(read, 'body_height')
        if (!active || !last) return
        setLatest(last)
        setCentimetres(last.value)
        setUnit(unitFromSaved(last.original_unit_code, 'cm') as LengthUnit)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const shown = displayIn(centimetres, unit)
  const layout = useMemo(() => rulerLayout(unit, mark, FIGURE_HEIGHT), [unit, mark])

  // Follows the value when something other than a scroll moves it: a unit, a load.
  useEffect(() => {
    ruler.current?.scrollTo({ y: offsetFor(shown, unit), animated: false })
  }, [shown, unit])

  const choose = (value: number) => {
    setCentimetres(toCanonical(value, unit))
    setTouched(true)
  }

  const track = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const over = valueAt(event.nativeEvent.contentOffset.y, unit)
    if (over === passing.current) return
    passing.current = over
    setLive(over)
    selectionTick()
  }

  const settle = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    passing.current = null
    setLive(null)
    choose(valueAt(event.nativeEvent.contentOffset.y, unit))
  }

  // Letting go with speed left is not stopping; the glide settles it.
  const released = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (Math.abs(event.nativeEvent.velocity?.y ?? 0) > 0.05) return
    settle(event)
  }

  const step = (by: number) => {
    if (!saving) choose(valueAt(offsetFor(shown + by, unit), unit))
  }

  const reading =
    live === null ? readingText(centimetres, unit) : readingText(toCanonical(live, unit), unit)
  const submittable = canSubmitMeasure({
    touched: touched || latest !== undefined,
    submitting: saving,
    sessionExpired: false,
  })

  const save = async () => {
    setSaving(true)
    setFailure(false)
    try {
      await recordBodyMeasure(heightDeclaration(centimetres, unit, today))
      router.back()
    } catch {
      setFailure(true)
      setSaving(false)
    }
  }

  return (
    <Screen edges={['top', 'bottom']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="close"
          accessibilityLabel={words.closeUnsaved}
          onPress={() => router.back()}
        />
        <Text role="control" size="xl" accessibilityRole="header" style={styles.title}>
          {words.title}
        </Text>
        <View style={styles.headerSpace} />
      </View>

      <View style={styles.content}>
        <View style={styles.stage}>
          <View style={styles.figure} importantForAccessibility="no-hide-descendants">
            <Outline
              side="front"
              gender={sex}
              scale={FIGURE_SCALE}
              border={theme.color.border.default}
            >
              {/* Drawn as the wrapper draws its own outline, which stops at the ears. */}
              <G stroke={theme.color.border.default} strokeWidth={2} fill="none">
                {headPaths(sex).map((d) => (
                  <Path key={d} d={d} vectorEffect="non-scaling-stroke" />
                ))}
              </G>
            </Outline>
          </View>

          <View
            style={styles.ruler}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={words.ruler}
            accessibilityValue={{
              text: `${readingFor(centimetres, unit).text} ${words.spoken[unit]}`,
            }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(event) =>
              step(event.nativeEvent.actionName === 'increment' ? 1 : -1)
            }
          >
            <ScrollView
              ref={ruler}
              scrollEnabled={!saving}
              showsVerticalScrollIndicator={false}
              snapToInterval={TICK_GAP}
              decelerationRate="fast"
              bounces={false}
              overScrollMode="never"
              scrollEventThrottle={16}
              contentOffset={{ x: 0, y: offsetFor(shown, unit) }}
              contentContainerStyle={{
                paddingTop: layout.paddingTop,
                paddingBottom: layout.paddingBottom,
              }}
              onScroll={track}
              onScrollEndDrag={released}
              onMomentumScrollEnd={settle}
              importantForAccessibility="no-hide-descendants"
            >
              {layout.rows.map(({ value, selectable }) => {
                const tick = tickFor(value, unit)
                return (
                  <View key={value} style={[styles.row, !selectable && styles.beyond]}>
                    <View
                      style={[
                        styles.tick,
                        {
                          width: TICK_LENGTH[tick.kind],
                          backgroundColor:
                            tick.kind === 'minor'
                              ? theme.color.border.default
                              : theme.color.border.strong,
                        },
                      ]}
                    />
                    {selectable && tick.kind === 'major' ? (
                      <Text role="display" size="sm" color="muted" style={styles.label}>
                        {tick.label}
                      </Text>
                    ) : null}
                  </View>
                )
              })}
            </ScrollView>
          </View>

          {/* Fixed on the crown, across figure and ruler; the reading rides at its end. */}
          <View
            pointerEvents="none"
            style={[styles.mark, { top: mark - 1, backgroundColor: theme.color.icon.accent }]}
          />
          <View
            pointerEvents="none"
            style={[styles.pill, { top: mark - 16, backgroundColor: theme.color.action.primary }]}
          >
            <Text role="control" size="sm" style={{ color: theme.color.accent.onAccent }}>
              {reading}
            </Text>
          </View>
        </View>

        <Text role="body" size="xs" color="muted" align="center">
          {latest
            ? words.lastTime(readingText(latest.value, unit), shortDay(latest.measured_on, text))
            : words.first}
        </Text>

        <SegmentedControl
          size="sm"
          items={[
            { value: 'cm', label: 'CM', accessibilityLabel: words.spoken.cm },
            { value: 'in', label: 'FT', accessibilityLabel: words.spoken.in },
          ]}
          value={unit}
          onChange={(next) => {
            if (!saving) setUnit(next)
          }}
          accessibilityLabel={words.unit}
          style={styles.units}
        />

        <Note>{words.tip}</Note>
        {failure ? <InlineAlert message={words.saveFailed} /> : null}
      </View>

      <View style={styles.footer}>
        <Button
          label={words.save}
          disabled={!submittable}
          loading={saving}
          onPress={() => void save()}
        />
        {!submittable && !saving ? (
          <Text role="body" size="xs" color="muted" align="center">
            {words.firstHint}
          </Text>
        ) : null}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  title: { flex: 1, textAlign: 'center' },
  headerSpace: { width: 44 },
  content: { flex: 1, paddingHorizontal: 20, paddingTop: 4, gap: 18 },
  stage: {
    flexDirection: 'row',
    alignSelf: 'center',
    height: FIGURE_HEIGHT,
    gap: 16,
    paddingRight: PILL_ROOM,
  },
  figure: { width: FIGURE_WIDTH, height: FIGURE_HEIGHT },
  ruler: { width: RULER_WIDTH, height: FIGURE_HEIGHT, overflow: 'hidden' },
  row: { height: TICK_GAP },
  beyond: { opacity: 0.35 },
  tick: { position: 'absolute', left: 0, top: -1, height: 2, borderRadius: 1 },
  label: { position: 'absolute', left: 30, top: -10 },
  mark: { position: 'absolute', left: 0, right: 0, height: 2, borderRadius: 1 },
  pill: {
    position: 'absolute',
    right: 0,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    justifyContent: 'center',
  },
  units: { alignSelf: 'center' },
  footer: { paddingHorizontal: 20, paddingBottom: 12, gap: 8 },
})
