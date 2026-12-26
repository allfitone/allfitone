/**
 * `/{lang}/waitlist/place#token=…`: the person's place on the list, linked from every
 * waitlist email (OP-WL-004). The emails sent before December 2026 say
 * `/waitlist/referrals`, which `next.config.ts` redirects here; a redirect keeps the fragment.
 */

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { LinkPage } from '@/components/link-page'
import { WaitlistPlace } from '@/components/waitlist-links'
import { dictionaryFor } from '@/content'
import { isLocale } from '@/lib/locale'
import type { LocaleParams } from '@/lib/route'
import { privatePageMetadata } from '@/lib/site'
import { PLACE_PATH } from '@/lib/waitlist'

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  return privatePageMetadata(lang, PLACE_PATH, dictionaryFor(lang).linkPages.place.meta)
}

export default async function PlacePage({ params }: LocaleParams) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  const copy = dictionaryFor(lang)
  return (
    <LinkPage locale={lang} copy={copy} path={PLACE_PATH}>
      <WaitlistPlace locale={lang} copy={copy.linkPages} form={copy.form} />
    </LinkPage>
  )
}
