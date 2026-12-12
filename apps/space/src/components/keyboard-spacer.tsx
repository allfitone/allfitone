/**
 * Room for the keyboard on Android, where nothing else makes it (TECH-371).
 *
 * The forms keep their layout still while the keyboard is up: iOS insets the scroll
 * view (`automaticallyAdjustKeyboardInsets`) or pads the edit screen, and Android only
 * pans the window to the focused field (`softwareKeyboardLayoutMode: "pan"`). Panning
 * shows that field and nothing under it, so «Verificar», «Guardar» and the fields below
 * stayed behind the keyboard. A spacer as tall as the keyboard, placed where the form
 * ends, lets the scroll reach them. On iOS it draws nothing.
 */

import { useEffect, useState } from 'react'
import { Keyboard, Platform, View } from 'react-native'

export function KeyboardSpacer() {
  const height = useAndroidKeyboardHeight()
  return height > 0 ? <View style={{ height }} /> : null
}

function useAndroidKeyboardHeight(): number {
  const [height, setHeight] = useState(0)
  useEffect(() => {
    if (Platform.OS !== 'android') return
    const shown = Keyboard.addListener('keyboardDidShow', (event) =>
      setHeight(event.endCoordinates.height),
    )
    const hidden = Keyboard.addListener('keyboardDidHide', () => setHeight(0))
    return () => {
      shown.remove()
      hidden.remove()
    }
  }, [])
  return height
}
