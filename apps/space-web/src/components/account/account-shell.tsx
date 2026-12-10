'use client'

/**
 * The frame of the signed-in account pages, from the Design System's workspace shell:
 * the sidebar with what the person pays, a fixed header with the trail, and the page.
 *
 * The sidebar lists only her subscriptions and shows no email. Her name greets her on the
 * subscriptions page, read through `/api/space/me`.
 */

import { ProductWordmark } from '@allfitone/react/brand'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@allfitone/react/components/breadcrumb'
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
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarTrigger,
} from '@allfitone/react/components/sidebar'
import {
  WorkspaceContent,
  WorkspaceHeader,
  WorkspaceMain,
  WorkspaceShell,
} from '@allfitone/react/components/workspace-shell'
import { BackIcon, FoundationIcon } from '@allfitone/react/icons'
import Link from 'next/link'
import { Fragment, type ReactNode } from 'react'

import type { Dictionary } from '@/content'
import { SIGN_IN_PATH, spaceAccount, SUBSCRIPTIONS_PATH } from '@/lib/account'
import type { Locale } from '@/lib/locale'

export interface Crumb {
  label: string
  href?: string
  /** For a crumb that leaves a step of the same page, whose URL does not change. */
  onSelect?: () => void
}

export interface ShellGym {
  id: string
  name: string
  tone: 'success' | 'warning' | 'none'
  status: string
}

export function AccountShell({
  locale,
  copy,
  crumbs,
  gyms = [],
  current,
  children,
}: {
  locale: Locale
  copy: Dictionary['account']['shell']
  crumbs: readonly Crumb[]
  gyms?: readonly ShellGym[]
  current?: string
  children: ReactNode
}) {
  const home = `/${locale}${SUBSCRIPTIONS_PATH}`

  async function signOut() {
    await spaceAccount.signOut()
    window.location.assign(`/${locale}${SIGN_IN_PATH}`)
  }

  return (
    <WorkspaceShell data-account>
      <Sidebar variant="inset" collapsible="icon">
        <SidebarHeader>
          <Link href={home} data-brand aria-label={copy.home}>
            <ProductWordmark
              product="space"
              surface="dark"
              width={138}
              height={28}
              aria-hidden="true"
            />
          </Link>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>{copy.group}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={current === undefined}
                    tooltip={copy.subscriptions}
                    render={<Link href={home} />}
                  >
                    <FoundationIcon name="business" decorative />
                    <span>{copy.subscriptions}</span>
                  </SidebarMenuButton>
                  {gyms.length > 0 ? <SidebarMenuBadge>{gyms.length}</SidebarMenuBadge> : null}
                  {gyms.length > 0 ? (
                    <SidebarMenuSub>
                      {gyms.map((gym) => (
                        <SidebarMenuSubItem key={gym.id}>
                          <SidebarMenuSubButton
                            isActive={gym.id === current}
                            render={<Link href={`${home}#subscription-${gym.id}`} />}
                          >
                            <span data-dot={gym.tone} aria-hidden="true" />
                            <span>{gym.name}</span>
                            <span className="sr-only">{gym.status}</span>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      ))}
                    </SidebarMenuSub>
                  ) : null}
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              void signOut()
            }}
          >
            <BackIcon decorative />
            {copy.signOut}
          </Button>
        </SidebarFooter>
      </Sidebar>
      <WorkspaceMain>
        <WorkspaceHeader>
          <SidebarTrigger aria-label={copy.openMenu} />
          <Breadcrumb aria-label={copy.breadcrumb}>
            <BreadcrumbList>
              {crumbs.map((crumb, index) => (
                <Fragment key={crumb.label}>
                  {index > 0 ? <BreadcrumbSeparator /> : null}
                  <BreadcrumbItem>
                    {crumb.href ? (
                      <BreadcrumbLink
                        render={
                          <Link
                            href={crumb.href}
                            {...(crumb.onSelect ? { onClick: crumb.onSelect } : {})}
                          />
                        }
                      >
                        {crumb.label}
                      </BreadcrumbLink>
                    ) : (
                      <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                    )}
                  </BreadcrumbItem>
                </Fragment>
              ))}
            </BreadcrumbList>
          </Breadcrumb>
        </WorkspaceHeader>
        <WorkspaceContent>
          <div id="content" tabIndex={-1} data-page>
            {children}
          </div>
        </WorkspaceContent>
      </WorkspaceMain>
    </WorkspaceShell>
  )
}
