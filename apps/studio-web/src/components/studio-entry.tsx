'use client'

import { Alert, AlertAction, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import { Button } from '@allfitone/react/components/button'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import { MembershipSelector } from './membership-selector'
import { useStudioEntryContext } from './studio-entry-context'
import { LoadingStage, StudioFrame } from './studio-frame'
import { StudioSetup } from './studio-setup'
import { useAnnouncedWait } from '@/lib/announced-wait'
import { resolveMembershipDestination } from '@/lib/membership-routing'
import { readPendingInvitationToken } from '@/lib/invitation-token'
import { returnBelongsTo, takeReturn } from '@/lib/historical-return'
import { studioSessionConfirmedEnded } from '@/lib/session-activity'
import {
  StudioApiError,
  newCommand,
  studioApi,
  type Membership,
  type OnboardingAttempt,
} from '@/lib/studio-api'

type FlowState =
  | { kind: 'loading' }
  | { kind: 'access' }
  | { kind: 'setup'; attempt: OnboardingAttempt | undefined; knownName: string | null }
  | { kind: 'select'; memberships: Membership[] }
  | { kind: 'error'; message: string }

export function StudioEntry() {
  const router = useRouter()
  const entryContext = useStudioEntryContext()
  const [flow, setFlow] = useState<FlowState>({ kind: 'loading' })
  const bootstrapStarted = useRef(false)

  /** Opens the space this person belongs to. False when there is none yet. */
  const enterMembership = useCallback(
    (memberships: Membership[]): boolean => {
      // A historical access case asked for a fresh sign-in; this brings the person back to it.
      const back = takeReturn(Date.now())
      if (
        back &&
        returnBelongsTo(
          back,
          memberships.map((membership) => membership.organization_id),
        )
      ) {
        router.replace(back)
        return true
      }
      const destination = resolveMembershipDestination(memberships)
      if (destination.kind === 'organization') {
        router.replace(`/organizations/${destination.organizationId}`)
        return true
      }
      if (destination.kind === 'select') {
        setFlow({ kind: 'select', memberships: destination.memberships })
        return true
      }
      return false
    },
    [router],
  )

  /** Someone waiting for a team asks again; with one, this leaves for it. */
  const checkInvitations = useCallback(async () => {
    try {
      const context = await studioApi.entryContext()
      entryContext.storeEntry(context)
      return enterMembership(context.memberships)
    } catch (caught) {
      if (!(caught instanceof StudioApiError) || caught.status !== 401) throw caught
      setFlow({ kind: 'access' })
      return true
    }
  }, [enterMembership, entryContext])

  /** While the window opens, what the workspace needs to paint at once. */
  const prepareWorkspace = useCallback(
    async (organizationId: string) => {
      router.prefetch(`/organizations/${organizationId}`)
      try {
        entryContext.storeMemberships((await studioApi.memberships()).items)
      } catch {
        // The workspace asks for them itself and says what happened.
      }
    },
    [entryContext, router],
  )

  const bootstrap = useCallback(async () => {
    setFlow({ kind: 'loading' })
    if (readPendingInvitationToken()) {
      router.replace('/invitations')
      return
    }
    // The guard has already had a 401 answered for this session. Asking again would add
    // a round trip behind a loading screen to reach the screen we know is coming. This
    // stays below the invitation check: a pending invitation outlives the session.
    if (studioSessionConfirmedEnded()) {
      setFlow({ kind: 'access' })
      return
    }
    try {
      const context = await studioApi.entryContext()
      entryContext.storeEntry(context)
      const knownName = context.identity.name
      if (context.registration_status === 'incomplete') {
        const attempt = await studioApi.startAttempt(newCommand())
        setFlow({ kind: 'setup', attempt, knownName })
        return
      }
      if (!enterMembership(context.memberships)) {
        setFlow({ kind: 'setup', attempt: undefined, knownName })
      }
    } catch (caught) {
      if (caught instanceof StudioApiError && caught.status === 401) {
        setFlow({ kind: 'access' })
        return
      }
      setFlow({
        kind: 'error',
        message:
          caught instanceof StudioApiError && caught.status === 503
            ? 'El servicio de identidad no está disponible en este momento.'
            : 'No pudimos determinar el estado de tu cuenta.',
      })
    }
  }, [enterMembership, entryContext, router])

  useEffect(() => {
    if (bootstrapStarted.current) return
    bootstrapStarted.current = true
    void bootstrap()
  }, [bootstrap])

  const announceWait = useAnnouncedWait(flow.kind === 'loading')

  // Signed out, this entry has nothing to show: the landing is the way in. The
  // guard usually leaves first on the 401; this covers what it did not see.
  useEffect(() => {
    if (flow.kind === 'access') window.location.replace('/')
  }, [flow.kind])

  if (flow.kind === 'loading') return announceWait ? <LoadingStage /> : null
  if (flow.kind === 'access') return null
  if (flow.kind === 'setup') {
    return (
      <StudioSetup
        attempt={flow.attempt}
        knownName={flow.knownName}
        onOpened={(space) => void prepareWorkspace(space.id)}
        onEnter={(space) => router.replace(`/organizations/${space.id}`)}
        onCheckInvitations={checkInvitations}
        onSessionExpired={() => setFlow({ kind: 'access' })}
      />
    )
  }
  if (flow.kind === 'select') {
    return (
      <MembershipSelector
        memberships={flow.memberships}
        onSelect={(organizationId) => router.replace(`/organizations/${organizationId}`)}
      />
    )
  }
  // The bootstrap call is what decides which entry screen to show, so when it
  // fails Studio knows nothing about this person, least of all that they are new.
  return (
    <StudioFrame showLogout={false}>
      <div data-studio-error-stage>
        <Alert variant="danger" live="assertive">
          {/* This stage replaces the page, so its title is the page heading. */}
          <AlertTitle role="heading" aria-level={1}>
            No pudimos abrir Studio
          </AlertTitle>
          <AlertDescription>{flow.message}</AlertDescription>
          <AlertAction>
            <Button onClick={() => void bootstrap()}>Reintentar</Button>
          </AlertAction>
        </Alert>
      </div>
    </StudioFrame>
  )
}
