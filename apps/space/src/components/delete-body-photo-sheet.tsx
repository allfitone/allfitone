/**
 * Deleting one of my body photos (HU-SP-027, TECH-399).
 *
 * The route existed and no screen called it, so a photo could be taken and never taken
 * back. The question copies ending a gym (`app/gyms/[relationshipId].tsx`): a quiet red
 * button asks, the filled red one confirms, and the grey one keeps.
 *
 * **Which photo goes is chosen inside the question.** The strip's tiles already mean
 * «compare these two», and a long press is not something the Design System's tile
 * offers; asking here keeps one meaning per gesture and shows the photo that will go
 * next to the button that sends it.
 */

import { Button } from '@allfitone/react-native/button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { SelectableTile } from '@allfitone/react-native/selectable-tile'
import { Sheet } from '@allfitone/react-native/sheet'
import { Text } from '@allfitone/react-native/text'
import * as Haptics from 'expo-haptics'
import { Image } from 'expo-image'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import { shortDay, type BodyPhoto } from '../client/body'
import { deleteBodyPhoto } from '../client/body-transport'
import { useText } from '../i18n/use-text'

export function DeleteBodyPhotoSheet({
  photos,
  visible,
  onDismiss,
  onDeleted,
}: {
  readonly photos: readonly BodyPhoto[]
  readonly visible: boolean
  readonly onDismiss: () => void
  readonly onDeleted: (photoId: string) => void
}) {
  const text = useText()
  const words = text.progress.body
  const [chosen, setChosen] = useState<string | undefined>(undefined)
  const [deleting, setDeleting] = useState(false)
  const [failed, setFailed] = useState(false)

  const close = () => {
    setChosen(undefined)
    setFailed(false)
    onDismiss()
  }

  const remove = () => {
    if (chosen === undefined) return
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    setDeleting(true)
    setFailed(false)
    deleteBodyPhoto(chosen)
      .then(() => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        onDeleted(chosen)
        setChosen(undefined)
      })
      .catch(() => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
        setFailed(true)
      })
      .finally(() => setDeleting(false))
  }

  return (
    <Sheet visible={visible} onDismiss={close} title={words.deletePhoto}>
      <View style={styles.sheet}>
        <Text role="body" size="md" color="secondary">
          {words.deletePhotoBody}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.strip}
        >
          {photos.map((one) => (
            <SelectableTile
              key={one.id}
              name={shortDay(one.taken_on, text)}
              choice="single"
              selected={chosen === one.id}
              onPress={() => setChosen(one.id)}
              accessibilityLabel={words.photoOf(shortDay(one.taken_on, text))}
              style={styles.thumb}
            >
              <Image
                source={{ uri: one.photo.url }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
              />
            </SelectableTile>
          ))}
        </ScrollView>
        {failed ? <InlineAlert message={words.deletePhotoFailed} /> : null}
        <Button
          label={words.deletePhotoConfirm}
          icon="remove"
          variant="danger"
          loading={deleting}
          disabled={chosen === undefined}
          onPress={remove}
        />
        <Button
          label={text.common.cancel}
          variant="secondary"
          disabled={deleting}
          onPress={close}
        />
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  sheet: { gap: 12 },
  // The same tiles as the strip on the screen, so the photo reads as the one it was.
  strip: { gap: 10 },
  thumb: { width: 92 },
})
