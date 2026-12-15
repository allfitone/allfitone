'use client'

import { ProductLockup } from '@allfitone/react/brand'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import { Button, buttonVariants } from '@allfitone/react/components/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@allfitone/react/components/collapsible'
import {
  SiteContainer,
  SiteFooter,
  SiteFooterBar,
  SiteFooterLink,
  SiteFooterLinks,
  SiteFooterMeta,
  SiteFooterPartner,
  SiteFooterPartnerLegal,
  SiteFooterPartnerText,
  SiteHeader,
  SiteHeaderActions,
  SiteHeaderHome,
  SiteHeaderLink,
  SiteHeaderNav,
  SiteLanguageLink,
  SiteLanguageSwitch,
} from '@allfitone/react/components/site-shell'
import { ExternalIcon, ForwardIcon, FoundationIcon } from '@allfitone/react/icons'
import Image, { getImageProps } from 'next/image'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useRef, useState, type MouseEvent } from 'react'

import type { Dictionary } from '@/content'
import { openAnalyticsPreferences } from './analytics-controls'
import { useLandingMotion } from './landing-motion'
import { readPendingInvitationToken } from '@/lib/invitation-token'
import { legalUrl, type LegalDocument } from '@/lib/legal'
import {
  DEFAULT_LOCALE,
  isLocale,
  LOCALES,
  signInPath,
  signUpPath,
  type Locale,
} from '@/lib/locale'
import { prepareStudioAuthentication, readStudioSessionActivity } from '@/lib/session-activity'
import { CONTACT_EMAIL } from '@/lib/site'

/**
 * What a signed-out visitor to studio.allfit.one sees first: what Studio is,
 * for whom, then the way in. It belongs to the same family as the Allfit Space
 * landing and allfit.one — the shared site header and footer, condensed display
 * titles, the night canvas — and speaks to coaches and to gyms alike.
 *
 * It shows Studio and nothing else: real captures of the workspace, never
 * drawings, and never the client's app, which made visitors wonder which of the
 * two the page was selling. Each capture comes at a desk's width and at a
 * phone's, and the page shows the one that can be read. What the page claims
 * is what the product does; a feature it does not have is not promised here.
 *
 * Nothing about prices or billing appears, by the team's decision (2026-12-15).
 *
 * The main action starts an account and «Entra» signs one in; both reach the
 * same workspace.
 *
 * The page is public and asks the API nothing, so it paints from the server.
 * Who is here is only asked once somebody asks to enter — see `enterStudio`.
 *
 * It speaks Spanish and English, at `/es` and `/en`. Its words come from
 * `@/content`; what stays the same in both languages is declared below.
 *
 * The footer matches the Space landing's: Allfit One and Allfit Space as two
 * buttons, the company's filled and the sibling product's outlined, then the
 * three legal documents on www.allfit.one. Every one of those leaves the
 * landing, so each opens in a new tab and says so in its accessible name. One
 * more entry stays here: it reopens the analytics question, which the landing
 * keeps nothing floating for, so an answer can be changed as easily as given.
 */

const WORKSPACE_ENTRY = '/app'

const NVIDIA_TRADEMARK =
  '© 2026 NVIDIA, the NVIDIA logo, and NVIDIA Inception are trademarks and/or registered trademarks of NVIDIA Corporation in the U.S. and other countries.'

type Tone = 'solid' | 'ghost' | 'accent'

/** A display title whose lines rise one after another, as on the Space landing:
 *  the hero's on load, every other one the first time it scrolls into view. Only
 *  the hero's lines change tone; every section title is one colour. */
function Title({
  as: Tag = 'h2',
  id,
  lines,
  tones = [],
}: {
  as?: 'h1' | 'h2'
  id: string
  lines: readonly string[]
  tones?: readonly Tone[]
}) {
  return (
    <Tag
      id={id}
      data-studio-display={Tag === 'h1' ? 'hero' : 'section'}
      data-reveal={Tag === 'h1' ? undefined : 'mask'}
    >
      {lines.map((line, index) => (
        <span
          key={line}
          data-studio-display-line
          data-line={index}
          data-tone={tones[index] ?? 'solid'}
        >
          <span>{line}</span>
        </span>
      ))}
    </Tag>
  )
}

/**
 * Real captures of the workspace, never drawings, taken by
 * `e2e/landing-captures.capture.ts` at a desk's width and at a phone's. A
 * capture that changes takes a new name: Next caches optimized images for hours.
 */
interface Capture {
  readonly src: string
  readonly width: number
  readonly height: number
}

