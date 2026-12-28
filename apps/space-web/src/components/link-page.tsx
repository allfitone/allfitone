/**
 * The frame of the pages the waitlist emails open: the header without the landing's
 * sections, one panel, the footer. What the panel says is `waitlist-links.tsx`.
 */

import type { ReactNode } from 'react'

import { Ambient } from '@/components/ambient'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import type { Dictionary } from '@/content'
import type { Locale } from '@/lib/locale'

export function LinkPage({
  locale,
  copy,
  path,
  children,
}: {
  locale: Locale
  copy: Dictionary
  path: string
  children: ReactNode
}) {
  return (
    <div className="landing">
      <Header locale={locale} copy={copy.nav} path={path} sections={false} />
      <main id="content" className="link-page">
        <Ambient />
        <div className="shell link-page__shell">
          <div className="join-panel link-page__panel">{children}</div>
        </div>
      </main>
      <Footer locale={locale} copy={copy} />
    </div>
  )
}
