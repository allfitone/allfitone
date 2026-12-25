/**
 * The waitlist page, where the landing's actions lead. It is drawn as the landing is: the offer as the title, across the page
 * and over the same slow light, then the form beside the context from 1081px,
 * where it stays in view while the context scrolls: the Founding Members, what
 * Allfit Pro is and the terms. Below that width the form
 * comes right after the lead, so the action is never more than a screen away.
 *
 * The context is a document: hairlines and term–value rows, with no cards or
 * labels above headings.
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
          <h1 className="ltitle wl__title">
            {page.title.map((line) => (
              <span key={line}>{highlighted(line, page.highlight)}</span>
            ))}
          </h1>
          <div className="wl__grid">
            <p className="llead wl__lead">{page.lead}</p>

            <section className="wl__form" aria-labelledby="join-title">
              <div className="join-panel">
                <h2 id="join-title" className="join-panel__title">
                  {page.joinTitle}
                </h2>
                <WaitlistForm locale={lang} copy={copy.form} newWindow={copy.footer.newWindow} />
              </div>
            </section>

            <div className="wl__details">
              <section className="terms-block" aria-labelledby="founding-title">
                <h2 id="founding-title">{copy.founding.title}</h2>
                <Rows rows={copy.founding.rows} />
              </section>

              <section className="terms-block" aria-labelledby="pro-title">
                <h2 id="pro-title">{page.pro.title}</h2>
                <p>{page.pro.text}</p>
                <Rows rows={page.pro.rows} />
              </section>

              <section id="terms" className="terms-block" aria-labelledby="terms-title">
                <h2 id="terms-title">{page.terms.title}</h2>
                <ul className="terms-block__list">
                  {page.terms.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            </div>
          </div>
        </div>
      </main>
      <Footer locale={lang} copy={copy} />
    </div>
  )
}

/** Term and value pairs: the condition dimmed on the left, what follows at full strength. */
function Rows({ rows }: { rows: readonly { term: string; value: string }[] }) {
  return (
    <dl className="terms-block__rows">
      {rows.map(({ term, value }) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
