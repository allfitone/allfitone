/**
 * The waitlist page, where the landing's actions lead, drawn as the landing is:
 * the offer and the form side by side over the same slow light, then what a
 * Founding Member gets as a board, and last the reading: what Allfit Pro is and
 * the terms, each beside its title.
 *
 * The terms stay in the open, never behind a tap: they are what the offer promises.
 */

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { Ambient, highlighted } from '@/components/ambient'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { WaitlistForm } from '@/components/waitlist-form'
import { dictionaryFor } from '@/content'
import type { LocaleParams } from '@/lib/route'
import { isLocale } from '@/lib/locale'
import { pageMetadata } from '@/lib/site'
import { WAITLIST_PATH } from '@/lib/waitlist'

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  const { meta } = dictionaryFor(lang).waitlistPage
  return pageMetadata(lang, WAITLIST_PATH, meta, 'waitlist')
}

export default async function WaitlistPage({ params }: LocaleParams) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  const copy = dictionaryFor(lang)
  const page = copy.waitlistPage

  return (
    <div className="landing">
      <Header locale={lang} copy={copy.nav} path={WAITLIST_PATH} sections={false} />
      <main id="content" className="wl">
        <Ambient />
        <div className="shell wl__inner">
          <div className="wl__grid">
            <div>
              <h1 className="ltitle wl__title">
                {page.title.map((line) => (
                  <span key={line}>{highlighted(line, page.highlight)} </span>
                ))}
              </h1>
              <p className="llead wl__lead">{page.lead}</p>
            </div>
            <section className="join-panel wl__form" aria-labelledby="join-title">
              <h2 id="join-title" className="join-panel__title">
                {page.joinTitle}
              </h2>
              <WaitlistForm locale={lang} copy={copy.form} newWindow={copy.footer.newWindow} />
            </section>
          </div>

          <section aria-labelledby="founding-title">
            <h2 id="founding-title" className="sr-only">
              {copy.founding.title}
            </h2>
            <ul className="offer" role="list">
              {copy.founding.rows.map(({ term, value }, index) => (
                <li key={term} className="app-card offer__card">
                  <div>
                    <h3>{term}</h3>
                    <p>{value}</p>
                  </div>
                  {index === 0 ? (
                    <p className="offer__numbers" aria-hidden="true">
                      <span>#001</span>
                      <span>#100</span>
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>

          <section className="wl__reading lsection" aria-labelledby="pro-title">
            <div>
              <h2 id="pro-title" className="ltitle ltitle--md">
                {page.pro.title}
              </h2>
              <p className="llead">{page.pro.text}</p>
            </div>
            <dl className="wl__rows">
              {page.pro.rows.map(({ term, value }) => (
                <div key={term}>
                  <dt>{term}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section id="terms" className="wl__reading lsection" aria-labelledby="terms-title">
            <h2 id="terms-title" className="ltitle ltitle--md">
              {page.terms.title}
            </h2>
            <ul className="wl__rows" role="list">
              {page.terms.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        </div>
      </main>
      <Footer locale={lang} copy={copy} />
    </div>
  )
}
