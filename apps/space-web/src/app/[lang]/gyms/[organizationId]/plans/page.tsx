/** `/{lang}/gyms/{organizationId}/plans`: a gym's plans, opened from the app. Private. */

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { GymPlans } from '@/components/account/gym-plans'
import { dictionaryFor } from '@/content'
import { plansPath, UUID } from '@/lib/account'
import { isLocale } from '@/lib/locale'
import { privatePageMetadata } from '@/lib/site'

interface Props {
  params: Promise<{ lang: string; organizationId: string }>
}

// Any gym id renders on request; the layout only fixes the languages.
export const dynamicParams = true

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, organizationId } = await params
  if (!isLocale(lang) || !UUID.test(organizationId)) return {}
  return privatePageMetadata(
    lang,
    plansPath(organizationId),
    dictionaryFor(lang).account.plans.meta,
  )
}

export default async function GymPlansPage({ params }: Props) {
  const { lang, organizationId } = await params
  if (!isLocale(lang) || !UUID.test(organizationId)) notFound()
  return (
    <GymPlans locale={lang} organizationId={organizationId} copy={dictionaryFor(lang).account} />
  )
}
