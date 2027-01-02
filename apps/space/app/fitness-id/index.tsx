/**
 * «Mi Fitness ID» (HU-SP-137, TECH-470): who she is training, what she has done and who
 * can see it, in that order.
 *
 * It is private and it lives in Space: nothing here is a link anybody else can open. The
 * figures are of her whole history on any plan; «Todas tus sesiones» opens the history,
 * which keeps its own rule about how far back a plan goes (TECH-476).
 *
 * **Each part reads by itself.** A part that fails says so where it would be, with a way
 * to ask again, and the rest of the screen stays.
 *
 * Before the first session there is nothing to add up, so the screen gives her the two
 * ways to begin instead of four zeros.
 */

import { Button } from '@allfitone/react-native/button'
import { ContentGroup, ContentRow } from '@allfitone/react-native/content-row'
import { IconButton } from '@allfitone/react-native/icon-button'
import { Monogram } from '@allfitone/react-native/monogram'
import { Screen } from '@allfitone/react-native/screen'
import { Sheet } from '@allfitone/react-native/sheet'
import { Text } from '@allfitone/react-native/text'
import { useRouter, type Href } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { AccessEvent } from '../../src/client/access-log'
import {
  facts,
  lastReader,
  MARKS_SHOWN,
  watchers,
  whenSaid,
  type TrainingSummary,
} from '../../src/client/fitness-id'
import { readAccessPage, readTrainingSummary } from '../../src/client/fitness-id-transport'
import type { FitnessProfile, SpaceIdentity } from '../../src/client/fitness-profile'
import { localDay } from '../../src/client/local-day'
import { readFitnessProfile, readIdentity } from '../../src/client/profile-transport'
import type { Consent } from '../../src/client/sharing'
import { consents } from '../../src/client/sharing-transport'
import { deviceTimezone } from '../../src/client/timezone'
import { FactGrid, FitnessIdCard, MarkRow, WatcherRow } from '../../src/components/fitness-id-ui'
import { IdentityCardLoading, ListLoading } from '../../src/components/loading-shapes'
import { ProfileRow } from '../../src/components/profile-ui'
import { SectionTitle } from '../../src/components/progress-ui'
import { RetryAlert } from '../../src/components/retry-alert'
import { usePart, type Part } from '../../src/components/use-part'
import { useLocale, useText } from '../../src/i18n/use-text'

export interface FitnessIdSources {
  readonly readIdentity: () => Promise<SpaceIdentity>
  readonly readProfile: () => Promise<FitnessProfile>
  readonly readTraining: () => Promise<TrainingSummary>
  readonly readConsents: () => Promise<readonly Consent[]>
  /** The latest reads, only to name who opened it last. */
  readonly readAccess: () => Promise<readonly AccessEvent[]>
}

const LIVE: FitnessIdSources = {
  readIdentity,
  readProfile: readFitnessProfile,
  readTraining: () => readTrainingSummary(deviceTimezone()),
  readConsents: consents.list,
  readAccess: () => readAccessPage().then((page) => page.data),
}

export default function FitnessIdRoute() {
  return <FitnessIdScreen sources={LIVE} />
}

/** The screen given where its data comes from; the route passes the real sources. */
export function FitnessIdScreen({ sources }: { readonly sources: FitnessIdSources }) {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const text = useText()
  const t = text.fitnessId
  const identity = usePart(sources.readIdentity)
  const profile = usePart(sources.readProfile)
  const training = usePart(sources.readTraining)
  const sharing = usePart(sources.readConsents)
  const access = usePart(sources.readAccess)
  const [editing, setEditing] = useState(false)

  const edit = (route: Href) => {
    setEditing(false)
    router.push(route)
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
          {t.title}
        </Text>
        <IconButton icon="edit" accessibilityLabel={t.edit.open} onPress={() => setEditing(true)} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        {identity.value ? (
          <FitnessIdCard identity={identity.value} training={training.value} />
        ) : identity.failed ? (
          <RetryAlert
            message={t.card.failed}
            onRetry={identity.retry}
            retrying={identity.retrying}
          />
        ) : (
          <IdentityCardLoading label={t.loading} />
        )}

        <Training profile={profile} training={training} />

        <View style={styles.section}>
          <SectionTitle title={t.who.title} />
          <WhoSees sharing={sharing} access={access.value} />
        </View>
      </ScrollView>

      <Sheet visible={editing} onDismiss={() => setEditing(false)} title={t.edit.title}>
        <ContentGroup>
          <ProfileRow
            icon="person"
            title={t.edit.name.title}
            caption={t.edit.name.caption}
            end="open"
            onPress={() => edit('/me/name')}
          />
          <ProfileRow
            icon="people"
            title={t.edit.username.title}
            caption={t.edit.username.caption}
            end="open"
            onPress={() => edit('/me/username')}
          />
          <ProfileRow
            icon="target"
            title={t.edit.fitness.title}
            caption={t.edit.fitness.caption}
            end="open"
            onPress={() => edit('/me/fitness')}
          />
        </ContentGroup>
      </Sheet>
    </Screen>
  )
}

