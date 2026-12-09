import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { StudioSignIn } from '@/components/studio-sign-in'
import { dictionaryFor } from '@/content'
import { isLocale, signInPath } from '@/lib/locale'
import { SITE_URL } from '@/lib/site'

/**
 * The way in for a browser without a Studio session (ADR-055). The address and
 * password travel only to the API, which opens the session cookie.
 * Not meant to be found, so it is left out of the index and the sitemap.
 */

interface SignInParams {
  params: Promise<{ lang: string }>
}

export async function generateMetadata({ params }: SignInParams): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  return {
    title: dictionaryFor(lang).signIn.metaTitle,
    alternates: { canonical: `${SITE_URL}${signInPath(lang)}` },
    robots: { index: false, follow: true },
  }
}

export default async function SignInPage({ params }: SignInParams) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  return <StudioSignIn locale={lang} copy={dictionaryFor(lang)} />
}