interface CapturePair {
  readonly wide: Capture
  readonly narrow: Capture
}

function capturePair(
  name: string,
  wide: readonly [number, number],
  narrow: readonly [number, number],
): CapturePair {
  return {
    wide: { src: `/images/landing/${name}-v1.jpg`, width: wide[0], height: wide[1] },
    narrow: { src: `/images/landing/${name}-mobile-v1.jpg`, width: narrow[0], height: narrow[1] },
  }
}

const CAPTURES = {
  inicio: capturePair('studio-inicio', [2880, 1800], [780, 1688]),
  invitar: capturePair('studio-invitar', [1784, 1184], [780, 1240]),
  programas: capturePair('studio-programas', [1784, 1184], [780, 1240]),
  progreso: capturePair('studio-progreso', [1784, 1184], [780, 1240]),
  dashboard: capturePair('studio-dashboard', [2304, 1962], [780, 1800]),
} as const

// Beside the privacy words the column is a phone's width at most, so this one
// capture, taken at a phone's width, is the one drawn there on every screen.
const AUTHORIZED_CAPTURE: Capture = {
  src: '/images/landing/studio-autorizo-mobile-v1.jpg',
  width: 780,
  height: 1280,
}

// The captures are screens of text: at Next's default 75 their letters smear.
const CAPTURE_QUALITY = 90

// Below this a desk-wide capture is too small to read, and the phone one takes its place.
const WIDE_CAPTURE_MEDIA = '(min-width: 48rem)'

/**
 * A screen as a desk shows it, or as a phone does on narrow screens. Each width
 * may make a different image the largest paint, so the hero's loads early
 * rather than being preloaded, as the Next image guide advises.
 */
function CapturePicture({
  pair,
  alt,
  sizes,
  loading = 'lazy',
}: {
  pair: CapturePair
  alt: string
  /** How wide the desk-wide capture is drawn; the phone one fills the column. */
  sizes: string
  loading?: 'eager' | 'lazy'
}) {
  const {
    props: { srcSet: wide },
  } = getImageProps({ alt, ...pair.wide, sizes, quality: CAPTURE_QUALITY })
  const {
    props: { srcSet: narrow, ...image },
  } = getImageProps({ alt, ...pair.narrow, sizes: '100vw', quality: CAPTURE_QUALITY })
  return (
    <picture>
      <source media={WIDE_CAPTURE_MEDIA} srcSet={wide} sizes={sizes} />
      <img
        {...image}
        srcSet={narrow}
        alt={alt}
        loading={loading}
        fetchPriority={loading === 'eager' ? 'high' : 'auto'}
      />
    </picture>
  )
}

const STEPS = [
  { key: 'invite', capture: CAPTURES.invitar },
  { key: 'assign', capture: CAPTURES.programas },
  { key: 'follow', capture: CAPTURES.progreso },
] as const satisfies readonly { key: keyof Dictionary['how']['steps']; capture: CapturePair }[]

const AUDIENCES = ['solo', 'team'] as const

const FAQ: readonly { key: keyof Dictionary['faq']['items']; withEmail?: true }[] = [
  { key: 'clients' },
  { key: 'visibility' },
  { key: 'team' },
  { key: 'solo' },
  { key: 'language' },
  { key: 'contact', withEmail: true },
]

const PILLARS: readonly (keyof Dictionary['privacy']['pillars'])[] = [
  'consent',
  'purpose',
  'history',
]

const LEGAL: readonly LegalDocument[] = ['terms', 'privacy', 'analytics']

/**
 * Where a way in goes is decided on click, because only this browser knows
 * whether it holds a Studio session. Known absent: the screen the link names,
 * in the page's language. Anything else goes to the workspace entry, whose
 * guard verifies before it trusts — a session ended here may still be open at
 * the API. The anchor keeps that safe target until hydration, and the default
 * action reads the href after this handler, so new tabs and modifier keys
 * still behave as links do.
 */
function wayIn(screen: (locale: Locale) => string) {
  return (event: MouseEvent<HTMLAnchorElement>): void => {
    const stored = readStudioSessionActivity()
    const signedOut =
      stored === undefined || (stored.status === 'ended' && stored.confirmedAt !== undefined)
    if (signedOut) prepareStudioAuthentication()
    const lang = document.documentElement.lang
    const locale = isLocale(lang) ? lang : DEFAULT_LOCALE
    event.currentTarget.href = signedOut ? screen(locale) : WORKSPACE_ENTRY
  }
}

const enterStudio = wayIn(signInPath)
const startStudio = wayIn(signUpPath)

