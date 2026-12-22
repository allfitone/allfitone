import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { StudioSignUp } from '@/components/studio-sign-up'
import { dictionaryFor } from '@/content'
import { isLocale, signUpPath } from '@/lib/locale'
import { SITE_URL } from '@/lib/site'

/**
 * Creating a Studio account (ADR-055). The address and password travel only to
 * the API, which asks the provider for the code. Left out of the index.
 */

interface SignUpParams {
  params: Promise<{ lang: string }>
}

export async function generateMetadata({ params }: SignUpParams): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  return {
    title: dictionaryFor(lang).signUp.metaTitle,
    alternates: { canonical: `${SITE_URL}${signUpPath(lang)}` },
    robots: { index: false, follow: true },
  }
}

export default async function SignUpPage({ params }: SignUpParams) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  return <StudioSignUp locale={lang} copy={dictionaryFor(lang)} />
}
