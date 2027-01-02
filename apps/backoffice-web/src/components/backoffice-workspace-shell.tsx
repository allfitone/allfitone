'use client'

/**
 * The authenticated Backoffice shell.
 *
 * `HU-BO-028` is the first screen to land behind the login, so it carries the
 * navigation, the layout and the forbidden state that the whole product will
 * reuse — the specification names this as a decision to take deliberately rather
 * than let appear by accident.
 *
 * The sidebar lists what the operator can reach, never what they are allowed to
 * do. Reachability is decided by the API on every request, in its own
 * transaction: hiding a link is presentation, not authorization, and a duty that
 * expires mid-session must fail the next call rather than the next render.
 *
 * Entries are grouped by the area of the duty each screen exercises, and the
 * header names that area above the title: a refusal tells the operator which
 * duty to ask for, and the menu shows where that duty would take them.
 *
 * What a command answers pops up in one place for every screen, where the
 * operator is looking: a «Listo» at the top of a long page went unseen, and the
 * command was run again.
 */

import { BrandLogo, ProductWordmark } from '@allfitone/react/brand'
import { Button } from '@allfitone/react/components/button'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from '@allfitone/react/components/sidebar'
import { Toaster } from '@allfitone/react/components/sonner'
import {
  WorkspaceContent,
  WorkspaceEyebrow,
  WorkspaceHeader,
  WorkspaceHeading,
  WorkspaceMain,
  WorkspaceShell,
  WorkspaceTitle,
} from '@allfitone/react/components/workspace-shell'
import { FoundationIcon } from '@allfitone/react/icons'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

import { BACKOFFICE_AREAS, currentBackofficeRoute, routesInArea } from '@/lib/backoffice-routes'
import { actorModeLabel } from '@/lib/platform-access'

/** Signing out belongs to the session gate, which tells every other tab before it asks the API. */
export function BackofficeWorkspaceShell({
  children,
  operatorName,
  onSignOut,
}: {
  children: ReactNode
  operatorName: string
  onSignOut: () => void
}) {
  const pathname = usePathname()
  const current = currentBackofficeRoute(pathname)

  return (
    // The rail steals a fifth of a narrow viewport from the content it frames,
    // and the offcanvas drawer is still premature there.
    <WorkspaceShell data-backoffice-shell collapseBelow={1100}>
      <BackofficeSidebar pathname={pathname} operatorName={operatorName} onSignOut={onSignOut} />
      <WorkspaceMain data-backoffice-main>
        <WorkspaceHeader data-backoffice-header>
          <SidebarTrigger aria-label="Abrir o cerrar navegación" />
          <WorkspaceHeading>
            {current ? <WorkspaceEyebrow>{actorModeLabel(current.area)}</WorkspaceEyebrow> : null}
            <WorkspaceTitle>{current?.title ?? 'Backoffice'}</WorkspaceTitle>
          </WorkspaceHeading>
        </WorkspaceHeader>
        <WorkspaceContent data-backoffice-content>{children}</WorkspaceContent>
      </WorkspaceMain>
      <Toaster position="bottom-right" closeButton />
    </WorkspaceShell>
  )
}

function BackofficeSidebar({
  pathname,
  operatorName,
  onSignOut,
}: {
  pathname: string
  operatorName: string
  onSignOut: () => void
}) {
  const { setOpenMobile, state, isMobile } = useSidebar()
  const railed = state === 'collapsed' && !isMobile
  const current = currentBackofficeRoute(pathname)

  function closeMobileNavigation() {
    setOpenMobile(false)
  }

  return (
    <Sidebar collapsible="icon" data-afo-theme="dark" data-backoffice-sidebar>
      <SidebarHeader>
        <Link
          href="/panel"
          aria-label="Ir al inicio de Allfit Backoffice"
          data-backoffice-brand
          onClick={closeMobileNavigation}
        >
          {railed ? (
            <BrandLogo variant="cyan" title="Allfit Backoffice" width={32} height={32} />
          ) : (
            <ProductWordmark
              product="backoffice"
              surface="dark"
              title="Allfit Backoffice"
              width={150}
              height={28}
            />
          )}
        </Link>
      </SidebarHeader>
      <SidebarContent data-backoffice-menu>
        {BACKOFFICE_AREAS.map((area) => (
          <SidebarGroup key={area} data-backoffice-area={area}>
            {!railed ? <SidebarGroupLabel>{actorModeLabel(area)}</SidebarGroupLabel> : null}
            <SidebarGroupContent>
              <SidebarMenu>
                {routesInArea(area).map((route) => (
                  <SidebarMenuItem key={route.href}>
                    <SidebarMenuButton
                      data-backoffice-entry
                      isActive={route === current}
                      tooltip={route.title}
                      render={<Link href={route.href} onClick={closeMobileNavigation} />}
                    >
                      <FoundationIcon name={route.icon} />
                      <span>{route.title}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        {railed ? (
          // The folded menu is a column of icons: words alone were cut at both sides.
          <SidebarMenuButton tooltip="Cerrar sesión" onClick={onSignOut}>
            <FoundationIcon name="locked" />
            <span>Cerrar sesión</span>
          </SidebarMenuButton>
        ) : (
          <>
            <SidebarGroupLabel data-backoffice-operator>{operatorName}</SidebarGroupLabel>
            <Button type="button" variant="ghost" size="sm" onClick={onSignOut}>
              Cerrar sesión
            </Button>
          </>
        )}
      </SidebarFooter>
    </Sidebar>
  )
}
