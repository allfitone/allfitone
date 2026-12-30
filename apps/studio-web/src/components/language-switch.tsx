'use client'

/**
 * Spanish or English, for the pages that exist in both: the landing and the way-in
 * screens. It opens the same page in the other language, so nobody loses her place.
 *
 * The workspace speaks only Spanish and never shows it. Neither does a screen whose
 * next step lives in memory: loading the other page would throw that step away.
 */

import { ToggleGroup, ToggleGroupItem } from '@allfitone/react/components/toggle-group'
import { usePathname, useRouter } from 'next/navigation'

import { isLocale, pathInLocale, type Locale } from '@/lib/locale'

export function LanguageSwitch({ locale, label }: { locale: Locale; label: string }) {
  const router = useRouter()
  const pathname = usePathname()
  return (
    <ToggleGroup
      data-sl-language
      aria-label={label}
      value={[locale]}
      onValueChange={(value) => {
        const next: unknown = value[0]
        // Keeps the visitor on the same section in the other language.
        if (typeof next === 'string' && isLocale(next) && next !== locale) {
          router.push(`${pathInLocale(pathname, next)}${window.location.hash}`)
        }
      }}
    >
      <ToggleGroupItem data-sl-language-item value="es" aria-label="Español" lang="es">
        ES
      </ToggleGroupItem>
      <ToggleGroupItem data-sl-language-item value="en" aria-label="English" lang="en">
        EN
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
