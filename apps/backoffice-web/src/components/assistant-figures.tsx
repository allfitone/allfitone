'use client'

/**
 * `HU-BO-040` — how Spot is doing with what it already tells people.
 *
 * The screen answers first the only question that has a goal, whether half of what is
 * decided is confirmed, then shows the five figures of everybody, and last the same five
 * for each side and each kind of signal. Every figure is a sum, so nothing here leads to a
 * person, and a line with too few people behind it shows none.
 */

import { Alert, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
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

import {
  duration,
  figuresHeadline,
  figuresMessage,
  figuresRows,
  fiveFigures,
  type AssistantFigures,
} from '@/lib/assistant-figures'
import { BackofficeApiError, BackofficeNetworkError, backofficeApi } from '@/lib/backoffice-api'
import { figure, share } from '@/lib/signal-census'

import { AssistantSpendCard } from './assistant-spend'
import { PageHeader } from './page-header'
import { ScreenFailure, ScreenLoading } from './screen-state'

export function AssistantFiguresPanel() {
  const [figures, setFigures] = useState<AssistantFigures | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        setFigures(await backofficeApi.assistantFigures(controller.signal))
      } catch (error) {
        if (controller.signal.aborted) return
        if (error instanceof BackofficeApiError && error.status === 401) {
          window.location.assign('/')
          return
        }
        setFailure(failureCode(error))
      }
    })()
    return () => controller.abort()
  }, [attempt])

  if (failure) {
    return (
      <ScreenFailure
        refused={failure === 'forbidden'}
        duties={['view_platform_metrics']}
        title="No se pudieron leer las cifras"
        message={figuresMessage(failure)}
        onRetry={() => {
          setFailure(null)
          setAttempt((current) => current + 1)
        }}
      />
    )
  }
  if (!figures) return <ScreenLoading />

  const headline = figuresHeadline(figures)

  return (
    <div data-assistant-figures>
      <PageHeader
        description={`Cómo le va a Spot con lo que ya le dice a la gente, en los últimos ${figures.window_days} días: qué hacen con sus propuestas y si sus notas sirven. Son sumas: ninguna cifra lleva a una persona.`}
      />

      <Alert live="polite" variant={headline.variant} data-figures-headline>
        <AlertTitle>{headline.title}</AlertTitle>
        <AlertDescription>{headline.detail}</AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Las cinco cifras
          </CardTitle>
          <CardDescription>
            De todas las personas y todos los profesionales. Solo la primera tiene meta.
          </CardDescription>
        </CardHeader>
        <CardContent data-card-body>
          <div data-business-metrics data-figures-five>
            {fiveFigures(figures.total, figures).map((tile) => (
              <div key={tile.name} data-business-metric={tile.name}>
                <div data-business-body>
                  <h3 data-business-label>{tile.label}</h3>
                  <p data-business-value>{tile.value}</p>
                  <p data-business-note>{tile.note}</p>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Por destinatario y señal
          </CardTitle>
          <CardDescription>
            Una línea con menos de {figures.minimum_aggregate} personas detrás no se publica, ni una
            que permitiría calcularla restando. «Vencidas» son las propuestas que nadie decidió a
            tiempo: no cuentan como decididas.
          </CardDescription>
        </CardHeader>
        <CardContent data-card-body>
          <Table scrollAreaLabel="Cifras por destinatario y señal">
            <TableHeader>
              <TableRow>
                <TableHead>Destinatario y señal</TableHead>
                <TableHead align="end">Decididas</TableHead>
                <TableHead align="end">Confirmadas</TableHead>
                <TableHead align="end">Sin ajustar</TableHead>
                <TableHead align="end">Tiempo</TableHead>
                <TableHead align="end">Mejoraron</TableHead>
                <TableHead align="end">Vencidas</TableHead>
                <TableHead align="end">Notas que sirven</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {figuresRows(figures).map(({ key, level, label, line }) => (
                <TableRow key={key} data-figures-row={key}>
                  <TableCell>
                    <div data-figures-line={level}>
                      {level === 'side' ? <strong>{label}</strong> : label}
                      {line.availability === 'below_threshold' ? (
                        <span>Grupo muy pequeño</span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell align="end" numeric>
                    {figure(line.decided)}
                  </TableCell>
                  <TableCell align="end" numeric>
                    {share(line.confirmed_share)}
                  </TableCell>
                  <TableCell align="end" numeric>
                    {share(line.unadjusted_share)}
                  </TableCell>
                  <TableCell align="end" numeric>
                    {duration(line.hours_to_decision)}
                  </TableCell>
                  <TableCell align="end" numeric>
                    {share(line.improved_share)}
                  </TableCell>
                  <TableCell align="end" numeric>
                    {figure(line.expired)}
                  </TableCell>
                  <TableCell align="end" numeric>
                    {share(line.useful_share)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <AssistantSpendCard />
    </div>
  )
}

function failureCode(error: unknown): string {
  if (error instanceof BackofficeNetworkError) return 'network-unavailable'
  if (error instanceof BackofficeApiError) return error.code
  return 'upstream-unavailable'
}
