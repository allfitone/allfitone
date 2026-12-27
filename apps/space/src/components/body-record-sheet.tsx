/**
 * «Registrar» for the body: her weight, her measures or a progress photo.
 *
 * The body screen and the Progreso tab both offer it, so the choice — and what each
 * option says about her last record — lives here once.
 *
 * **What she chose opens after the sheet has left.** iOS cannot present a screen or a
 * sheet while this one is still leaving: it stays mounted, invisible, over everything
 * and swallows every touch. `useBodyRecording` holds that wait, so no screen that offers
 * the sheet can forget it.
 */

import type { BadgeTone } from '@allfitone/react-native/badge'
import type { IconName } from '@allfitone/icons'
import { OfferRow } from '@allfitone/react-native/offer-row'
import { Sheet } from '@allfitone/react-native/sheet'
import { semanticMotion } from '@allfitone/react-native/tokens'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import {
  latestOf,
  massTenths,
  shortDay,
  tenths,
  type BodyPhoto,
  type BodyRecord,
} from '../client/body'
import { opens } from '../client/plan'
import type { ProFeature } from '../client/pro'
import type { Dictionary, Locale } from '../i18n'
import { useLocale, useText } from '../i18n/use-text'
import type { MassUnit } from '../units/units'
import { useUnits } from '../units/use-units'

const SHEET_SETTLE_MS = 60

export type BodyRecordPath = '/body/weight' | '/body/measures' | '/body/photo'

/** The sheet's state and the way into each record, behind its plan when it has one. */
export function useBodyRecording(
  features: readonly ProFeature[],
  offer: (feature: string) => void,
): {
  readonly choosing: boolean
  readonly choose: () => void
  readonly dismiss: () => void
  readonly record: (path: BodyRecordPath, feature?: string) => void
} {
  const router = useRouter()
  const [choosing, setChoosing] = useState(false)

  const record = (path: BodyRecordPath, feature?: string) => {
    const go = () => {
      if (feature && !opens(features, feature)) offer(feature)
      else router.push(path)
    }
    if (!choosing) {
      go()
      return
    }
    setChoosing(false)
    setTimeout(go, semanticMotion.exit.duration + SHEET_SETTLE_MS)
  }

  return {
    choosing,
    choose: () => setChoosing(true),
    dismiss: () => setChoosing(false),
    record,
  }
}

export function BodyRecordSheet({
  visible,
  records,
  photos,
  features,
  onDismiss,
  onRecord,
}: {
  readonly visible: boolean
  /** Undefined until read: the weight then offers a first record. */
  readonly records: readonly BodyRecord[] | undefined
  readonly photos: readonly BodyPhoto[]
  readonly features: readonly ProFeature[]
  readonly onDismiss: () => void
  readonly onRecord: (path: BodyRecordPath, feature?: string) => void
}) {
  const locale = useLocale()
  const text = useText()
  const words = text.progress.body
  const { mass } = useUnits()
  return (
    <Sheet visible={visible} onDismiss={onDismiss} title={words.record}>
      <View style={styles.choices}>
        <Choice
          icon="weight"
          title={words.weight}
          caption={weightCaption(records, mass, locale, text)}
          tone="strength"
          onPress={() => onRecord('/body/weight')}
        />
        <Choice
          icon="target"
          title={words.measures}
          caption={words.measuresCaption}
          tone="highIntensity"
          pro={!opens(features, 'body_measurements')}
          onPress={() => onRecord('/body/measures', 'body_measurements')}
        />
        <Choice
          icon="camera"
          title={words.progressPhoto}
          caption={
            photos[0] ? words.lastPhoto(shortDay(photos[0].taken_on, text)) : words.firstPhoto
          }
          tone="rhythm"
          pro={!opens(features, 'body_photos')}
          onPress={() => onRecord('/body/photo', 'body_photos')}
        />
      </View>
    </Sheet>
  )
}

function weightCaption(
  records: readonly BodyRecord[] | undefined,
  mass: MassUnit,
  locale: Locale,
  text: Dictionary,
): string {
  const latest = records ? latestOf(records, 'body_weight') : undefined
  return latest
    ? text.progress.body.lastWeight(
        `${tenths(massTenths(latest.value, mass), locale)} ${mass}`,
        shortDay(latest.measured_on, text),
      )
    : text.progress.body.firstRecord
}

function Choice({
  icon,
  title,
  caption,
  tone,
  pro = false,
  onPress,
}: {
  readonly icon: IconName
  readonly title: string
  readonly caption: string
  readonly tone: BadgeTone
  readonly pro?: boolean
  readonly onPress: () => void
}) {
  const words = useText().progress.body
  return (
    <OfferRow
      tone="muted"
      icon={icon}
      iconTone={tone}
      label={title}
      caption={caption}
      {...(pro ? { badge: 'Pro' } : {})}
      onPress={onPress}
      accessibilityLabel={pro ? words.withPro(title, caption) : words.plain(title, caption)}
    />
  )
}

const styles = StyleSheet.create({
  choices: { gap: 10 },
})
