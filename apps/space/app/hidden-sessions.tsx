/**
 * «Sesiones ocultas» (HU-SP-034, TECH-399): every session she keeps from a gym, and the
 * way to show it again.
 *
 * Hiding happens on the session itself, in «Quién ve este entreno»; this is where she
 * finds them all afterwards. Showing one again is not destructive — the gym reads it
 * from now on, as it would have — so «Mostrar» is the neutral pill and asks nothing.
 *
 * The structure copies «Lo que compartes» (`app/sharing.tsx`), its sibling in Perfil.
 */

import { ContentRow } from '@allfitone/react-native/content-row'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import * as Haptics from 'expo-haptics'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { menuTitle } from '../src/client/finished'
import { stillHidden, type VisibilityDenial } from '../src/client/session-visibility'
import { sessionVisibility } from '../src/client/session-visibility-transport'
import { deviceTimezone } from '../src/client/timezone'
import { useText } from '../src/i18n/use-text'
import { RetryAlert } from '../src/components/retry-alert'
import { useRetry } from '../src/components/use-retry'

const keyOf = (one: VisibilityDenial) => `${one.executed_session_id}:${one.relationship_id}`

export default function HiddenSessions() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const text = useText()
  const words = text.hiddenSessions
  const timeZone = deviceTimezone()
  const [hidden, setHidden] = useState<readonly VisibilityDenial[] | undefined>(undefined)
  const [failure, setFailure] = useState<'loadFailed' | 'showFailed' | undefined>(undefined)
  const { attempt, retrying, retry, settled } = useRetry()
  /** The rows whose «Mostrar» is out, so a second tap does not send it twice. */
  const showing = useRef(new Set<string>())

  useFocusEffect(
    useCallback(() => {
      let active = true
      sessionVisibility
        .denials()
        .then((read) => {
          if (!active) return
          setHidden(stillHidden(read))
          // A read that succeeds retires a failed one; a failed «Mostrar» stays.
          setFailure((held) => (held === 'loadFailed' ? undefined : held))
        })
        .catch(() => {
          if (active) setFailure('loadFailed')
        })
        .finally(settled)
      return () => {
        active = false
      }
      // `attempt` is only here so that «Reintentar» asks again.
    }, [attempt, settled]),
  )

  const show = (one: VisibilityDenial) => {
    const key = keyOf(one)
    if (showing.current.has(key)) return
    showing.current.add(key)
    void Haptics.selectionAsync()
    setFailure(undefined)
    sessionVisibility
      .show(one.executed_session_id, one.relationship_id)
      .then(() => setHidden((held) => held?.filter((other) => keyOf(other) !== key)))
      .catch(() => setFailure('showFailed'))
      .finally(() => showing.current.delete(key))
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
          {words.title}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        <Text role="body" size="sm" color="secondary">
          {words.intro}
        </Text>
        {failure === 'loadFailed' ? (
          <RetryAlert message={words.loadFailed} onRetry={retry} retrying={retrying} />
        ) : failure ? (
          <InlineAlert message={words[failure]} />
        ) : null}
        {hidden === undefined && failure !== 'loadFailed' ? <ActivityIndicator /> : null}
        {hidden?.length === 0 ? (
          <Text role="body" size="sm" color="muted">
            {words.none}
          </Text>
        ) : null}
        {hidden?.map((one) => {
          const session = menuTitle(
            one.session.activity_type_name,
            one.session.started_at,
            timeZone,
            text.session,
          )
          return (
            <ContentRow
              key={keyOf(one)}
              icon="locked"
              iconTone="quiet"
              name={session}
              caption={words.hiddenFrom(one.organization.display_name)}
              trailing={{
                kind: 'button',
                label: words.show,
                variant: 'secondary',
                accessibilityLabel: words.showLabel(session, one.organization.display_name),
                onPress: () => show(one),
              }}
            />
          )
        })}
      </ScrollView>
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
  content: { paddingHorizontal: 24, gap: 14 },
})
