'use client'

import { ProductLockup } from '@allfitone/react/brand'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import { Button, buttonVariants } from '@allfitone/react/components/button'
import { IconButton } from '@allfitone/react/components/icon-button'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@allfitone/react/components/sheet'
import {
  SiteFooter,
  SiteFooterBar,
  SiteFooterLink,
  SiteFooterLinks,
  SiteFooterMeta,
  SiteFooterPartner,
  SiteFooterPartnerLegal,
  SiteFooterPartnerText,
} from '@allfitone/react/components/site-shell'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@allfitone/react/components/tabs'
import { ToggleGroup, ToggleGroupItem } from '@allfitone/react/components/toggle-group'
import { ExternalIcon, ForwardIcon, FoundationIcon } from '@allfitone/react/icons'
import Image from 'next/image'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState, type MouseEvent } from 'react'

import type { Dictionary } from '@/content'
import { openAnalyticsPreferences } from './analytics-controls'
import { readPendingInvitationToken } from '@/lib/invitation-token'
import { legalUrl, type LegalDocument } from '@/lib/legal'
import { DEFAULT_LOCALE, isLocale, signInPath, signUpPath, type Locale } from '@/lib/locale'
import { prepareStudioAuthentication, readStudioSessionActivity } from '@/lib/session-activity'

/**
 * What a signed-out visitor to studio.allfit.one sees first: what Studio is,
 * then the way in. The page is the owner's December 2026 design: a light hero
 * over a ground that drifts, the three steps from the plan to what happened,
 * one night section on what a client shares, what Studio manages, and a closing
 * that starts an account or asks for the price.
 *
 * Every screen of Studio shown here is a real capture of the app, never a
 * drawing of one. The sample organization is «Allfit Gym» and its people are
 * invented. The captures are in Spanish in both languages, as the app is.
 *
 * The bar at the top is the one www.allfit.one has: it floats on the page's
 * column, stays with the reader and, below 1024px, moves its sections into a
 * sheet.
 *
 * The main action starts an account and «Entra» signs one in; both reach the
 * same workspace. The page is public and asks the API nothing, so it paints
 * from the server. Who is here is only asked once somebody asks to enter — see
 * `enterStudio`.
 *
 * It speaks Spanish and English, at `/es` and `/en`. Its words come from
 * `@/content`; what stays the same in both languages is declared below.
 */

const WORKSPACE_ENTRY = '/app'
const SALES_EMAIL = 'hello@allfit.one'

const NVIDIA_TRADEMARK =
  '© 2026 NVIDIA, the NVIDIA logo, and NVIDIA Inception are trademarks and/or registered trademarks of NVIDIA Corporation in the U.S. and other countries.'

const LEGAL: readonly LegalDocument[] = ['terms', 'privacy', 'analytics']

/** A capture of the app: its file under `/images/landing` and its size in pixels. */
interface Capture {
  file: string
  width: number
  height: number
}

const CAPTURES = {
  weeks: { file: 'progress-weeks', width: 736, height: 1410 },
  sets: { file: 'session-sets', width: 1056, height: 1792 },
  lifts: { file: 'progress-lifts', width: 736, height: 1230 },
  invite: { file: 'clients', width: 1040, height: 1448 },
  versions: { file: 'program-agenda', width: 976, height: 2124 },
  week: { file: 'prescription', width: 1056, height: 1500 },
  card: { file: 'client-card', width: 1216, height: 1862 },
  home: { file: 'home', width: 2560, height: 1440 },
  invitation: { file: 'invitation', width: 796, height: 1876 },
  cardNarrow: { file: 'client-card-narrow', width: 736, height: 1988 },
  homeNarrow: { file: 'home-narrow', width: 780, height: 1400 },
} satisfies Record<string, Capture>

const HERO_SHOTS = ['weeks', 'sets', 'lifts'] as const
const STEPS = ['invite', 'versions', 'week'] as const
const STEP_SECONDS = 6

const PILLARS: readonly (keyof Dictionary['privacy']['pillars'])[] = [
  'consent',
  'purpose',
  'history',
]

const MODULES: readonly (keyof Dictionary['modules']['items'])[] = [
  'people',
  'training',
  'progress',
  'team',
  'plans',
]

function Shot({
  capture,
  alt,
  sizes,
  priority = false,
  width,
}: {
  capture: Capture
  alt: string
  sizes: string
  priority?: boolean
  /** One of a pair: the capture for wide screens or the one for a phone. */
  width?: 'wide' | 'narrow'
}) {
  return (
    <Image
      data-sl-width={width}
      src={`/images/landing/${capture.file}.webp`}
      alt={alt}
      width={capture.width}
      height={capture.height}
      sizes={sizes}
      quality={90}
      priority={priority}
    />
  )
}

