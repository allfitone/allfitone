/**
 * One food of the meal, on a screen of its own (R-F4, R-A3).
 *
 * How much and in what unit, the four figures, and the full label with its vitamins and
 * minerals. It was a sheet; a sheet lifted by the keyboard stayed afloat on device, and a
 * label that opens is long enough to want a whole screen anyway.
 *
 * - **Editing** an item of the meal keeps each change as it happens: the back gesture is
 *   as good as «Listo». «Cambiar alimento» gives its place to the search.
 * - **Adding** a food from the search adds nothing until the button that says so.
 *
 * The meal keeps its items; `item-handover` carries this one across and back.
 */

import { Button } from '@allfitone/react-native/button'
import { IconButton } from '@allfitone/react-native/icon-button'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import {
  chooseFood,
  keepItem,
  openedItem,
  openFoodSearch,
  removeItem,
} from '../../src/client/item-handover'
import { inCatalogue, type CaptureItem } from '../../src/client/capture'
import { ItemEditor } from '../../src/components/capture-sheets'
import { useText } from '../../src/i18n/use-text'
import { KeyboardSpacer } from '../../src/components/keyboard-spacer'

export default function ItemScreen() {
  const router = useRouter()
  const text = useText().nutrition
  const [opened] = useState(openedItem)
  const [item, setItem] = useState<CaptureItem | undefined>(opened?.item)

  // Reached with nothing handed over (a reload, a stale link): there is nothing to show.
  useEffect(() => {
    if (!opened) router.back()
  }, [opened, router])
  if (!opened || !item) return null

  const editing = opened.mode === 'edit'
  const change = (next: CaptureItem) => {
    setItem(next)
    keepItem(next)
  }
  const { targets, mealType, changing, overSearch } = opened
  const changeFood = () => {
    openFoodSearch({ targets, mealType, changing: item })
    router.replace('/nutrition/food')
  }
  const remove = () => {
    removeItem(item)
    router.back()
  }
  const choose = () => {
    chooseFood(item, opened)
    // The search it was found in goes too: the food was chosen.
    router.dismiss(overSearch ? 2 : 1)
  }

  return (
    <Screen edges={['top', 'bottom']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon={editing ? 'back' : 'close'}
          accessibilityLabel={editing ? text.item.backToMeal : text.item.closeWithoutAdding}
          onPress={() => router.back()}
        />
        <View style={styles.grow}>
          <Text role="control" size="lg" accessibilityRole="header" numberOfLines={1}>
            {item.name}
          </Text>
          {editing ? (
            // Only the words answer: the space beside them is not a button.
            <Button
              label={inCatalogue(item) ? text.item.changeFood : text.item.chooseFood}
              variant="ghost"
              size="sm"
              onPress={changeFood}
              style={styles.link}
            />
          ) : item.food?.brand ? (
            <Text role="body" size="sm" color="secondary" numberOfLines={1}>
              {item.food.brand}
            </Text>
          ) : null}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        <ItemEditor item={item} targets={targets} onChange={change} />
        {item.food?.kind === 'product' ? (
          <Text role="body" size="xs" color="muted">
            {text.item.openFoodFacts}
          </Text>
        ) : null}
        <KeyboardSpacer />
      </ScrollView>

      <View style={styles.foot}>
        {editing ? (
          <>
            <Button label={text.done} onPress={() => router.back()} />
            <Button label={text.item.remove} variant="ghost" onPress={remove} />
          </>
        ) : (
          <Button
            label={changing ? text.item.changeFood : text.addToMeal(mealType)}
            disabled={item.grams <= 0}
            onPress={choose}
          />
        )}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1, gap: 2 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  link: { alignSelf: 'flex-start' },
  content: { paddingHorizontal: 20, paddingBottom: 24, gap: 14 },
  foot: { paddingHorizontal: 20, paddingTop: 10, gap: 6 },
})
