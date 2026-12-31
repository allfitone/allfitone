'use client'

import { ProductLockup } from '@allfitone/react/brand'
import { buttonVariants } from '@allfitone/react/components/button'
import { Text } from '@allfitone/react/components/text'
import { CheckIcon } from '@allfitone/react/icons'
import { GoogleGlyph } from '@allfitone/react/third-party'
import Link from 'next/link'
import { useSyncExternalStore, type MouseEvent, type ReactNode } from 'react'

import type { Dictionary } from '@/content'
import { legalUrl } from '@/lib/legal'
import type { Locale } from '@/lib/locale'
import { clearStudioSessionActivity, prepareStudioAuthentication } from '@/lib/session-activity'
import { studioApi } from '@/lib/studio-api'
import { createStudioAuth } from '@/lib/studio-auth'
import {
  rememberedStudioTheme,
  STUDIO_DEFAULT_THEME,
  subscribeToStudioTheme,
  type StudioTheme,
} from '@/lib/theme'

import { LanguageSwitch } from './language-switch'
import { useSessionClose } from './session-guard'
import { UnfinishedCloseNotice } from './session-notice'

/**
 * The frame every Studio way-in screen shares (ADR-055): an ink panel that shows
 * the workspace on the left, the form on the right. On a phone the panel shrinks
 * to a header and the form rises over it as a sheet.
 *
 * The form side follows the theme this browser last saw the account choose, so a
 * person who works in light mode is not thrown into dark to sign in. The panel
 * stays ink in both themes: it is a drawing of the workspace, not a surface.
 *
 * The two windows are illustrative and hidden from assistive technology. They
 * draw the workspace as it is, in Spanish on either language, with sample data.
 */

export const studioAuth = createStudioAuth(studioApi.apiUrl)

// The shape the API accepts, so the screen never sends an address it refuses.
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const WORKSPACE_ENTRY = '/app'
const GOOGLE_URL = `${studioApi.apiUrl}/studio/v1/auth/start?${new URLSearchParams({ method: 'google' }).toString()}`

/** A problem a way-in form shows, tied to the field it concerns or to the whole form. */
export type AuthProblem = { at: 'email' | 'password' | 'code' | 'form'; message: string } | null

/**
 * The session cookie is already set, over whichever one this browser held, so the ended
 * session is forgotten even if its close was pending. A full load lets the guard read it.
 */
export function enterWorkspace(): void {
  clearStudioSessionActivity()
  window.location.assign(WORKSPACE_ENTRY)
}

function rememberedTheme(): StudioTheme {
  return rememberedStudioTheme() ?? STUDIO_DEFAULT_THEME
}

function serverTheme(): StudioTheme {
  return STUDIO_DEFAULT_THEME
}

