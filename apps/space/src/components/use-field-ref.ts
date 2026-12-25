import { useRef } from 'react'
import type { TextInput } from 'react-native'

/**
 * A handle on a Design System `TextField`, to move the keyboard to it. The field hands `ref`
 * to its input but does not type it, so it is attached by spreading `attach`.
 */
export function useFieldRef() {
  const field = useRef<TextInput>(null)
  return { focus: () => field.current?.focus(), attach: { ref: field } }
}