/** The light that drifts behind the hero, the night section and the closing. */
function Ground() {
  return (
    <div data-sl-ground aria-hidden="true">
      <span data-sl-drift="a" />
      <span data-sl-drift="b" />
      <span data-sl-drift="c" />
      <span data-sl-grain />
    </div>
  )
}

/** The last word of a title takes the accent, as the design draws it. */
function withAccent(text: string) {
  const at = text.lastIndexOf(' ')
  if (at < 0) return text
  return (
    <>
      {text.slice(0, at)} <span data-sl-accent>{text.slice(at + 1)}</span>
    </>
  )
}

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

function LanguageSwitch({ locale, label }: { locale: Locale; label: string }) {
  const router = useRouter()
  return (
    <ToggleGroup
      data-sl-language
      aria-label={label}
      value={[locale]}
      onValueChange={(value) => {
        const next: unknown = value[0]
        // Keeps the visitor on the same section in the other language.
        if (typeof next === 'string' && isLocale(next) && next !== locale) {
          router.push(`/${next}${window.location.hash}`)
        }
      }}
    >
      <ToggleGroupItem data-sl-language-item value="es" aria-label="Español" lang="es">
        ES
      </ToggleGroupItem>
      <ToggleGroupItem data-sl-language-item value="en" aria-label="English" lang="en">
        EN
      </ToggleGroupItem>
    </ToggleGroup>
  )
}

function Navbar({ locale, copy }: { locale: Locale; copy: Dictionary }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const closeMenu = () => {
    setMenuOpen(false)
  }
  const links = [
    { href: '#how-it-works', label: copy.nav.how },
    { href: '#privacy', label: copy.nav.privacy },
    { href: '#modules', label: copy.nav.modules },
  ]

  return (
    <div data-sl-top>
      <div data-sl-dock>
        <div data-sl-shell>
          <nav data-sl-nav aria-label={copy.nav.label}>
            {/* Not a link: this page is home. */}
            <div data-sl-nav-home>
              <ProductLockup product="studio" surface="light" title="Allfit Studio" />
            </div>

            <div data-sl-nav-links>
              {links.map((link) => (
                <a key={link.href} data-sl-nav-link href={link.href}>
                  {link.label}
                </a>
              ))}
            </div>

            <div data-sl-nav-end>
              <div data-sl-nav-language>
                <LanguageSwitch locale={locale} label={copy.nav.language} />
              </div>
              {/* It stays at every width: whoever comes back every day is looking
                  for this, not for the hero. */}
              <a
                data-studio-header-action
                data-sl-action
                data-slot="button"
                data-variant="outline"
                className={buttonVariants({ variant: 'outline' })}
                href={WORKSPACE_ENTRY}
                onClick={enterStudio}
              >
                {copy.nav.enter}
              </a>
              <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
                <SheetTrigger
                  render={
                    <IconButton data-sl-nav-menu aria-label={copy.nav.openMenu} variant="outline" />
                  }
                >
                  <FoundationIcon name="menu" size="sm" decorative />
                </SheetTrigger>
                <SheetContent
                  id="mobile-navigation"
                  data-sl-sheet
                  side="right"
                  showCloseButton={false}
                >
                  <SheetHeader data-sl-sheet-head>
                    <SheetTitle>{copy.nav.label}</SheetTitle>
                    <SheetDescription>{copy.nav.menu}</SheetDescription>
                  </SheetHeader>
                  <div data-sl-sheet-bar>
                    <ProductLockup product="studio" surface="light" aria-hidden="true" />
                    <div data-sl-sheet-bar-end>
                      <LanguageSwitch locale={locale} label={copy.nav.language} />
                      <SheetClose
                        render={<IconButton aria-label={copy.nav.closeMenu} variant="outline" />}
                      >
                        <FoundationIcon name="close" size="sm" decorative />
                      </SheetClose>
                    </div>
                  </div>
                  <div data-sl-sheet-content>
                    <nav data-sl-sheet-nav aria-label={copy.nav.menu}>
                      {links.map((link) => (
                        <a key={link.href} data-sl-sheet-link href={link.href} onClick={closeMenu}>
                          {link.label}
                        </a>
                      ))}
                    </nav>
                    <a
                      data-slot="button"
                      data-variant="default"
                      data-studio-action
                      data-sl-sheet-action
                      data-sl-action
                      className={buttonVariants({ size: 'lg' })}
                      href={WORKSPACE_ENTRY}
                      onClick={startStudio}
                    >
                      {copy.hero.cta}
                      <ForwardIcon data-icon="inline-end" decorative />
                    </a>
                  </div>
                </SheetContent>
              </Sheet>
            </div>
          </nav>
        </div>
      </div>
    </div>
  )
}