export function StudioAuthShell({
  locale,
  copy,
  panel,
  firstStepDone = false,
  languageFixed = false,
  children,
}: {
  locale: Locale
  copy: Dictionary
  panel: { title: string; lead: string }
  firstStepDone?: boolean
  /** For a step kept in memory, which loading the other language would throw away. */
  languageFixed?: boolean
  children: ReactNode
}) {
  const text = copy.signIn
  const theme = useSyncExternalStore(subscribeToStudioTheme, rememberedTheme, serverTheme)

  return (
    <div data-studio-sign-in data-afo-theme={theme}>
      <div data-sign-in-bezel>
        <main id="content" data-sign-in-shell>
          <section data-sign-in-panel data-afo-theme="dark" aria-labelledby="sign-in-panel-title">
            <StudioWindow kind="home" />
            <StudioWindow kind="client" />
            <div data-sign-in-rise="0">
              {/* The way back to the landing, where the logo leads on every other site. */}
              <Link href={`/${locale}`} aria-label={text.home} data-sign-in-home>
                <ProductLockup product="studio" surface="dark" height={26} />
              </Link>
            </div>
            <p data-sign-in-pill data-sign-in-rise="100">
              {text.panel.pill}
            </p>
            <h2 id="sign-in-panel-title" data-sign-in-rise="180">
              {panel.title}
            </h2>
            <p data-sign-in-lead data-sign-in-rise="260">
              {panel.lead}
            </p>
            <ol data-sign-in-steps data-sign-in-rise="350">
              {text.panel.steps.map((step, index) => (
                <li key={step} data-current={index === 0 ? 'true' : undefined}>
                  <span aria-hidden="true">
                    {index === 0 && firstStepDone ? <CheckIcon size="sm" decorative /> : index + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
          </section>

          {languageFixed ? null : (
            <Text as="div" role="control" size="xs" data-sign-in-language>
              <LanguageSwitch locale={locale} label={copy.nav.language} />
            </Text>
          )}

          <section data-sign-in-form-side>
            <div data-sign-in-form-column>
              <UnfinishedCloseNotice copy={copy} />
              {children}
              <p data-sign-in-legal>
                {text.legalLead}{' '}
                <a
                  href={legalUrl(locale, 'terms')}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${text.terms} ${copy.links.newTab}`}
                >
                  {text.terms}
                </a>
                {' · '}
                <a
                  href={legalUrl(locale, 'privacy')}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${text.privacy} ${copy.links.newTab}`}
                >
                  {text.privacy}
                </a>
              </p>
            </div>
          </section>
        </main>
      </div>
    </div>
  )
}

/** Google skips every hosted screen: the API sends the person straight to Google. */
export function StudioGoogleLink({ copy }: { copy: Dictionary }) {
  const text = copy.signIn
  const { retry } = useSessionClose()

  // Google comes back through the API, so a session still open there is closed first.
  function start(event: MouseEvent<HTMLAnchorElement>) {
    if (prepareStudioAuthentication()) return
    event.preventDefault()
    retry()
  }

  return (
    <div data-sign-in-rise="320">
      <p data-sign-in-or>
        <span aria-hidden="true" />
        {text.or}
        <span aria-hidden="true" />
      </p>
      <a
        href={GOOGLE_URL}
        onClick={start}
        data-slot="button"
        data-variant="outline"
        data-sign-in-google
        className={buttonVariants({ variant: 'outline', size: 'lg' })}
      >
        <GoogleGlyph decorative />
        {text.google}
      </a>
    </div>
  )
}

const NAV = ['Inicio', 'Organización', 'Equipo', 'Clientes', 'Biblioteca', 'Cobros']
const CLIENTS = [
  { initials: 'LM', name: 'Laura Méndez', note: 'Registró Cuádriceps: 9 series', tone: 'ok' },
  { initials: 'CR', name: 'Camilo Rojas', note: 'Dos sesiones sin registrar', tone: 'warn' },
  { initials: 'VP', name: 'Valentina Pardo', note: 'Su programa termina el domingo', tone: '' },
  { initials: 'AC', name: 'Andrés Cifuentes', note: 'Aceptó tu invitación ayer', tone: 'ok' },
] as const
// Eight weeks of sample adherence; each bar takes its height from the stylesheet.
const ADHERENCE_WEEKS = [1, 2, 3, 4, 5, 6, 7, 8]
const SESSIONS = [
  ['Cuádriceps', 'Hoy', '9 series'],
  ['Espalda y bíceps', 'Sáb', '8 series'],
  ['Pecho y hombro', 'Jue', '10 series'],
  ['Cuádriceps', 'Mar 25', '9 series'],
] as const

/** A drawing of the workspace with sample data. Never live, never announced. */
function StudioWindow({ kind }: { kind: 'home' | 'client' }) {
  const active = kind === 'home' ? 0 : 3
  return (
    <div data-sign-in-window={kind} aria-hidden="true">
      <div data-window-bar>
        <i />
        <i />
        <i />
        <span>studio.allfit.one</span>
      </div>
      <div data-window-app>
        <div data-window-sidebar>
          <ProductLockup product="studio" surface="dark" height={16} />
          <div data-window-org>
            <small>Organización</small>Estudio Fuerza Chapinero
          </div>
          <div data-window-nav>
            {NAV.map((item, index) => (
              <span key={item} data-current={index === active ? 'true' : undefined}>
                {item}
              </span>
            ))}
          </div>
        </div>
        {kind === 'home' ? (
          <div data-window-main>
            <div data-window-crumb>Inicio</div>
            <div data-window-heading>Hoy, martes 2 de diciembre</div>
            <div data-window-tiles>
              <div data-window-tile="wide">
                <div data-window-tile-title>
                  Tus clientes esta semana <em>3</em>
                </div>
                <ul>
                  {CLIENTS.map((client) => (
                    <li key={client.initials}>
                      <span data-window-avatar>{client.initials}</span>
                      <span>
                        {client.name}
                        <small data-tone={client.tone || undefined}>{client.note}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div data-window-tile>
                <div data-window-tile-title>Adherencia de tus clientes</div>
                <div data-window-bars>
                  {ADHERENCE_WEEKS.map((week) => (
                    <i key={week} />
                  ))}
                </div>
                <small>Últimas ocho semanas</small>
              </div>
              <div data-window-tile>
                <div data-window-tile-title>
                  Invitaciones a clientes <em>2</em>
                </div>
                <small>Esperando respuesta desde el lunes.</small>
              </div>
            </div>
          </div>
        ) : (
          <div data-window-main>
            <div data-window-crumb>Clientes / Laura Méndez</div>
            <div data-window-heading>Laura Méndez</div>
            <div data-window-sessions>
              {SESSIONS.map(([name, day, sets]) => (
                <div key={`${name}-${day}`}>
                  {name}
                  <span>{day}</span>
                  <b>{sets}</b>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
