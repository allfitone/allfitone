import { Suspense, type ReactNode } from 'react'

import { AnalyticsControls } from './analytics-controls'
import { ScreenView } from './screen-view'
import { SessionGuard } from './session-guard'
import { StudioEntryContextProvider } from './studio-entry-context'
import { StudioQueryProvider } from './studio-query-provider'
import type { Locale } from '@/lib/locale'

/**
 * Everything both root layouts mount inside `<body>`.
 *
 * The landing keeps the session guard although it shows no data. A stale or
 * half-closed session must be settled before anyone signs in again, and doing
 * it here means "Entrar" already knows the answer when it is pressed.
 *
 * The guard draws no screen of its own over a public page. What it has to say is
 * a notice on the way-in screens, in the page's language.
 *
 * The workspace keeps the floating privacy control. The landing floats nothing:
 * its consent bar shows until the visitor answers, then leaves the page.
 */
export function StudioShell({
  locale,
  privacyEntry = 'floating',
  children,
}: {
  locale: Locale
  privacyEntry?: 'floating' | 'none'
  children: ReactNode
}) {
  return (
    <>
      <StudioQueryProvider>
        <StudioEntryContextProvider>
          <SessionGuard>{children}</SessionGuard>
        </StudioEntryContextProvider>
      </StudioQueryProvider>
      <AnalyticsControls locale={locale} floating={privacyEntry === 'floating'} />
      {/* Only the screen report depends on the address, so only it waits for the client. */}
      <Suspense fallback={null}>
        <ScreenView />
      </Suspense>
    </>
  )
}
