/**
 * A month of the history at a glance: how many days she trained, which ones on its
 * calendar, and four figures.
 *
 * The history screen opens on it and the Progreso tab shows it for the month in course,
 * so the same month reads alike in both. A day picked on the calendar narrows every
 * figure to that day; what the screen does with the pick is its own.
 */

import { Button } from '@allfitone/react-native/button'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { Pressable, StyleSheet, View } from 'react-native'

import {
  dayLabel,
  daysTrainedUnit,
  longestStreak,
  monthCalendar,
  monthName,
  volumeFigure,
  type HistoryDay,
  type HistoryMonth,
} from '../client/history'
import { trainedLabel } from '../client/week'
import { useLocale, useText } from '../i18n/use-text'
import { useUnits } from '../units/use-units'

/** The month at a glance: how many, the days trained on its calendar, and four figures. */
export function MonthCard({
  summary,
  today,
  picked,
  onPick,
}: {
  readonly summary: HistoryMonth
  readonly today: string
  readonly picked: string | null
  readonly onPick: (day: string) => void
}) {
  const locale = useLocale()
  const words = useText().session
  const said = words.history
  const { mass } = useUnits()
  const theme = useTheme()
  const chosen: HistoryDay | undefined = summary.days.find((entry) => entry.trained_on === picked)
  const weeks = monthCalendar(summary.month, summary.days, today)
  const streak = longestStreak(summary.days)
  // With a day picked, every figure is that day's.
  const scope = chosen ?? summary
  const kilos = volumeFigure(
    (chosen ? chosen.volume_kg : summary.total_volume_kg) ?? 0,
    mass,
    locale,
  )
  const figures: readonly (readonly [string, string, boolean])[] = [
    [trainedLabel(scope.trained_seconds), said.training, false],
    [String(scope.work_sets), said.sets, false],
    [kilos, said.lifted(mass), false],
    [String(scope.records), said.records, true],
  ]

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.color.background.surface, borderColor: theme.color.border.subtle },
      ]}
    >
      <View style={styles.cardTop}>
        <View style={styles.cardCount}>
          <View style={styles.scopeLine}>
            <Text role="eyebrow" size="xs" color="accent" uppercase>
              {chosen ? dayLabel(chosen.trained_on, words) : monthName(summary.month, words)}
            </Text>
            {chosen ? (
              <Button
                label={said.wholeMonth}
                icon="close"
                variant="ghost"
                size="sm"
                onPress={() => onPick(chosen.trained_on)}
              />
            ) : null}
          </View>
          <View style={styles.countLine}>
            {/* The italic leans past its box; the padding keeps its edge from being cut. */}
            <Text role="display" size="5xl" style={styles.count}>
              {chosen ? chosen.sessions : summary.days.length}
            </Text>
            <Text role="control" size="sm" color="secondary" style={styles.countUnit}>
              {chosen
                ? said.workouts(chosen.sessions)
                : daysTrainedUnit(summary.days.length, words)}
            </Text>
          </View>
        </View>
        {streak > 1 && !chosen ? (
          <Text role="eyebrow" size="2xs" color="muted" uppercase style={styles.streak}>
            {said.longestStreak(streak)}
          </Text>
        ) : null}
      </View>

      <View style={styles.calendar}>
        <View style={styles.calendarRow}>
          {words.calendar.initials.map((weekday, column) => (
            <Text
              key={String(column)}
              role="eyebrow"
              size="2xs"
              color="muted"
              align="center"
              style={styles.cell}
            >
              {weekday}
            </Text>
          ))}
        </View>
        {weeks.map((week, row) => (
          <View key={week.find(Boolean)?.date ?? String(row)} style={styles.calendarRow}>
            {week.map((cell, column) =>
              cell ? (
                <Pressable
                  key={cell.date}
                  disabled={!cell.trained}
                  accessible={cell.trained}
                  accessibilityRole="button"
                  accessibilityLabel={`${dayLabel(cell.date, words)}${cell.record ? said.withRecordDay : ''}`}
                  accessibilityState={{ selected: cell.date === picked }}
                  onPress={() => onPick(cell.date)}
                  style={[
                    styles.cell,
                    styles.day,
                    {
                      backgroundColor: cell.trained
                        ? theme.color.icon.accent
                        : theme.color.background.surfaceMuted,
                      // The rest of the month steps back so the picked day stands alone.
                      opacity: picked && cell.date !== picked ? 0.25 : 1,
                    },
                    cell.date === picked
                      ? { borderWidth: 2, borderColor: theme.color.text.primary }
                      : cell.today
                        ? { borderWidth: 1.5, borderColor: theme.color.text.secondary }
                        : null,
                  ]}
                >
                  <Text role="control" size="xs" color={cell.trained ? 'inverse' : 'muted'}>
                    {cell.day}
                  </Text>
                  {cell.record ? (
                    <View
                      style={[
                        styles.recordDot,
                        {
                          backgroundColor: theme.color.text.inverse,
                          borderColor: theme.color.text.primary,
                        },
                      ]}
                    />
                  ) : null}
                </Pressable>
              ) : (
                <View key={`blank-${String(column)}`} style={styles.cell} />
              ),
            )}
          </View>
        ))}
        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                {
                  backgroundColor: theme.color.text.inverse,
                  borderColor: theme.color.text.primary,
                },
              ]}
            />
            <Text role="body" size="xs" color="muted">
              {said.record}
            </Text>
          </View>
        </View>
      </View>

      <View style={[styles.figures, { borderTopColor: theme.color.border.subtle }]}>
        {figures.map(([value, label, accent]) => (
          <View key={label} style={styles.figure}>
            <Text role="poster" size="xl" color={accent ? 'accent' : 'primary'} numberOfLines={1}>
              {value}
            </Text>
            {/* The same label Hoy puts under its figures, so a figure reads alike on both. */}
            <Text role="body" size="xs" color="muted" numberOfLines={1}>
              {label}
            </Text>
          </View>
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, borderWidth: 1, padding: 18, gap: 16 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  cardCount: { gap: 2 },
  countLine: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  count: { paddingRight: 6 },
  countUnit: { paddingBottom: 6 },
  streak: { paddingBottom: 8 },
  scopeLine: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  calendar: { gap: 5 },
  calendarRow: { flexDirection: 'row', gap: 5 },
  cell: { flex: 1 },
  day: { aspectRatio: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  recordDot: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 7,
    height: 7,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  legend: { flexDirection: 'row', gap: 14, marginTop: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 1.5 },
  figures: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingTop: 12,
  },
  figure: { gap: 3 },
})
