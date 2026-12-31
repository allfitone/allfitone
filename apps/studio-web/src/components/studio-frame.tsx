import { Card, CardContent } from '@allfitone/react/components/card'
import {
  SetupHeader,
  SetupMain,
  SetupShell,
  SetupStage,
} from '@allfitone/react/components/setup-shell'
import { Spinner } from '@allfitone/react/components/spinner'
import type { ReactNode } from 'react'

import { LogoutForm } from './logout-form'
import { StudioWordmark } from './studio-wordmark'

/** The page around a form or a notice that comes before a workspace. */
export function StudioFrame({
  children,
  showLogout = true,
}: {
  children: ReactNode
  showLogout?: boolean
}) {
  return (
    <SetupShell data-studio-canvas>
      <SetupHeader data-studio-header>
        <StudioWordmark />
        {showLogout ? (
          <div data-studio-header-actions>
            {/* Setup runs on a gradient, where a transparent control has no edge of
                its own — the same reason the privacy control got a surface. */}
            <LogoutForm variant="secondary" />
          </div>
        ) : null}
      </SetupHeader>
      <SetupMain>
        <SetupStage data-studio-stage>{children}</SetupStage>
      </SetupMain>
    </SetupShell>
  )
}

const LOADING_LABEL = 'Preparando tu espacio…'

/**
 * The card with no chrome around it, for a wait that has none to show yet.
 * A route whose fallback sits above the workspace shell has no header of its
 * own, and borrowing the setup frame's announces one that is replaced a moment
 * later.
 */
export function LoadingCard({ label = LOADING_LABEL }: { label?: string }) {
  return (
    <div data-studio-loading-overlay>
      <Card data-studio-loading>
        <CardContent data-studio-loading-body role="status" aria-live="polite">
          <Spinner role={undefined} aria-hidden="true" />
          <p>{label}</p>
        </CardContent>
      </Card>
    </div>
  )
}

/** The same card inside the setup frame, for the waits that happen during setup. */
export function LoadingStage({ label = LOADING_LABEL }: { label?: string }) {
  return (
    <StudioFrame showLogout={false}>
      <LoadingCard label={label} />
    </StudioFrame>
  )
}
