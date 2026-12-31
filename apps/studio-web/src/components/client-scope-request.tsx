'use client'

/**
 * Asking a client for more than she shares, from her card and from the screen
 * where the need shows up: `HU-STUDIO-095`.
 *
 * Three things this screen must not do.
 *
 * **It grants nothing.** Sending a request changes no permission. The panel
 * says so before the click and again while it waits, because a coach who reads
 * «pedido» as «concedido» will plan on something he does not have.
 *
 * **It writes none of what she reads.** The form sends categories and levels.
 * Her app shows the catalogue's own wording, frozen by the server, so there is
 * no field here for a message and there must not be one.
 *
 * **It never nudges.** Nothing here appears on the day's summary or counts as
 * pending work (`HU-STUDIO-081`, criterion 7). A coach asks because he opened
 * her card and decided to.
 *
 * Her card lists what she shares and leaves out what she does not
 * (`HU-STUDIO-083`), so this panel is closed at rest: the rest is named only
 * once the coach chooses to ask, and what he sees afterwards is his own request
 * and her answer to it.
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
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import { Badge } from '@allfitone/react/components/badge'
import { Button } from '@allfitone/react/components/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@allfitone/react/components/card'
import { Checkbox } from '@allfitone/react/components/checkbox'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@allfitone/react/components/field'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@allfitone/react/components/select'
import { Spinner } from '@allfitone/react/components/spinner'
import { Text } from '@allfitone/react/components/text'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, Fragment, useState } from 'react'

import { useStudioSessionMutation } from './studio-query-provider'
import { assignPermissionNote, type AssignPermission } from '@/lib/client-program-assignment'
import {
  answerLine,
  answeredOptions,
  askLine,
  askableScopes,
  askedLevelLabel,
  blockedScopes,
  defaultLevel,
  isBlocked,
  requestConsequences,
  requestDay,
  scopeName,
  scopeRequestBody,
  scopeRequestFailure,
  waitsFor,
  type ScopeAsk,
  type ScopeRequestDraft,
} from '@/lib/client-scope-request'
import { createCommandIntentManager } from '@/lib/command-intent'
import {
  newCommand,
  studioApi,
  type AccessLevel,
  type CommandHeaders,
  type InformationCategory,
  type RelationshipScopeRequestState,
  type ScopeCode,
  type ScopeRequestCreate,
} from '@/lib/studio-api'
import {
  isStudioForbidden,
  isStudioNotFound,
  isStudioQuerySessionCancelled,
  relationshipScopeRequestsQueryOptions,
  studioQueryKeys,
} from '@/lib/studio-query'

const TRAINING: ScopeCode = 'relationship_training'
const ASSIGNING_ASK: ScopeAsk = { scope_code: TRAINING, access_level: 'contribute' }
const LEVELS: readonly AccessLevel[] = ['read', 'contribute']

/**
 * The panel on her card: what waits, what she last answered, and the form.
 *
 * A caller who may not ask sees no panel at all rather than a disabled one. The
 * server is who knows (`403`), and a control that explains why it is off would
 * be describing his role on a screen about her.
 */
