'use client'

import { Button, buttonVariants } from '@allfitone/react/components/button'
import { Card, CardContent, CardTitle } from '@allfitone/react/components/card'
import { Text } from '@allfitone/react/components/text'
import { ANALYTICS_PRIVACY_NOTICE_URL } from '@allfitone/telemetry'
import { usePathname } from 'next/navigation'
import { useReportWebVitals } from 'next/web-vitals'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import {
  captureStudioTelemetry,
  initializeStudioTelemetry,
  setStudioAnalyticsConsent,
  studioTelemetryCommon,
  studioTelemetryServerSnapshot,
  studioTelemetrySnapshot,
  subscribeStudioTelemetry,
} from '@/lib/telemetry'
import {
  isLandingPath,
  LOCALES,
  passwordResetPath,
  signInPath,
  signUpPath,
  type Locale,
} from '@/lib/locale'
import { rememberedStudioTheme, STUDIO_DEFAULT_THEME, subscribeToStudioTheme } from '@/lib/theme'

/**
 * The panel opens on a visitor's first page, which may be the English landing,
 * so it speaks the page's language. The workspace always passes Spanish.
 *
 * Open, it is a compact bar along the bottom edge, on the landing and in the
 * workspace alike. Its two answers carry the same weight: a bright «Permitir»
 * beside a quiet «No permitir» leans on the answer it should only ask for.
 *
 * On the landing it waits for the first scroll. On a phone the hero fills the
 * first screen, so a bar on arrival covered the way in itself. Waiting asks
 * nothing later than it must: no event leaves before a «Permitir», and anyone
 * who goes in without scrolling meets the bar on the way-in screen.
 *
 * Once a visitor has decided, the workspace keeps a floating control to reopen
 * the panel. The landing keeps nothing over the page (`floating={false}`) and
 * reopens it from its footer, through `openAnalyticsPreferences`.
 */

const PREFERENCES_EVENT = 'allfit-studio:analytics-preferences'

/** Reopens the panel from a control that lives outside it, such as a footer link. */
export function openAnalyticsPreferences(): void {
  window.dispatchEvent(new Event(PREFERENCES_EVENT))
}

// Past a bounce of the phone's address bar, but well short of a screen.
const FIRST_SCROLL_PX = 24

/** Whether the visitor has scrolled yet. A page that does not wait counts as scrolled. */
function useFirstScroll(waits: boolean): boolean {
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    if (!waits || scrolled) return
    const check = () => {
      if (window.scrollY > FIRST_SCROLL_PX) setScrolled(true)
    }
    window.addEventListener('scroll', check, { passive: true })
    // A scroll before this listener existed — during hydration, or a reload
    // halfway down the page — fired no event this could hear, so look once.
    const frame = requestAnimationFrame(check)
    return () => {
      window.removeEventListener('scroll', check)
      cancelAnimationFrame(frame)
    }
  }, [waits, scrolled])

  return !waits || scrolled
}
const COPY = {
  es: {
    label: 'Preferencias de analítica',
    title: 'Analítica opcional',
    text: 'Ayúdanos a medir rendimiento y uso con un identificador seudónimo. No capturamos contenido, nombres, correos ni datos de salud.',
    notice: 'Leer el aviso completo',
    privacySignal: 'La señal de privacidad de este dispositivo mantiene la analítica desactivada.',
    allow: 'Permitir analítica',
    deny: 'No permitir',
    reopen: 'Privacidad',
  },
  en: {
    label: 'Analytics preferences',
    title: 'Optional analytics',
    text: 'Help us measure performance and usage with a pseudonymous identifier. We do not capture content, names, emails or health data.',
    notice: 'Read the full notice',
    privacySignal: "This device's privacy signal keeps analytics turned off.",
    allow: 'Allow analytics',
    deny: 'Do not allow',
    reopen: 'Privacy',
  },
} satisfies Record<Locale, Record<string, string>>

export function AnalyticsControls({
  locale,
  floating = true,
}: {
  locale: Locale
  floating?: boolean
}) {
  const copy = COPY[locale]
  const telemetry = useSyncExternalStore(
    subscribeStudioTelemetry,
    studioTelemetrySnapshot,
    studioTelemetryServerSnapshot,
  )
  const [expanded, setExpanded] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  // The way-in screens follow the remembered Studio theme; the bar takes the same one there.
  const pathname = usePathname()
  const onWayIn = LOCALES.some(
    (entry) =>
      pathname === signInPath(entry) ||
      pathname === signUpPath(entry) ||
      pathname === passwordResetPath(entry),
  )
  const wayInTheme = useSyncExternalStore(
    subscribeToStudioTheme,
    () => rememberedStudioTheme() ?? STUDIO_DEFAULT_THEME,
    () => STUDIO_DEFAULT_THEME,
  )

  const asked = useFirstScroll(isLandingPath(pathname))

  useEffect(() => initializeStudioTelemetry(), [])
  useEffect(() => {
    if (expanded) panel.current?.focus()
  }, [expanded])
  useEffect(() => {
    const reopen = () => setExpanded(true)
    window.addEventListener(PREFERENCES_EVENT, reopen)
    return () => window.removeEventListener(PREFERENCES_EVENT, reopen)
  }, [])

  useReportWebVitals((metric) => {
    if (!['CLS', 'FCP', 'INP', 'LCP', 'TTFB'].includes(metric.name)) return
    captureStudioTelemetry({
      event: 'client.performance.measured.v1',
      properties: {
        ...studioTelemetryCommon(),
        metric: metric.name as 'CLS' | 'FCP' | 'INP' | 'LCP' | 'TTFB',
        value: metric.value,
        rating: metric.rating,
      },
    })
  })

  // Until the stored decision has been read, the collapsed control is the
  // honest thing to show: it is the steady state of almost every load, and
  // opening the panel first would ask again of everyone who already answered.
  const open = telemetry.resolved && ((telemetry.decision === 'undecided' && asked) || expanded)
  if (!open && !floating) return null

  const decide = (decision: 'denied' | 'granted') => {
    setStudioAnalyticsConsent(decision)
    setExpanded(false)
  }

  return (
    <aside
      data-analytics-controls
      data-expanded={open ? 'true' : 'false'}
      data-afo-theme={onWayIn ? wayInTheme : undefined}
      aria-label={copy.label}
    >
      {open ? (
        <Card size="sm" data-analytics-panel ref={panel} tabIndex={-1}>
          <CardContent data-analytics-body>
            <CardTitle data-analytics-title>{copy.title}</CardTitle>
            <Text size="sm" data-analytics-text>
              {copy.text}
            </Text>
            <a
              data-analytics-notice-link
              data-slot="button"
              data-variant="link"
              className={buttonVariants({ variant: 'link', size: 'sm' })}
              href={ANALYTICS_PRIVACY_NOTICE_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              {copy.notice}
            </a>
            {telemetry.privacySignalDenied ? (
              <Text size="sm" data-analytics-signal>
                {copy.privacySignal}
              </Text>
            ) : (
              <div data-analytics-actions>
                <Button type="button" size="sm" variant="outline" onClick={() => decide('granted')}>
                  {copy.allow}
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => decide('denied')}>
                  {copy.deny}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        // This control is fixed to the viewport, so it lands on whatever the
        // page happens to put behind it. An outline variant is transparent and
        // its border resolves to roughly 1.24:1 against the entry background —
        // a boundary that thin delimits nothing and the control reads as loose
        // text. A floating control needs to carry its own surface.
        <Button type="button" size="sm" variant="secondary" onClick={() => setExpanded(true)}>
          {copy.reopen}
        </Button>
      )}
    </aside>
  )
}
