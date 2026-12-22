'use client'

/**
 * TECH-403 — letting a gym created in Studio take clients, from the gym's own file.
 *
 * **It sits above the tabs while the gym waits**, because that is the one decision the
 * file asks for. Once the gym is activated it shrinks to a line saying when.
 *
 * **It asks before letting anyone in.** Anybody can create a gym in Studio under any
 * name, and the copy beside the button says so; the rules are in
 * `organization-activation.ts`.
 *
 * **A lost answer never decides twice.** The command is kept until an answer arrives,
 * so retrying after a network failure replays it.
 */

import { Alert, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import { Button } from '@allfitone/react/components/button'
import { Card, CardContent, CardHeader, CardTitle } from '@allfitone/react/components/card'
import { useRef, useState } from 'react'

import {
  BackofficeApiError,
  BackofficeNetworkError,
  backofficeApi,
  newBackofficeCommand,
  type BackofficeCommand,
  type OrganizationActivation as Activation,
} from '@/lib/backoffice-api'
import {
  ACTIVATION_OUTCOME,
  WHAT_ACTIVATING_DOES,
  activationMessage,
  activationState,
  showsActivation,
} from '@/lib/organization-activation'

import { ConfirmAction } from './confirm-action'

export function OrganizationActivationPanel({
  activation,
  onActivated,
}: {
  activation: Activation
  onActivated: (activation: Activation) => void
}) {
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [activated, setActivated] = useState(false)
  const pending = useRef<BackofficeCommand | null>(null)

  async function activate() {
    const command = pending.current ?? newBackofficeCommand()
    pending.current = command
    setBusy(true)
    setFailure(null)
    try {
      const saved = await backofficeApi.activateOrganization(activation.organization_id, command)
      pending.current = null
      setActivated(true)
      onActivated(saved)
    } catch (error) {
      if (error instanceof BackofficeApiError && error.status === 401) {
        window.location.assign('/')
        return
      }
      setFailure(
        error instanceof BackofficeNetworkError
          ? activationMessage('network-unavailable')
          : activationMessage(error instanceof BackofficeApiError ? error.code : 'unknown'),
      )
    } finally {
      setBusy(false)
    }
  }

  if (!showsActivation(activation)) return null

  return (
    <Card data-activation-panel>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Activación
        </CardTitle>
      </CardHeader>
      <CardContent data-card-body>
        <p data-activation-state>{activationState(activation)}</p>

        {activation.awaiting_activation ? (
          <>
            <p data-activation-does>{WHAT_ACTIVATING_DOES}</p>
            <div data-form-actions>
              <ConfirmAction
                trigger={<Button type="button" disabled={busy} data-activation-save />}
                label="Activar el gimnasio"
                tone="default"
                title="¿Activar este gimnasio?"
                confirmLabel="Activar"
                busyLabel="Activando…"
                keepLabel="Dejarlo esperando"
                busy={busy}
                onConfirm={activate}
              >
                {WHAT_ACTIVATING_DOES}
              </ConfirmAction>
            </div>
          </>
        ) : null}

        {activated ? (
          <Alert live="polite" variant="success" data-activation-outcome>
            <AlertTitle>Gimnasio activado</AlertTitle>
            <AlertDescription>{ACTIVATION_OUTCOME}</AlertDescription>
          </Alert>
        ) : null}

        {failure ? (
          <Alert live="assertive" variant="danger" data-activation-failure>
            <AlertTitle>No se pudo activar</AlertTitle>
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  )
}