export function ClientScopeRequestPanel({
  organizationId,
  relationshipId,
  displayName,
  catalog,
}: {
  organizationId: string
  relationshipId: string
  displayName: string
  catalog: readonly InformationCategory[] | undefined
}) {
  const query = useQuery(relationshipScopeRequestsQueryOptions(organizationId, relationshipId))
  const sender = useScopeRequestSender(organizationId, relationshipId)
  const [draft, setDraft] = useState<ScopeRequestDraft>({})
  const [submitted, setSubmitted] = useState(false)
  const [open, setOpen] = useState(false)
  // Closed at rest: her card never lists what she does not share (`HU-STUDIO-083`).
  const [choosing, setChoosing] = useState(false)

  if (query.isPending) return null
  if (isStudioForbidden(query.error) || isStudioNotFound(query.error)) return null
  const state = query.data
  if (!state) return null

  const now = new Date()
  const askable = askableScopes(state, now)
  const blocked = blockedScopes(state, now)
  const body = scopeRequestBody(draft, state)
  const name = (code: ScopeCode) => scopeName(code, state, catalog)
  const shared = (code: ScopeCode) =>
    state.scopes.find((scope) => scope.scope_code === code)?.shared_access_level

  function toggle(code: ScopeCode, level: AccessLevel) {
    setDraft((previous) => {
      const { [code]: ticked, ...rest } = previous
      return ticked ? rest : { ...previous, [code]: level }
    })
    sender.clearFailure()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    if (body.scopes.length === 0) return
    sender.clearFailure()
    setOpen(true)
  }

  function close() {
    setChoosing(false)
    setSubmitted(false)
    setDraft({})
    sender.clearFailure()
  }

  async function confirm() {
    if (!(await sender.send(body))) return
    setOpen(false)
    close()
  }

  return (
    <Card id="scope-request" data-client-scope-request>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Pedirle algo más
        </CardTitle>
        <CardDescription>
          Si te hace falta algo que no te autorizó, se lo puedes pedir. Lo decide ella desde su app,
          y mientras no responda todo sigue igual.
        </CardDescription>
        {state.pending ? (
          <CardAction>
            <Badge variant="warning">Esperando su respuesta</Badge>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent data-client-scope-request-body>
        {state.pending ? (
          <div data-client-scope-request-waiting>
            <p>
              Se lo pediste el {requestDay(state.pending.requested_at)}. Tiene hasta el{' '}
              {requestDay(state.pending.expires_at)} para responder; si no responde, la solicitud
              vence y puedes volver a pedir.
            </p>
            <ul data-client-scope-request-lines>
              {state.pending.options.map((option) => (
                <Text as="li" size="sm" weight="medium" key={option.scope_code}>
                  {askLine(name(option.scope_code), option.access_level, shared(option.scope_code))}
                </Text>
              ))}
            </ul>
          </div>
        ) : (
          <>
            {state.last_answered ? <LastAnswer state={state} name={name} /> : null}

            {askable.length === 0 ? (
              <Text size="sm" color="muted" data-client-scope-request-nothing>
                {blocked.length > 0
                  ? 'Ahora mismo no hay nada que se le pueda pedir.'
                  : 'Ya te autorizó todo lo que se le puede pedir.'}
              </Text>
            ) : !choosing ? (
              <div data-card-footer-actions>
                <Button
                  variant="outline"
                  data-client-scope-request-open
                  onClick={() => setChoosing(true)}
                >
                  Elegir qué pedirle
                </Button>
              </div>
            ) : (
              <form data-studio-form onSubmit={submit} noValidate>
                <FieldSet>
                  <FieldLegend>Qué le quieres pedir</FieldLegend>
                  {askable.map((scope) => {
                    const level = draft[scope.scope_code]
                    const raise = scope.shared_access_level === 'read'
                    const summary = catalog?.find(
                      (category) => category.scope_code === scope.scope_code,
                    )?.summary
                    return (
                      <Fragment key={scope.scope_code}>
                        <Field orientation="horizontal">
                          <Checkbox
                            id={`ask-${scope.scope_code}`}
                            checked={Boolean(level)}
                            onCheckedChange={() => toggle(scope.scope_code, defaultLevel(scope))}
                          />
                          <FieldLabel htmlFor={`ask-${scope.scope_code}`}>
                            <span data-client-invitation-scope-text>
                              <strong>{name(scope.scope_code)}:</strong>{' '}
                              {raise
                                ? 'hoy solo lo puedes leer. Le pides poder registrar también.'
                                : (summary ?? scope.description)}
                            </span>
                          </FieldLabel>
                        </Field>
                        {level && scope.requestable_access_levels.length > 1 ? (
                          <Field data-client-scope-request-level-field>
                            <FieldLabel htmlFor={`ask-level-${scope.scope_code}`}>
                              Nivel que le pides
                            </FieldLabel>
                            <Select
                              value={level}
                              onValueChange={(value) => {
                                const next = LEVELS.find((candidate) => candidate === value)
                                if (!next) return
                                setDraft((previous) => ({
                                  ...previous,
                                  [scope.scope_code]: next,
                                }))
                              }}
                              items={scope.requestable_access_levels.map((candidate) => ({
                                value: candidate,
                                label: askedLevelLabel(candidate),
                              }))}
                            >
                              <SelectTrigger
                                id={`ask-level-${scope.scope_code}`}
                                data-studio-select-trigger
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent align="start">
                                {scope.requestable_access_levels.map((candidate) => (
                                  <SelectItem key={candidate} value={candidate}>
                                    {askedLevelLabel(candidate)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FieldDescription>
                              Registrar le permite a quien la atiende asignarle programas y dejarle
                              cambios en su plan.
                            </FieldDescription>
                          </Field>
                        ) : null}
                      </Fragment>
                    )
                  })}
                  {submitted && body.scopes.length === 0 ? (
                    <FieldError>Marca al menos un permiso para pedírselo.</FieldError>
                  ) : null}
                </FieldSet>
                <div data-card-footer-actions>
                  <Button type="submit" disabled={sender.pending}>
                    Revisar la solicitud
                  </Button>
                  <Button type="button" variant="outline" onClick={close}>
                    No pedir nada
                  </Button>
                </div>
              </form>
            )}

            {blocked.length > 0 && (choosing || askable.length === 0) ? (
              <Text size="sm" color="muted" data-client-scope-request-blocked>
                No se le puede pedir todavía, porque dijo que no o lo retiró hace menos de treinta
                días:{' '}
                {blocked
                  .map(
                    (scope) =>
                      `${name(scope.scope_code)} (desde el ${requestDay(scope.blocked_until ?? '')})`,
                  )
                  .join(', ')}
                .
              </Text>
            ) : null}
          </>
        )}
      </CardContent>

      <ScopeRequestConfirm
        open={open}
        onOpenChange={setOpen}
        displayName={displayName}
        lines={body.scopes.map((ask) =>
          askLine(name(ask.scope_code), ask.access_level, shared(ask.scope_code)),
        )}
        pending={sender.pending}
        failure={sender.failure}
        onConfirm={() => void confirm()}
      />
    </Card>
  )
}

/**
 * Her answer to the last request, category by category.
 *
 * Quiet on purpose: plain lines, not a banner. It stays until another request
 * is answered, and a banner that never leaves stops being read.
 */
function LastAnswer({
  state,
  name,
}: {
  state: RelationshipScopeRequestState
  name: (code: ScopeCode) => string
}) {
  const answered = state.last_answered
  if (!answered?.decided_at) return null
  const { accepted, declined } = answeredOptions(answered)
  return (
    <div data-client-scope-request-answer>
      <p>Respondió tu última solicitud el {requestDay(answered.decided_at)}.</p>
      <ul data-client-scope-request-lines>
        {[...accepted, ...declined].map((option) => (
          <Text as="li" size="sm" weight="medium" key={option.scope_code}>
            {answerLine(name(option.scope_code), option.access_level, option.decision)}
          </Text>
        ))}
      </ul>
    </div>
  )
}

/**
 * Where a coach meets the need: the programs screen, when he may not assign.
 *
 * `HU-STUDIO-046` criterion 1 already has it say which permission is missing.
 * This adds the way out, or says where the way out stands: already asked,
 * closed for now, or behind another request.
 *
 * While the state loads, or if the caller may not ask, it says what the screen
 * said before this existed. The explanation never waits on a second request.
 */
export function AssignPermissionAsk({
  organizationId,
  relationshipId,
  displayName,
  permission,
}: {
  organizationId: string
  relationshipId: string
  displayName: string
  permission: Exclude<AssignPermission, 'granted'>
}) {
  const query = useQuery(relationshipScopeRequestsQueryOptions(organizationId, relationshipId))
  const sender = useScopeRequestSender(organizationId, relationshipId)
  const [open, setOpen] = useState(false)

  const state = query.data
  const training = state?.scopes.find((scope) => scope.scope_code === TRAINING)
  const note = assignPermissionNote(permission)

  if (state?.pending && waitsFor(state, ASSIGNING_ASK)) {
    return (
      <Alert variant="info" live="polite" data-client-programs-permission-asked>
        <AlertTitle>Ya le pediste el permiso</AlertTitle>
        <AlertDescription>
          Se lo pediste el {requestDay(state.pending.requested_at)} y tiene hasta el{' '}
          {requestDay(state.pending.expires_at)} para responder. Cuando lo acepte en su app vas a
          poder asignarle un programa.
        </AlertDescription>
      </Alert>
    )
  }

  const blockedUntil = training && isBlocked(training, new Date()) ? training.blocked_until : null
  const canAsk =
    Boolean(training?.requestable_access_levels.includes('contribute')) &&
    !blockedUntil &&
    !state?.pending

  return (
    <>
      <Alert variant="warning" live="polite" data-client-programs-cannot-assign>
        <AlertTitle>No le puedes asignar un programa</AlertTitle>
        <AlertDescription>
          {note}
          {blockedUntil
            ? ` Dijo que no, o lo retiró, hace menos de treinta días: se lo puedes volver a pedir desde el ${requestDay(blockedUntil)}.`
            : state?.pending
              ? ' Ya hay otra solicitud esperando su respuesta; cuando responda se lo puedes pedir.'
              : ''}
        </AlertDescription>
        {canAsk ? (
          <AlertAction>
            <Button
              size="sm"
              variant="outline"
              data-client-programs-ask-permission
              onClick={() => {
                sender.clearFailure()
                setOpen(true)
              }}
            >
              Pedirle el permiso
            </Button>
          </AlertAction>
        ) : null}
      </Alert>

      <ScopeRequestConfirm
        open={open}
        onOpenChange={setOpen}
        displayName={displayName}
        lines={[
          askLine(
            training?.display_name ?? 'Entrenamiento',
            'contribute',
            training?.shared_access_level,
          ),
        ]}
        pending={sender.pending}
        failure={sender.failure}
        onConfirm={() => {
          void sender.send({ scopes: [ASSIGNING_ASK] }).then((sent) => {
            if (sent) setOpen(false)
          })
        }}
      />
    </>
  )
}

/** What is about to be asked and what asking does, before the click. */
function ScopeRequestConfirm({
  open,
  onOpenChange,
  displayName,
  lines,
  pending,
  failure,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  displayName: string
  lines: readonly string[]
  pending: boolean
  failure: string | undefined
  onConfirm: () => void
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-client-scope-request-dialog>
        <AlertDialogHeader>
          <AlertDialogTitle>Pedirle esto a {displayName}</AlertDialogTitle>
          <AlertDialogDescription>
            Pedir no te da nada todavía. Esto es lo que pasa al confirmar.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul data-client-scope-request-lines>
          {lines.map((line) => (
            <Text as="li" size="sm" weight="medium" key={line}>
              {line}
            </Text>
          ))}
        </ul>
        {requestConsequences(lines.length).map((line) => (
          <Text size="sm" color="muted" key={line} data-client-scope-request-consequence>
            {line}
          </Text>
        ))}
        {failure ? (
          <Alert variant="danger" live="assertive" data-client-scope-request-failure>
            <AlertTitle>No se le pidió nada</AlertTitle>
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>No pedir</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            onClick={(event) => {
              event.preventDefault()
              onConfirm()
            }}
          >
            {pending ? <Spinner label="Enviando la solicitud" /> : null}
            {pending ? 'Enviando…' : 'Pedírselo'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/**
 * Sends the command and refreshes what the screen knows afterwards, whether it
 * went through or not: a `409` means the state on screen was already old.
 *
 * The same request twice is one command, so a double click or a retry after a
 * lost answer cannot ask her twice.
 */
function useScopeRequestSender(organizationId: string, relationshipId: string) {
  const queryClient = useQueryClient()
  const [intents] = useState(() => createCommandIntentManager(newCommand))
  const [failure, setFailure] = useState<string>()

  const mutation = useStudioSessionMutation({
    mutationFn: (
      { body, command }: { body: ScopeRequestCreate; command: CommandHeaders },
      signal,
    ) => studioApi.requestRelationshipScopes(organizationId, relationshipId, body, command, signal),
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: studioQueryKeys.relationshipScopeRequests(organizationId, relationshipId),
      })
    },
  })

  async function send(body: ScopeRequestCreate): Promise<boolean> {
    setFailure(undefined)
    const command = intents.commandFor({
      operation: 'request-relationship-scopes',
      resourceId: relationshipId,
      payload: body,
    })
    try {
      await mutation.mutateAsync({ body, command })
      intents.reset()
      return true
    } catch (caught) {
      if (isStudioQuerySessionCancelled(caught)) {
        intents.reset()
        return false
      }
      setFailure(scopeRequestFailure(caught))
      return false
    }
  }

  return {
    send,
    pending: mutation.isPending,
    failure,
    clearFailure: () => setFailure(undefined),
  }
}
