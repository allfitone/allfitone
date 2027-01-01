/**
 * Correcting a saved meal (N-4d, N-4e, HU-SP-069, ADR-040).
 *
 * **It is recorded and corrected with the same pieces** (TECH-425): each food is a row that
 * opens to adjust its amount or its values, and one more comes from the catalogue. What the
 * person does not touch goes back exactly as it was saved.
 *
 * **A correction keeps the hour and the day** (OP-NUT-001 froze them) and names the
 * revision it read. If the meal changed on another device meanwhile, nothing is
 * overwritten: the sheet offers the saved version or to drop this correction (N-4e).
 */

import { Button } from '@allfitone/react-native/button'
import { IconButton } from '@allfitone/react-native/icon-button'
import { FoundationIcon } from '@allfitone/react-native/icons'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Screen } from '@allfitone/react-native/screen'
import { Sheet } from '@allfitone/react-native/sheet'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { getNativeFontFamily } from '@allfitone/react-native/fonts'
import { typography, withAlpha } from '@allfitone/react-native/tokens'
import * as Haptics from 'expo-haptics'
import { Image } from 'expo-image'
import * as ImagePicker from 'expo-image-picker'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ApiError } from '../../src/client'
import { captureTotals, withKnownFood, type Food } from '../../src/client/capture'
import { clockLabel } from '../../src/client/finished'
import { correctionOf, foodsNamedBy, itemsOf } from '../../src/client/meal-correction'
import {
  MEAL_TYPES,
  type GoalTarget,
  type MealPatch,
  type MealType,
  type NutritionMeal,
} from '../../src/client/nutrition'
import { createSpaceNutritionFlow } from '../../src/client/nutrition-transport'
import { deviceTimezone } from '../../src/client/timezone'
import { bottomClearance } from '../../src/client/dock'
import { useFloatingBar } from '../../src/components/floating-bar'
import { FIGURE_TRACKING, macroColor, MacroDots } from '../../src/components/nutrition-ui'
import { MealItemRow } from '../../src/components/meal-items'
import { SheetChoice } from '../../src/components/sheet-choice'
import { useMealItems } from '../../src/components/use-meal-items'
import { useText } from '../../src/i18n/use-text'
import { RetryAlert } from '../../src/components/retry-alert'
import { useRetry } from '../../src/components/use-retry'

const HEADER_HEIGHT = 330
const MACROS = ['protein', 'carbohydrates', 'fat'] as const

const localDay = (timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())

type Photo = {
  readonly uri: string
  readonly base64: string
  readonly type: 'image/jpeg' | 'image/png' | 'image/webp'
}

