/**
 * «Historial»: every finished session, a month at a time (H-6, HU-SP-057, ADR-037).
 *
 * **A month at a time** because that is what the person asks of a history: «what did I
 * do in August». It opens on this month, or on the latest with something in it when this
 * one has nothing yet. The chip names the month and, like the calendar button, opens the
 * months there is something in. The card above the list sums the month up and marks
 * the days trained on its calendar, with a dot on the days that set a record.
 *
 * **Filters narrow the month, never the card.** «Con récord» changes the list; the card
 * still says what the month was, so filtering never makes a month look emptier than it
 * was. Discipline and free-session filters exist in the API but are not offered: with
 * strength the only discipline Space records, they answered the same list.
 *
 * **Search waits for the typing to stop**, a third of a second, so each letter is not a
 * request. It finds the routine's name or any of its exercises' (ADR-037).
 *
 * Grouped by ISO week, each group with what was done of what was planned. Rows load a
 * page at a time and the next page is asked for as the end comes into view.
 */

import { IconButton } from '@allfitone/react-native/icon-button'
import { Chip } from '@allfitone/react-native/chip'
import { OfferRow } from '@allfitone/react-native/offer-row'
import { Screen } from '@allfitone/react-native/screen'
import { Sheet } from '@allfitone/react-native/sheet'
import { Text } from '@allfitone/react-native/text'
import { TextField } from '@allfitone/react-native/text-field'
import { useTheme } from '@allfitone/react-native/theme'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native'

import { createSpaceExecutionFlow } from '../../src/client/execution-transport'
import {
  monthGrid,
  monthName,
  weekGroups,
  weekTally,
  type HistoryFilters,
  type HistoryItem,
  type HistoryMonth,
} from '../../src/client/history'
import { deviceTimezone } from '../../src/client/timezone'
import { MonthCard } from '../../src/components/history-month-card'
import { HistoryGroupHeader, HistoryPanel, HistoryRow } from '../../src/components/history-row'
import { usePlan, useUpgradeSheet } from '../../src/components/upgrade-sheet'
import type { Dictionary } from '../../src/i18n'
import { useText } from '../../src/i18n/use-text'
import { RetryAlert } from '../../src/components/retry-alert'
import { useRetry } from '../../src/components/use-retry'

const PAGE = 20
const SEARCH_PAUSE_MS = 300

/** «3 oct» or «Oct 3»: the first day the plan still shows, in the phone's zone. */
function keptDate(day: string, words: Dictionary['session']): string {
  const date = new Date(`${day}T12:00:00`)
  return words.finished.dayMonth(date.getDate(), words.calendar.monthsShort[date.getMonth()] ?? '')
}

/** Today in the person's zone, and the first day of its month. */
function localToday(timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date())
}
const firstOfMonth = (iso: string) => `${iso.slice(0, 7)}-01`

interface Filters {
  readonly withRecord: boolean
}
const NO_FILTERS: Filters = { withRecord: false }

