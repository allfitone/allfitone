import type { Metadata } from 'next'
import type { ReactNode } from 'react'

import { StudioQueryProvider } from '@/components/studio-query-provider'

import { studioFontVariables, studioIcons } from '../document'

import '@allfitone/react/tokens.css'
import '@allfitone/react/app.css'
import '@allfitone/react/styles.css'
import '../studio.composition.css'

/**
 * The document inside the window of the setup. It is a root layout of its own because it
 * is nobody's workspace: no session guard, no analytics and no theme of an account.
 */
export const metadata: Metadata = {
  title: 'Allfit Studio',
  icons: studioIcons,
  robots: { index: false, follow: false },
}

export default function SetupWindowLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es" data-afo-theme="dark" className={studioFontVariables}>
      <body>
        <StudioQueryProvider>{children}</StudioQueryProvider>
      </body>
    </html>
  )
}