function LanguageSwitch({
  locale,
  label,
  placement,
}: {
  locale: Locale
  label: string
  placement: 'header' | 'footer'
}) {
  return (
    <SiteLanguageSwitch aria-label={label} data-studio-language={placement}>
      {LOCALES.map((option) => (
        <SiteLanguageLink
          key={option}
          render={<Link href={`/${option}`} />}
          hrefLang={option}
          lang={option}
          current={option === locale}
        >
          {option.toUpperCase()}
        </SiteLanguageLink>
      ))}
    </SiteLanguageSwitch>
  )
}

const RETURN_REASONS = [
  { param: 'logout', value: 'partial' },
  { param: 'access', value: 'expired' },
  { param: 'gateway', value: 'expired' },
] as const

/**
 * The API returns here with a reason in the address: `?logout=partial` when only
 * this browser's half of the close could be confirmed, `?access=expired` when a
 * sign-in outlived its ten-minute state. Read once, then dropped from the address
 * bar so a reload does not repeat it; Next's own history state keeps the router out.
 */
function ReturnNotice({ copy }: { copy: Dictionary }) {
  const searchParams = useSearchParams()
  const [reason] = useState(() =>
    RETURN_REASONS.find(({ param, value }) => searchParams.get(param) === value),
  )

  useEffect(() => {
    if (!reason) return
    const url = new URL(window.location.href)
    url.searchParams.delete(reason.param)
    window.history.replaceState(window.history.state, '', url)
  }, [reason])

  if (reason?.param === 'logout') {
    return (
      <Alert variant="warning" live="polite">
        <AlertTitle>{copy.partialLogout.title}</AlertTitle>
        <AlertDescription>{copy.partialLogout.description}</AlertDescription>
      </Alert>
    )
  }
  if (reason?.param === 'access') {
    return (
      <Alert variant="warning" live="polite">
        <AlertTitle>{copy.expiredAccess.title}</AlertTitle>
        <AlertDescription>{copy.expiredAccess.description}</AlertDescription>
        <AlertAction>
          <a
            data-slot="button"
            data-variant="outline"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
            href={WORKSPACE_ENTRY}
            onClick={enterStudio}
          >
            {copy.expiredAccess.action}
          </a>
        </AlertAction>
      </Alert>
    )
  }
  // A Mercado Pago connection that outlived its state cookie lands here, not on Cobros.
  if (reason?.param === 'gateway') {
    return (
      <Alert variant="warning" live="polite" data-gateway-notice="expired">
        <AlertTitle>{copy.expiredGateway.title}</AlertTitle>
        <AlertDescription>{copy.expiredGateway.description}</AlertDescription>
      </Alert>
    )
  }
  return null
}

