/**
 * The five places you go, as a navigator rather than a pile.
 *
 * They used to be plain `Stack` screens reached with `router.push` and
 * `router.replace`, which meant every visit unmounted the last one and asked the API
 * for its data again. That is what made arriving at Hoy jump: the screen mounted
 * empty, the transition finished, and the content landed afterwards with nothing to
 * cover it. Perfil never jumped because Perfil fetches nothing.
 *
 * A tab navigator keeps them mounted, so coming back is instant and already
 * populated — the jump does not happen rather than being hidden. It also ends two
 * quieter defects: a stack that grew without bound as somebody crossed between
 * Entrenar and Perfil, and three `navigate` functions that each implemented two of
 * the three transitions and disagreed about `push` versus `replace`.
 *
 * **The group is parenthesised, so the URLs do not move.** `(tabs)/today.tsx` still
 * serves `/today`, every `router.replace('/today')` in the app keeps working, and
 * `allfitspace://today` keeps opening.
 *
 * **The triggers are children of the bar, not inside it.** Expo Router finds them by
 * walking the tree through fragments and one `asChild` level and no further, so a
 * `TabTrigger` created inside `TabBar` would never be seen. The bar is a shell now;
 * this file says where each destination leads.
 *
 * Every destination leads somewhere now: Comida got its screen with nutrition
 * (ADR-040). Progreso left the bar on 1 Oct 2026 and came back on 26 Dec 2026, when
 * the bar grew to five: Entrenamiento, Comida, Inicio in the centre, Progreso, Perfil.
 *
 * **Inicio is the centre and the start.** The app opens on it, Android's back button
 * returns to it before leaving, and the bar draws it with the brand's «1».
 */

import { useTheme } from '@allfitone/react-native/theme'
import { useFocusEffect, usePathname, useRouter } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui'

import { resumeImport } from '../../src/client/history-import-transport'
import { takeSharedFile } from '../../src/client/shared-file'
import { Tab, TabBar } from '../../src/components/tab-bar'
import { TabScene } from '../../src/components/tab-entrance'
import { TrainingDayProvider } from '../../src/components/training-day'
import { useText } from '../../src/i18n/use-text'

// The destinations in the bar's order, for the drop that is dragged between them.
const PATHS = ['/train', '/food', '/today', '/progress', '/profile'] as const
const WARM_AFTER_MS = 1200

// Android's back button goes to this tab and then leaves. Unnamed, it was the first by
// alphabet, so back on Inicio opened Comida (TECH-427). Named, the bar's order is free.
export const unstable_settings = { initialRouteName: 'today' }

export default function TabsLayout() {
  // `TabTrigger` hands its child the press handling but never says whether it is the
  // focused one, and `usePathname` drops the group segment — so this compares against
  // the same paths the rest of the app navigates to.
  const path = usePathname()
  const router = useRouter()
  const active = PATHS.findIndex((one) => one === path)
  const theme = useTheme()
  const tabs = useText().training.tabs
  // The tabs not yet visited are built a moment after launch, while nothing moves, so a
  // first visit does not build a whole screen under the drop on its way there.
  const [warm, setWarm] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setWarm(true), WARM_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])
  // A history import the app was closed in the middle of goes on by itself (ADR-044 §5).
  useEffect(() => {
    void resumeImport()
  }, [])
  // A file shared from another app waited while the app decided where to go: now it is in.
  useFocusEffect(
    useCallback(() => {
      if (takeSharedFile()) router.push('/history-import')
    }, [router]),
  )

  return (
    // Above the tabs: Inicio and Entrenamiento speak of the same day (see the provider).
    <TrainingDayProvider>
      {/* The canvas behind the screens, so one arriving fades over it and not over white. */}
      <Tabs style={{ flex: 1, backgroundColor: theme.color.background.canvas }}>
        {/* Every screen stays mounted and dissolves in; see `TabScene`. */}
        <TabSlot
          detachInactiveScreens={false}
          renderFn={(descriptor, { isFocused, loaded }) =>
            loaded || isFocused || warm ? (
              <TabScene key={descriptor.route.key} focused={isFocused}>
                {descriptor.render()}
              </TabScene>
            ) : null
          }
        />

        <TabList asChild>
          <TabBar
            active={active}
            count={PATHS.length}
            onSelect={(index) => {
              const next = PATHS[index]
              if (next) router.navigate(next)
            }}
          >
            <TabTrigger name="train" href="/train" asChild>
              <Tab icon="training" label={tabs.train} active={path === '/train'} />
            </TabTrigger>
            {/* Cubiertos y no una cámara: Comida es dónde vive lo que registraste, y un
                obturador prometía una foto que no es lo que abre. */}
            <TabTrigger name="food" href="/food" asChild>
              <Tab icon="nutrition" label={tabs.food} active={path === '/food'} />
            </TabTrigger>
            <TabTrigger name="today" href="/today" asChild>
              <Tab icon="mark" label={tabs.today} active={path === '/today'} />
            </TabTrigger>
            <TabTrigger name="progress" href="/progress" asChild>
              <Tab icon="progress" label={tabs.progress} active={path === '/progress'} />
            </TabTrigger>
            <TabTrigger name="profile" href="/profile" asChild>
              <Tab icon="person" label={tabs.profile} active={path === '/profile'} />
            </TabTrigger>
          </TabBar>
        </TabList>
      </Tabs>
    </TrainingDayProvider>
  )
}
