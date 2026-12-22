'use client'

/**
 * `HU-BO-030` — who from the team looked at whose data.
 *
 * Four decisions, and none of them is layout.
 *
 * **An incomplete answer never looks complete.** The server removes the records
 * belonging to break-glass windows this auditor requested or approved, and says
 * how many. The screen states that number next to the list, including — especially
 * — when the list is empty. An auditor who cannot see it reports "nobody looked"
 * when somebody did, and it was them.
 *
 * **The log is not browsed.** It answers a question, so the screen asks for the
 * filter first and refuses an unfiltered query. Reading the whole log is not
 * auditing; it is looking through other people's access records, every one of
 * which is about a real person.
 *
 * **An exceptional access is not one row among many.** Break-glass is the row an
 * auditor is usually looking for, and it carries the basis for the read spelled
 * out rather than an enum name.
 *
 * **The record is not the content.** The log says somebody read
 * `nutrition.intake_entries`; it cannot say what they saw. The screen says so, so
 * nobody goes hunting for a detail view that does not and should not exist.
 *
 * The answer is one table row per access. A card per access, seven facts each, put
 * fifty accesses over several screens; an auditor reads them down a column.
 */

import { Alert, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import { Badge } from '@allfitone/react/components/badge'
import { Button } from '@allfitone/react/components/button'
import { MomentField } from './date-fields'
import { ScreenFailure, ScreenLoading } from './screen-state'
import { RecordId } from './record-id'

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@allfitone/react/components/card'
import { Field, FieldError, FieldGroup, FieldLabel } from '@allfitone/react/components/field'
import { Input } from '@allfitone/react/components/input'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@allfitone/react/components/table'
import { useState, type FormEvent } from 'react'

import {
  BackofficeApiError,
  BackofficeNetworkError,
  backofficeApi,
  type AccessEventPage,
} from '@/lib/backoffice-api'
import { formatInstant } from '@/lib/platform-access'
import {
  EMPTY_FILTERS,
  accessLogMessage,
  answerSentence,
  filterIssue,
  filterIssueMessage,
  hasWithheld,
  isExceptional,
  eventBasis,
  modeLabel,
  modeTone,
  resultLabel,
  toQuery,
  type AccessLogFilters,
  type FilterIssue,
} from '@/lib/access-log'
import { isRefusal } from '@/lib/screen-state'

type LoadState = 'idle' | 'loading' | 'ready' | 'failed'
type MoreState = 'idle' | 'loading' | 'failed'

export function AccessLog() {
  const [state, setState] = useState<LoadState>('idle')
  const [page, setPage] = useState<AccessEventPage | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [refused, setRefused] = useState(false)
  const [filters, setFilters] = useState<AccessLogFilters>(EMPTY_FILTERS)
  // Said under the field it is about; a query with no filter at all, at the foot.
  const [issue, setIssue] = useState<FilterIssue | null>(null)
  // The question the answer on screen was given for; the next page asks it again.
  const [asked, setAsked] = useState<ReturnType<typeof toQuery> | null>(null)
  const [more, setMore] = useState<MoreState>('idle')

  async function submit(event: FormEvent) {
    event.preventDefault()
    const broken = filterIssue(filters)
    setIssue(broken ?? null)
    if (broken) return
    setState('loading')
    setMore('idle')
    const query = toQuery(filters)
    try {
      setPage(await backofficeApi.accessEvents(query))
      setAsked(query)
      setState('ready')
    } catch (caught) {
      if (caught instanceof BackofficeApiError && caught.status === 401) {
        window.location.assign('/')
        return
      }
      setRefused(isRefusal(caught))
      setFailure(failureMessage(caught))
      setState('failed')
    }
  }

  async function readMore() {
    const cursor = page?.page.next_cursor
    if (!asked || !cursor) return
    setMore('loading')
    try {
      const next = await backofficeApi.accessEvents({ ...asked, cursor })
      setPage((current) => (current ? { ...next, items: [...current.items, ...next.items] } : next))
      setMore('idle')
    } catch (caught) {
      if (caught instanceof BackofficeApiError && caught.status === 401) {
        window.location.assign('/')
        return
      }
      setMore('failed')
    }
  }

  function update(field: keyof AccessLogFilters, value: string) {
    setFilters((current) => ({ ...current, [field]: value }))
  }

  return (
    <div data-access-log>
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Consultar el registro de accesos
          </CardTitle>
          <CardDescription>
            Quién del equipo miró los datos de quién, y cuándo. Muestra el registro del acceso,
            nunca lo que se leyó: eso no se guarda y no se puede recuperar desde aquí. El registro
            no se edita ni se borra.
          </CardDescription>
        </CardHeader>
        <CardContent data-card-body>
          <form onSubmit={submit} data-backoffice-form data-access-log-filters noValidate>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="al-actor">Integrante del equipo</FieldLabel>
                <Input
                  id="al-actor"
                  value={filters.actorPersonId}
                  onChange={(event) => update('actorPersonId', event.target.value)}
                  placeholder="019a9000-0000-7000-8000-000000000004"
                  autoComplete="off"
                  aria-invalid={issue === 'actor' ? true : undefined}
                  aria-describedby={issue === 'actor' ? 'al-actor-issue' : undefined}
                  disabled={state === 'loading'}
                />
                {issue === 'actor' ? (
                  <FieldError id="al-actor-issue">{filterIssueMessage(issue)}</FieldError>
                ) : null}
              </Field>
              <Field>
                <FieldLabel htmlFor="al-subject">Persona afectada</FieldLabel>
                <Input
                  id="al-subject"
                  value={filters.subjectPersonId}
                  onChange={(event) => update('subjectPersonId', event.target.value)}
                  placeholder="019a9000-0000-7000-8000-000000000006"
                  autoComplete="off"
                  aria-invalid={issue === 'subject' ? true : undefined}
                  aria-describedby={issue === 'subject' ? 'al-subject-issue' : undefined}
                  disabled={state === 'loading'}
                />
                {issue === 'subject' ? (
                  <FieldError id="al-subject-issue">{filterIssueMessage(issue)}</FieldError>
                ) : null}
              </Field>
              <MomentField
                id="al-from"
                legend="Desde"
                value={filters.from}
                onChange={(value) => update('from', value)}
                defaultTime="00:00"
                disabled={state === 'loading'}
              />
              <MomentField
                id="al-to"
                legend="Hasta"
                value={filters.to}
                onChange={(value) => update('to', value)}
                defaultTime="23:59"
                disabled={state === 'loading'}
              />
              {issue === 'range' || issue === 'unfiltered' ? (
                <FieldError data-access-log-filter-issue>{filterIssueMessage(issue)}</FieldError>
              ) : null}
              <div data-form-actions>
                <Button type="submit" disabled={state === 'loading'}>
                  Consultar
                </Button>
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      {state === 'loading' ? <ScreenLoading label="Consultando el registro" /> : null}

      {state === 'failed' ? (
        <ScreenFailure
          refused={refused}
          duties={['audit_platform_access']}
          title="No se pudo consultar el registro"
          message={failure ?? accessLogMessage('upstream-unavailable')}
        />
      ) : null}

      {state === 'ready' && page ? (
        <>
          {/* The whole answer, withheld records included, before any row. */}
          <Alert
            live="polite"
            variant={hasWithheld(page) ? 'warning' : 'info'}
            data-access-log-answer
          >
            <AlertTitle>
              {hasWithheld(page) ? 'Esta respuesta está incompleta' : 'Resultado de la consulta'}
            </AlertTitle>
            <AlertDescription>{answerSentence(page)}</AlertDescription>
          </Alert>

          {page.items.length > 0 ? (
            <Table scrollAreaLabel="Accesos registrados" data-access-log-table>
              <TableCaption>Accesos registrados</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Cuándo</TableHead>
                  <TableHead>Qué se leyó</TableHead>
                  <TableHead>Quién accedió</TableHead>
                  <TableHead>Sobre quién</TableHead>
                  <TableHead>Resultado</TableHead>
                  <TableHead>Qué autorizó la lectura</TableHead>
                  <TableHead>Propósito y permiso</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {page.items.map((event, index) => (
                  <TableRow
                    key={`${index}-${event.occurred_at}`}
                    data-access-log-entry
                    data-exceptional={isExceptional(event) ? 'true' : 'false'}
                  >
                    <TableCell>{formatInstant(event.occurred_at)}</TableCell>
                    <TableCell>
                      <code>{event.resource}</code>
                    </TableCell>
                    <TableCell>
                      {event.actor_person_id ? (
                        <RecordId id={event.actor_person_id} />
                      ) : (
                        'Asistente'
                      )}
                    </TableCell>
                    <TableCell>
                      {event.subject_person_id ? (
                        <RecordId id={event.subject_person_id} />
                      ) : (
                        'Sin persona afectada'
                      )}
                    </TableCell>
                    <TableCell>
                      <span id={`al-result-${index}`}>{resultLabel(event.result)}</span>
                    </TableCell>
                    <TableCell data-access-log-basis>
                      <Badge id={`al-mode-${index}`} variant={modeTone(event.access_mode)}>
                        {modeLabel(event.access_mode)}
                      </Badge>
                      <p>{eventBasis(event)}</p>
                    </TableCell>
                    <TableCell>
                      <span id={`al-purpose-${index}`}>{event.purpose}</span>
                      {event.scope_code ? (
                        <>
                          <br />
                          <span id={`al-scope-${index}`}>
                            {event.scope_code} · v{event.scope_version}
                          </span>
                        </>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : null}

          {more === 'failed' ? (
            <Alert live="polite" variant="warning" data-access-log-more-failure>
              <AlertTitle>No se pudieron leer los siguientes accesos</AlertTitle>
              <AlertDescription>
                Lo que ves sigue siendo correcto, pero no es todo. Reintenta antes de responder.
              </AlertDescription>
            </Alert>
          ) : null}

          {page.page.has_more ? (
            <div data-form-actions>
              <Button
                type="button"
                variant="outline"
                onClick={() => void readMore()}
                disabled={more === 'loading'}
                data-access-log-more
              >
                Ver más accesos
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  )
}

function failureMessage(error: unknown): string {
  if (error instanceof BackofficeNetworkError) return accessLogMessage('network-unavailable')
  if (error instanceof BackofficeApiError) return accessLogMessage(error.code)
  return accessLogMessage('upstream-unavailable')
}