export function StudioLanding({ locale, copy }: { locale: Locale; copy: Dictionary }) {
  const router = useRouter()
  const site = useRef<HTMLDivElement>(null)
  useLandingMotion(site)
  const parentSiteUrl = `https://www.allfit.one/${locale}`
  const spaceSiteUrl = `https://space.allfit.one/${locale}`
  const family = [
    { name: 'Allfit One', href: parentSiteUrl, variant: 'default' },
    { name: 'Allfit Space', href: spaceSiteUrl, variant: 'outline' },
  ] as const

  // A tab that opened an invitation belongs on it, including after a close the
  // recovery lock forced on the way: that close always returns here.
  useEffect(() => {
    if (readPendingInvitationToken()) router.replace('/invitations')
  }, [router])

  return (
    <div data-studio-site data-afo-theme="dark" ref={site}>
      <a data-studio-skip href="#content">
        {copy.nav.skip}
      </a>
      <SiteHeader data-studio-header>
        {/* Not a link: this page is home. */}
        <SiteHeaderHome render={<div />}>
          <ProductLockup product="studio" surface="dark" title="Allfit Studio" />
        </SiteHeaderHome>
        <SiteHeaderNav aria-label={copy.nav.label}>
          <SiteHeaderLink href="#how-it-works">{copy.nav.how}</SiteHeaderLink>
          <SiteHeaderLink href="#for-whom">{copy.nav.audiences}</SiteHeaderLink>
          <SiteHeaderLink href="#privacy">{copy.nav.privacy}</SiteHeaderLink>
          <SiteHeaderLink href="#faq">{copy.nav.faq}</SiteHeaderLink>
        </SiteHeaderNav>
        <SiteHeaderActions>
          {/* Below 390px it moves to the footer, so that «Entrar» keeps its place here. */}
          <LanguageSwitch locale={locale} label={copy.nav.language} placement="header" />
          {/* It stays at every width: the header follows the scroll, and whoever
              comes back every day is looking for this, not for the hero. */}
          <a
            data-studio-header-action
            data-slot="button"
            data-variant="outline"
            className={buttonVariants({ variant: 'outline' })}
            href={WORKSPACE_ENTRY}
            onClick={enterStudio}
          >
            {copy.nav.enter}
          </a>
        </SiteHeaderActions>
      </SiteHeader>

      <main id="content" data-studio-landing>
        <section data-studio-hero aria-labelledby="studio-landing-title">
          <SiteContainer data-studio-hero-grid>
            <div data-studio-hero-copy>
              {/* Only this notice depends on the address, so only it waits for the client. */}
              <Suspense fallback={null}>
                <ReturnNotice copy={copy} />
              </Suspense>
              <Title
                as="h1"
                id="studio-landing-title"
                lines={copy.hero.title}
                tones={['solid', 'ghost', 'accent']}
              />
            </div>
            <div data-studio-hero-aside>
              <p data-studio-lead>{copy.hero.lead}</p>
              <div data-studio-actions>
                <a
                  data-slot="button"
                  data-variant="default"
                  data-studio-action
                  className={buttonVariants({ size: 'lg' })}
                  href={WORKSPACE_ENTRY}
                  onClick={startStudio}
                >
                  {copy.hero.cta}
                  <ForwardIcon data-icon="inline-end" decorative />
                </a>
                <p data-studio-note>
                  {copy.hero.account}{' '}
                  <a data-studio-inline-link href={WORKSPACE_ENTRY} onClick={enterStudio}>
                    {copy.hero.signIn}
                  </a>
                </p>
              </div>
            </div>
          </SiteContainer>

          {/* Studio alone: a coach's own screen, with nothing of the client's app
              to make her wonder which of the two the page is selling. */}
          <SiteContainer data-studio-hero-stage>
            <figure data-studio-window>
              <div data-studio-window-bar aria-hidden="true">
                <span />
                <span />
                <span />
                <span data-studio-window-address>studio.allfit.one</span>
              </div>
              <CapturePicture
                pair={CAPTURES.inicio}
                alt={copy.hero.workspaceAlt}
                sizes="(max-width: 81rem) 100vw, 81rem"
                loading="eager"
              />
            </figure>
          </SiteContainer>
        </section>

        <section id="how-it-works" data-studio-section aria-labelledby="studio-landing-how">
          <SiteContainer>
            <div data-studio-section-head>
              <Title id="studio-landing-how" lines={copy.how.title} />
            </div>
            <ol data-studio-steps>
              {STEPS.map((step, index) => (
                <li key={step.key} data-studio-step>
                  <div data-studio-step-copy>
                    <span data-studio-step-number aria-hidden="true">
                      {index + 1}
                    </span>
                    <h3>{copy.how.steps[step.key].title}</h3>
                    <p>{copy.how.steps[step.key].text}</p>
                  </div>
                  <figure data-studio-shot data-reveal="card">
                    <CapturePicture
                      pair={step.capture}
                      alt={copy.how.steps[step.key].alt}
                      sizes="(max-width: 81rem) 60vw, 55rem"
                    />
                  </figure>
                </li>
              ))}
            </ol>
          </SiteContainer>
        </section>

        <section
          id="for-whom"
          data-studio-section
          data-studio-band
          aria-labelledby="studio-landing-audiences"
        >
          <SiteContainer>
            <div data-studio-section-head data-split="true">
              <Title id="studio-landing-audiences" lines={copy.audiences.title} />
              <p data-studio-lead>{copy.audiences.lead}</p>
            </div>
            <div data-studio-audiences>
              {AUDIENCES.map((audience) => (
                <div key={audience} data-studio-audience>
                  <h3>{copy.audiences[audience].title}</h3>
                  <ul>
                    {copy.audiences[audience].items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <figure data-studio-shot data-reveal="card">
              <CapturePicture
                pair={CAPTURES.dashboard}
                alt={copy.audiences.dashboardAlt}
                sizes="(max-width: 81rem) 100vw, 81rem"
              />
            </figure>
          </SiteContainer>
        </section>

        <section id="privacy" data-studio-section aria-labelledby="studio-landing-privacy">
          <SiteContainer>
            <div data-studio-privacy>
              <div data-studio-privacy-copy>
                <Title id="studio-landing-privacy" lines={copy.privacy.title} />
                <p data-studio-lead>{copy.privacy.lead}</p>
              </div>
              <figure data-studio-shot data-studio-shot-phone data-reveal="card">
                <Image
                  {...AUTHORIZED_CAPTURE}
                  alt={copy.privacy.alt}
                  sizes="(max-width: 26rem) 100vw, 24rem"
                  quality={CAPTURE_QUALITY}
                />
              </figure>
            </div>
            <ul data-studio-pillars>
              {PILLARS.map((pillar) => (
                <li key={pillar} data-studio-pillar>
                  <h3>{copy.privacy.pillars[pillar].title}</h3>
                  <p>{copy.privacy.pillars[pillar].text}</p>
                </li>
              ))}
            </ul>
          </SiteContainer>
        </section>

        <section id="faq" data-studio-section data-studio-band aria-labelledby="studio-landing-faq">
          <SiteContainer data-studio-faq-grid>
            <Title id="studio-landing-faq" lines={copy.faq.title} />
            <ul data-studio-faq>
              {FAQ.map(({ key, withEmail }) => (
                <li key={key}>
                  <Collapsible>
                    <h3>
                      <CollapsibleTrigger data-studio-faq-question>
                        {copy.faq.items[key].question}
                        <FoundationIcon name="expand" decorative />
                      </CollapsibleTrigger>
                    </h3>
                    <CollapsibleContent>
                      <p data-studio-faq-answer>
                        {copy.faq.items[key].answer}
                        {withEmail ? (
                          <>
                            {' '}
                            <a data-studio-inline-link href={`mailto:${CONTACT_EMAIL}`}>
                              {CONTACT_EMAIL}
                            </a>
                            .
                          </>
                        ) : null}
                      </p>
                    </CollapsibleContent>
                  </Collapsible>
                </li>
              ))}
            </ul>
          </SiteContainer>
        </section>

        <section data-studio-closing aria-labelledby="studio-landing-closing">
          <SiteContainer data-studio-closing-inner>
            <Title id="studio-landing-closing" lines={copy.closing.title} />
            <div data-studio-closing-actions>
              <a
                data-slot="button"
                data-variant="default"
                data-studio-action
                className={buttonVariants({ size: 'lg' })}
                href={WORKSPACE_ENTRY}
                onClick={startStudio}
              >
                {copy.closing.cta}
                <ForwardIcon data-icon="inline-end" decorative />
              </a>
              <p data-studio-note>
                {copy.closing.note}{' '}
                <a data-studio-inline-link href={`mailto:${CONTACT_EMAIL}`}>
                  {CONTACT_EMAIL}
                </a>
              </p>
            </div>
          </SiteContainer>
        </section>
      </main>

      <SiteFooter>
        <SiteFooterPartner>
          <Image
            src="/partners/nvidia-inception-program-badge.svg"
            alt="NVIDIA Inception Program"
            width={200}
            height={86}
          />
          <div>
            <SiteFooterPartnerText>{copy.footer.nvidia}</SiteFooterPartnerText>
            <SiteFooterPartnerLegal lang="en">{NVIDIA_TRADEMARK}</SiteFooterPartnerLegal>
          </div>
        </SiteFooterPartner>
        <SiteFooterBar>
          <div data-studio-footer-family>
            {family.map(({ name, href, variant }) => (
              <a
                key={href}
                data-slot="button"
                data-variant={variant}
                data-studio-action
                className={buttonVariants({ variant })}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${name} ${copy.links.newTab}`}
              >
                {name}
                <ExternalIcon data-icon="inline-end" decorative />
              </a>
            ))}
          </div>
          <SiteFooterLinks>
            <SiteFooterLink href={`mailto:${CONTACT_EMAIL}`}>{copy.footer.contact}</SiteFooterLink>
            {LEGAL.map((document) => (
              <SiteFooterLink
                key={document}
                href={legalUrl(locale, document)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${copy.footer[document]} ${copy.links.newTab}`}
              >
                {copy.footer[document]}
              </SiteFooterLink>
            ))}
            <SiteFooterLink
              render={
                <Button type="button" variant="link" size="sm" onClick={openAnalyticsPreferences} />
              }
              data-studio-analytics-preferences
            >
              {copy.footer.analyticsPreferences}
            </SiteFooterLink>
          </SiteFooterLinks>
          <LanguageSwitch locale={locale} label={copy.nav.language} placement="footer" />
        </SiteFooterBar>
        <SiteFooterMeta>{copy.footer.rights}</SiteFooterMeta>
      </SiteFooter>
    </div>
  )
}
