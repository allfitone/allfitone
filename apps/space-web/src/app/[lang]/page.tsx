/**
 * The Space landing, as the owner drew it in December 2026: what the app is
 * (hero), what using it looks like (three real screens), where to start
 * (programmes), what you get to show (the share cards), why it is safe (your
 * data is yours), what it costs (Pro, included when a gym or coach pays for
 * Allfit Studio) and the waitlist.
 *
 * Every screen of the app shown here is a real capture, never a drawing of one.
 * The app is not in the stores yet, so the page converts to the waitlist.
 */

import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ExternalIcon, FoundationIcon } from '@allfitone/react/icons'

import { Ambient, highlighted } from '@/components/ambient'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { ProgramPicker, RecordCards, SharingDemo } from '@/components/landing-interactive'
import { SessionPhone } from '@/components/session-phone'
import { Stores } from '@/components/stores'
import { WaitlistForm } from '@/components/waitlist-form'
import { dictionaryFor } from '@/content'
import type { LocaleParams } from '@/lib/route'
import { isLocale } from '@/lib/locale'
import { WAITLIST_PATH } from '@/lib/waitlist'

/** Each card's capture and how far down it the part the card talks about begins. */
const FEATURE_SCREENS = [
  { src: '/images/screens/hoy-historial.webp', from: '38%' },
  { src: '/images/screens/sesion.webp', from: '36%' },
  { src: '/images/screens/comida.webp', from: '24%' },
]

const TONES = ['', ' tone-outline', ' tone-cyan']
const HAS_STORE = Boolean(
  process.env.NEXT_PUBLIC_APP_STORE_URL ?? process.env.NEXT_PUBLIC_PLAY_STORE_URL,
)
const WEEKS = [26, 34, 42, 51, 59, 67, 75, 83, 92, 100]

/** «35 kg × 6, hoy»: the figure the hero draws large, and what it counts beside it. */
function figureOf(text: string): { figure: string; rest: string } {
  const at = text.indexOf(' ')
  return at < 0
    ? { figure: text, rest: '' }
    : { figure: text.slice(0, at), rest: text.slice(at + 1) }
}

