'use client'

/**
 * `HU-BO-041` — what Spot spends on models: this month, today and the month before, by what it
 * was asked to do and by model, and how much each may spend in a day.
 *
 * It is a card of «Cifras de Spot» with a reading of its own, so that the figures and the bill
 * never wait for each other and one failing leaves the other on screen.
 */

import { Alert, AlertAction, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import { Button } from '@allfitone/react/components/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@allfitone/react/components/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@allfitone/react/components/table'
import { useEffect, useState } from 'react'

import { usd } from '@/lib/assistant-runs'
import {
  ceilingRows,
  modelName,
  monthName,
  roleName,
  spendMessage,
  spendTiles,
  type AssistantSpend,
} from '@/lib/assistant-spend'
import { BackofficeApiError, BackofficeNetworkError, backofficeApi } from '@/lib/backoffice-api'
import { figure } from '@/lib/signal-census'

import { ScreenLoading } from './screen-state'

export function AssistantSpendCard() {
  const [spend, setSpend] = useState<AssistantSpend | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        setSpend(await backofficeApi.assistantSpend(controller.signal))
      } catch (error) {
        if (controller.signal.aborted) return
        // The screen around it sends whoever has no session to the door.
        if (error instanceof BackofficeNetworkError) setFailure('network-unavailable')
        else setFailure(error instanceof BackofficeApiError ? error.code : 'upstream-unavailable')
      }
    })()
    return () => controller.abort()
  }, [attempt])

  return (
    <Card data-assistant-spend>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Lo que cuesta
        </CardTitle>
        <CardDescription>
          Lo que Allfit One paga por los modelos que usa Spot. El reconocimiento de comida por foto
          no está incluido: su costo se ve en la factura de AWS.
        </CardDescription>
      </CardHeader>
      <CardContent data-card-body>
        {failure ? (
          <Alert variant="warning" live="polite" data-spend-failure>
            <AlertTitle>No se pudo leer el gasto</AlertTitle>
            <AlertDescription>{spendMessage(failure)}</AlertDescription>
            <AlertAction>
              <Button
                variant="outline"
                onClick={() => {
                  setFailure(null)
                  setAttempt((current) => current + 1)
                }}
              >
                Reintentar
              </Button>
            </AlertAction>
          </Alert>
        ) : spend ? (
          <Spend spend={spend} />
        ) : (
          <ScreenLoading label="Cargando el gasto" />
        )}
      </CardContent>
    </Card>
  )
}

function Spend({ spend }: { spend: AssistantSpend }) {
  return (
    <>
      <div data-business-metrics>
        {spendTiles(spend).map((tile) => (
          <div key={tile.name} data-business-metric={`spend-${tile.name}`}>
            <div data-business-body>
              <h3 data-business-label>{tile.label}</h3>
              <p data-business-value>{tile.value}</p>
              <p data-business-note>{tile.note}</p>
            </div>
          </div>
        ))}
      </div>

      {spend.lines.length > 0 ? (
        <Table scrollAreaLabel="Gasto por función y modelo">
          <TableHeader>
            <TableRow>
              <TableHead>Función</TableHead>
              <TableHead>Modelo</TableHead>
              <TableHead align="end">Peticiones del mes</TableHead>
              <TableHead align="end">Hoy</TableHead>
              <TableHead align="end">{monthName(spend.month_starts_on)}</TableHead>
              <TableHead align="end">{monthName(spend.previous_month_starts_on)}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {spend.lines.map((line) => (
              <TableRow
                key={`${line.role}/${line.model}`}
                data-spend-row={`${line.role}/${line.model}`}
              >
                <TableCell>{roleName(line.role)}</TableCell>
                <TableCell>{modelName(line.model)}</TableCell>
                <TableCell align="end" numeric>
                  {figure(line.month_requests)}
                </TableCell>
                <TableCell align="end" numeric>
                  {usd(line.today_usd)}
                </TableCell>
                <TableCell align="end" numeric>
                  {usd(line.month_usd)}
                </TableCell>
                <TableCell align="end" numeric>
                  {usd(line.previous_month_usd)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}

      <section data-spend-ceilings aria-labelledby="spend-ceilings">
        <h3 id="spend-ceilings">Lo que puede gastar cada función en un día</h3>
        <dl>
          {ceilingRows(spend).map((row) => (
            <div key={row.role} data-spend-ceiling={row.role}>
              <dt>{row.label}</dt>
              <dd>{row.detail}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  )
}
