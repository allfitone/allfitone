/**
 * The notice that the session is over, above whatever screen is open (TECH-402).
 *
 * **Above the screen, never over its header.** Laid over it, the notice covered every
 * back button. It takes the status bar's place, and the screen moves down by the notice's
 * height less the status bar, because every screen keeps adding the status bar itself:
 * the Design System's native `SafeAreaView` pads the full inset wherever it sits, and so
 * do the screens that read `useSafeAreaInsets`. Both kinds then start under the notice.
 *
 * **The tree never changes shape.** The navigator stays the same child whether or not
 * the notice shows; swapping wrappers would remount it and lose the open screens.
 *
 * Not on the screens that sign in: there is no session to have lost there.
 */

import { Button } from '@allfitone/react-native/button'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { useTheme } from '@allfitone/react-native/theme'
import { usePathname, useRouter } from 'expo-router'
import { type ReactNode, useState, useSyncExternalStore } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { openAlone } from '../client/navigation'
import { sessionEnded } from '../client/session-ended'
import { useText } from '../i18n/use-text'

const SIGNED_OUT_ROUTES: ReadonlySet<string> = new Set([
  '/sign-in',
  '/welcome',
  '/create-account',
  '/verify-email',
])

/** Whether the notice is up: a screen with its own «Tu sesión venció» stays quiet then. */
export function useSessionEnded(): boolean {
  return useSyncExternalStore(sessionEnded.subscribe, sessionEnded.get)
}

export function SessionEndedFrame({ children }: { readonly children: ReactNode }) {
  const theme = useTheme()
  const text = useText()
  const router = useRouter()
  const pathname = usePathname()
  const insets = useSafeAreaInsets()
  const ended = useSessionEnded()
  const shown = ended && !SIGNED_OUT_ROUTES.has(pathname)
  const [height, setHeight] = useState(0)

  return (
    <View style={styles.root}>
      <View style={[styles.root, { paddingTop: shown ? Math.max(height - insets.top, 0) : 0 }]}>
        {children}
      </View>
      {shown ? (
        <View
          onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
          style={[
            styles.notice,
            { paddingTop: insets.top + 8, backgroundColor: theme.color.background.canvas },
          ]}
        >
          <InlineAlert tone="warning" message={text.common.sessionEnded} style={styles.alert} />
          {/* Alone: whoever signs in next may be somebody else, and must not land on these. */}
          <Button
            label={text.access.signIn}
            size="sm"
            onPress={() => openAlone(router, '/sign-in')}
          />
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  notice: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  alert: { flex: 1 },
})
