/**
 * Searching the catalogue (R-A1, R-A2): the field, what it finds, and before anything is
 * typed, what the person logs most. The + adds a food at its usual portion; the rest of
 * the row opens it.
 */

import { Text } from '@allfitone/react-native/text'
import { TextField } from '@allfitone/react-native/text-field'
import { useEffect, useState, type ReactNode } from 'react'
import { ScrollView, StyleSheet } from 'react-native'

import { creditsOpenFoodFacts, type Food, type FrequentFood } from '../client/capture'
import type { NutritionFlow } from '../client/nutrition'
import { useText } from '../i18n/use-text'
import { defaultLine, FoodRow } from './meal-items'

const TYPING_PAUSE_MS = 250

export function useFoodSearch(flow: NutritionFlow, initial = '') {
  const [query, setQuery] = useState(initial)
  const [results, setResults] = useState<readonly Food[]>([])
  const [frequent, setFrequent] = useState<readonly FrequentFood[]>([])

  useEffect(() => {
    flow
      .frequentFoods()
      .then((page) => setFrequent(page.data))
      .catch(() => undefined)
  }, [flow])

  useEffect(() => {
    const needle = query.trim()
    if (needle.length === 0) {
      setResults([])
      return
    }
    let live = true
    const timer = setTimeout(() => {
      flow
        .searchFoods(needle)
        .then((page) => live && setResults(page.data))
        .catch(() => live && setResults([]))
    }, TYPING_PAUSE_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [flow, query])

  return { query, setQuery, results, frequent, searching: query.trim().length > 0 }
}

export function FoodSearch({
  search,
  placeholder,
  meal,
  onOpen,
  onQuickAdd,
}: {
  readonly search: ReturnType<typeof useFoodSearch>
  readonly placeholder: string
  /** The meal so far, which shows until something is typed. */
  readonly meal?: { readonly rows: ReactNode; readonly foods: readonly (Food | null)[] } | undefined
  readonly onOpen: (food: Food) => void
  readonly onQuickAdd: (food: Food) => void
}) {
  const text = useText().nutrition.capture
  const { query, setQuery, results, searching } = search
  const frequent = search.frequent.map((one) => one.food)
  const row = (food: Food) => (
    <FoodRow
      key={food.id}
      icon={food.icon}
      food={food}
      detail={defaultLine(food)}
      onPress={() => onOpen(food)}
      onQuickAdd={() => onQuickAdd(food)}
    />
  )
  const idle = meal ?? {
    foods: frequent,
    rows:
      frequent.length > 0 ? (
        <>
          <Text role="body" size="sm" color="secondary">
            {text.frequent}
          </Text>
          {frequent.map(row)}
        </>
      ) : null,
  }
  const found =
    results.length > 0 ? (
      results.map(row)
    ) : (
      <Text role="body" size="sm" color="muted">
        {text.notFound}
      </Text>
    )
  return (
    <>
      <TextField
        label={text.search}
        hideLabel
        value={query}
        onChangeText={setQuery}
        placeholder={placeholder}
        autoCorrect={false}
        returnKeyType="search"
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
      >
        {searching ? found : idle.rows}
        {creditsOpenFoodFacts(searching ? results : idle.foods) ? (
          <Text role="body" size="xs" color="muted">
            {text.openFoodFacts}
          </Text>
        ) : null}
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({ list: { gap: 10, paddingBottom: 12 } })
