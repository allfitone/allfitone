/**
 * What stays legible over a photograph, in either theme (TECH-373).
 *
 * The photographs are dark and the light theme is not: a status bar or a caption that
 * follows the theme turns dark over them and disappears.
 */

import type { TextColorName } from '@allfitone/react-native/text'
import { useTheme, type Theme } from '@allfitone/react-native/theme'
import { useFocusEffect } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useCallback } from 'react'

/**
 * The caption under a title on a photograph faded into the canvas. The fade reaches the
 * light canvas only at the card's edge, so a grey caption sat on the photo's mid-tones;
 * dark keeps its quieter grey.
 */
export function captionOverPhoto(theme: Pick<Theme, 'name'>): TextColorName {
  return theme.name === 'light' ? 'primary' : 'secondary'
}

/** A light status bar while this screen is focused; the theme's own once it is not. */
export function useStatusBarOverPhoto(): void {
  const { name } = useTheme()
  useFocusEffect(
    useCallback(() => {
      StatusBar.setStyle('light', true)
      return () => StatusBar.setStyle(name === 'light' ? 'dark' : 'light', true)
    }, [name]),
  )
}
