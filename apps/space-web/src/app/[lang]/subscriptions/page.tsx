/** `/{lang}/subscriptions`: what the person pays (OP-PAY-013..015). Private: never indexed. */

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { Subscriptions } from '@/components/account/subscriptions'
import { dictionaryFor } from '@/content'
import { SUBSCRIPTIONS_PATH } from '@/lib/account'
import { isLocale } from '@/lib/locale'
import type { LocaleParams } from '@/lib/route'
import { privatePageMetadata } from '@/lib/site'

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  return privatePageMetadata(
    lang,
    SUBSCRIPTIONS_PATH,
    dictionaryFor(lang).account.subscriptions.meta,
  )
}

export default async function SubscriptionsPage({ params }: LocaleParams) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  return <Subscriptions locale={lang} copy={dictionaryFor(lang).account} />
}
