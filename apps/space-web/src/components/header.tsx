'use client'

/**
 * The bar at the top of every page: the one www.allfit.one has, built here from
 * the same Design System pieces. It floats over the page on its column and stays
 * with the reader; below 1024px the sections move into a sheet.
 *
 * A page with no sections (the waitlist and the pages an email opens) passes
 * `sections={false}` and gets the lockup and the language switch alone.
 */

import { ProductLockup } from '@allfitone/react/brand'
import { IconButton } from '@allfitone/react/components/icon-button'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@allfitone/react/components/sheet'
import { ToggleGroup, ToggleGroupItem } from '@allfitone/react/components/toggle-group'
import { FoundationIcon } from '@allfitone/react/icons'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import type { Dictionary } from '@/content'
import { isLocale, type Locale } from '@/lib/locale'
import { WAITLIST_PATH } from '@/lib/waitlist'

function LanguageSwitch({ locale, label, path }: { locale: Locale; label: string; path: string }) {
  const router = useRouter()
  return (
    <ToggleGroup
      className="locale-toggle"
      aria-label={label}
      value={[locale]}
      onValueChange={(value) => {
        const next = value[0]
        // Keeps the visitor on the same page, and section, in the other language.
        if (next && isLocale(next) && next !== locale) {
          router.push(`/${next}${path}${window.location.hash}`)
        }
      }}
    >
      <ToggleGroupItem className="locale-toggle-item" value="es" aria-label="Español" lang="es">
        ES
      </ToggleGroupItem>
      <ToggleGroupItem className="locale-toggle-item" value="en" aria-label="English" lang="en">
        EN
      </ToggleGroupItem>
    </ToggleGroup>
  )
}

export function Header({
  locale,
  copy,
  path = '',
  sections = true,
}: {
  locale: Locale
  copy: Dictionary['nav']
  path?: string
  sections?: boolean
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const closeMenu = () => setMenuOpen(false)
  const waitlist = `/${locale}${WAITLIST_PATH}`
  const links = sections
    ? [
        { href: '#app', label: copy.features },
        { href: '#programs', label: copy.programs },
        { href: '#privacy', label: copy.privacy },
        { href: '#questions', label: copy.questions },
      ]
    : []
  const lockup = <ProductLockup product="space" surface="dark" aria-hidden="true" />

  return (
    <header className="site-top">
      <div className="site-nav-dock">
        <div className="shell">
          <nav className="site-nav" aria-label={copy.label}>
            <Link className="site-nav__home" href={`/${locale}`} aria-label={copy.home}>
              {lockup}
            </Link>

            <div className="site-nav__links">
              {links.map((link) => (
                <a key={link.href} className="site-nav__link" href={link.href}>
                  {link.label}
                </a>
              ))}
            </div>

            <div className="site-nav__end">
              <div className="site-nav__language">
                <LanguageSwitch locale={locale} label={copy.language} path={path} />
              </div>
              {sections ? (
                <>
                  <Link className="site-nav__action" href={waitlist}>
                    {copy.join}
                  </Link>
                  <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
                    <SheetTrigger
                      render={
                        <IconButton
                          aria-label={copy.openMenu}
                          variant="outline"
                          className="site-nav__menu"
                        />
                      }
                    >
                      <FoundationIcon name="menu" size="sm" decorative />
                    </SheetTrigger>
                    <SheetContent
                      id="mobile-navigation"
                      side="right"
                      showCloseButton={false}
                      className="site-mobile-sheet"
                    >
                      <SheetHeader className="sr-only">
                        <SheetTitle>{copy.label}</SheetTitle>
                        <SheetDescription>{copy.menu}</SheetDescription>
                      </SheetHeader>
                      <div className="site-mobile-sheet-bar">
                        {lockup}
                        <div className="site-mobile-sheet-bar__end">
                          <LanguageSwitch locale={locale} label={copy.language} path={path} />
                          <SheetClose
                            render={<IconButton aria-label={copy.closeMenu} variant="outline" />}
                          >
                            <FoundationIcon name="close" size="sm" decorative />
                          </SheetClose>
                        </div>
                      </div>
                      <div className="site-mobile-sheet-content">
                        <nav className="site-mobile-nav" aria-label={copy.menu}>
                          {links.map((link) => (
                            <a
                              key={link.href}
                              className="mobile-nav-link"
                              href={link.href}
                              onClick={closeMenu}
                            >
                              {link.label}
                            </a>
                          ))}
                        </nav>
                        <Link className="cta site-mobile-sheet__action" href={waitlist}>
                          {copy.join}
                          <FoundationIcon name="forward" size="sm" decorative />
                        </Link>
                      </div>
                    </SheetContent>
                  </Sheet>
                </>
              ) : null}
            </div>
          </nav>
        </div>
      </div>
    </header>
  )
}
