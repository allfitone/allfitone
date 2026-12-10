/**
 * One gym plan she pays, as «Planes de gimnasio» lists it: the status, the gym, the price
 * and the way out.
 *
 * A paused plan carries the sentence the screen exists for: nothing was deleted and the
 * permissions stand. A pending one (ADR-056) waits for the gateway and can still be
 * cancelled, so it carries the same button.
 */

import { Button } from '@allfitone/react-native/button'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { StyleSheet, View } from 'react-native'

import {
  formatPrice,
  pausedExplanation,
  periodLabel,
  statusLabel,
  type Subscription,
} from '../client/subscriptions'
import type { Dictionary, Locale } from '../i18n'

export function SubscriptionCard({
  subscription,
  locale,
  words,
  onCancel,
}: {
  readonly subscription: Subscription
  readonly locale: Locale
  readonly words: Dictionary['plans']['gym']
  readonly onCancel: () => void
}) {
  const theme = useTheme()
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.color.background.surface,
          borderColor: theme.color.border.subtle,
        },
      ]}
      testID={`subscription-${subscription.subscription_id}`}
    >
      <Text role="eyebrow" size="2xs" color="muted" uppercase>
        {statusLabel(subscription.status, words)}
      </Text>
      <Text role="control" size="lg">
        {subscription.organization_name}
      </Text>
      <Text role="body" size="sm" color="secondary">
        {subscription.plan_name} ·{' '}
        {formatPrice(subscription.amount_minor, subscription.currency_code, locale)}{' '}
        {periodLabel(subscription.billing_period, words)}
      </Text>

      {/* Without it, "En pausa" is read as having lost the data she shared. */}
      {subscription.status === 'suspended' ? (
        <View style={styles.paused}>
          <Text role="body" size="sm" color="secondary">
            {pausedExplanation(subscription.organization_name, words)}
          </Text>
        </View>
      ) : null}

      <Button label={words.cancelThis} variant="quietDanger" onPress={onCancel} />
    </View>
  )
}

const styles = StyleSheet.create({
  card: { gap: 6, borderWidth: 1, borderRadius: 16, padding: 16 },
  paused: { paddingTop: 4 },
})
