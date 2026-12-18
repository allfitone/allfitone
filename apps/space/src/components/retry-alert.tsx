/**
 * A failed read that can be acted on: what went wrong and a way to ask again.
 *
 * The design system's `InlineAlert` has no action. Shown with only a dismiss, a failed
 * read left people in front of an empty screen with nothing to press, and with the
 * auto-dismiss the message vanished too, so the emptiness looked like the answer
 * (TECH-395). This pairs the alert with a button until the design system grows one.
 *
 * The alert stays until the read succeeds: it describes the state of the screen, not a
 * passing event. It steps aside while the app-wide notice says the session is over: no
 * retry can succeed then, and «Iniciar sesión» is the one thing to press (TECH-402).
 */

import { Button } from '@allfitone/react-native/button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'

import { useText } from '../i18n/use-text'
import { useSessionEnded } from './session-ended-frame'

export function RetryAlert({
  message,
  onRetry,
  retrying = false,
  style,
}: {
  readonly message: string
  readonly onRetry: () => void
  /** The read is under way again: the button shows it and does not take a second press. */
  readonly retrying?: boolean
  readonly style?: StyleProp<ViewStyle>
}) {
  const text = useText()
  if (useSessionEnded()) return null
  return (
    <View style={[styles.root, style]}>
      <InlineAlert message={message} />
      <Button
        label={text.common.retry}
        variant="secondary"
        size="sm"
        loading={retrying}
        disabled={retrying}
        onPress={onRetry}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'flex-start',
    gap: 10,
  },
})