/** Everything that comes from what she has trained, or the two ways to begin. */
function Training({
  profile,
  training,
}: {
  readonly profile: Part<FitnessProfile>
  readonly training: Part<TrainingSummary>
}) {
  const router = useRouter()
  const text = useText()
  const locale = useLocale()
  const t = text.fitnessId
  const summary = training.value
  const today = localDay(new Date(), deviceTimezone()).iso
  const said = facts({ profile: profile.value, training: summary, today }, text, locale)
  const loading = summary === undefined && !training.failed

  return (
    <>
      {said.length > 0 ? <FactGrid facts={said} /> : null}
      {training.failed || profile.failed ? (
        <RetryAlert
          message={t.facts.failed}
          onRetry={() => {
            if (training.failed) training.retry()
            if (profile.failed) profile.retry()
          }}
          retrying={training.retrying || profile.retrying}
        />
      ) : null}
      {loading ? <ListLoading rows={3} label={t.loading} /> : null}

      {summary?.sessions.total === 0 ? (
        <View style={styles.start}>
          <Button label={t.start.first} icon="start" onPress={() => router.navigate('/train')} />
          <Button
            label={t.start.bring}
            icon="download"
            variant="secondary"
            onPress={() => router.push('/history-import')}
          />
        </View>
      ) : null}

      {summary && summary.marks.length > 0 ? (
        <View style={styles.section}>
          <SectionTitle
            title={t.marks.title}
            {...(summary.marks.length > MARKS_SHOWN
              ? {
                  action: {
                    label: t.marks.all(summary.marks.length),
                    accessibilityLabel: t.marks.allSpoken(summary.marks.length),
                    onPress: () => router.push('/fitness-id/marks'),
                  },
                }
              : {})}
          />
          <ContentGroup>
            {summary.marks.slice(0, MARKS_SHOWN).map((mark) => (
              <MarkRow key={mark.movement_id ?? mark.name} mark={mark} />
            ))}
          </ContentGroup>
        </View>
      ) : null}

      {summary && summary.sessions.total > 0 ? (
        <View style={styles.section}>
          <SectionTitle title={t.history.title} />
          <ContentGroup>
            <ProfileRow
              icon="history"
              title={t.history.all}
              caption={
                summary.sessions.imported > 0
                  ? t.history.imported(summary.sessions.imported)
                  : t.history.byMonth
              }
              end="open"
              onPress={() => router.push('/history')}
            />
          </ContentGroup>
        </View>
      ) : null}
    </>
  )
}

/** The gyms that can see it, what a gym she left still keeps, and who opened it last. */
function WhoSees({
  sharing,
  access,
}: {
  readonly sharing: Part<readonly Consent[]>
  readonly access: readonly AccessEvent[] | undefined
}) {
  const router = useRouter()
  const t = useText().fitnessId
  if (sharing.failed) {
    return <RetryAlert message={t.who.failed} onRetry={sharing.retry} retrying={sharing.retrying} />
  }
  if (!sharing.value) return <ListLoading rows={2} label={t.loading} />

  const gyms = watchers(sharing.value, t)
  const reader = lastReader(access ?? [])
  const openSharing = () => router.push('/sharing')
  return (
    <ContentGroup>
      {gyms.length === 0 ? (
        <ProfileRow icon="locked" title={t.who.onlyYou} caption={t.who.onlyYouCaption} end="none" />
      ) : null}
      {gyms.map((gym) => (
        <WatcherRow key={gym.relationshipId} gym={gym} onPress={openSharing} />
      ))}
      {gyms.some((gym) => gym.standing === 'kept') ? (
        <ProfileRow
          icon="locked"
          title={t.who.takeBack}
          caption={t.who.takeBackCaption}
          end="open"
          onPress={openSharing}
        />
      ) : null}
      {reader ? (
        <ContentRow
          glyph={<Monogram name={reader.name} letters={2} tone="neutral" />}
          iconShape="round"
          name={t.who.opened(reader.name, whenSaid(reader.at, new Date(), deviceTimezone(), t))}
          caption={t.who.openedCaption}
          trailing={{ kind: 'chevron' }}
          onPress={() => router.push('/fitness-id/access')}
        />
      ) : gyms.length > 0 || (access && access.length > 0) ? (
        <ProfileRow
          icon="permissions"
          title={t.who.log}
          caption={t.who.logCaption}
          end="open"
          onPress={() => router.push('/fitness-id/access')}
        />
      ) : null}
    </ContentGroup>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 18,
  },
  grow: { flex: 1 },
  content: { paddingHorizontal: 20, gap: 26 },
  section: { gap: 10 },
  start: { gap: 12 },
})