export default function CorrectMealScreen() {
  const { mealId } = useLocalSearchParams<{ mealId: string }>()
  const router = useRouter()
  const theme = useTheme()
  const { nutrition: text, session } = useText()
  const insets = useSafeAreaInsets()
  const floating = useFloatingBar()
  const timeZone = useMemo(() => deviceTimezone(), [])
  const flow = useMemo(() => createSpaceNutritionFlow(), [])

  const [read, setRead] = useState<NutritionMeal | undefined>(undefined)
  const [mealType, setMealType] = useState<MealType>('lunch')
  const [targets, setTargets] = useState<readonly GoalTarget[]>([])
  const [foods, setFoods] = useState<readonly Food[]>([])
  const list = useMealItems({ mealType, targets })
  const { setItems } = list
  // The meal shows at once; the measures of its foods arrive after, and change no figure.
  const items = list.items.map((item) => (item.food ? item : withKnownFood(item, foods)))
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<Photo | 'remove' | undefined>(undefined)
  const [saving, setSaving] = useState(false)
  const [typing, setTyping] = useState(false)

  // The save bar would ride the keyboard over the fields being typed in, and take a tap meant for them.
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardWillShow', () => setTyping(true))
    const hidden = Keyboard.addListener('keyboardWillHide', () => setTyping(false))
    return () => {
      shown.remove()
      hidden.remove()
    }
  }, [])
  const [failure, setFailure] = useState<string | undefined>(undefined)
  // The meal being corrected that did not load: apart from `failure`, and it retries.
  const [readFailed, setReadFailed] = useState(false)
  const { attempt, retrying, retry, settled } = useRetry()
  const [asking, setAsking] = useState<'photo' | 'conflict' | undefined>(undefined)

  const fill = useCallback(
    (meal: NutritionMeal) => {
      setRead(meal)
      setMealType(meal.meal_type)
      setNote(meal.note ?? '')
      setPhoto(undefined)
      const saved = itemsOf(meal)
      setItems(saved)
      void foodsNamedBy(saved, (name) => flow.searchFoods(name)).then(setFoods)
    },
    [flow, setItems],
  )

  useEffect(() => {
    let active = true
    flow
      .readMeal(mealId)
      .then((meal) => {
        if (!active) return
        fill(meal)
        setReadFailed(false)
      })
      .catch(() => active && setReadFailed(true))
      .finally(settled)
    return () => {
      active = false
    }
    // `attempt` is only here so that «Reintentar» asks again.
  }, [flow, fill, mealId, attempt, settled])

  // The label of a food measures against the person's goal; without one, against the norm.
  useEffect(() => {
    let active = true
    flow
      .readGoals()
      .then((goals) => active && setTargets(goals.active?.targets ?? []))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [flow])

  const totals = captureTotals(items)
  const shownPhoto = photo === 'remove' ? null : photo ? photo.uri : (read?.photo?.url ?? null)
  const grams = MACROS.map((code) => totals[code] ?? 0)
  const gramsTotal = grams.reduce((sum, value) => sum + value, 0)

  const pick = async (from: 'camera' | 'library') => {
    setAsking(undefined)
    const options = { mediaTypes: ['images' as const], quality: 0.6, base64: true }
    if (from === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync()
      if (!permission.granted) return
    }
    const result =
      from === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options)
    const asset = result.canceled ? undefined : result.assets[0]
    if (!asset?.base64) return
    const mime =
      asset.mimeType === 'image/png' || asset.mimeType === 'image/webp'
        ? asset.mimeType
        : 'image/jpeg'
    setPhoto({ uri: asset.uri, base64: asset.base64, type: mime })
  }

  const photoPatch: MealPatch =
    photo === 'remove'
      ? { remove_photo: true }
      : photo
        ? { photo: { content_type: photo.type, content: photo.base64 } }
        : {}

  const save = async () => {
    if (!read) return
    setSaving(true)
    setFailure(undefined)
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    try {
      await flow.reviseMeal(read, (from) => {
        const patch = { ...correctionOf(from, { mealType, note, items }), ...photoPatch }
        return Object.keys(patch).length > 0 ? patch : null
      })
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      router.back()
    } catch (cause) {
      setSaving(false)
      if (cause instanceof ApiError && cause.failure === 'conflict') setAsking('conflict')
      else setFailure(text.mealSaveFailed)
    }
  }

  const close = (
    <IconButton icon="close" accessibilityLabel={text.closeUnsaved} onPress={() => router.back()} />
  )
  if (!read) {
    return (
      <Screen edges={['top']}>
        <View style={styles.waitingTop}>{close}</View>
        <View style={styles.waiting}>
          {readFailed ? (
            <RetryAlert message={text.mealReadFailed} onRetry={retry} retrying={retrying} />
          ) : (
            <ActivityIndicator color={theme.color.icon.accent} />
          )}
        </View>
      </Screen>
    )
  }

  const timeShown = clockLabel(read.occurred_at, timeZone, session.time)
  const dayLabel =
    read.local_date === localDay(timeZone)
      ? text.today
      : text.log.shortDate(read.local_date.slice(8), read.local_date.slice(5, 7))

  return (
    <Screen edges={[]} padded={false}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.grow}
      >
        <Animated.ScrollView
          onScroll={floating.onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.hero,
              {
                height: HEADER_HEIGHT + insets.top,
                paddingTop: insets.top + 64,
                backgroundColor: theme.color.background.surfaceMuted,
              },
            ]}
          >
            {shownPhoto ? (
              <Image source={shownPhoto} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <View style={[StyleSheet.absoluteFill, styles.heroEmpty]}>
                <FoundationIcon
                  name="nutrition"
                  customSize={72}
                  color={theme.color.icon.secondary}
                  decorative
                />
              </View>
            )}
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: withAlpha(theme.color.background.canvas, 0.4) },
              ]}
            />

            <View
              onLayout={floating.onFirstText}
              style={[
                styles.lockNote,
                { backgroundColor: withAlpha(theme.color.background.canvas, 0.8) },
              ]}
            >
              <FoundationIcon name="info" size="xs" color={theme.color.icon.secondary} decorative />
              <Text role="body" size="xs" color="secondary">
                {text.log.timeLocked}
              </Text>
            </View>

            <View style={styles.heroBottom}>
              <View style={styles.total}>
                <Text
                  role="display"
                  tracking={FIGURE_TRACKING}
                  size="6xl"
                  style={styles.totalNumber}
                >
                  {String(Math.round(totals.energy ?? 0))}
                </Text>
                <Text role="control" size="lg" style={styles.totalUnit}>
                  kcal
                </Text>
              </View>
              <View style={styles.bar}>
                {MACROS.map((code, index) =>
                  (grams[index] ?? 0) > 0 ? (
                    <View
                      key={code}
                      style={{
                        flex: (grams[index] ?? 0) / Math.max(1, gramsTotal),
                        height: 8,
                        borderRadius: 4,
                        backgroundColor: macroColor(theme, code),
                      }}
                    />
                  ) : null,
                )}
                {gramsTotal === 0 ? (
                  <View
                    style={[
                      styles.barEmpty,
                      { backgroundColor: theme.color.background.surfaceMuted },
                    ]}
                  />
                ) : null}
              </View>
              <MacroDots totals={totals} />
            </View>
          </View>

          <View style={[styles.body, { backgroundColor: theme.color.background.canvas }]}>
            <View style={[styles.types, { backgroundColor: theme.color.background.surface }]}>
              {MEAL_TYPES.map((one) => (
                <Pressable
                  key={one}
                  accessibilityRole="button"
                  accessibilityState={{ selected: one === mealType }}
                  onPress={() => setMealType(one)}
                  style={[
                    styles.type,
                    one === mealType ? { backgroundColor: theme.color.icon.accent } : null,
                  ]}
                >
                  <Text role="control" size="sm" color={one === mealType ? 'inverse' : 'secondary'}>
                    {text.meals[one]}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.sectionHead}>
              <Text role="control" size="lg">
                {text.whatYouAte}
              </Text>
              <Text role="body" size="sm" color="muted">
                {text.items(items.length)}
              </Text>
            </View>

            {readFailed ? (
              <RetryAlert message={text.mealReadFailed} onRetry={retry} retrying={retrying} />
            ) : null}
            {failure ? <InlineAlert message={failure} /> : null}

            {items.map((item) => (
              <MealItemRow key={item.key} item={item} onPress={() => list.openEditing(item)} />
            ))}

            <Button
              label={text.log.addFood}
              icon="add"
              variant="secondary"
              onPress={list.searchToAdd}
            />

            <View
              style={[
                styles.note,
                {
                  borderColor: note ? theme.color.border.accent : theme.color.border.subtle,
                  backgroundColor: theme.color.background.surface,
                },
              ]}
            >
              <FoundationIcon name="edit" size="sm" color={theme.color.icon.secondary} decorative />
              <View style={styles.grow}>
                <Text role="eyebrow" size="2xs" color="muted" uppercase>
                  {text.log.note}
                </Text>
                <TextInput
                  accessibilityLabel={text.log.noteLabel}
                  testID="note"
                  value={note}
                  onChangeText={setNote}
                  placeholder={text.log.noteExample}
                  placeholderTextColor={theme.color.text.muted}
                  maxLength={1000}
                  multiline
                  style={[styles.noteInput, { color: theme.color.text.primary }]}
                />
              </View>
            </View>
          </View>
        </Animated.ScrollView>

        {typing ? null : (
          <View
            style={[
              styles.foot,
              {
                paddingBottom: bottomClearance(insets.bottom, Platform.OS),
                backgroundColor: theme.color.background.canvas,
              },
            ]}
          >
            <Button
              label={text.log.saveCorrection}
              icon="check"
              loading={saving}
              disabled={items.length === 0}
              onPress={() => void save()}
            />
          </View>
        )}
      </KeyboardAvoidingView>
      {floating.bar}
      <View style={[styles.heroTop, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        {close}
        <View
          accessible
          accessibilityLabel={text.log.timeLockedLabel(dayLabel, timeShown)}
          style={[
            styles.timeChip,
            { backgroundColor: withAlpha(theme.color.background.canvas, 0.8) },
          ]}
        >
          <FoundationIcon name="locked" size="xs" color={theme.color.icon.primary} decorative />
          <Text role="control" size="sm">{`${dayLabel} · ${timeShown}`}</Text>
        </View>
        <IconButton
          icon="camera"
          accessibilityLabel={text.log.photo}
          onPress={() => setAsking('photo')}
        />
      </View>

      <Sheet
        visible={asking === 'photo'}
        onDismiss={() => setAsking(undefined)}
        title={text.log.photo}
      >
        <View style={styles.sheet}>
          <SheetChoice name={text.log.takePhoto} onPress={() => void pick('camera')} />
          <SheetChoice name={text.log.fromLibrary} onPress={() => void pick('library')} />
          {shownPhoto ? (
            <SheetChoice
              name={text.log.removePhoto}
              destructive
              onPress={() => {
                setPhoto(read.photo ? 'remove' : undefined)
                setAsking(undefined)
              }}
            />
          ) : null}
        </View>
      </Sheet>

      <Sheet
        visible={asking === 'conflict'}
        onDismiss={() => setAsking(undefined)}
        title={text.log.conflictTitle}
        hideTitle
      >
        <View style={styles.sheet}>
          <View
            style={[
              styles.conflictIcon,
              { backgroundColor: withAlpha(theme.color.status.warning, 0.15) },
            ]}
          >
            <FoundationIcon
              name="warning"
              size="md"
              color={theme.color.status.warning}
              decorative
            />
          </View>
          <Text role="control" size="xl" align="center" accessibilityRole="header">
            {text.log.conflictTitle}
          </Text>
          <Text role="body" size="md" color="secondary" align="center">
            {text.log.conflictBody}
          </Text>
          <Button
            label={text.log.seeSaved}
            onPress={() => {
              setAsking(undefined)
              void flow
                .readMeal(mealId)
                .then(fill)
                .catch(() => setReadFailed(true))
            }}
          />
          <Button label={text.log.discard} variant="quietDanger" onPress={() => router.back()} />
        </View>
      </Sheet>
    </Screen>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  waitingTop: { flexDirection: 'row', paddingTop: 8 },
  waiting: { flex: 1, justifyContent: 'center' },
  scroll: { paddingBottom: 24 },
  hero: { justifyContent: 'space-between' },
  heroEmpty: { alignItems: 'center', justifyContent: 'center' },
  heroTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  timeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  lockNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'center',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  // More than what the body climbs over the photograph, or it cuts the last line.
  heroBottom: { marginTop: 'auto', paddingHorizontal: 20, paddingBottom: 32, gap: 10 },
  total: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  totalNumber: { paddingRight: 4 },
  totalUnit: { paddingBottom: 10 },
  bar: { flexDirection: 'row', gap: 4 },
  barEmpty: { flex: 1, height: 8, borderRadius: 4 },
  body: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -20,
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 12,
  },
  types: { flexDirection: 'row', borderRadius: 999, padding: 4 },
  type: {
    flexGrow: 1,
    alignItems: 'center',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingTop: 4,
  },
  note: {
    flexDirection: 'row',
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    alignItems: 'flex-start',
  },
  noteInput: {
    fontFamily: getNativeFontFamily('body'),
    fontSize: typography.size.md,
    paddingVertical: 2,
  },
  foot: { paddingHorizontal: 20, paddingTop: 10 },
  sheet: { gap: 12, paddingBottom: 8 },
  conflictIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
})
