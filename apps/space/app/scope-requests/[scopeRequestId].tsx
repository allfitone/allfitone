/**
 * Decide lo que un gimnasio te pide después — HU-SP-134.
 *
 * A gym she already trains with asks for something more: a category she does not
 * share, or changes to her plan where she shares reading. She answers each one and
 * confirms all her answers at once. Nothing arrives answered: each category waits for
 * her «Sí» or her «No», and the button sends nothing until every one has it (TECH-454).
 *
 * Each category reads by the name and description frozen when it was asked, so she
 * decides on where the permission stops. Where she already shares it to read, the
 * screen says that what is asked is the higher level, not sharing it anew.
 *
 * Nothing here is saved until she confirms, and leaving the screen answers nothing:
 * the request keeps waiting until she decides or it lapses.
 *
 * A request she answered with a no opens here again until it lapses, on the noes she
 * gave: each shows as she left it, and the only change it takes is a «Sí».
 */

import { Button } from '@allfitone/react-native/button'
import { ContentRow } from '@allfitone/react-native/content-row'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  accessLevelLabel,
  type Decision,
  decisionOf,
  invitationExpiry,
  scopeDescription,
  scopeTitle,
} from '../../src/client/gym-affiliation'
import { scopeRequests } from '../../src/client/gym-affiliation-transport'
import {
  acceptedCount,
  canConfirm,
  decisionBody,
  isAnswered,
  openOptions,
  raisesLevel,
  requestIsGone,
  type ScopeRequest,
  type ScopeRequestAnswers,
  shownAnswer,
} from '../../src/client/scope-requests'
import { GymMark, RowCard, scopeIcon } from '../../src/components/gym-ui'
import { RetryAlert } from '../../src/components/retry-alert'
import { useLocale, useText } from '../../src/i18n/use-text'

type Command = ReturnType<typeof scopeRequests.command>

