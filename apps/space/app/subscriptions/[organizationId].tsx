/**
 * One gym's plans — which the app does not show (ADR-056).
 *
 * **The app never lists or sells a gym plan.** Plans are chosen and paid on the Space web,
 * with the same account, at the gym's own gateway. This screen says so and opens that page
 * in the system browser; nothing here creates a subscription or touches a card.
 *
 * The gym's name comes from her own relationships, so the heading names the gym she
 * trains at rather than leaving her on an anonymous page.
 */

import { Button } from '@allfitone/react-native/button'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Note } from '@allfitone/react-native/note'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { Linking, ScrollView, StyleSheet, View } from 'react-native'

import { gymPlansUrl } from '../../src/client/space-web'
import { type MyRelationship } from '../../src/client/subscriptions'
import { createSpaceSubscriptionFlow } from '../../src/client/subscriptions-transport'
import { useLocale, useText } from '../../src/i18n/use-text'

export default function OrganizationPlansScreen() {
  const locale = useLocale()
  const text = useText()
  const words = text.plans.gym.web
  const router = useRouter()
  const { organizationId } = useLocalSearchParams<{ organizationId: string }>()
  const flow = useMemo(() => createSpaceSubscriptionFlow(), [])

  const [gym, setGym] = useState<MyRelationship | undefined>(undefined)
  const [openFailed, setOpenFailed] = useState(false)

  useFocusEffect(
    useCallback(() => {
      if (!organizationId) return
      let active = true
      // Only the name is read; without it the heading falls back to «Tu gimnasio».
      flow
        .readMyRelationships()
        .then((gyms) => {
          if (active) setGym(gyms.find((one) => one.organization_id === organizationId))
        })
        .catch(() => undefined)
      return () => {
        active = false
      }
    }, [flow, organizationId]),
  )

  function openWeb(): void {
    if (!organizationId) return
    setOpenFailed(false)
    Linking.openURL(gymPlansUrl(organizationId, locale)).catch(() => setOpenFailed(true))
  }

  return (
    <Screen edges={['top', 'bottom']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={text.common.back}
          onPress={() => router.back()}
        />
        <Text role="control" size="xl" accessibilityRole="header" style={styles.grow}>
          {gym?.organization_name ?? words.yourGym}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {openFailed ? <InlineAlert message={words.openFailed} /> : null}

        <View style={styles.intro}>
          <Text role="control" size="lg">
            {words.heading}
          </Text>
          <Text role="body" size="md" color="secondary">
            {words.body}
          </Text>
        </View>

        <Note size="md" icon="locked">
          {words.card}
        </Note>
        <Note size="md">{words.notPermission}</Note>

        <Button label={words.manage} onPress={openWeb} testID="manage-on-web" />
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  grow: { flex: 1 },
  content: { gap: 16, padding: 16, paddingBottom: 48 },
  intro: { gap: 8 },
})
