/**
 * Email verification.
 *
 * The wording still satisfies HU-SP-001 criterion 3, which requires the same
 * message whether or not the address already had an account. It is the *same
 * message either way* that carries the rule, not the hedging: the story itself
 * describes the compliant copy as telling the person to check their mail
 * "exista o no". An earlier version said "si ese correo puede recibir una
 * cuenta", which met the rule and read like a legal notice.
 *
 * The panel below the code exists for criterion 4: creating an account does not
 * grant a Fitness ID. Someone who abandons here has left a credential and
 * nothing else, and saying so beats letting them assume otherwise.
 *
 * The code is entered through `CodeField`, which owns the segmented boxes, the
 * digit filtering and the refusal to set `returnKeyType` — the iOS number pad
 * has no return key, and asking for one floats a loose button over the layout.
 * All of that lives in the design system so the next screen that takes a code
 * inherits it instead of rediscovering it.
 *
 * Verification confirms the address and then signs in, which is why the password
 * comes along. See the note in `create-account.tsx` about what that costs and
 * why the alternative did not survive contact with the provider.
 */

import { Button } from '@allfitone/react-native/button'
import { CodeField } from '@allfitone/react-native/code-field'
import { IconButton } from '@allfitone/react-native/icon-button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import { ApiError, register, unreachable, verifyRegistration } from '../src/client'
import { openAlone } from '../src/client/navigation'
import { startPersonSession } from '../src/client/person-start-transport'
import { storeSession } from '../src/client/session'
import { createSpaceOnboardingFlow } from '../src/client/onboarding-transport'
import { routeAfterAuthentication } from '../src/client/resume-route'
import { useText } from '../src/i18n/use-text'
import { KeyboardSpacer } from '../src/components/keyboard-spacer'

const CODE_LENGTH = 6
// The bottom inset is the whole navigation bar on Android, so the link row needs air
// of its own; on iPhone the inset only holds the home indicator and hid the missing lift.
const FOOTER_LIFT = 16

export default function VerifyEmail() {
  const router = useRouter()
  const text = useText()
  const words = text.access.verify
  const { email = '', password = '' } = useLocalSearchParams<{
    email?: string
    password?: string
  }>()

  const [code, setCode] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const [notice, setNotice] = useState<string | undefined>(undefined)

  const canSubmit = code.length === CODE_LENGTH && !submitting

  const resend = async () => {
    setSubmitting(true)
    setFailure(undefined)
    try {
      // Registering again is what re-sends: the provider treats a repeat as the
      // already-registered path and issues a fresh code, so there is no separate
      // resend endpoint to call.
      await register(email, password)
      setCode('')
      setNotice(words.resent)
    } catch {
      setFailure(words.resendFailed)
    } finally {
      setSubmitting(false)
    }
  }

  const submit = async () => {
    setSubmitting(true)
    setFailure(undefined)
    try {
      const session = await verifyRegistration(email, password, code)
      await storeSession({ ...session, email })
      startPersonSession()
      const route = await routeAfterAuthentication(() => createSpaceOnboardingFlow().resume())
      openAlone(router, route)
    } catch (cause) {
      setFailure(
        cause instanceof ApiError && unreachable(cause) ? text.access.unreachable : words.refused,
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Screen edges={['top', 'bottom']} dots>
      <IconButton
        icon="back"
        variant="plain"
        accessibilityLabel={text.common.back}
        onPress={() => router.back()}
        style={styles.back}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        automaticallyAdjustKeyboardInsets
      >
        <Text role="display" size="4xl" uppercase accessibilityRole="header">
          {words.title}
        </Text>
        <Text role="body" size="md" color="secondary" style={styles.lede}>
          {words.sent(email)}
        </Text>

        <View style={styles.form}>
          <CodeField
            label={words.code}
            value={code}
            onChangeText={(next) => {
              setNotice(undefined)
              setCode(next)
            }}
            length={CODE_LENGTH}
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            autoFocus
            editable={!submitting}
          />

          <InlineAlert tone="info" title={words.noIdTitle} message={words.noIdBody} />

          {failure ? <InlineAlert message={failure} /> : null}
          {notice && !failure ? <InlineAlert message={notice} tone="success" /> : null}

          <Button
            label={words.submit}
            disabled={!canSubmit}
            loading={submitting}
            onPress={() => {
              void submit()
            }}
            style={styles.submit}
          />

          {/* For someone who already has an account and will never get a code (TECH-381).
              Shown to everyone, so the screen never says whether the address is taken. */}
          <View style={styles.hint}>
            <Text role="body" size="sm" color="secondary">
              {words.hasAccount}
            </Text>
            <Button
              label={text.access.signIn}
              variant="ghost"
              size="sm"
              onPress={() => router.replace({ pathname: '/sign-in', params: { email } })}
              style={styles.hintAction}
            />
          </View>
        </View>
        <KeyboardSpacer />
      </ScrollView>

      <View style={styles.link}>
        <Text role="body" size="sm" color="secondary">
          {words.notArrived}
        </Text>
        <Button
          label={words.resend}
          variant="ghost"
          size="sm"
          accessibilityLabel={words.resendLabel}
          disabled={submitting}
          onPress={() => {
            void resend()
          }}
        />
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  back: {
    marginLeft: -12,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingBottom: 8,
  },
  lede: {
    marginTop: 12,
  },
  form: {
    gap: 14,
    marginTop: 28,
  },
  submit: {
    marginTop: 6,
  },
  hint: { gap: 4, marginTop: 8 },
  hintAction: { alignSelf: 'flex-start' },
  link: {
    minHeight: 44,
    marginBottom: FOOTER_LIFT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
})
