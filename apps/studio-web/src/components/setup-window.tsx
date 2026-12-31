'use client'

import { SetupSceneEcho } from '@allfitone/react/components/setup-scene'
import { useQueryClient, type InfiniteData } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'

import { StaticOrganizationContext } from './organization-context'
import { OrganizationDetails } from './organization-details'
import { OrganizationWorkspace } from './organization-workspace'
import { OrganizationWorkspaceShell } from './organization-workspace-shell'
import { TeamScreen } from './team-screen'
import {
  setupWindowReady,
  setupWindowState,
  windowAnswer,
  windowEcho,
  windowMembership,
  windowOrganization,
  windowOrganizationId,
  windowPath,
  windowTeam,
  type SetupWindowState,
} from '@/lib/setup-window'
import { answerStudioApiFromMemory, type OrganizationMembershipPage } from '@/lib/studio-api'
import { studioQueryKeys } from '@/lib/studio-query'

/**
 * Studio inside the window of the setup: the real shell and the real screens, drawn from
 * `lib/setup-window`. The questions beside it say what to show; it answers to no one else.
 */
export function SetupWindow() {
  const queryClient = useQueryClient()
  const [state, setState] = useState<SetupWindowState>()
  const latest = useRef<SetupWindowState | undefined>(undefined)

  useEffect(() => {
    if (window.parent === window) return
    answerStudioApiFromMemory((path) => {
      const { status, body } = latest.current
        ? windowAnswer(path, latest.current, new Date())
        : { status: 404, body: {} }
      return Response.json(body, { status })
    })

    function hear(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== window.parent) return
      const next = setupWindowState(event.data)
      if (!next) return
      latest.current = next
      if (next.screen !== 'sample') {
        // Written into the reads already on screen, so each letter lands without a reload.
        const id = windowOrganizationId(next)
        queryClient.setQueryData(studioQueryKeys.organization(id), windowOrganization(next))
        queryClient.setQueriesData<InfiniteData<OrganizationMembershipPage>>(
          { queryKey: studioQueryKeys.organizationMembershipsRoot(id) },
          (read) =>
            read && {
              ...read,
              pages: read.pages.map((page) => ({ ...page, data: windowTeam(next) })),
            },
        )
      }
      setState(next)
    }

    window.addEventListener('message', hear)
    window.parent.postMessage(setupWindowReady, window.location.origin)
    return () => window.removeEventListener('message', hear)
  }, [queryClient])

  const membership = useMemo(() => (state ? windowMembership(state) : undefined), [state])
  if (!state || !membership) return null

  return (
    <StaticOrganizationContext membership={membership}>
      <SetupSceneEcho words={windowEcho(state)}>
        <OrganizationWorkspaceShell pathname={windowPath(state)}>
          {state.screen === 'organization' ? (
            <OrganizationDetails />
          ) : state.screen === 'team' ? (
            <TeamScreen />
          ) : (
            <OrganizationWorkspace key={membership.organization_id} />
          )}
        </OrganizationWorkspaceShell>
      </SetupSceneEcho>
    </StaticOrganizationContext>
  )
}
