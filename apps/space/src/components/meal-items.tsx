/**
 * A food in a meal and a food in a list, as rows (R-F3, R-A1…R-A4): its tile, its name, the
 * portion and its kilocalories. Shared by recording a meal, correcting it and the search.
 */

import { GlassPanel } from '@allfitone/react-native/glass'
import { FoundationIcon } from '@allfitone/react-native/icons'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { withAlpha } from '@allfitone/react-native/tokens'
import { Pressable, StyleSheet, View } from 'react-native'

import {
  inCatalogue,
  isEstimated,
  portionText,
  shownValues,
  type CaptureItem,
  type Food,
} from '../client/capture'
import { useLocale, useText } from '../i18n/use-text'
import { FoodTile } from './capture-sheets'
import { FIGURE_TRACKING } from './nutrition-ui'

export const kcalOf = (value: number | undefined) =>
  value === undefined ? '—' : String(Math.round(value))

export function MealItemRow({
  item,
  onPress,
}: {
  readonly item: CaptureItem
  readonly onPress: () => void
}) {
  const theme = useTheme()
  const locale = useLocale()
  const text = useText().nutrition.capture
  const portion = portionText(item, locale)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text.adjustItem(item.name, portion, isEstimated(item))}
      onPress={onPress}
      style={[styles.row, { borderBottomColor: theme.color.border.subtle }]}
    >
      <FoodTile icon={item.icon} food={item.food} />
      <View style={styles.grow}>
        <Text role="control" size="md" numberOfLines={1}>
          {item.name}
        </Text>
        <View style={styles.rowChips}>
          {portion ? (
            <View
              style={[styles.portion, { backgroundColor: theme.color.background.surfaceMuted }]}
            >
              <Text role="body" size="xs" color="secondary">
                {portion}
              </Text>
              <FoundationIcon
                name="expand"
                size="xs"
                color={theme.color.icon.secondary}
                decorative
              />
            </View>
          ) : null}
          {item.review ? (
            <View
              style={[
                styles.portion,
                { backgroundColor: withAlpha(theme.color.status.warning, 0.15) },
              ]}
            >
              <Text role="control" size="xs" style={{ color: theme.color.status.warning }}>
                {isEstimated(item) ? text.ai : inCatalogue(item) ? text.isThisIt : text.chooseFood}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      <Text role="poster" tracking={FIGURE_TRACKING} size="xl">
        {kcalOf(shownValues(item).energy)}
        <Text role="body" size="xs" color="muted">
          {' kcal'}
        </Text>
      </Text>
    </Pressable>
  )
}

/** «Marca · 1 taza · 206 kcal»: a food as it is at its usual portion. */
export const defaultLine = (food: Food) => {
  const portion = food.portions.find((one) => one.is_default) ?? food.portions[0]
  const energy = food.nutrients.find((nutrient) => nutrient.nutrient_code === 'energy')
  const grams = portion?.grams ?? 100
  const kcal = energy ? ` · ${String(Math.round((energy.value_per_100g * grams) / 100))} kcal` : ''
  const brand = food.brand ? `${food.brand} · ` : ''
  return `${brand}${portion ? portion.label : '100 g'}${kcal}`
}

export function FoodRow({
  icon,
  food,
  name,
  detail,
  kcal,
  onPress,
  onQuickAdd,
}: {
  readonly icon: string
  readonly food: Food | null
  readonly name?: string
  readonly detail: string
  readonly kcal?: number | undefined
  readonly onPress: () => void
  /** The +: adds at the usual portion; the rest of the row opens the food. */
  readonly onQuickAdd?: () => void
}) {
  const theme = useTheme()
  const text = useText().nutrition.capture
  const label = name ?? food?.name ?? ''
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${detail}`}
      onPress={onPress}
    >
      <GlassPanel radius="card" style={styles.foodRow}>
        <FoodTile icon={icon} food={food} />
        <View style={styles.grow}>
          <Text role="control" size="md" numberOfLines={1}>
            {label}
          </Text>
          <Text role="body" size="xs" color="secondary">
            {detail}
          </Text>
        </View>
        {kcal === undefined ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={text.quickAdd(label, detail)}
            disabled={!onQuickAdd}
            onPress={onQuickAdd}
            hitSlop={10}
            style={({ pressed }) => [
              styles.plus,
              {
                backgroundColor: theme.color.background.surfaceMuted,
                transform: [{ scale: pressed ? 0.92 : 1 }],
              },
            ]}
          >
            <FoundationIcon name="add" size="sm" color={theme.color.icon.primary} decorative />
          </Pressable>
        ) : (
          <Text role="poster" tracking={FIGURE_TRACKING} size="xl">
            {kcalOf(kcal)}
            <Text role="body" size="xs" color="muted">
              {' kcal'}
            </Text>
          </Text>
        )}
      </GlassPanel>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1, gap: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowChips: { flexDirection: 'row', gap: 6 },
  portion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  foodRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  plus: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
})
