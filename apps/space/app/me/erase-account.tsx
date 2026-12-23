/**
 * Eliminar mi cuenta — HU-SP-035, `OP-PRV-008` (TECH-398).
 *
 * What goes and what stays, said before anything is pressed: what is deleted, what is
 * kept for ten years without her name, and — when she pays Pro in a store — that the
 * store keeps charging, because deleting the account cancels nothing there.
 *
 * **Asked twice.** The button only opens a sheet; the sheet's button erases, at once and
 * for good. Once the server has erased, the phone forgets her and Welcome says what was
 * kept until when. A refusal — she owns a gym, or works at Allfit — says what to do and
 * leaves everything as it was.
 */

import { Button } from '@allfitone/react-native/button'
import { ContentGroup, ContentRow } from '@allfitone/react-native/content-row'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Note } from '@allfitone/react-native/note'
import { Screen } from '@allfitone/react-native/screen'
import { Sheet } from '@allfitone/react-native/sheet'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useRouter } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { erasedParams, storeWarning, type ErasureRefusal } from '../../src/client/erasure'
import { createSpaceErasureFlow } from '../../src/client/erasure-transport'
import { forgetExerciseLibrary } from '../../src/client/exercise-library'
import { openAlone } from '../../src/client/navigation'
import { storeName, type ProStatus } from '../../src/client/pro'
import { deviceStore, manageSubscription } from '../../src/client/pro-store'
import { createSpaceProFlow } from '../../src/client/pro-transport'
import { SectionLabel } from '../../src/components/pro-ui'
import { useText } from '../../src/i18n/use-text'

export default function EraseAccount() {
  const router = useRouter()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const text = useText()
  const t = text.erasure
  const flow = useMemo(() => createSpaceErasureFlow(), [])
  // `undefined` while it loads, `null` when it could not be read.
  const [plan, setPlan] = useState<ProStatus | null | undefined>(undefined)
  const [asking, setAsking] = useState(false)
  const [erasing, setErasing] = useState(false)
  const [failure, setFailure] = useState<ErasureRefusal | 'failed' | undefined>(undefined)

  useEffect(() => {
    let active = true
    createSpaceProFlow()
      .read()
      .then(
        (read) => active && setPlan(read),
        () => active && setPlan(null),
      )
    return () => {
      active = false
    }
  }, [])

  const store = storeWarning(plan, deviceStore)

  const erase = async () => {
    setErasing(true)
    setFailure(undefined)
    const outcome = await flow.erase()
    setErasing(false)
    setAsking(false)
    if (outcome.state === 'refused') return setFailure(outcome.reason)
    if (outcome.state === 'failed') return setFailure('failed')
    forgetExerciseLibrary()
    // Every screen beneath belonged to the account; none of them may be gone back to.
    openAlone(router, { pathname: '/welcome', params: { ...erasedParams(outcome) } })
  }

  return (
    <Screen edges={['top']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={text.common.back}
          onPress={() => router.back()}
        />
        <Text role="control" size="xl" accessibilityRole="header">
          {t.title}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120 }]}
        showsVerticalScrollIndicator={false}
      >
        {failure ? (
          <InlineAlert message={failure === 'failed' ? t.failed : t.refused[failure]} />
        ) : null}

        <Text role="body" size="md" color="secondary">
          {t.lead}
        </Text>

        {/* Above the lists, so it is read before the button is reached. */}
        {store.kind === 'charging' ? (
          <View style={styles.group}>
            <InlineAlert
              tone="warning"
              title={t.store.title}
              message={t.store.charging(storeName(store.store))}
            />
            {store.here ? (
              <Button
                label={t.store.open(storeName(store.store))}
                variant="secondary"
                onPress={() => void manageSubscription(undefined)}
              />
            ) : null}
          </View>
        ) : store.kind === 'unknown' ? (
          <InlineAlert tone="info" message={t.store.unknown} />
        ) : null}

        <View style={styles.group}>
          <SectionLabel>{t.deleted.label}</SectionLabel>
          <ContentGroup>
            <ContentRow icon="training" iconTone="quiet" name={t.deleted.training} />
            <ContentRow icon="weight" iconTone="quiet" name={t.deleted.body} />
            <ContentRow icon="heart" iconTone="quiet" name={t.deleted.health} />
            <ContentRow icon="nutrition" iconTone="quiet" name={t.deleted.nutrition} />
            <ContentRow icon="person" iconTone="quiet" name={t.deleted.identity} />
          </ContentGroup>
        </View>

        <View style={styles.group}>
          <SectionLabel>{t.kept.label}</SectionLabel>
          <ContentGroup>
            <ContentRow icon="frequency" iconTone="quiet" name={t.kept.payments} />
            <ContentRow icon="permissions" iconTone="quiet" name={t.kept.consents} />
          </ContentGroup>
          <Note>{t.kept.note}</Note>
        </View>
      </ScrollView>

      <View
        style={[
          styles.footer,
          { paddingBottom: insets.bottom + 14, backgroundColor: theme.color.background.canvas },
        ]}
      >
        {/* Held until the plan answers: a renewing store subscription is said first. */}
        <Button
          label={t.erase}
          variant="quietDanger"
          disabled={store.kind === 'waiting'}
          onPress={() => setAsking(true)}
        />
      </View>

      <Sheet visible={asking} onDismiss={() => setAsking(false)} title={t.confirm.title}>
        <View style={styles.sheet}>
          <Text role="body" size="md" color="secondary">
            {t.confirm.body}
          </Text>
          <Button
            label={t.confirm.yes}
            variant="danger"
            loading={erasing}
            disabled={erasing}
            onPress={() => void erase()}
          />
          <Button
            label={t.confirm.no}
            variant="secondary"
            disabled={erasing}
            onPress={() => setAsking(false)}
          />
        </View>
      </Sheet>
    </Screen>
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
  content: { paddingHorizontal: 24, gap: 22 },
  group: { gap: 10 },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 24,
    paddingTop: 14,
  },
  sheet: { gap: 12 },
})
