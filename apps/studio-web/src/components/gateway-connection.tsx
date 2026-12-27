'use client'

/**
 * The Mercado Pago block of Cobros (`HU-STUDIO-073`) and the notice of how connecting went.
 *
 * Connecting is a plain form POST to the API, as signing out is: the API checks the exact
 * `Origin` and sends the browser on to Mercado Pago with a 303, so no script holds the flow.
 * The status is read from `OP-PAY-001` (`none`, `connected`, `revoked`), never the account.
 * Disconnecting is the owner's alone and only revokes; it sits behind the same `AlertDialog`
 * the other destructive actions of Studio use. Rules and wording live in `@/lib/gateway-connection`.
 */

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@allfitone/react/components/alert-dialog'
import { Alert, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import { Badge } from '@allfitone/react/components/badge'
import { Button } from '@allfitone/react/components/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@allfitone/react/components/card'
import { toast } from '@allfitone/react/components/sonner'
import { Spinner } from '@allfitone/react/components/spinner'
import { Text } from '@allfitone/react/components/text'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'

import { useStudioSessionMutation } from './studio-query-provider'
import {
  GATEWAY_QUERY,
  gatewayDisconnectFailure,
  gatewayNotice,
  gatewayOutcomeFromQuery,
  gatewayStartUrl,
} from '@/lib/gateway-connection'
import { formatDay } from '@/lib/organization-billing'
import { StudioApiError, studioApi, type GatewayConnectionStatus } from '@/lib/studio-api'
import {
  gatewayConnectionQueryOptions,
  isStudioQuerySessionCancelled,
  studioQueryKeys,
} from '@/lib/studio-query'

/** Read once, then dropped from the address so a reload does not repeat it. */
export function GatewayReturnNotice({ organizationName }: { organizationName: string }) {
  const searchParams = useSearchParams()
  const [outcome] = useState(() => gatewayOutcomeFromQuery(searchParams.get(GATEWAY_QUERY)))

  useEffect(() => {
    const url = new URL(window.location.href)
    if (!url.searchParams.has(GATEWAY_QUERY)) return
    url.searchParams.delete(GATEWAY_QUERY)
    window.history.replaceState(window.history.state, '', url)
  }, [])

  if (!outcome) return null
  const notice = gatewayNotice(outcome, organizationName)
  return (
    <Alert variant={notice.variant} live="polite" data-gateway-notice={outcome}>
      <AlertTitle>{notice.title}</AlertTitle>
      <AlertDescription>{notice.description}</AlertDescription>
    </Alert>
  )
}

function GatewayStatusBadge({ status }: { status: GatewayConnectionStatus['status'] }) {
  if (status === 'connected') return <Badge variant="success">Conectado</Badge>
  if (status === 'revoked') return <Badge variant="secondary">Desconectado</Badge>
  return <Badge variant="outline">Sin conectar</Badge>
}

export function GatewayConnectionCard({
  organizationId,
  organizationName,
  canConnect,
}: {
  organizationId: string
  organizationName: string
  canConnect: boolean
}) {
  const statusQuery = useQuery(gatewayConnectionQueryOptions(organizationId))
  const [confirming, setConfirming] = useState(false)
  const status = statusQuery.data?.status
  const connected = status === 'connected'

  return (
    <Card data-gateway-connection data-gateway-status={status ?? 'unknown'}>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Cuenta de Mercado Pago
        </CardTitle>
        <CardDescription>
          Los pagos de los planes de {organizationName} van directo a su propia cuenta de Mercado
          Pago. Allfit no recibe ese dinero ni guarda datos de tarjeta.
        </CardDescription>
        {status ? (
          <CardAction data-gateway-status-badge>
            <GatewayStatusBadge status={status} />
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {statusQuery.isError ? (
          <Alert variant="warning" data-gateway-status-error>
            <AlertTitle>No pudimos leer el estado de la cuenta</AlertTitle>
            <AlertDescription>
              Recarga la página para saber si Mercado Pago está conectado.
            </AlertDescription>
          </Alert>
        ) : null}
        {connected && statusQuery.data?.connected_at ? (
          <p data-gateway-connected-since>
            Conectada desde el {formatDay(statusQuery.data.connected_at)}. Los pagos de los planes
            presenciales llegan a esa cuenta.
          </p>
        ) : null}
        {status === 'revoked' ? (
          <p data-gateway-revoked>
            La cuenta se desconectó: nadie puede suscribirse a un plan hasta que se vuelva a
            conectar.
          </p>
        ) : null}
        {!connected && canConnect ? (
          <p>
            Conectarla te lleva a Mercado Pago para autorizar a Allfit One y te trae de vuelta aquí.
          </p>
        ) : null}
        {!canConnect ? (
          <p data-gateway-owner-only>
            Conectar o desconectar la cuenta de Mercado Pago corresponde al propietario de{' '}
            {organizationName}.
          </p>
        ) : null}
      </CardContent>
      {canConnect && status ? (
        <CardFooter>
          {connected ? (
            <Button
              variant="outline"
              onClick={() => setConfirming(true)}
              data-gateway-disconnect-action
            >
              Desconectar
            </Button>
          ) : (
            <form action={gatewayStartUrl(studioApi.apiUrl, organizationId)} method="post">
              <Button type="submit" data-gateway-connect-action>
                Conectar Mercado Pago
              </Button>
            </form>
          )}
        </CardFooter>
      ) : null}
      {canConnect ? (
        <GatewayDisconnectDialog
          organizationId={organizationId}
          organizationName={organizationName}
          open={confirming}
          onOpenChange={setConfirming}
        />
      ) : null}
    </Card>
  )
}

function GatewayDisconnectDialog({
  organizationId,
  organizationName,
  open,
  onOpenChange,
}: {
  organizationId: string
  organizationName: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [failure, setFailure] = useState<string>()

  const disconnect = useStudioSessionMutation({
    mutationFn: (_: void, signal) => studioApi.disconnectGateway(organizationId, signal),
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: studioQueryKeys.gatewayConnection(organizationId),
      })
    },
  })

  async function confirm() {
    setFailure(undefined)
    try {
      await disconnect.mutateAsync()
      onOpenChange(false)
      toast.success('Mercado Pago quedó desconectado.')
    } catch (caught) {
      if (isStudioQuerySessionCancelled(caught)) return
      setFailure(gatewayDisconnectFailure(caught instanceof StudioApiError ? caught.status : 0))
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        // Closing mid-flight would hide a request that is still going to land.
        if (disconnect.isPending) return
        onOpenChange(next)
        if (!next) setFailure(undefined)
      }}
    >
      <AlertDialogContent data-gateway-disconnect-dialog>
        <AlertDialogHeader>
          <AlertDialogTitle>Desconectar Mercado Pago</AlertDialogTitle>
          <AlertDialogDescription>
            <b>Nadie podrá suscribirse</b> a los planes de {organizationName} hasta que se vuelva a
            conectar una cuenta.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul data-billing-consequence-list>
          <Text as="li" size="sm">
            Allfit deja de usar la autorización de esa cuenta en el acto.
          </Text>
          <Text as="li" size="sm">
            Lo que ya se cobró no cambia, y no se toca nada en Mercado Pago.
          </Text>
          <Text as="li" size="sm">
            Se puede volver a conectar cuando quieras.
          </Text>
        </ul>

        {failure ? (
          <Alert variant="danger" live="assertive" data-gateway-disconnect-error>
            <AlertTitle>No se desconectó</AlertTitle>
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={disconnect.isPending}>
            Mantenerla conectada
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={disconnect.isPending}
            onClick={(event) => {
              event.preventDefault()
              void confirm()
            }}
          >
            {disconnect.isPending ? <Spinner label="Desconectando la cuenta" /> : null}
            {disconnect.isPending ? 'Desconectando…' : 'Desconectar ahora'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
