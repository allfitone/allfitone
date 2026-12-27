/**
 * The assistant's line on Comida: what her day still asks for, and the offer
 * to put a meal together from what she usually eats (HU-SP-135).
 *
 * **Silent when there is nothing to offer**, like every other place the assistant speaks
 * in: another day, nothing to reach, no room for a meal, no consent, the assistant
 * turned off, and a read that fails all draw nothing. Comida never waits for it.
 *
 * **Her consent and her level are asked for only when there is something to say.** A day
 * with no goal, or with it reached, costs no request.
 *
 * Touching it is asking: the screen it opens asks for the meal as it opens.
 */

import { AssistantMark } from '@allfitone/react-native/assistant-mark'
import { FoundationIcon } from '@allfitone/react-native/icons'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'

import { consentStanding } from '../client/assistant'
import type { AssistantLevel } from '../client/assistant-said'
import { assistant } from '../client/assistant-transport'
import { mealOffer, type MealOfferInput } from '../client/meal-suggestion'
import { useLocale, useText } from '../i18n/use-text'

type Day = Pick<MealOfferInput, 'onToday' | 'goal' | 'eaten' | 'type'>

interface Standing {
  readonly consented: boolean
  readonly level: AssistantLevel | undefined
}

const UNKNOWN: Standing = { consented: false, level: undefined }

export function AssistantMealLine({
  day,
  style,
}: {
  readonly day: Day
  readonly style?: StyleProp<ViewStyle>
}) {
  const router = useRouter()
  const theme = useTheme()
  const text = useText()
  const locale = useLocale()
  const texts = text.assistant.consent.texts
  const [standing, setStanding] = useState<Standing>(UNKNOWN)
  // What the day alone allows, before asking who she is to the assistant.
  const worthAsking =
    mealOffer({ ...day, consented: true, level: 'proposes' }, text, locale) !== null

  useFocusEffect(
    useCallback(() => {
      if (!worthAsking) return undefined
      let active = true
      Promise.all([assistant.consent(), assistant.level()])
        .then(([consent, level]) => {
          if (!active) return
          setStanding({ consented: consentStanding(consent, texts).kind === 'granted', level })
        })
        .catch(() => undefined)
      return () => {
        active = false
      }
    }, [worthAsking, texts]),
  )

  const offer = mealOffer({ ...day, ...standing }, text, locale)
  if (offer === null) return null

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${text.assistant.title}. ${offer.line}`}
      accessibilityHint={text.assistant.meal.open}
      onPress={() => router.push({ pathname: '/assistant/meal', params: { type: offer.type } })}
      testID="assistant-meal-line"
      style={[
        styles.line,
        {
          backgroundColor: theme.color.background.surface,
          borderColor: theme.color.accent.tonalBorder,
        },
        style,
      ]}
    >
      <AssistantMark size={24} />
      <View style={styles.text}>
        <Text role="eyebrow" size="2xs" color="accent">
          {text.assistant.title}
        </Text>
        <Text role="control" size="sm" numberOfLines={3}>
          {offer.line}
        </Text>
      </View>
      <FoundationIcon name="forward" size="sm" color={theme.color.icon.secondary} decorative />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingLeft: 16,
    paddingRight: 12,
    borderRadius: 20,
    borderWidth: 1,
  },
  text: { flex: 1, gap: 3 },
})
