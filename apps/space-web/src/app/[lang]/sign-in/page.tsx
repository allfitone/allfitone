/** `/{lang}/sign-in`: the way in to the Space account web (ADR-056). Private: never indexed. */

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { SpaceSignIn } from '@/components/account/space-sign-in'
import { dictionaryFor } from '@/content'
import { SIGN_IN_PATH } from '@/lib/account'
import { isLocale } from '@/lib/locale'
import type { LocaleParams } from '@/lib/route'
import { privatePageMetadata } from '@/lib/site'

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  return privatePageMetadata(lang, SIGN_IN_PATH, dictionaryFor(lang).account.signIn.meta)
}

export default async function SignInPage({ params }: LocaleParams) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  return <SpaceSignIn locale={lang} copy={dictionaryFor(lang).account.signIn} />
}
