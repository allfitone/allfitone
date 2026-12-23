/**
 * The items of a meal on screen, and the screens that adjust one, add another or change
 * its food. The same for a meal being recorded and for one being corrected (TECH-425).
 */

import * as Haptics from 'expo-haptics'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'

import { fromFood, type CaptureItem, type Food } from '../client/capture'
import { openFoodSearch, openItem, takeItemOutcome } from '../client/item-handover'
import type { GoalTarget, MealType } from '../client/nutrition'

export function useMealItems(meal: {
  readonly mealType: MealType
  readonly targets: readonly GoalTarget[]
  /** Runs once a food joins the meal. */
  readonly onAdded?: () => void
}) {
  const { mealType, targets, onAdded } = meal
  const router = useRouter()
  const [items, setItems] = useState<readonly CaptureItem[]>([])

  const add = useCallback(
    (item: CaptureItem) => {
      void Haptics.selectionAsync()
      setItems((current) => [...current, item])
      onAdded?.()
    },
    [onAdded],
  )

  useFocusEffect(
    useCallback(() => {
      const outcome = takeItemOutcome()
      if (outcome?.kind === 'added') add(outcome.item)
      if (outcome?.kind === 'removed') {
        setItems((current) => current.filter((item) => item.key !== outcome.key))
      }
      if (outcome?.kind === 'kept') {
        const { item } = outcome
        setItems((current) => current.map((one) => (one.key === item.key ? item : one)))
      }
    }, [add]),
  )

  return {
    items,
    setItems,
    /** The + takes a food at its usual portion, without opening it. */
    quickAdd: (food: Food) => add(fromFood(food)),
    openFood: (food: Food) => {
      openItem({ item: fromFood(food), targets, mode: 'add', mealType })
      router.push('/nutrition/item')
    },
    openEditing: (item: CaptureItem) => {
      openItem({ item, targets, mode: 'edit', mealType })
      router.push('/nutrition/item')
    },
    searchToAdd: () => {
      openFoodSearch({ targets, mealType })
      router.push('/nutrition/food')
    },
  }
}
