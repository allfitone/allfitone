/**
 * The Space landing, as the owner drew it in December 2026: what the app is
 * (hero), what using it looks like (three real screens), where to start
 * (programmes), why it is safe (your data is yours), what it costs (Pro, included
 * when a gym or coach pays for Allfit Studio), what people ask and the waitlist.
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
import { SharingDemo } from '@/components/landing-interactive'
import { ProgramPosters } from '@/components/program-posters'
import { Questions } from '@/components/questions'
import { SessionPhone } from '@/components/session-phone'
import { Stores } from '@/components/stores'
import { WaitlistForm } from '@/components/waitlist-form'
import { dictionaryFor } from '@/content'
import type { LocaleParams } from '@/lib/route'
import { isLocale } from '@/lib/locale'
import { WAITLIST_PATH } from '@/lib/waitlist'

/**
 * The pieces of the app each card shows, whole: cut from the real captures by their own edges.
 * `piece-today` is the app's own card drawn again around the landing's photograph.
 */
const FEATURES = [
  {
    key: 'day',
    pieces: [
      { src: '/images/screens/piece-today.webp', width: 1262, height: 1320 },
      { src: '/images/screens/piece-week.webp', width: 672, height: 296 },
    ],
  },
  { key: 'set', pieces: [{ src: '/images/screens/piece-set.webp', width: 642, height: 730 }] },
  { key: 'food', pieces: [{ src: '/images/screens/piece-food.webp', width: 672, height: 514 }] },
] as const

/** The sets of the session piece, which light up one after another as they are logged. */
const LOGGED_SETS = [0, 1, 2, 3]

const TONES = ['', ' tone-outline', ' tone-cyan']
const HAS_STORE = Boolean(
  process.env.NEXT_PUBLIC_APP_STORE_URL ?? process.env.NEXT_PUBLIC_PLAY_STORE_URL,
)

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
  // «Founding Members» leads to what they get, which lives on the waitlist page.
  const [leadBefore = '', leadAfter = ''] = copy.waitlist.lead.split(copy.founding.title)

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
          <ul className="app-board" role="list">
            {FEATURES.map(({ key, pieces }) => (
              <li key={key} className={`app-card app-card--${key}`}>
                <div className="app-card__copy">
                  <h3>{copy.features.cards[key].title}</h3>
                  <p>{copy.features.cards[key].text}</p>
                </div>
                <div className="app-card__pieces">
                  {pieces.map((piece, index) => (
                    <div key={piece.src} className="app-piece" data-app-piece={key}>
                      <Image
                        src={piece.src}
                        alt={index === 0 ? copy.features.cards[key].alt : ''}
                        width={piece.width}
                        height={piece.height}
                        sizes="(max-width: 700px) 86vw, 380px"
                        quality={88}
                      />
                      {key === 'set' ? (
                        <div className="app-sets" data-reveal="sets" aria-hidden="true">
                          {LOGGED_SETS.map((set) => (
                            <span key={set} style={{ '--i': set }} />
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section id="programs" className="shell lsection" aria-labelledby="programs-title">
          <div className="lhead">
            <h2 id="programs-title" className="ltitle ltitle--md">
              {copy.programs.title.join(' ')}
            </h2>
            <p className="llead">{copy.programs.lead}</p>
          </div>
          <ProgramPosters items={copy.programs.items} />
        </section>

        <section id="privacy" className="shell lsection" aria-labelledby="privacy-title">
          <SharingDemo copy={copy.privacy.demo}>
            <h2 id="privacy-title" className="ltitle ltitle--xl">
              {copy.privacy.title.join(' ')}
            </h2>
            <p className="llead">{copy.privacy.lead}</p>
          </SharingDemo>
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
          <div className="pro-banner">
            <div className="pro-banner__photo">
              <Image
                src="/images/photos/gyms-kettlebell.webp"
                alt={copy.pro.alt}
                fill
                quality={88}
                sizes="(max-width: 900px) 150vw, 860px"
              />
            </div>
            <div className="pro-banner__copy">
              <h2 id="pro-title" className="ltitle ltitle--md">
                {copy.pro.title.map((line) => (
                  <span key={line}>{highlighted(line, copy.pro.highlight)} </span>
                ))}
              </h2>
              <p className="llead">{copy.pro.text}</p>
            </div>
          </div>
          <div className="for-gyms">
            <div>
              <h3>{copy.studio.title}</h3>
              <p>{copy.studio.text}</p>
            </div>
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
        </section>

        <section id="questions" className="shell lsection" aria-labelledby="questions-title">
          <div className="questions">
            <h2 id="questions-title" className="ltitle ltitle--md">
              {copy.questions.title.join(' ')}
            </h2>
            <Questions copy={copy.questions} />
          </div>
        </section>

        <section id="waitlist" className="lwaitlist" aria-labelledby="waitlist-title">
          <Ambient />
          <div className="shell lwaitlist__grid">
            <div className="lwaitlist__copy">
              <h2 id="waitlist-title" className="ltitle ltitle--xl">
                {copy.closing.title.map((line) => (
                  <span key={line}>{line} </span>
                ))}
              </h2>
              <p className="llead">
                {leadBefore}
                <Link className="lwaitlist__offer" href={`/${lang}${WAITLIST_PATH}`}>
                  {copy.founding.title}
                </Link>
                {leadAfter}
              </p>
            </div>
            <div className="join-panel">
              <h3 className="join-panel__title">{copy.waitlist.title.join(' ')}</h3>
              <WaitlistForm locale={lang} copy={copy.form} newWindow={copy.footer.newWindow} />
            </div>
          </div>
        </section>
      </main>
      <Footer locale={lang} copy={copy} />
    </div>
  )
}
