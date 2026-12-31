'use client'

import { Alert, AlertAction, AlertTitle } from '@allfitone/react/components/alert'
import { Button } from '@allfitone/react/components/button'
import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'

import type { Dictionary } from '@/content'
import { readSessionEndNotice, withoutSessionEndNotice } from '@/lib/session-close'

import { useSessionClose } from './session-guard'

/** The previous session is still waiting to be closed, and this is how to try again. */
export function UnfinishedCloseNotice({ copy }: { copy: Dictionary }) {
  const { state, retry } = useSessionClose()
  if (state === 'settled') return null
  const text = copy.signIn
  const retrying = state === 'retrying'
  return (
    <Alert variant="warning" live="polite" data-session-notice="unfinished">
      <AlertTitle>{text.ended.unfinished}</AlertTitle>
      <AlertAction>
        <Button type="button" variant="outline" size="sm" disabled={retrying} onClick={retry}>
          {retrying ? text.working : text.ended.retry}
        </Button>
      </AlertAction>
    </Alert>
  )
}

/** Why the sign-in screen appeared when nobody asked for it. */
export function SessionEndReason({ copy }: { copy: Dictionary }) {
  // Only the reason depends on the address, so only it waits for the client.
  return (
    <Suspense fallback={null}>
      <ReasonFromAddress copy={copy} />
    </Suspense>
  )
}

/** Read once, then dropped from the address bar so a reload does not repeat it. */
function ReasonFromAddress({ copy }: { copy: Dictionary }) {
  const searchParams = useSearchParams()
  const { state } = useSessionClose()
  const [reason] = useState(() => readSessionEndNotice(searchParams))

  useEffect(() => {
    if (!reason) return
    window.history.replaceState(
      window.history.state,
      '',
      withoutSessionEndNotice(window.location.href),
    )
  }, [reason])

  // A session still waiting to be closed is the news; why it ended can wait.
  if (!reason || state !== 'settled') return null
  return (
    <p role="status" data-sign-in-sub data-session-notice={reason}>
      {copy.signIn.ended[reason]}
    </p>
  )
}