/**
 * The three steps and the screen each one leads to. They turn on their own
 * until the visitor picks one, and never under reduced motion.
 */
function Steps({ copy }: { copy: Dictionary['how'] }) {
  const [step, setStep] = useState<(typeof STEPS)[number]>('invite')
  const [picked, setPicked] = useState(false)

  useEffect(() => {
    if (picked || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => {
      setStep((current) => STEPS[(STEPS.indexOf(current) + 1) % STEPS.length] ?? 'invite')
    }, STEP_SECONDS * 1000)
    return () => {
      window.clearInterval(timer)
    }
  }, [picked])

  return (
    <Tabs
      data-sl-how
      data-turning={picked ? 'false' : 'true'}
      orientation="vertical"
      value={step}
      onValueChange={(value: unknown) => {
        const next = STEPS.find((candidate) => candidate === value)
        if (!next) return
        setPicked(true)
        setStep(next)
      }}
    >
      <TabsList data-sl-steps>
        {STEPS.map((key, index) => (
          <TabsTrigger key={key} data-sl-step value={key}>
            <span data-sl-step-number>{index + 1}</span>
            <span data-sl-step-body>
              <span data-sl-step-title>{copy.steps[key].title}</span>
              <span data-sl-step-text>{copy.steps[key].text}</span>
            </span>
          </TabsTrigger>
        ))}
      </TabsList>
      {STEPS.map((key) => (
        <TabsContent key={key} data-sl-stage data-afo-theme="dark" value={key}>
          <Ground />
          <figure data-sl-stage-shot>
            <Shot
              capture={CAPTURES[key]}
              alt={copy.shots[key]}
              sizes="(max-width: 700px) 86vw, 460px"
            />
          </figure>
        </TabsContent>
      ))}
    </Tabs>
  )
}

