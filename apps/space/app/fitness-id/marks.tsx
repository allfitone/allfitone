/**
 * «Tus marcas» (HU-SP-137, TECH-470): every exercise she has weighed, heaviest first, with
 * where it began. The same rows «Mi Fitness ID» shows three of.
 */

import { ContentGroup } from '@allfitone/react-native/content-row'
import { IconButton } from '@allfitone/react-native/icon-button'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useRouter } from 'expo-router'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { TrainingSummary } from '../../src/client/fitness-id'
import { readTrainingSummary } from '../../src/client/fitness-id-transport'
import { deviceTimezone } from '../../src/client/timezone'
import { MarkRow } from '../../src/components/fitness-id-ui'
import { ListLoading } from '../../src/components/loading-shapes'
import { RetryAlert } from '../../src/components/retry-alert'
import { usePart } from '../../src/components/use-part'
import { useText } from '../../src/i18n/use-text'

const live = () => readTrainingSummary(deviceTimezone())

export default function MarksRoute() {
  return <MarksScreen readTraining={live} />
}

/** The screen given where its data comes from; the route passes the real source. */
export function MarksScreen({
  readTraining,
}: {
  readonly readTraining: () => Promise<TrainingSummary>
}) {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const text = useText()
  const t = text.fitnessId
  const training = usePart(readTraining)
  const marks = training.value?.marks

  return (
    <Screen edges={['top']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={text.common.back}
          onPress={() => router.back()}
        />
        <Text role="control" size="xl" accessibilityRole="header" style={styles.grow}>
          {t.marks.title}
        </Text>
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        {training.failed ? (
          <RetryAlert
            message={t.marks.failed}
            onRetry={training.retry}
            retrying={training.retrying}
          />
        ) : marks === undefined ? (
          <ListLoading rows={6} label={t.loading} />
        ) : (
          <>
            <Text role="body" size="sm" color="secondary">
              {marks.length > 0 ? t.marks.intro : t.marks.none}
            </Text>
            {marks.length > 0 ? (
              <ContentGroup>
                {marks.map((mark) => (
                  <MarkRow key={mark.movement_id ?? mark.name} mark={mark} />
                ))}
              </ContentGroup>
            ) : null}
          </>
        )}
      </ScrollView>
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
    paddingBottom: 18,
  },
  grow: { flex: 1 },
  content: { paddingHorizontal: 20, gap: 16 },
})
