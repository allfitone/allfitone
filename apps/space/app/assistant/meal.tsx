/**
 * The meal the assistant put together (HU-SP-135; OP-ITL-028, OP-ITL-029).
 *
 * **Opening it is asking.** She said yes on Comida, so the screen asks as it opens and
 * shows the mark thinking until an answer comes. The card is one sentence, what supports
 * it and what to do: the meal by its name, about how much protein it carries, each food
 * with its amount, and two actions.
 *
 * **«Agregar» records it and goes back.** The meal is recorded by the server with the
 * foods and the grams of the suggestion; Comida is handed the saved meal and offers to
 * undo it, as after any other. **«Dame otra opción» asks again**, a new command each
 * time, and the server never repeats the foods it already offered that day.
 *
 * **A try that fails kept nothing.** No meal is made up in its place.
 */

import { AssistantCard } from '@allfitone/react-native/assistant-card'
import { Button } from '@allfitone/react-native/button'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import * as Haptics from 'expo-haptics'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { assistant } from '../../src/client/assistant-transport'
import { localDate } from '../../src/client/gym-affiliation'
import {
  addFailure,
  isSuggestedMeal,
  mealFailure,
  mealFigures,
  mealOutcome,
  mealView,
  savedFrom,
  type MealAction,
  type MealOutcome,
  type SuggestedMealType,
} from '../../src/client/meal-suggestion'
import { handOverSavedMeal } from '../../src/client/saved-meal'
import { deviceTimezone } from '../../src/client/timezone'
import { useLocale, useText } from '../../src/i18n/use-text'

export default function AssistantMeal() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const theme = useTheme()
  const text = useText()
  const locale = useLocale()
  const words = text.assistant.meal
  const params = useLocalSearchParams<{ type?: string }>()
  const type: SuggestedMealType = isSuggestedMeal(params.type) ? params.type : 'snack'
  const [outcome, setOutcome] = useState<MealOutcome | undefined>(undefined)
  const [asking, setAsking] = useState(false)
  const [adding, setAdding] = useState(false)
  const [addFailed, setAddFailed] = useState<string | undefined>(undefined)
  const busy = useRef(false)
  const opened = useRef(false)

  const ask = useCallback(() => {
    if (busy.current) return
    busy.current = true
    setAsking(true)
    setAddFailed(undefined)
    assistant
      .suggestMeal(type, deviceTimezone(), locale)
      .then(mealOutcome, mealFailure)
      .then(setOutcome)
      .finally(() => {
        busy.current = false
        setAsking(false)
      })
  }, [type, locale])

  // Once: a second draw of the same screen must not ask for a second meal.
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    ask()
  }, [ask])

  const suggestion = outcome?.kind === 'suggested' ? outcome.suggestion : undefined

  const add = () => {
    if (!suggestion || adding) return
    setAdding(true)
    setAddFailed(undefined)
    assistant
      .addSuggestedMeal(suggestion.id, deviceTimezone())
      .then((meal) => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        handOverSavedMeal(savedFrom(meal))
        router.back()
      })
      .catch((cause: unknown) => setAddFailed(addFailure(cause, text)))
      .finally(() => setAdding(false))
  }

  const act: Record<MealAction, () => void> = {
    add,
    another: ask,
    retry: ask,
    log: () =>
      router.replace({ pathname: '/nutrition/capture', params: { day: localDate(), type } }),
    authorize: () => router.replace('/assistant/consent'),
    upgrade: () => router.push('/pro/plans'),
  }
  const labels: Record<MealAction, string> = {
    add: words.add,
    another: words.another,
    retry: words.failed.retry,
    log: words.nothingLogged.action,
    authorize: words.needsConsent.action,
    upgrade: words.locked.action,
  }

  const view = mealView({ asking, outcome, type }, text)
  // While another is asked for, the card says so instead of showing the one she passed on.
  const figures = suggestion && !asking ? mealFigures(suggestion, text, locale) : undefined

  return (
    <Screen edges={['top']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={text.common.back}
          onPress={() => router.back()}
        />
        <Text role="control" size="xl" accessibilityRole="header">
          {words.screen}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        <AssistantCard
          label={view.label}
          state={view.mark}
          title={view.title}
          testID="assistant-meal"
          actions={
            view.actions.length === 0 ? undefined : (
              <>
                {view.actions.map((action, index) => (
                  <Button
                    key={action}
                    label={labels[action]}
                    size="sm"
                    variant={index === 0 ? 'primary' : 'secondary'}
                    loading={action === 'add' && adding}
                    disabled={action !== 'add' && adding}
                    onPress={act[action]}
                    testID={`assistant-meal-${action}`}
                  />
                ))}
              </>
            )
          }
        >
          {view.body ? (
            <Text role="body" size="sm" color="secondary">
              {view.body}
            </Text>
          ) : null}
          {figures ? (
            <View style={styles.under}>
              <Text role="control" size="sm" color="accent">
                {figures.summary}
              </Text>
              <View style={[styles.box, { backgroundColor: theme.color.background.surfaceSubtle }]}>
                {figures.rows.map((row) => (
                  <View
                    key={row.key}
                    style={styles.row}
                    accessible
                    accessibilityLabel={`${row.name}, ${row.amount}`}
                  >
                    <Text role="body" size="sm" color="secondary" style={styles.grow}>
                      {row.name}
                    </Text>
                    <Text role="control" size="sm">
                      {row.amount}
                    </Text>
                  </View>
                ))}
              </View>
              <Text role="body" size="xs" color="muted">
                {words.basis}
              </Text>
            </View>
          ) : null}
        </AssistantCard>

        {addFailed ? (
          <InlineAlert message={addFailed} onDismiss={() => setAddFailed(undefined)} />
        ) : null}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 18,
  },
  content: { paddingHorizontal: 24, gap: 14 },
  under: { gap: 12 },
  box: { borderRadius: 14, padding: 12, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1 },
})