export default function HistoryScreen() {
  const text = useText()
  const words = text.session
  const said = words.history
  const router = useRouter()
  const theme = useTheme()
  const timezone = deviceTimezone()
  const today = localToday(timezone)
  const flow = useMemo(() => createSpaceExecutionFlow(), [])

  const [month, setMonth] = useState(firstOfMonth(today))
  const [summary, setSummary] = useState<HistoryMonth | undefined>(undefined)
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [typed, setTyped] = useState('')
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<readonly HistoryItem[] | undefined>(undefined)
  const [cursor, setCursor] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [choosingMonth, setChoosingMonth] = useState(false)
  const [pickerYear, setPickerYear] = useState(Number(today.slice(0, 4)))
  /** A day picked on the calendar: the card and the list narrow to it. */
  const [day, setDay] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const { attempt, retrying, retry, settled } = useRetry()
  // The first day the plan shows, when older sessions are kept behind it.
  const [keptBefore, setKeptBefore] = useState<string | null>(null)
  const features = usePlan()
  const upgrade = useUpgradeSheet(features)
  /** Which request is current: an answer to an older one is dropped, not drawn. */
  const asked = useRef(0)
  /** Set once the person picks a month; until then an empty month gives way to the latest. */
  const picked = useRef(false)

  // Coming back from a session that was edited or deleted, the month and list read again.
  const [seen, setSeen] = useState(0)
  const shown = useRef(false)
  useFocusEffect(
    useCallback(() => {
      if (shown.current) setSeen((count) => count + 1)
      shown.current = true
    }, []),
  )

  useEffect(() => {
    const pause = setTimeout(() => setQuery(typed), SEARCH_PAUSE_MS)
    return () => clearTimeout(pause)
  }, [typed])

  useEffect(() => {
    let active = true
    flow
      .readHistoryMonth(month, timezone)
      .then((read) => {
        if (!active) return
        // The first days of a month have nothing yet: open on the latest one that has.
        const latest = read.months_available[0]
        if (!picked.current && read.sessions === 0 && latest && latest !== month) {
          picked.current = true
          setDay(null)
          setMonth(latest)
          return
        }
        setSummary(read)
      })
      .catch(() => active && setFailure(said.readFailed))
      .finally(settled)
    return () => {
      active = false
    }
    // `attempt` is only here so that «Reintentar» asks again.
  }, [flow, month, timezone, seen, attempt, settled])

  const request = (after: string | null): HistoryFilters => ({
    timezone,
    month,
    ...(day ? { day } : {}),
    ...(filters.withRecord ? { withRecord: true } : {}),
    ...(query ? { query } : {}),
    ...(after ? { cursor: after } : {}),
    limit: PAGE,
  })

  useEffect(() => {
    const id = (asked.current += 1)
    setItems(undefined)
    setFailure(undefined)
    flow
      .listHistory(request(null))
      .then((page) => {
        if (asked.current !== id) return
        setItems(page.data)
        setCursor(page.page.has_more ? page.page.next_cursor : null)
        setKeptBefore(page.window.has_hidden ? page.window.visible_from : null)
      })
      .catch(() => asked.current === id && setFailure(said.readFailed))
      .finally(settled)
    // `request` reads exactly these, so the list is asked again when any of them changes.
  }, [flow, month, day, filters, query, timezone, seen, attempt, settled])

  const loadMore = () => {
    if (!cursor || loadingMore || !items) return
    const id = asked.current
    setLoadingMore(true)
    flow
      .listHistory(request(cursor))
      .then((page) => {
        if (asked.current !== id) return
        setItems([...items, ...page.data])
        setCursor(page.page.has_more ? page.page.next_cursor : null)
      })
      .catch(() => asked.current === id && setFailure(said.readFailed))
      .finally(() => setLoadingMore(false))
  }

  const pickMonth = (chosen: string) => {
    picked.current = true
    setChoosingMonth(false)
    setFilters(NO_FILTERS)
    setDay(null)
    setMonth(chosen)
  }
  const openMonths = () => {
    setPickerYear(Number(month.slice(0, 4)))
    setChoosingMonth(true)
  }
  const grid = monthGrid(pickerYear, summary?.months_available ?? [], firstOfMonth(today), words)

  const groups = items ? weekGroups(items, today, words) : []
  const weekOf = new Map((summary?.weeks ?? []).map((week) => [week.week_starts_on, week]))
  const filtered = filters.withRecord || query.length > 0

  return (
    <Screen edges={['top', 'bottom']} padded={false}>
      {/* Fixed, as on every list screen: searching and filtering are done while
          scrolling, and the way back must never scroll away. */}
      <View style={styles.header}>
        <View style={styles.top}>
          <IconButton
            icon="back"
            accessibilityLabel={text.common.back}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/today'))}
          />
          <Text role="control" size="xl" accessibilityRole="header" style={styles.title}>
            {said.title}
          </Text>
          <IconButton icon="calendar" accessibilityLabel={said.pickMonth} onPress={openMonths} />
        </View>

        <TextField
          label={said.search}
          hideLabel
          placeholder={said.searchHint}
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />

        <View style={styles.chips}>
          <Chip
            label={monthName(month, words)}
            icon="expand"
            selected
            onPress={openMonths}
            accessibilityLabel={said.monthChip(monthName(month, words))}
          />
          <Chip
            label={said.withRecord}
            icon="record"
            selected={filters.withRecord}
            onPress={() => setFilters({ withRecord: !filters.withRecord })}
          />
        </View>
      </View>
      <FlatList
        data={groups}
        keyExtractor={(group) => group.weekStartsOn}
        contentContainerStyle={styles.content}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={styles.listHead}>
            {summary ? (
              <MonthCard
                summary={summary}
                today={today}
                picked={day}
                onPick={(chosen) => setDay(chosen === day ? null : chosen)}
              />
            ) : null}
            {failure ? <RetryAlert message={failure} onRetry={retry} retrying={retrying} /> : null}
          </View>
        }
        renderItem={({ item: group }) => {
          const week = weekOf.get(group.weekStartsOn)
          // A picked day is not its week: the week's tally would count what is not shown.
          const tally = week && !day ? weekTally(week, words) : undefined
          return (
            <View style={styles.group}>
              <HistoryGroupHeader
                label={group.label}
                {...(tally ? { tally } : {})}
                tallyAccent={
                  week !== undefined && week.planned > 0 && week.fulfilled >= week.planned
                }
              />
              <HistoryPanel>
                {group.items.map((item) => (
                  <HistoryRow
                    key={item.executed_session_id}
                    item={item}
                    onPress={() =>
                      router.push({
                        pathname: '/history/[executionId]',
                        params: { executionId: item.executed_session_id },
                      })
                    }
                  />
                ))}
              </HistoryPanel>
            </View>
          )
        }}
        ListEmptyComponent={
          // A failed read is said above with «Reintentar»: a spinner here would say it is coming.
          items === undefined ? (
            failure ? null : (
              <ActivityIndicator color={theme.color.icon.accent} style={styles.loading} />
            )
          ) : (
            <Text role="body" size="sm" color="muted" style={styles.empty}>
              {filtered ? said.noMatch : said.emptyMonth(monthName(month, words))}
            </Text>
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator color={theme.color.icon.accent} style={styles.loading} />
          ) : !cursor && keptBefore ? (
            <OfferRow
              tone="tonal"
              icon="locked"
              label={said.keptBefore(keptDate(keptBefore, words))}
              caption={said.keptCaption}
              onPress={() => upgrade.offer('training_history_months')}
              style={styles.kept}
            />
          ) : null
        }
      />

      <Sheet
        visible={choosingMonth}
        onDismiss={() => setChoosingMonth(false)}
        title={said.chooseMonth}
      >
        <View style={styles.picker}>
          <View style={styles.yearBar}>
            <IconButton
              icon="back"
              accessibilityLabel={said.previousYear}
              disabled={grid.previous === null}
              onPress={() => grid.previous !== null && setPickerYear(grid.previous)}
            />
            <Text role="poster" size="2xl">
              {pickerYear}
            </Text>
            <IconButton
              icon="next"
              accessibilityLabel={said.nextYear}
              disabled={grid.next === null}
              onPress={() => grid.next !== null && setPickerYear(grid.next)}
            />
          </View>
          <View style={styles.monthGrid}>
            {grid.months.map((choice) => {
              const selected = choice.month === month
              return (
                <Chip
                  key={choice.month}
                  label={choice.label}
                  variant="bare"
                  selected={selected}
                  accessibilityLabel={`${monthName(choice.month, words)} ${String(pickerYear)}`}
                  disabled={!choice.available}
                  onPress={() => pickMonth(choice.month)}
                  style={styles.monthCell}
                />
              )
            })}
          </View>
        </View>
      </Sheet>
      {upgrade.sheet}
    </Screen>
  )
}

const styles = StyleSheet.create({
  kept: { marginTop: 12 },
  header: { gap: 14, paddingTop: 8, paddingBottom: 14, paddingHorizontal: 20 },
  content: { paddingHorizontal: 20, paddingBottom: 32, gap: 14 },
  listHead: { gap: 14 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1 },
  chips: { flexDirection: 'row', gap: 8 },
  picker: { gap: 14, paddingBottom: 8 },
  yearBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  monthCell: { width: '31.5%' },
  group: { gap: 10 },
  loading: { marginTop: 24 },
  empty: { marginTop: 16, textAlign: 'center' },
})