export function StudioLanding({ locale, copy }: { locale: Locale; copy: Dictionary }) {
  const router = useRouter()
  const parentSiteUrl = `https://www.allfit.one/${locale}`
  const spaceSiteUrl = `https://space.allfit.one/${locale}`
  const family = [
    { name: 'Allfit One', href: parentSiteUrl, variant: 'default' },
    { name: 'Allfit Space', href: spaceSiteUrl, variant: 'outline' },
  ] as const
  const [first, second, third, fourth] = copy.hero.title

  // A tab that opened an invitation belongs on it, including after a close the
  // recovery lock forced on the way: that close always returns here.
  useEffect(() => {
    if (readPendingInvitationToken()) router.replace('/invitations')
  }, [router])

  return (
    <div data-studio-site data-sl>
      <a data-studio-skip href="#content">
        {copy.nav.skip}
      </a>
      <Navbar locale={locale} copy={copy} />

      <main id="content" data-studio-landing>
        <section data-sl-hero aria-labelledby="studio-landing-title">
          <Ground />
          <div data-sl-shell data-sl-hero-inner>
            {/* Only this notice depends on the address, so only it waits for the client. */}
            <Suspense fallback={null}>
              <ReturnNotice copy={copy} />
            </Suspense>
            <h1 id="studio-landing-title" data-sl-hero-title>
              <span>
                {first} {second}
              </span>
              <span data-sl-accent>
                {third} {fourth}
              </span>
            </h1>
            <div data-sl-hero-row>
              <p data-sl-lead>{copy.hero.lead}</p>
              <div data-sl-actions>
                <a
                  data-slot="button"
                  data-variant="default"
                  data-studio-action
                  data-sl-ink-action
                  data-sl-action
                  className={buttonVariants({ size: 'lg' })}
                  href={WORKSPACE_ENTRY}
                  onClick={startStudio}
                >
                  {copy.hero.cta}
                  <ForwardIcon data-icon="inline-end" decorative />
                </a>
                <p data-sl-note>
                  {copy.hero.account}{' '}
                  <a data-studio-sign-in-link href={WORKSPACE_ENTRY} onClick={enterStudio}>
                    {copy.hero.signIn}
                  </a>
                </p>
              </div>
            </div>

            {/* Three screens of one client, as her coach reads them. */}
            <div data-sl-hero-shots>
              {HERO_SHOTS.map((key) => (
                <figure key={key} data-sl-shot={key} data-afo-theme="dark">
                  <Shot
                    capture={CAPTURES[key]}
                    alt={copy.hero.shots[key]}
                    sizes={
                      key === 'sets'
                        ? '(max-width: 700px) 92vw, 500px'
                        : '(max-width: 700px) 92vw, 340px'
                    }
                    priority={key === 'sets'}
                  />
                </figure>
              ))}
            </div>
          </div>
        </section>

        <section id="how-it-works" data-sl-section aria-labelledby="studio-landing-how">
          <div data-sl-shell>
            <h2 id="studio-landing-how" data-sl-title="md">
              {copy.how.title.join(' ')}
            </h2>
            <Steps copy={copy.how} />
          </div>
        </section>

        <section
          id="privacy"
          data-sl-night
          data-afo-theme="dark"
          aria-labelledby="studio-landing-privacy"
        >
          <Ground />
          <div data-sl-shell data-sl-night-inner>
            <div data-sl-head>
              <h2 id="studio-landing-privacy" data-sl-title="xl">
                {withAccent(copy.privacy.title.join(' '))}
              </h2>
              <p data-sl-lead>{copy.privacy.lead}</p>
            </div>
            <div data-sl-privacy>
              <ul data-sl-pillars>
                {PILLARS.map((key) => (
                  <li key={key}>
                    <h3>{copy.privacy.pillars[key].title}</h3>
                    <p>{copy.privacy.pillars[key].text}</p>
                  </li>
                ))}
              </ul>
              <figure data-sl-privacy-shot>
                <Shot capture={CAPTURES.card} alt={copy.privacy.shot} sizes="600px" width="wide" />
                <Shot
                  capture={CAPTURES.cardNarrow}
                  alt={copy.privacy.shot}
                  sizes="92vw"
                  width="narrow"
                />
              </figure>
            </div>
          </div>
        </section>

        <section id="modules" data-sl-section aria-labelledby="studio-landing-modules">
          <div data-sl-shell>
            <div data-sl-head>
              <h2 id="studio-landing-modules" data-sl-title="md">
                {copy.modules.title.join(' ')}
              </h2>
              <p data-sl-lead>{copy.modules.lead}</p>
            </div>
            <figure data-sl-window data-afo-theme="dark">
              <Ground />
              <Shot
                capture={CAPTURES.home}
                alt={copy.modules.shot}
                sizes="(max-width: 1300px) 92vw, 1140px"
                width="wide"
              />
              <Shot
                capture={CAPTURES.homeNarrow}
                alt={copy.modules.shot}
                sizes="92vw"
                width="narrow"
              />
            </figure>
            <ul data-sl-modules>
              {MODULES.map((key) => (
                <li key={key}>
                  <h3>{copy.modules.items[key].name}</h3>
                  <p>{copy.modules.items[key].description}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section data-sl-closing aria-labelledby="studio-landing-closing">
          <Ground />
          <div data-sl-shell data-sl-closing-inner>
            <div data-sl-closing-row>
              <div data-sl-closing-copy>
                <h2 id="studio-landing-closing" data-sl-title="xl">
                  {copy.closing.title.join(' ')}
                </h2>
                <div data-sl-actions>
                  <a
                    data-slot="button"
                    data-variant="default"
                    data-studio-action
                    data-sl-ink-action
                    data-sl-action
                    className={buttonVariants({ size: 'lg' })}
                    href={WORKSPACE_ENTRY}
                    onClick={startStudio}
                  >
                    {copy.closing.cta}
                    <ForwardIcon data-icon="inline-end" decorative />
                  </a>
                  <p data-sl-note>{copy.closing.note}</p>
                </div>
              </div>
              <figure data-sl-shot="invitation" data-afo-theme="dark">
                <Shot
                  capture={CAPTURES.invitation}
                  alt={copy.closing.shot}
                  sizes="(max-width: 700px) 92vw, 380px"
                />
              </figure>
            </div>
            <div data-sl-price>
              <h3>{copy.closing.price.label}</h3>
              <p>{copy.closing.price.text}</p>
              <a
                data-slot="button"
                data-variant="outline"
                data-sl-action
                className={buttonVariants({ variant: 'outline', size: 'lg' })}
                href={`mailto:${SALES_EMAIL}`}
              >
                {copy.closing.price.cta}
                <ForwardIcon data-icon="inline-end" decorative />
              </a>
            </div>
          </div>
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
        </SiteFooterBar>
        <SiteFooterMeta>{copy.footer.rights}</SiteFooterMeta>
      </SiteFooter>
    </div>
  )
}
