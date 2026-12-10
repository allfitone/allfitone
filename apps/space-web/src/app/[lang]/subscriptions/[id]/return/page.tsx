/** `/{lang}/subscriptions/{id}/return`: where the gateway sends the person back. Private. */

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PaymentReturn } from '@/components/account/payment-return'
import { dictionaryFor } from '@/content'
import { returnPath, UUID } from '@/lib/account'
import { isLocale } from '@/lib/locale'
import { privatePageMetadata } from '@/lib/site'

interface Props {
  params: Promise<{ lang: string; id: string }>
}

export const dynamicParams = true

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, id } = await params
  if (!isLocale(lang) || !UUID.test(id)) return {}
  return privatePageMetadata(lang, returnPath(id), dictionaryFor(lang).account.payment.meta)
}

export default async function PaymentReturnPage({ params }: Props) {
  const { lang, id } = await params
  if (!isLocale(lang) || !UUID.test(id)) notFound()
  return <PaymentReturn locale={lang} subscriptionId={id} copy={dictionaryFor(lang).account} />
}
