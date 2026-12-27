/**
 * `PF-8` · Tus gimnasios — HU-SP-018, HU-SP-020.
 *
 * What waits on her comes first, because nobody else can answer it: what a gym asks
 * for later (HU-SP-134), and the covers, who see nothing while she does not decide
 * (ADR-022). Then the gyms she trains at, with
 * the coach in charge, and the ones that ended, which no longer see anything new.
 */

import { Button } from '@allfitone/react-native/button'
import { ContentRow } from '@allfitone/react-native/content-row'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Monogram } from '@allfitone/react-native/monogram'
import { Note } from '@allfitone/react-native/note'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { coverSpan, endedSpan, pendingCovers } from '../../src/client/gym-affiliation'
import { gyms, type Cover, type MyRelationship } from '../../src/client/gym-affiliation-transport'
import { GymMark, PendingScopeRequestCards, RowCard } from '../../src/components/gym-ui'
import { useLocale, useText } from '../../src/i18n/use-text'
import { RetryAlert } from '../../src/components/retry-alert'
import { useRetry } from '../../src/components/use-retry'

interface PendingCover {
  readonly relationship: MyRelationship
  readonly cover: Cover
}

export default function Gyms() {
  const router = useRouter()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const text = useText()
  const words = text.gyms
  const locale = useLocale()
  const [relationships, setRelationships] = useState<readonly MyRelationship[] | undefined>()
  const [covers, setCovers] = useState<readonly PendingCover[]>([])
  const [deciding, setDeciding] = useState<string | undefined>(undefined)
  const [failure, setFailure] = useState<'loadFailed' | 'decideFailed' | undefined>(undefined)

  const load = useCallback(async () => {
    const page = await gyms.list()
    const active = page.data.filter((relationship) => relationship.status === 'active')
    const waiting = await Promise.all(
      active.map(async (relationship) =>
        pendingCovers((await gyms.covers(relationship.relationship_id)).data).map((cover) => ({
          relationship,
          cover,
        })),
      ),
    )
    setRelationships(page.data)
    setCovers(waiting.flat())
  }, [])

  const { attempt, retrying, retry, settled } = useRetry()

  // A read that succeeds retires a failed one; a failed action stays until the next try.
  useFocusEffect(
    useCallback(() => {
      load()
        .then(
          () => setFailure((held) => (held === 'loadFailed' ? undefined : held)),
          () => setFailure('loadFailed'),
        )
        .finally(settled)
      // `attempt` is only here so that «Reintentar» asks again.
    }, [load, attempt, settled]),
  )

  const decide = async (pending: PendingCover, decision: 'accepted' | 'rejected') => {
    setDeciding(pending.cover.assignment_id)
    setFailure(undefined)
    try {
      await gyms.decideCover(
        pending.relationship.relationship_id,
        pending.cover.assignment_id,
        decision,
      )
      await load()
    } catch {
      setFailure('decideFailed')
    } finally {
      setDeciding(undefined)
    }
  }

  const active = relationships?.filter((relationship) => relationship.status === 'active') ?? []
  const ended = relationships?.filter((relationship) => relationship.status !== 'active') ?? []

  return (
    <Screen edges={['top']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={text.common.back}
          onPress={() => router.back()}
        />
        <Text role="control" size="xl" accessibilityRole="header">
          {words.title}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        {failure === 'loadFailed' ? (
          <RetryAlert message={words.loadFailed} onRetry={retry} retrying={retrying} />
        ) : failure ? (
          <InlineAlert message={words[failure]} />
        ) : null}

        <PendingScopeRequestCards answered />

        {covers.map((pending) => (
          <View
            key={pending.cover.assignment_id}
            style={[
              styles.cover,
              {
                backgroundColor: theme.color.background.surface,
                borderColor: theme.color.status.warning,
              },
            ]}
          >
            <View style={styles.row}>
              <Monogram name={pending.cover.display_name} tone="warning" />
              <View style={styles.grow}>
                <Text role="control" size="sm">
                  {words.wouldCover(pending.cover.display_name)}
                </Text>
                <Text role="body" size="xs" style={{ color: theme.color.status.warning }}>
                  {pending.relationship.organization_name} ·{' '}
                  {coverSpan(pending.cover, words, locale)}
                </Text>
              </View>
            </View>
            <Text role="body" size="xs" color="secondary">
              {words.coverBody}
            </Text>
            <View style={styles.answers}>
              <Button
                label={words.reject}
                variant="secondary"
                disabled={deciding !== undefined}
                onPress={() => void decide(pending, 'rejected')}
                style={styles.grow}
              />
              <Button
                label={words.accept}
                loading={deciding === pending.cover.assignment_id}
                disabled={deciding !== undefined}
                onPress={() => void decide(pending, 'accepted')}
                style={styles.grow}
              />
            </View>
          </View>
        ))}

        {relationships && relationships.length === 0 ? (
          <Text role="body" size="sm" color="secondary">
            {words.none}
          </Text>
        ) : null}

        {active.length > 0 ? (
          <Section title={words.active}>
            {active.map((relationship) => (
              <GymRow
                key={relationship.relationship_id}
                relationship={relationship}
                caption={
                  relationship.holder_name ? words.coach(relationship.holder_name) : words.noCoach
                }
                onPress={() =>
                  router.push({
                    pathname: '/gyms/[relationshipId]',
                    params: { relationshipId: relationship.relationship_id },
                  })
                }
                active
              />
            ))}
          </Section>
        ) : null}

        {ended.length > 0 ? (
          <Section title={words.ended}>
            {ended.map((relationship) => (
              <GymRow
                key={relationship.relationship_id}
                relationship={relationship}
                caption={endedSpan(relationship, words, locale)}
                onPress={() =>
                  router.push({
                    pathname: '/gyms/[relationshipId]',
                    params: { relationshipId: relationship.relationship_id },
                  })
                }
                muted
              />
            ))}
          </Section>
        ) : null}

        <Note>{words.invitationNote}</Note>
      </ScrollView>
    </Screen>
  )
}

function Section({
  title,
  children,
}: {
  readonly title: string
  readonly children: React.ReactNode
}) {
  return (
    <View style={styles.section}>
      <Text role="control" size="sm" color="muted">
        {title}
      </Text>
      <RowCard>{children}</RowCard>
    </View>
  )
}

function GymRow({
  relationship,
  caption,
  onPress,
  active,
  muted,
}: {
  readonly relationship: MyRelationship
  readonly caption: string
  readonly onPress: () => void
  readonly active?: boolean
  readonly muted?: boolean
}) {
  const text = useText()
  return (
    <ContentRow
      size="sm"
      preview={
        <View style={muted && styles.muted}>
          <GymMark name={relationship.organization_name} size={40} />
        </View>
      }
      name={relationship.organization_name}
      caption={caption}
      onPress={onPress}
      {...(active
        ? {
            trailing: {
              kind: 'badge',
              label: text.gyms.activeBadge,
              tone: 'success',
              variant: 'quiet',
              uppercase: false,
            },
          }
        : {})}
    />
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 18,
  },
  content: { paddingHorizontal: 24, gap: 18 },
  cover: { borderRadius: 22, borderWidth: 1, padding: 16, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1 },
  answers: { flexDirection: 'row', gap: 10 },
  section: { gap: 8 },
  note: { flexDirection: 'row', gap: 8, paddingHorizontal: 4 },
  muted: { opacity: 0.45 },
})