export default async function Landing({ params }: LocaleParams) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  const copy = dictionaryFor(lang)
  const today = figureOf(copy.hero.today.value)
  const before = figureOf(copy.hero.today.previous)

  return (
    <div className="landing">
      <Header locale={lang} copy={copy.nav} />
      <main id="content">
        <section className="lhero" aria-labelledby="hero-title">
          <Ambient />
          <div className="shell lhero__grid">
            <div className="lhero__copy">
              <h1 id="hero-title" className="lhero__title">
                {copy.hero.lines.map((line, index) => (
                  <span key={line} className={`lhero__line${TONES[index] ?? ''}`}>
                    {line}
                  </span>
                ))}
              </h1>
              <p className="lhero__lead">{copy.hero.lead}</p>
              <div className="lhero__actions">
                <Link className="cta" href={`/${lang}${WAITLIST_PATH}`}>
                  {copy.hero.join}
                  <FoundationIcon name="forward" size="sm" decorative />
                </Link>
                {HAS_STORE ? (
                  <Stores copy={copy.stores} />
                ) : (
                  <p className="lhero__note">{copy.hero.note}</p>
                )}
              </div>
            </div>
            <div className="lhero__stage">
              <div className="lhero__phone">
                <SessionPhone alt={copy.hero.sessionAlt} />
              </div>
              <div className="lhero__today" aria-hidden="true">
                <p className="lhero__today-label">{copy.hero.today.label}</p>
                <p className="lhero__today-value">{today.figure}</p>
                <p className="lhero__today-unit">{today.rest}</p>
                <p className="lhero__before-value">{before.figure}</p>
                <p className="lhero__before-label">{before.rest}</p>
              </div>
            </div>
          </div>
        </section>

        <section id="app" className="shell lsection" aria-labelledby="features-title">
          <h2 id="features-title" className="ltitle ltitle--wide">
            {copy.features.title.join(' ')}
          </h2>
          <ol className="steps-line" role="list">
            {copy.features.cards.map((card, index) => (
              <li key={card.title} className="step-card">
                <span className="step-card__dot" aria-hidden="true" />
                <div className="step-card__shot">
                  <Image
                    src={FEATURE_SCREENS[index]?.src ?? ''}
                    alt={card.alt}
                    width={720}
                    height={1566}
                    sizes="(max-width: 700px) 100vw, 380px"
                    style={{ objectPosition: `50% ${FEATURE_SCREENS[index]?.from ?? '0%'}` }}
                  />
                </div>
                <h3>{card.title}</h3>
                <p>{card.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="programs" className="shell lsection" aria-labelledby="programs-title">
          <div className="programs">
            <div className="programs__copy">
              <h2 id="programs-title" className="ltitle ltitle--md">
                {copy.programs.title.join(' ')}
              </h2>
              <p className="llead">{copy.programs.lead}</p>
            </div>
            <ProgramPicker items={copy.programs.items} />
          </div>
        </section>

        <section className="shell lsection lsection--center" aria-labelledby="records-title">
          <h2 id="records-title" className="ltitle ltitle--xl">
            {copy.records.title.join(' ')}
          </h2>
          <p className="llead llead--center">{copy.records.lead}</p>
          <RecordCards copy={copy.records} />
          <ol className="record-steps" role="list">
            {copy.records.steps.map((step) => (
              <li key={step.verb}>
                <h3>{step.verb}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="privacy" className="shell lsection" aria-labelledby="privacy-title">
          <div className="lhead">
            <h2 id="privacy-title" className="ltitle ltitle--xl">
              {copy.privacy.title.join(' ')}
            </h2>
            <p className="llead">{copy.privacy.lead}</p>
          </div>
          <SharingDemo copy={copy.privacy.demo} />
          <ul className="lpillars" role="list">
            {copy.privacy.pillars.map((pillar) => (
              <li key={pillar.title}>
                <h3>{pillar.title}</h3>
                <p>{pillar.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="gyms" className="shell lsection" aria-labelledby="pro-title">
          <div className="gyms">
            <div className="gyms__pro">
              <h2 id="pro-title" className="ltitle ltitle--sm">
                {highlighted(copy.pro.title.join(' '), copy.pro.highlight)}
              </h2>
              <p className="llead">{copy.pro.text}</p>
            </div>
            <div className="gyms__studio">
              <h3>{copy.studio.title}</h3>
              <p>{copy.studio.text}</p>
              <a
                className="text-link"
                href={`https://studio.allfit.one/${lang}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {copy.studio.cta}
                <ExternalIcon size="sm" decorative />
                <span className="sr-only"> {copy.footer.newWindow}</span>
              </a>
            </div>
          </div>
        </section>

        <section id="waitlist" className="lwaitlist" aria-labelledby="waitlist-title">
          <Ambient />
          <div className="shell lwaitlist__grid">
            <div className="lwaitlist__copy">
              <h2 id="waitlist-title" className="ltitle ltitle--xl">
                {copy.closing.title.join(' ')}
              </h2>
              <div className="weeks" aria-hidden="true">
                <div className="weeks__bars">
                  {WEEKS.map((height, index) => (
                    <span key={height} style={{ '--h': `${String(height)}%`, '--i': index }} />
                  ))}
                </div>
                <p className="weeks__labels">
                  <span>{copy.closing.weeks.first}</span>
                  <span>{copy.closing.weeks.last}</span>
                </p>
              </div>
              <p className="lwaitlist__lead">{copy.waitlist.lead}</p>
            </div>
            <div className="lwaitlist__join">
              <div className="join-panel">
                <h3 className="join-panel__title">{copy.waitlist.title.join(' ')}</h3>
                <WaitlistForm locale={lang} copy={copy.form} newWindow={copy.footer.newWindow} />
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer locale={lang} copy={copy} />
    </div>
  )
}
