/**
 * «Quién lo ha abierto» (HU-SP-138, TECH-471): every read of her data by somebody else in
 * the last twenty-four months, with a name and a time (`OP-PRV-015`).
 *
 * It is hers on any plan: there is no lock here and nothing to buy. Reading it is not
 * recorded, and her own reads are not in it.
 *
 * **Newest first, all the way down.** More is asked for as the end comes into view, and
 * the days are worked out again from everything read so far, so a visit that fell across
 * two pages is still one line.
 *
 * «Quién puede abrirlo» closes the list, once there is no more of it: what happened, and
 * then who it can happen with. It leads to «Lo que compartes», where that is decided.
 */

import { AssistantMark } from '@allfitone/react-native/assistant-mark'
import { ContentGroup, ContentRow } from '@allfitone/react-native/content-row'
import { IconButton } from '@allfitone/react-native/icon-button'
import { Monogram } from '@allfitone/react-native/monogram'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useMemo, useRef, useState } from 'react'
import { FlatList, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { accessDays, type AccessEvent, type AccessPage } from '../../src/client/access-log'
import { watchers, type Watcher } from '../../src/client/fitness-id'
import { readAccessPage } from '../../src/client/fitness-id-transport'
import type { Consent } from '../../src/client/sharing'
import { consents } from '../../src/client/sharing-transport'
import { deviceTimezone } from '../../src/client/timezone'
import { WatcherRow } from '../../src/components/fitness-id-ui'
import { LoadingSpinner } from '../../src/components/loading-block'
import { ListLoading } from '../../src/components/loading-shapes'
import { SectionLabel } from '../../src/components/pro-ui'
import { RetryAlert } from '../../src/components/retry-alert'
import { usePart } from '../../src/components/use-part'
import { useRetry } from '../../src/components/use-retry'
import { useText } from '../../src/i18n/use-text'

export interface AccessSources {
  readonly readPage: (cursor: string | null) => Promise<AccessPage>
  readonly readConsents: () => Promise<readonly Consent[]>
}

const LIVE: AccessSources = { readPage: readAccessPage, readConsents: consents.list }

interface Held {
  readonly events: readonly AccessEvent[]
  readonly cursor: string | null
}

export default function AccessRoute() {
  return <AccessScreen sources={LIVE} />
}

/** The screen given where its data comes from; the route passes the real sources. */
export function AccessScreen({ sources }: { readonly sources: AccessSources }) {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const text = useText()
  const t = text.fitnessId
  const zone = useMemo(() => deviceTimezone(), [])
  const sharing = usePart(sources.readConsents)
  const [held, setHeld] = useState<Held | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreFailed, setMoreFailed] = useState(false)
  const { attempt, retrying, retry, settled } = useRetry()
  /** Which listing is current: a page of an older one is dropped, not added. */
  const asked = useRef(0)

  useFocusEffect(
    useCallback(() => {
      const ask = ++asked.current
      sources
        .readPage(null)
        .then(
          (page) => {
            if (ask !== asked.current) return
            setHeld({ events: page.data, cursor: page.page.next_cursor })
            setFailed(false)
            setMoreFailed(false)
            setLoadingMore(false)
          },
          () => ask === asked.current && setFailed(true),
        )
        .finally(settled)
      // `attempt` is only here so that «Reintentar» asks again.
    }, [sources, attempt, settled]),
  )

  const more = () => {
    const cursor = held?.cursor
    if (!cursor || loadingMore) return
    const ask = asked.current
    setLoadingMore(true)
    setMoreFailed(false)
    sources
      .readPage(cursor)
      .then(
        (page) => {
          if (ask !== asked.current) return
          setHeld((current) => ({
            events: [...(current?.events ?? []), ...page.data],
            cursor: page.page.next_cursor,
          }))
        },
        () => ask === asked.current && setMoreFailed(true),
      )
      .finally(() => ask === asked.current && setLoadingMore(false))
  }

  const days = useMemo(
    () => (held ? accessDays(held.events, new Date(), zone, text) : []),
    [held, text, zone],
  )
  const gyms = watchers(sharing.value ?? [], t)
  const since = ({ since: instant }: Watcher) => {
    const at = new Date(instant)
    return t.access.since(at.getDate(), t.months[at.getMonth()] ?? '', at.getFullYear())
  }

  const footer = () => {
    if (loadingMore) return <LoadingSpinner style={styles.more} />
    if (moreFailed) return <RetryAlert message={t.access.moreFailed} onRetry={more} />
    if (!held || held.cursor) return null
    if (sharing.failed) {
      return (
        <RetryAlert message={t.who.failed} onRetry={sharing.retry} retrying={sharing.retrying} />
      )
    }
    if (gyms.length === 0) return null
    return (
      <View style={styles.group}>
        <SectionLabel>{t.access.canOpen}</SectionLabel>
        <ContentGroup>
          {gyms.map((gym) => (
            <WatcherRow
              key={gym.relationshipId}
              gym={gym}
              caption={gym.standing === 'kept' ? gym.caption : since(gym)}
              onPress={() => router.push('/sharing')}
            />
          ))}
        </ContentGroup>
      </View>
    )
  }

  return (
    <Screen edges={['top']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={text.common.back}
          onPress={() => router.back()}
        />
        <Text role="control" size="xl" accessibilityRole="header" style={styles.grow}>
          {t.access.title}
        </Text>
      </View>
      <FlatList
        data={days}
        keyExtractor={(day) => day.day}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
        onEndReached={() => {
          // A failed page waits for «Reintentar»: scrolling must not ask again by itself.
          if (!moreFailed) more()
        }}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          <View style={styles.intro}>
            <Text role="body" size="md" color="secondary">
              {t.access.intro}
            </Text>
            {failed ? (
              <RetryAlert message={t.access.failed} onRetry={retry} retrying={retrying} />
            ) : null}
          </View>
        }
        renderItem={({ item: day }) => (
          <View style={styles.group}>
            <SectionLabel>{day.title}</SectionLabel>
            <ContentGroup>
              {day.lines.map((line) => (
                <ContentRow
                  key={line.key}
                  glyph={
                    line.kind === 'assistant' ? (
                      <AssistantMark size={20} />
                    ) : (
                      <Monogram name={line.name} letters={2} tone="neutral" />
                    )
                  }
                  iconShape="round"
                  name={line.name}
                  caption={line.what}
                  {...(line.detail ? { note: line.detail, noteTone: 'quiet' as const } : {})}
                  value={line.time}
                  valueTone="muted"
                  valueFace="data"
                  trailing={{ kind: 'none' }}
                />
              ))}
            </ContentGroup>
          </View>
        )}
        ListEmptyComponent={
          // A failed read is said above with «Reintentar»: nothing here says it is coming.
          failed ? null : held ? (
            <Text role="control" size="md">
              {t.access.none}
            </Text>
          ) : (
            <ListLoading rows={5} label={t.access.loading} />
          )
        }
        ListFooterComponent={footer()}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 14,
  },
  grow: { flex: 1 },
  content: { paddingHorizontal: 20, gap: 24 },
  intro: { gap: 14 },
  group: { gap: 10 },
  more: { paddingVertical: 12 },
})
