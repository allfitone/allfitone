/**
 * What «Perfil» and «Mi Fitness ID» share of the card, and the pieces only the latter
 * draws: the figures under it, a mark, and a gym that can see it.
 */

import { ContentRow } from '@allfitone/react-native/content-row'
import { IdentityCard } from '@allfitone/react-native/identity-card'
import { Text } from '@allfitone/react-native/text'
import { StyleSheet, useWindowDimensions, View } from 'react-native'

import {
  cardLine,
  fullName,
  markLine,
  type Fact,
  type TrainingMark,
  type TrainingSummary,
  type Watcher,
} from '../client/fitness-id'
import type { SpaceIdentity } from '../client/fitness-profile'
import { isLargeText } from '../client/large-text'
import { useLocale, useText } from '../i18n/use-text'
import { useUnits } from '../units/use-units'
import { GymMark } from './gym-ui'

/** The side of a row's mark, so a gym, a person and a glyph leave the names in one line. */
const MARK = 36

/** The same card on both screens; only on «Perfil» does it open something. */
export function FitnessIdCard({
  identity,
  training,
  onPress,
}: {
  readonly identity: SpaceIdentity
  /** Undefined while it loads, or when it failed: the card then says nothing about it. */
  readonly training: TrainingSummary | undefined
  readonly onPress?: () => void
}) {
  const text = useText().fitnessId
  const line = cardLine(identity, training, text)
  return (
    <IdentityCard
      label={text.card.label}
      givenName={identity.given_name}
      familyName={identity.family_name}
      trailing={identity.username === null ? undefined : `@${identity.username}`}
      line={line}
      accessibilityLabel={text.card.spoken(fullName(identity), line)}
      onPress={onPress}
      testID="fitness-id-card"
    />
  )
}

/** Two to a row; one below the other when the phone's text is large. */
export function FactGrid({ facts }: { readonly facts: readonly Fact[] }) {
  const { fontScale } = useWindowDimensions()
  const width = isLargeText(fontScale) ? '100%' : '50%'
  return (
    <View style={styles.facts}>
      {facts.map((fact) => (
        <View
          key={fact.key}
          accessible
          accessibilityLabel={`${fact.label}: ${fact.value}`}
          style={[styles.fact, { width }]}
        >
          <Text role="body" size="sm" color="secondary">
            {fact.label}
          </Text>
          <Text role="poster" size="xl">
            {fact.value}
          </Text>
        </View>
      ))}
    </View>
  )
}

/** An exercise, where it began and where it is now. */
export function MarkRow({ mark }: { readonly mark: TrainingMark }) {
  const text = useText().fitnessId
  const locale = useLocale()
  const { mass } = useUnits()
  const line = markLine(mark, mass, text, locale)
  return (
    <View
      accessible
      accessibilityLabel={text.marks.spoken(
        mark.name,
        `${line.best} ${mass}`,
        line.started,
        line.gained,
      )}
      style={styles.mark}
    >
      <View style={styles.markName}>
        <Text role="control" size="sm">
          {mark.name}
        </Text>
        <Text role="body" size="xs" color="muted">
          {line.started}
        </Text>
      </View>
      <View style={styles.markFigure}>
        <View style={styles.load}>
          <Text role="poster" size="2xl">
            {line.best}
          </Text>
          <Text role="poster" size="md" color="secondary" style={styles.unit}>
            {mass}
          </Text>
        </View>
        {line.gained ? (
          <Text role="control" size="xs" color="success">
            {line.gained}
          </Text>
        ) : null}
      </View>
    </View>
  )
}

/** A gym that can see something of hers; it opens «Lo que compartes». */
export function WatcherRow({
  gym,
  caption = gym.caption,
  onPress,
}: {
  readonly gym: Watcher
  readonly caption?: string
  readonly onPress: () => void
}) {
  return (
    <ContentRow
      glyph={<GymMark name={gym.name} size={MARK} />}
      name={gym.name}
      caption={caption}
      trailing={{ kind: 'chevron' }}
      onPress={onPress}
    />
  )
}

const styles = StyleSheet.create({
  facts: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 16, paddingHorizontal: 8 },
  fact: { gap: 2, paddingRight: 12 },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  markName: { flex: 1, gap: 2 },
  markFigure: { alignItems: 'flex-end' },
  load: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  unit: { marginBottom: 2 },
})
