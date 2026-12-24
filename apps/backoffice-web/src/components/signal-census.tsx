'use client'

/**
 * `HU-BO-038` — what Spot's rules would open, before Spot tells anybody.
 *
 * The screen answers one question first, whether the thresholds are good enough to go on,
 * and then shows what the answer is made of: each rule against its limit, and the days that
 * were measured. Everything is a sum; no row leads to a person, so none is a link.
 */

import { Alert, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import { Badge } from '@allfitone/react/components/badge'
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
  BackofficeApiError,
  BackofficeNetworkError,
  backofficeApi,
  type SignalCensus,
} from '@/lib/backoffice-api'
import {
  VERDICTS,
  censusDay,
  censusHeadline,
  censusMessage,
  dayStanding,
  figure,
  ruleLabel,
  share,
  thresholdsPhrase,
} from '@/lib/signal-census'

import { PageHeader } from './page-header'
import { ScreenFailure, ScreenLoading } from './screen-state'

export function SignalCensusPanel() {
  const [census, setCensus] = useState<SignalCensus | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        setCensus(await backofficeApi.signalCensus(controller.signal))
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
        title="No se pudieron leer las señales"
        message={censusMessage(failure)}
        onRetry={() => {
          setFailure(null)
          setAttempt((current) => current + 1)
        }}
      />
    )
  }
  if (!census) return <ScreenLoading />

  const headline = censusHeadline(census)
  const { summary } = census
  const within = census.rules.filter((rule) => rule.verdict === 'met').length

  return (
    <div data-signal-census>
      <PageHeader description="Cuántas señales abriría Spot entre quienes tienen Allfit Pro, contadas cada día. Sirve para ajustar los umbrales antes de avisarle a alguien: son sumas, y nadie recibe nada por ellas." />

      <Alert live="polite" variant={headline.variant} data-census-headline>
        <AlertTitle>{headline.title}</AlertTitle>
        <AlertDescription>{headline.detail}</AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Lo que hace falta para avanzar
          </CardTitle>
        </CardHeader>
        <CardContent data-card-body>
          <div data-business-metrics>
            <Figure
              name="days"
              label="Días medidos"
              value={`${summary.days_counted} de ${census.days_needed}`}
              note={`Con ${census.minimum_aggregate} personas o más con Allfit Pro.`}
            />
            <Figure
              name="average"
              label="Señales por persona y semana"
              value={figure(summary.signals_per_person_week)}
              note={`En promedio, ${figure(census.signals_per_person_week_limit)} como máximo.`}
            />
            <Figure
              name="rules"
              label="Señales dentro del límite"
              value={summary.verdict === 'waiting' ? '—' : `${within} de ${census.rules.length}`}
              note={`Ninguna debe abrirse en una semana para más del ${share(census.people_share_limit)} de las personas.`}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Por tipo de señal
          </CardTitle>
          <CardDescription>
            «Peor semana» es a qué parte de las personas les salió esa señal en los siete días en
            que más salió.
          </CardDescription>
        </CardHeader>
        <CardContent data-card-body>
          <Table scrollAreaLabel="Señales por tipo">
            <TableHeader>
              <TableRow>
                <TableHead>Señal</TableHead>
                <TableHead align="end">Por persona y semana</TableHead>
                <TableHead align="end">Peor semana</TableHead>
                <TableHead align="end">La tienen ahora</TableHead>
                <TableHead>Estado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {census.rules.map((rule) => {
                const phrase = thresholdsPhrase(rule.kind, rule.thresholds)
                const verdict = VERDICTS[rule.verdict]
                return (
                  <TableRow key={rule.kind} data-census-kind={rule.kind}>
                    <TableCell>
                      <div data-census-rule>
                        <strong>{ruleLabel(rule.kind)}</strong>
                        {phrase ? <span>{phrase}</span> : null}
                      </div>
                    </TableCell>
                    <TableCell align="end" numeric>
                      {figure(rule.signals_per_person_week)}
                    </TableCell>
                    <TableCell align="end" numeric>
                      {share(rule.people_share_most)}
                    </TableCell>
                    <TableCell align="end" numeric>
                      {figure(rule.people_open)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={verdict.variant}>{verdict.label}</Badge>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {census.days.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Por día
            </CardTitle>
            <CardDescription>
              «Activas» son las que entrenaron o registraron una comida en las cuatro semanas
              anteriores. Con menos de {census.minimum_aggregate} personas el día no publica cifras.
            </CardDescription>
          </CardHeader>
          <CardContent data-card-body>
            <Table scrollAreaLabel="Señales por día">
              <TableHeader>
                <TableRow>
                  <TableHead>Día</TableHead>
                  <TableHead align="end">Con Allfit Pro</TableHead>
                  <TableHead align="end">Activas</TableHead>
                  <TableHead align="end">Con alguna señal</TableHead>
                  <TableHead align="end">Señales nuevas</TableHead>
                  <TableHead>Para las dos semanas</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {census.days.map((day) => (
                  <TableRow key={day.census_on} data-census-day={day.census_on}>
                    <TableCell>
                      {censusDay(day.census_on)}
                      {day.people_unread > 0 ? (
                        <div data-census-unread>Sin poder leer: {figure(day.people_unread)}</div>
                      ) : null}
                    </TableCell>
                    <TableCell align="end" numeric>
                      {figure(day.people_evaluated)}
                    </TableCell>
                    <TableCell align="end" numeric>
                      {figure(day.people_active)}
                    </TableCell>
                    <TableCell align="end" numeric>
                      {figure(day.people_open)}
                    </TableCell>
                    <TableCell align="end" numeric>
                      {figure(day.signals_opened)}
                    </TableCell>
                    <TableCell>{dayStanding(day)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}

function Figure({
  name,
  label,
  value,
  note,
}: {
  name: string
  label: string
  value: string
  note: string
}) {
  return (
    <div data-business-metric={name}>
      <div data-business-body>
        <h3 data-business-label>{label}</h3>
        <p data-business-value>{value}</p>
        <p data-business-note>{note}</p>
      </div>
    </div>
  )
}

function failureCode(error: unknown): string {
  if (error instanceof BackofficeNetworkError) return 'network-unavailable'
  if (error instanceof BackofficeApiError) return error.code
  return 'upstream-unavailable'
}
