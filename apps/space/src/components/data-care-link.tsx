/** «Cómo cuidamos tus datos»: under a consent, it opens the privacy policy. */

import { Text } from '@allfitone/react-native/text'
import { Linking } from 'react-native'

import { LEGAL_URLS } from '../client/legal'
import { useText } from '../i18n/use-text'

export function DataCareLink({ align = 'left' }: { readonly align?: 'left' | 'center' }) {
  const text = useText()
  return (
    <Text
      role="body"
      size="sm"
      color="accent"
      align={align}
      accessibilityRole="link"
      onPress={() => void Linking.openURL(LEGAL_URLS.privacy)}
    >
      {text.common.dataCare}
    </Text>
  )
}
