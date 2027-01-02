/**
 * What each screen looks like while it loads (TECH-401).
 *
 * Space showed a sentence — «Cargando tu día…» — and then the whole screen at once, or,
 * in Entrenamiento and Perfil, nothing at all until the data arrived and pushed what
 * was there down. Each shape here is laid out like the screen that is coming, so the
 * wait reads shorter and the layout does not jump when the data lands.
 *
 * **One sentence for a screen reader, not one per block.** The Design System's
 * `Skeleton` is hidden from assistive technology; each shape here is one accessible
 * element carrying the screen's own loading sentence, the one that used to be drawn.
 *
 * The sizes follow the real components closely enough that the swap is quiet. They
 * are not their measurements, and a shape a little off is the price of not reaching
 * into every component for its geometry.
 */

import { StyleSheet, useWindowDimensions, View } from 'react-native'

import { CARD_TALL } from './home-card'
import { LoadingBlock } from './loading-block'

/** Entrenamiento: the week's carousel card, the week's row and its three figures. */
export function TrainLoading({ label }: { readonly label: string }) {
  return (
    <View accessible accessibilityLabel={label} style={styles.stack}>
      <LoadingBlock shape="block" height={CARD_TALL} />
      <View style={styles.between}>
        <LoadingBlock width="36%" height={18} />
        <LoadingBlock width={44} height={18} />
      </View>
      <LoadingBlock height={6} />
      <View style={styles.row}>
        <LoadingBlock shape="block" height={84} style={styles.third} />
        <LoadingBlock shape="block" height={84} style={styles.third} />
        <LoadingBlock shape="block" height={84} style={styles.third} />
      </View>
    </View>
  )
}

/** One card whose height is known: the week of Inicio, or the programme in course. */
export function CardLoading({
  height,
  label,
}: {
  readonly height: number
  readonly label: string
}) {
  return (
    <View accessible accessibilityLabel={label}>
      <LoadingBlock shape="block" height={height} />
    </View>
  )
}

/** A list of rows: a picture, a name, a line under it. */
export function ListLoading({ rows, label }: { readonly rows: number; readonly label?: string }) {
  return (
    <View
      {...(label === undefined ? {} : { accessible: true, accessibilityLabel: label })}
      style={styles.stack}
    >
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} style={styles.listRow}>
          <LoadingBlock shape="block" width={ROW_PREVIEW} height={ROW_PREVIEW} />
          <View style={styles.grow}>
            <LoadingBlock width="55%" height={16} />
            <LoadingBlock width="35%" height={12} />
          </View>
        </View>
      ))}
    </View>
  )
}

/** Comida: the day's energy card, the three macros and the next meal to log. */
export function FoodLoading({ label }: { readonly label: string }) {
  return (
    <View accessible accessibilityLabel={label} style={styles.stack}>
      <LoadingBlock shape="block" height={170} />
      <View style={styles.row}>
        <LoadingBlock shape="block" height={110} style={styles.third} />
        <LoadingBlock shape="block" height={110} style={styles.third} />
        <LoadingBlock shape="block" height={110} style={styles.third} />
      </View>
      <LoadingBlock shape="block" height={96} />
    </View>
  )
}

/** A programme's detail: its figures, its description and its days. */
export function ProgramLoading({ label }: { readonly label: string }) {
  return (
    <View accessible accessibilityLabel={label} style={styles.stack}>
      <View style={styles.row}>
        <LoadingBlock shape="block" height={48} style={styles.third} />
        <LoadingBlock shape="block" height={48} style={styles.third} />
        <LoadingBlock shape="block" height={48} style={styles.third} />
      </View>
      <LoadingBlock height={14} />
      <LoadingBlock width="80%" height={14} />
      <View style={styles.row}>
        <LoadingBlock shape="block" width={140} height={180} />
        <LoadingBlock shape="block" width={140} height={180} />
      </View>
    </View>
  )
}

/** A session: its exercises, each with its sets. */
export function SessionLoading({ label }: { readonly label: string }) {
  return (
    <View accessible accessibilityLabel={label} style={styles.stack}>
      {[0, 1].map((index) => (
        <View key={index} style={styles.exercise}>
          <View style={styles.exerciseHead}>
            <LoadingBlock shape="block" width={44} height={44} />
            <LoadingBlock width="60%" height={18} />
          </View>
          <LoadingBlock height={44} />
          <LoadingBlock height={44} />
          <LoadingBlock height={44} />
        </View>
      ))}
    </View>
  )
}

/** The Fitness ID card, which keeps a bank card's proportion at any width. */
export function IdentityCardLoading({ label }: { readonly label: string }) {
  const { width } = useWindowDimensions()
  return (
    <View accessible accessibilityLabel={label}>
      <LoadingBlock shape="block" height={Math.round((width - SCREEN_GUTTERS) / CARD_RATIO)} />
    </View>
  )
}

/** Perfil's plan card, before the plan is known. */
export function PlanCardLoading({ label }: { readonly label: string }) {
  return (
    <View accessible accessibilityLabel={label}>
      <LoadingBlock shape="block" height={88} />
    </View>
  )
}

const SCREEN_GUTTERS = 40
const CARD_RATIO = 1.586

/** The Design System's row: a 56-point picture inside 14 points of padding. */
const ROW_PREVIEW = 56

const styles = StyleSheet.create({
  stack: { gap: 12 },
  row: { flexDirection: 'row', gap: 10 },
  between: { flexDirection: 'row', justifyContent: 'space-between' },
  third: { flex: 1 },
  grow: { flex: 1, gap: 8 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  exerciseHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  exercise: { gap: 10 },
})
