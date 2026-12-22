import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { StudioPasswordReset } from '@/components/studio-password-reset'
import { dictionaryFor } from '@/content'
import { isLocale, passwordResetPath } from '@/lib/locale'
import { SITE_URL } from '@/lib/site'

/**
 * Asking for a password-recovery link (ADR-055). The answer never says whether
 * the address has an account. Left out of the index.
 */

interface PasswordResetParams {
  params: Promise<{ lang: string }>
}

export async function generateMetadata({ params }: PasswordResetParams): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  return {
    title: dictionaryFor(lang).passwordReset.metaTitle,
    alternates: { canonical: `${SITE_URL}${passwordResetPath(lang)}` },
    robots: { index: false, follow: true },
  }
}

export default async function PasswordResetPage({ params }: PasswordResetParams) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  return <StudioPasswordReset locale={lang} copy={dictionaryFor(lang)} />
}
