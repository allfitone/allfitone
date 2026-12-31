/**
 * One day of a week drawn as a bar: lit when it happened, an outline when the plan asks
 * for it, and an accent edge on today until it is lit.
 *
 * Its own file because two cards draw the same week — Inicio's two tracks, and «Esta
 * semana» in Entrenamiento and Progreso — and the day has to look the same in both.
 */

import { useTheme } from '@allfitone/react-native/theme'
import { StyleSheet, View } from 'react-native'

export function WeekBar({
  lit,
  planned = false,
  today,
}: {
  readonly lit: boolean
  readonly planned?: boolean
  readonly today: boolean
}) {
  const theme = useTheme()
  return (
    <View
      style={[
        styles.bar,
        lit
          ? { backgroundColor: theme.color.icon.accent }
          : planned
            ? { borderWidth: 1, borderColor: theme.color.border.strong }
            : { backgroundColor: theme.color.background.surfaceMuted },
        today && !lit ? { borderWidth: 1, borderColor: theme.color.border.accent } : null,
      ]}
    />
  )
}

const styles = StyleSheet.create({
  bar: { alignSelf: 'stretch', height: 7, borderRadius: 3.5 },
})