export default function ScopeRequestDecision() {
  const router = useRouter()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const text = useText()
  const locale = useLocale()
  const words = text.gyms.request
  const { scopeRequestId } = useLocalSearchParams<{ scopeRequestId: string }>()
  // `undefined` is not read yet; `null` is a request that is no longer hers to answer.
  const [request, setRequest] = useState<ScopeRequest | null | undefined>(undefined)
  const [answers, setAnswers] = useState<ScopeRequestAnswers>({})
  const [saving, setSaving] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [failure, setFailure] = useState<'loadFailed' | 'decideFailed' | undefined>(undefined)
  // The same answers twice are one command, so a retry after a lost reply decides once.
  const held = useRef<{ readonly body: string; readonly command: Command } | undefined>(undefined)

  const read = useCallback(
    () =>
      scopeRequests.listMine().then(
        (list) => {
          setRequest(list.find((item) => item.id === scopeRequestId) ?? null)
          setFailure((current) => (current === 'loadFailed' ? undefined : current))
        },
        () => setFailure('loadFailed'),
      ),
    [scopeRequestId],
  )

  useFocusEffect(
    useCallback(() => {
      void read()
    }, [read]),
  )

  const retry = () => {
    if (retrying) return
    setRetrying(true)
    void read().finally(() => setRetrying(false))
  }

  const confirm = async (open: ScopeRequest) => {
    const body = decisionBody(open, answers)
    const key = JSON.stringify(body)
    if (held.current?.body !== key) held.current = { body: key, command: scopeRequests.command() }
    setSaving(true)
    setFailure(undefined)
    try {
      await scopeRequests.decide(open.id, held.current.command, body)
      router.back()
    } catch (cause) {
      if (requestIsGone(cause)) setRequest(null)
      else setFailure('decideFailed')
    } finally {
      setSaving(false)
    }
  }

  const changing = request ? isAnswered(request) : false
  const ready = request ? canConfirm(request, answers) : false
  const choices: readonly { readonly value: Decision; readonly label: string }[] = [
    { value: 'rejected', label: text.invitation.answer.no },
    { value: 'accepted', label: text.invitation.answer.yes },
  ]

  return (
    <Screen edges={['top']} padded={false}>
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={text.common.back}
          onPress={() => router.back()}
        />
        {request ? (
          <View style={styles.gym}>
            <GymMark name={request.organization_name} size={36} />
            <View style={styles.grow}>
              <Text role="control" size="sm">
                {request.organization_name}
              </Text>
              <Text role="body" size="xs" color="muted">
                {words.asksYou} · {invitationExpiry(request.expires_at, text.invitation, locale)}
              </Text>
            </View>
          </View>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 170 }]}
        showsVerticalScrollIndicator={false}
      >
        {failure === 'loadFailed' ? (
          <RetryAlert message={words.loadFailed} onRetry={retry} retrying={retrying} />
        ) : failure ? (
          <InlineAlert message={words[failure]} />
        ) : null}

        {request === null ? (
          <>
            <Text role="control" size="2xl" accessibilityRole="header">
              {words.gone}
            </Text>
            <Text role="body" size="sm" color="secondary">
              {words.goneBody}
            </Text>
          </>
        ) : null}

        {request ? (
          <>
            <Text role="control" size="2xl" accessibilityRole="header">
              {changing ? words.changeTitle : words.title}
            </Text>
            <Text role="body" size="sm" color="secondary">
              {changing ? words.changeIntro : words.intro}
            </Text>
            <RowCard>
              {openOptions(request).map((option) => {
                const title = scopeTitle(option, text.gyms)
                const description = scopeDescription(option)
                return (
                  <View key={option.scope_code} style={styles.option}>
                    <ContentRow
                      icon={scopeIcon(option.scope_code)}
                      iconTone="quiet"
                      name={title}
                      caption={accessLevelLabel(option.offered_access_level, text.gyms)}
                      trailing={{
                        kind: 'choice',
                        items: choices,
                        // No item is chosen until she chooses: '' matches none of them.
                        value: shownAnswer(option, answers) ?? '',
                        accessibilityLabel: words.acceptLabel(title),
                        onChange: (value) =>
                          setAnswers((current) => ({
                            ...current,
                            [option.scope_code]: decisionOf(value),
                          })),
                      }}
                    />
                    {raisesLevel(option) ? (
                      <Text role="body" size="xs" color="accent" style={styles.detail}>
                        {words.raise}
                      </Text>
                    ) : null}
                    {description ? (
                      <Text role="body" size="xs" color="secondary" style={styles.detail}>
                        {description}
                      </Text>
                    ) : null}
                    {option.purpose ? (
                      <Text role="body" size="xs" color="muted" style={styles.detail}>
                        {option.purpose}
                      </Text>
                    ) : null}
                  </View>
                )
              })}
            </RowCard>
            {changing ? null : (
              <Text role="body" size="xs" color="muted">
                {words.removable}
              </Text>
            )}
          </>
        ) : null}
      </ScrollView>

      {request ? (
        <View
          style={[
            styles.footer,
            { paddingBottom: insets.bottom + 14, backgroundColor: theme.color.background.canvas },
          ]}
        >
          <Button
            label={
              changing
                ? words.saveChange
                : ready
                  ? words.confirm(acceptedCount(request, answers), request.options.length)
                  : words.confirmIdle
            }
            loading={saving}
            disabled={!ready}
            onPress={() => void confirm(request)}
          />
          <Text role="body" size="xs" color="muted" align="center">
            {changing ? words.changeHint : ready ? words.unchosen : words.answerAll}
          </Text>
        </View>
      ) : null}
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
    paddingBottom: 14,
  },
  gym: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1, gap: 1 },
  content: { paddingHorizontal: 24, gap: 12 },
  option: { paddingBottom: 8 },
  detail: { paddingLeft: 48, paddingBottom: 4 },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 24,
    paddingTop: 14,
    gap: 10,
  },
})
