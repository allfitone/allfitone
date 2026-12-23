/**
 * Searching a food for a meal (N-4d, HU-SP-069, TECH-425): one more, or another in the
 * place of one already there.
 *
 * It is a screen of its own so that going back, by the arrow, the button or the gesture,
 * always means the same: nothing was chosen and the meal stays as it was.
 */

import { IconButton } from '@allfitone/react-native/icon-button'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useRouter } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { fromFood, inCatalogue, type Food } from '../../src/client/capture'
import {
  chooseFood,
  openedSearch,
  openItem,
  type FoodSearch as OpenedSearch,
} from '../../src/client/item-handover'
import { createSpaceNutritionFlow } from '../../src/client/nutrition-transport'
import { FoodSearch, useFoodSearch } from '../../src/components/food-search'
import { useText } from '../../src/i18n/use-text'

export default function FoodScreen() {
  const router = useRouter()
  const [opened] = useState(openedSearch)

  // Reached with nothing handed over (a reload, a stale link): there is no meal to add to.
  useEffect(() => {
    if (!opened) router.back()
  }, [opened, router])
  return opened ? <FoodForMeal opened={opened} /> : null
}

function FoodForMeal({ opened }: { readonly opened: OpenedSearch }) {
  const router = useRouter()
  const text = useText().nutrition
  const flow = useMemo(() => createSpaceNutritionFlow(), [])
  const { changing } = opened
  // One the catalogue did not know is searched by the name it came with.
  const search = useFoodSearch(flow, changing && !inCatalogue(changing) ? changing.name : '')

  const open = (food: Food) => {
    openItem({ ...opened, item: fromFood(food), mode: 'add', overSearch: true })
    router.push('/nutrition/item')
  }
  const choose = (food: Food) => {
    chooseFood(fromFood(food), opened)
    router.back()
  }

  return (
    <Screen edges={['top', 'bottom']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={text.item.backToMeal}
          onPress={() => router.back()}
        />
        <Text
          role="control"
          size="lg"
          accessibilityRole="header"
          numberOfLines={2}
          style={styles.grow}
        >
          {changing ? text.item.changing(changing.name) : text.log.addFood}
        </Text>
      </View>
      <View style={styles.body}>
        <FoodSearch
          search={search}
          placeholder={changing ? text.capture.searchCorrect : text.capture.searchExample}
          onOpen={open}
          onQuickAdd={choose}
        />
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  body: { flex: 1, paddingHorizontal: 20, gap: 12 },
})
