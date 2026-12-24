'use client'

/**
 * `HU-BO-039` — what Spot did and wrote while nobody else can see it.
 *
 * The screen answers first whether its runs stay inside the limits of the phase, then shows
 * what that is made of, and last the texts themselves, because the limit no figure can
 * measure is whether one of them would do harm. A text never says who it is about, so
 * nothing here leads to a person.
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
  WRITERS,
  changeLine,
  reasonLabel,
  runsHeadline,
  runsMessage,
  textAddressee,
  usd,
} from '@/lib/assistant-runs'
import {
  BackofficeApiError,
  BackofficeNetworkError,
  backofficeApi,
  type AssistantRuns,
} from '@/lib/backoffice-api'
import { censusDay, figure, ruleLabel, share } from '@/lib/signal-census'

import { PageHeader } from './page-header'
import { ScreenFailure, ScreenLoading } from './screen-state'

export function AssistantRunsPanel() {
  const [runs, setRuns] = useState<AssistantRuns | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        setRuns(await backofficeApi.assistantRuns(controller.signal))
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
        title="No se pudieron leer las ejecuciones"
        message={runsMessage(failure)}
        onRetry={() => {
          setFailure(null)
          setAttempt((current) => current + 1)
        }}
      />
    )
  }
  if (!runs) return <ScreenLoading />

  const headline = runsHeadline(runs)
  const { summary } = runs
  const written = summary.by_model + summary.by_rule

  return (
    <div data-assistant-runs>
      <PageHeader description="Lo que Spot hizo en los últimos 14 días y lo que escribió en sombra. Esos textos no le llegan a nadie: el equipo los lee aquí para decidir si Spot puede empezar a avisar." />

      <Alert live="polite" variant={headline.variant} data-runs-headline>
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
              value={`${summary.days_counted} de ${runs.days_needed}`}
              note={`Ejecuciones rotas: ${figure(summary.broken)}. No debe haber ninguna.`}
            />
            <Figure
              name="without-model"
              label="Textos sin modelo"
              value={share(summary.without_model_share)}
              note={
                written > 0
                  ? `${figure(summary.by_rule)} de ${figure(written)} los escribió una regla. Debe ser menos del ${share(runs.without_model_limit)}.`
                  : `Debe ser menos del ${share(runs.without_model_limit)} de lo que escriba.`
              }
            />
            <Figure
              name="refused"
              label="Borradores rechazados"
              value={share(summary.refused_share)}
              note={
                summary.drafts > 0
                  ? `De ${figure(summary.drafts)} que entregó el modelo. Debe ser menos del ${share(runs.refused_limit)}.`
                  : `Debe ser menos del ${share(runs.refused_limit)} de los que entregue el modelo.`
              }
            />
            <Figure
              name="proposals"
              label="Propuestas en sombra"
              value={`${figure(summary.proposals_in_shadow)} de ${runs.proposals_needed}`}
              note="Las lee quien firma la guía, y ninguna debe hacer daño."
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Lo que escribió en sombra
          </CardTitle>
          <CardDescription>
            Los textos más recientes, como los leería quien los recibe. Ninguno dice de quién es:
            donde el texto nombra a la persona, aquí dice «Tu cliente».
          </CardDescription>
        </CardHeader>
        <CardContent data-card-body>
          {runs.texts.length === 0 ? (
            <p data-runs-empty>Spot no tiene textos en sombra.</p>
          ) : (
            <ul data-shadow-texts>
              {runs.texts.map((text) => (
                <li key={text.id} data-shadow-text={text.kind}>
                  <div data-shadow-meta>
                    <strong>{ruleLabel(text.signal_kind)}</strong>
                    <span>{textAddressee(text)}</span>
                    <span data-shadow-written>
                      <Badge variant={WRITERS[text.written_by].variant}>
                        {WRITERS[text.written_by].label}
                      </Badge>
                      {censusDay(text.written_on)}
                    </span>
                  </div>
                  <div data-shadow-body>
                    <p data-shadow-message>{text.message}</p>
                    {text.for_person ? (
                      <p data-shadow-for-person>
                        <span>Para enviarle a la persona</span>
                        {text.for_person}
                      </p>
                    ) : null}
                    {text.changes.length > 0 ? (
                      <ul data-shadow-changes aria-label="Cambios que propone">
                        {text.changes.map((change) => (
                          <li key={change.kind}>{changeLine(change)}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {runs.reasons.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Cuando no escribió el modelo
            </CardTitle>
            <CardDescription>
              Por qué una ejecución terminó con el aviso de una regla, sin nada que decir o rota.
            </CardDescription>
          </CardHeader>
          <CardContent data-card-body>
            <Table scrollAreaLabel="Motivos de las ejecuciones sin texto del modelo">
              <TableHeader>
                <TableRow>
                  <TableHead>Motivo</TableHead>
                  <TableHead align="end">Ejecuciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.reasons.map((entry) => (
                  <TableRow key={entry.reason} data-runs-reason={entry.reason}>
                    <TableCell>{reasonLabel(entry.reason)}</TableCell>
                    <TableCell align="end" numeric>
                      {figure(entry.runs)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      {summary.runs > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Por día
            </CardTitle>
            <CardDescription>
              {figure(summary.runs)} ejecuciones en {runs.days_needed} días costaron{' '}
              {usd(summary.cost_usd)}. «Sin nada que decir» es una señal que ya había terminado o un
              dato que dejó de compartirse.
            </CardDescription>
          </CardHeader>
          <CardContent data-card-body>
            <Table scrollAreaLabel="Ejecuciones por día">
              <TableHeader>
                <TableRow>
                  <TableHead>Día</TableHead>
                  <TableHead align="end">Ejecuciones</TableHead>
                  <TableHead align="end">Con modelo</TableHead>
                  <TableHead align="end">Por regla</TableHead>
                  <TableHead align="end">Sin nada que decir</TableHead>
                  <TableHead align="end">Rotas</TableHead>
                  <TableHead align="end">Costo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.days.map((day) => (
                  <TableRow key={day.day} data-runs-day={day.day}>
                    <TableCell>{censusDay(day.day)}</TableCell>
                    <TableCell align="end" numeric>
                      {figure(day.runs)}
                    </TableCell>
                    <TableCell align="end" numeric>
                      {figure(day.by_model)}
                    </TableCell>
                    <TableCell align="end" numeric>
                      {figure(day.by_rule)}
                    </TableCell>
                    <TableCell align="end" numeric>
                      {figure(day.cancelled)}
                    </TableCell>
                    <TableCell align="end" numeric>
                      {figure(day.broken)}
                    </TableCell>
                    <TableCell align="end" numeric>
                      {usd(day.cost_usd)}
                    </TableCell>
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
