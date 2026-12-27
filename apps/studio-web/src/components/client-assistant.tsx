'use client'

/**
 * `HU-STUDIO-089`, `090`, `091`, `093`, `094`. What the assistant left this
 * coach about one client: what waits for his decision, what he already decided
 * and how it went, what he asked not to be told, and — when it is silent — why.
 *
 * Four rules shape it.
 *
 * **Nothing here moves her plan until he confirms.** A card shows what would
 * change, from which value to which, why, and the sessions it rests on. Confirm
 * enters it as written, adjust enters it with his values, dismiss leaves the
 * plan alone. All three answer the proposal's new state, and the screen writes
 * that into the list it already holds.
 *
 * **It never reads her again to redraw itself.** Each of the reads is recorded
 * in her access log before it answers, so a refetch after every press would put
 * accesses there that nobody made. The one exception is a 409, which stands for
 * several facts the answer does not tell apart: the list is read once more so
 * the card can say how the proposal ended.
 *
 * **Silence is explained.** No notice is not the same as nothing to see: when
 * the assistant is not watching her, the screen says which of the reasons it is
 * and offers nothing to ask her for — her choice is made in her own app.
 *
 * **The card holds no words of its own.** The assistant's name is copy, written
 * here and nowhere in the design system.
 */

import { Alert, AlertAction, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import {
  AssistantCard,
  AssistantCardActions,
  AssistantCardContent,
  AssistantCardLabel,
  AssistantCardTitle,
} from '@allfitone/react/components/assistant-card'
import { AssistantLine } from '@allfitone/react/components/assistant-line'
import { Badge } from '@allfitone/react/components/badge'
import { Button, buttonVariants } from '@allfitone/react/components/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@allfitone/react/components/card'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@allfitone/react/components/dialog'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@allfitone/react/components/empty'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@allfitone/react/components/field'
import { Input } from '@allfitone/react/components/input'
import { Quote } from '@allfitone/react/components/quote'
import { RadioGroup, RadioGroupItem } from '@allfitone/react/components/radio-group'
import { Separator } from '@allfitone/react/components/separator'
import { Skeleton } from '@allfitone/react/components/skeleton'
import { Spinner } from '@allfitone/react/components/spinner'
import { Text } from '@allfitone/react/components/text'
import { TextLink } from '@allfitone/react/components/text-link'
import { Textarea } from '@allfitone/react/components/textarea'
import { FoundationIcon } from '@allfitone/react/icons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useId, useState, type FormEvent } from 'react'

import { ClientScreenStrip } from './client-screen-strip'
import { useOrganizationContext } from './organization-context'
import { useStudioSessionMutation } from './studio-query-provider'
import { WorkspacePageHeader } from './workspace-page-header'
import {
  ADJUST_PROBLEM,
  DISMISSAL_REASONS,
  adjustProblem,
  adjustedChanges,
  calendarDay,
  changeLabel,
  changeValue,
  clientStateNote,
  decisionFailure,
  instantDay,
  measuredOn,
  noticeMarkState,
  outcomeLabel,
  outcomeSentence,
  paintAssistantText,
  planUnit,
  proposalStatusLabel,
  seenNotices,
  sessionLine,
  settledProposals,
  settledSentence,
  signalLabel,
  signalMuted,
  unseenNotices,
  waitingProposals,
  type AssistantStateNote,
} from '@/lib/client-assistant'
import { clientCardPath, clientExecutionPath } from '@/lib/client-card'
import { observationContentProblem } from '@/lib/client-observation'
import { movementName } from '@/lib/client-progress'
import { createCommandIntentManager } from '@/lib/command-intent'
import {
  StudioApiError,
  newCommand,
  studioApi,
  type AssistantDismissalReason,
  type AssistantMuteList,
  type AssistantNotice,
  type AssistantNoticeList,
  type AssistantProposal,
  type AssistantProposalConfirmation,
  type AssistantProposalList,
  type AssistantProposalState,
  type AssistantSignalKind,
  type CommandHeaders,
} from '@/lib/studio-api'
import {
  clientAssistantMutesQueryOptions,
  clientAssistantNoticesQueryOptions,
  clientAssistantProposalsQueryOptions,
  clientAssistantStateQueryOptions,
  clientCardQueryOptions,
  isStudioForbidden,
  isStudioNotFound,
  isStudioQuerySessionCancelled,
  studioQueryKeys,
} from '@/lib/studio-query'

/** Who the texts are about and where their answers are kept. */
interface Reader {
  readonly organizationId: string
  readonly personId: string
  readonly person: string
}

export function ClientAssistantScreen() {
  const { current } = useOrganizationContext()
  const params = useParams<{ personId: string }>()
  const organizationId = current.organization_id
  const personId = params.personId

  // The card is an index and writes no access event; the strip reads it too.
  const card = useQuery({
    ...clientCardQueryOptions(organizationId, personId),
    refetchOnMount: false,
  })
  const state = useQuery(clientAssistantStateQueryOptions(organizationId, personId))
  const proposals = useQuery(clientAssistantProposalsQueryOptions(organizationId, personId))
  const notices = useQuery(clientAssistantNoticesQueryOptions(organizationId, personId))
  const mutes = useQuery(clientAssistantMutesQueryOptions(organizationId, personId))
  const [said, setSaid] = useState('')

  const cardPath = clientCardPath(organizationId, personId)
  const reads = [state, proposals, notices, mutes]
  const failed = reads.find((read) => read.error)?.error

  if (reads.some((read) => read.isPending) || card.isPending) return <LoadingState />
  if (isStudioForbidden(failed)) return <ScopeRequiredState cardPath={cardPath} />
  if (isStudioNotFound(failed)) {
    return <UnreachableState directoryPath={`/organizations/${organizationId}/clients`} />
  }
  if (!state.data || !proposals.data || !notices.data || !mutes.data) {
    return (
      <FailureState
        onRetry={() => {
          for (const read of reads) if (read.error) void read.refetch()
        }}
      />
    )
  }

  const reader: Reader = {
    organizationId,
    personId,
    person: card.data && 'display_name' in card.data ? card.data.display_name : 'ella',
  }
  const note = clientStateNote(state.data.state)
  const waiting = waitingProposals(proposals.data.data)
  const unseen = unseenNotices(notices.data.data)
  const settled = settledProposals(proposals.data.data)
  const seen = seenNotices(notices.data.data)
  const muted = new Set(mutes.data.data.map((mute) => mute.signal_kind))

  return (
    <div data-client-assistant-screen>
      <WorkspacePageHeader description="Lo que Spot vio en su entrenamiento y lo que dejó listo para que decidas. Su plan no cambia hasta que confirmes, y ella no se entera de lo que descartas." />
      <ClientScreenStrip segment="assistant" />

      {note ? <StateNote note={note} /> : null}

      <section data-client-assistant-section="waiting" aria-labelledby="assistant-waiting">
        <Text as="h2" role="control" id="assistant-waiting">
          Espera por ti
        </Text>
        {waiting.length === 0 && unseen.length === 0 ? (
          <AssistantLine state="rest" data-client-assistant-quiet>
            {note
              ? 'No hay nada de ella esperando tu decisión.'
              : 'No hay nada de ella esperando tu decisión. Spot sigue mirando su entrenamiento.'}
          </AssistantLine>
        ) : (
          <div data-client-assistant-cards>
            {waiting.map((proposal) => (
              <ProposalCard
                key={proposal.id}
                proposal={proposal}
                reader={reader}
                muted={muted.has(proposal.signal_kind)}
                onSaid={setSaid}
              />
            ))}
            {unseen.map((notice) => (
              <NoticeCard
                key={notice.id}
                notice={notice}
                reader={reader}
                muted={muted.has(notice.signal_kind)}
                onSaid={setSaid}
              />
            ))}
          </div>
        )}
        <div role="status" aria-live="polite" data-client-assistant-said>
          {said ? (
            <Text size="sm" color="muted">
              {said}
            </Text>
          ) : null}
        </div>
      </section>

      {settled.length > 0 ? <SettledPanel proposals={settled} reader={reader} /> : null}
      {seen.length > 0 ? <SeenPanel notices={seen} reader={reader} /> : null}
      {mutes.data.data.length > 0 ? (
        <MutesPanel mutes={mutes.data} reader={reader} onSaid={setSaid} />
      ) : null}
    </div>
  )
}

/** `HU-STUDIO-090`. Why it is silent, with nothing to ask her for. */
function StateNote({ note }: { note: AssistantStateNote }) {
  return (
    <Alert variant="info" data-client-assistant-state>
      <AlertTitle>{note.title}</AlertTitle>
      <AlertDescription>{note.description}</AlertDescription>
      {note.account ? (
        <AlertAction>
          <Link
            href="/account"
            data-slot="button"
            data-variant="outline"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            Ir a «Mi cuenta»
          </Link>
        </AlertAction>
      ) : null}
    </Alert>
  )
}

function painted(
  text: string,
  source: Pick<AssistantProposal, 'figures' | 'language' | 'movement'>,
  reader: Reader,
): string {
  return paintAssistantText(text, {
    figures: source.figures,
    language: source.language,
    movement: source.movement?.name ?? null,
    person: reader.person,
  })
}

/** Writes one proposal's new state into the list the screen holds. */
function useSettle(reader: Reader) {
  const queryClient = useQueryClient()
  const key = studioQueryKeys.clientAssistant(reader.organizationId, reader.personId, 'proposals')
  return {
    settle(state: AssistantProposalState, confirmed: Readonly<Record<string, number>> = {}) {
      queryClient.setQueryData<AssistantProposalList>(key, (list) =>
        list
          ? {
              data: list.data.map((proposal) =>
                proposal.id === state.id
                  ? {
                      ...proposal,
                      status: state.status,
                      settled_at: state.settled_at,
                      reason: state.reason,
                      changes: proposal.changes.map((change) => ({
                        ...change,
                        confirmed:
                          state.status === 'confirmed'
                            ? (confirmed[change.kind] ?? change.to)
                            : change.confirmed,
                      })),
                    }
                  : proposal,
              ),
            }
          : list,
      )
    },
    // A 409 does not say which of its causes it was; the list does.
    readAgain: () => queryClient.refetchQueries({ queryKey: key, exact: true }),
  }
}

function useMute(reader: Reader, kind: AssistantSignalKind, onSaid: (said: string) => void) {
  const queryClient = useQueryClient()
  const [intents] = useState(() => createCommandIntentManager(newCommand))
  const mutation = useStudioSessionMutation({
    mutationFn: ({ muted, command }: { muted: boolean; command: CommandHeaders }, signal) =>
      studioApi.setClientAssistantMute(
        reader.organizationId,
        reader.personId,
        kind,
        muted,
        command,
        signal,
      ),
    onSuccess: (list) => {
      queryClient.setQueryData<AssistantMuteList>(
        studioQueryKeys.clientAssistant(reader.organizationId, reader.personId, 'mutes'),
        list,
      )
    },
  })
  return {
    pending: mutation.isPending,
    async set(muted: boolean): Promise<void> {
      const command = intents.commandFor({
        operation: muted ? 'mute-assistant-signal' : 'unmute-assistant-signal',
        resourceId: `${reader.personId}:${kind}`,
        payload: null,
      })
      try {
        await mutation.mutateAsync({ muted, command })
        intents.reset()
        onSaid(
          muted
            ? `Ya no te aviso de ${signalMuted(kind)}. Lo vuelves a encender abajo, en «Lo que callaste».`
            : `Te vuelvo a avisar de ${signalMuted(kind)}.`,
        )
      } catch (caught) {
        intents.reset()
        if (isStudioQuerySessionCancelled(caught)) return
        onSaid('No se pudo guardar. La conexión falló de forma temporal; inténtalo otra vez.')
      }
    },
  }
}

function ProposalCard({
  proposal,
  reader,
  muted,
  onSaid,
}: {
  proposal: AssistantProposal
  reader: Reader
  muted: boolean
  onSaid: (said: string) => void
}) {
  const [intents] = useState(() => createCommandIntentManager(newCommand))
  const [failure, setFailure] = useState<string>()
  const { settle, readAgain } = useSettle(reader)
  const mute = useMute(reader, proposal.signal_kind, onSaid)
  const observation = proposal.change === 'observation'
  const unit = planUnit(proposal.changes)
  const movement = proposal.movement ? movementName(proposal.movement.name) : null

  const confirm = useStudioSessionMutation({
    mutationFn: (
      { body, command }: { body: AssistantProposalConfirmation; command: CommandHeaders },
      signal,
    ) =>
      studioApi.confirmClientAssistantProposal(
        reader.organizationId,
        reader.personId,
        proposal.id,
        body,
        command,
        signal,
      ),
  })

  /** Confirms with `body`; resolves to whether it entered, so a dialog knows to close. */
  const send = async (body: AssistantProposalConfirmation): Promise<boolean> => {
    setFailure(undefined)
    const command = intents.commandFor({
      operation: 'confirm-assistant-proposal',
      resourceId: proposal.id,
      payload: body,
    })
    try {
      const state = await confirm.mutateAsync({ body, command })
      intents.reset()
      settle(state, Object.fromEntries((body.changes ?? []).map((item) => [item.kind, item.value])))
      onSaid(
        observation
          ? `Le enviaste la observación a ${reader.person}. Queda como tuya y la puedes corregir.`
          : 'Confirmaste el cambio. Ya está en su plan, a tu nombre.',
      )
      return true
    } catch (caught) {
      intents.reset()
      if (isStudioQuerySessionCancelled(caught)) return false
      const refusal = caught instanceof StudioApiError ? caught : undefined
      setFailure(decisionFailure(refusal?.status ?? 0, refusal?.code))
      if (refusal?.status === 409 && refusal.code !== 'service-paused') void readAgain()
      return false
    }
  }

  return (
    <AssistantCard data-client-assistant-proposal={proposal.id}>
      <AssistantCardLabel state="proposing">
        {observation ? 'Spot · Observación lista' : 'Spot · Propuesta'}
      </AssistantCardLabel>
      {proposal.message ? (
        <AssistantCardTitle lang={proposal.language}>
          {painted(proposal.message, proposal, reader)}
        </AssistantCardTitle>
      ) : null}

      <AssistantCardContent>
        {proposal.changes.length > 0 ? (
          <dl data-client-assistant-changes>
            {proposal.changes.map((change) => (
              <div key={change.kind} data-client-assistant-change>
                <Text as="dt" size="sm" color="secondary">
                  {movement ? `${movement} · ` : ''}
                  {changeLabel(change.kind)}
                </Text>
                <Text as="dd" size="sm" tabular>
                  {/* One labelled image: a strike and an arrow say nothing when read aloud. */}
                  <span
                    role="img"
                    aria-label={`Hoy pide ${changeValue(change.from, change.unit)}, pasaría a ${changeValue(change.to, change.unit)}`}
                    data-client-assistant-pair
                  >
                    <Text as="span" size="sm" color="muted" tabular>
                      <s>{changeValue(change.from, change.unit)}</s>
                    </Text>
                    <span>→</span>
                    <Text as="strong" size="md" weight="bold" tabular>
                      {changeValue(change.to, change.unit)}
                    </Text>
                  </span>
                </Text>
              </div>
            ))}
          </dl>
        ) : null}

        {proposal.for_person ? (
          <figure data-client-assistant-for-person>
            <Text as="figcaption" size="xs" weight="bold" color="muted">
              {observation
                ? `Lo que le llegaría a ${reader.person}`
                : 'Lo que ella leerá del cambio'}
            </Text>
            <Quote lang={proposal.language}>
              <Text size="sm">{painted(proposal.for_person, proposal, reader)}</Text>
            </Quote>
          </figure>
        ) : null}

        {proposal.sessions.length > 0 ? (
          <div data-client-assistant-evidence>
            <Text size="xs" weight="bold" color="muted">
              {proposal.sessions.length === 1
                ? 'Se apoya en esta sesión'
                : `Se apoya en estas ${String(proposal.sessions.length)} sesiones`}
            </Text>
            <ul>
              {proposal.sessions.map((session) => (
                <li key={session.id}>
                  <Text as="span" size="sm">
                    <TextLink
                      tone="inherit"
                      render={
                        <Link
                          href={clientExecutionPath(
                            reader.organizationId,
                            reader.personId,
                            session.id,
                          )}
                        />
                      }
                    >
                      {calendarDay(session.trained_on)}
                    </TextLink>
                  </Text>
                  <Text as="span" size="sm" color="secondary" tabular>
                    {sessionLine(session, unit)}
                  </Text>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <Text size="xs" color="muted" data-client-assistant-meta>
          Generado por Spot el {instantDay(proposal.created_at)} · vence el{' '}
          {instantDay(proposal.expires_at)}
          {muted ? ' · ya no te aviso de esto' : ''}
        </Text>
      </AssistantCardContent>

      {failure ? (
        <Alert variant="danger" live="assertive" data-client-assistant-failure>
          <AlertTitle>No se decidió</AlertTitle>
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      ) : null}

      <AssistantCardActions>
        <Button
          size="sm"
          disabled={confirm.isPending}
          onClick={() => void send({})}
          data-client-assistant-confirm
        >
          {confirm.isPending ? <Spinner label="Confirmando" /> : null}
          Confirmar
        </Button>
        <AdjustDialog
          proposal={proposal}
          reader={reader}
          movement={movement}
          busy={confirm.isPending}
          onConfirm={send}
        />
        <DismissDialog proposal={proposal} reader={reader} onSaid={onSaid} />
        {muted ? null : (
          <Button
            size="sm"
            variant="ghost"
            disabled={mute.pending}
            onClick={() => void mute.set(true)}
            data-client-assistant-mute
          >
            No me avises de esto
          </Button>
        )}
      </AssistantCardActions>
    </AssistantCard>
  )
}

/**
 * `HU-STUDIO-093` criterion 2 and `094` criterion 2: his values, or his words,
 * before it enters. What he leaves as proposed is not named in what is sent.
 */
function AdjustDialog({
  proposal,
  reader,
  movement,
  busy,
  onConfirm,
}: {
  proposal: AssistantProposal
  reader: Reader
  movement: string | null
  busy: boolean
  onConfirm: (body: AssistantProposalConfirmation) => Promise<boolean>
}) {
  const fieldId = useId()
  const observation = proposal.change === 'observation'
  const proposedWords = proposal.for_person ? painted(proposal.for_person, proposal, reader) : ''
  const proposedValues = Object.fromEntries(
    proposal.changes.map((change) => [change.kind, String(change.to)]),
  )
  const [open, setOpen] = useState(false)
  const [words, setWords] = useState(proposedWords)
  const [values, setValues] = useState<Record<string, string>>(proposedValues)
  const [showProblems, setShowProblems] = useState(false)

  const wordsProblem = observation ? observationContentProblem(words) : null

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    let body: AssistantProposalConfirmation
    if (observation) {
      if (wordsProblem) return setShowProblems(true)
      body = words.trim() === proposedWords.trim() ? {} : { observation: words.trim() }
    } else {
      const adjusted = adjustedChanges(proposal.changes, values)
      if (!adjusted) return setShowProblems(true)
      body = adjusted.length === 0 ? {} : { changes: [...adjusted] }
    }
    if (await onConfirm(body)) setOpen(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Closing mid-flight would hide a change that is still landing.
        if (busy) return
        setOpen(next)
        if (next) {
          setWords(proposedWords)
          setValues(proposedValues)
          setShowProblems(false)
        }
      }}
    >
      <DialogTrigger
        render={
          <Button type="button" size="sm" variant="outline" data-client-assistant-adjust-open />
        }
      >
        {observation ? 'Editar' : 'Ajustar'}
      </DialogTrigger>
      <DialogContent data-client-assistant-dialog>
        <DialogHeader>
          <DialogTitle>
            {observation ? 'Editar antes de enviar' : `Ajustar${movement ? ` · ${movement}` : ''}`}
          </DialogTitle>
          <DialogDescription>
            {observation
              ? `Al confirmar le llega a ${reader.person} como una observación tuya. Después la puedes corregir.`
              : 'Cambia los valores que quieras. Lo que no toques entra como Spot lo propuso, y todo entra junto o no entra nada.'}
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={(event) => void submit(event)} data-client-assistant-form>
          {observation ? (
            <Field data-invalid={Boolean(showProblems && wordsProblem)}>
              <FieldLabel htmlFor={fieldId}>Observación</FieldLabel>
              <Textarea
                id={fieldId}
                value={words}
                rows={5}
                maxLength={2000}
                aria-invalid={Boolean(showProblems && wordsProblem)}
                onChange={(event) => setWords(event.target.value)}
              />
              {showProblems && wordsProblem ? (
                <FieldError>
                  {wordsProblem === 'empty'
                    ? 'Escribe la observación.'
                    : 'Son 2.000 caracteres como máximo.'}
                </FieldError>
              ) : null}
            </Field>
          ) : (
            proposal.changes.map((change) => {
              const problem = adjustProblem(change.kind, values[change.kind] ?? '')
              const invalid = Boolean(showProblems && problem)
              return (
                <Field key={change.kind} data-invalid={invalid}>
                  <FieldLabel htmlFor={`${fieldId}-${change.kind}`}>
                    {changeLabel(change.kind)}
                    {change.unit === null ? '' : ` (${change.unit})`}
                  </FieldLabel>
                  <Input
                    id={`${fieldId}-${change.kind}`}
                    value={values[change.kind] ?? ''}
                    inputMode={change.kind === 'target_load' ? 'decimal' : 'numeric'}
                    aria-invalid={invalid}
                    onChange={(event) =>
                      setValues((current) => ({ ...current, [change.kind]: event.target.value }))
                    }
                  />
                  <FieldDescription>
                    Hoy pide {changeValue(change.from, change.unit)}. Spot propone{' '}
                    {changeValue(change.to, change.unit)}.
                  </FieldDescription>
                  {invalid && problem ? <FieldError>{ADJUST_PROBLEM[problem]}</FieldError> : null}
                </Field>
              )
            })
          )}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="ghost" disabled={busy} />}>
              Volver
            </DialogClose>
            <Button type="submit" disabled={busy}>
              {busy ? <Spinner label="Confirmando" /> : null}
              {observation ? 'Confirmar y enviar' : 'Confirmar con estos valores'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** `HU-STUDIO-093` criterion 2: a dismissal carries its reason, and she is never told. */
function DismissDialog({
  proposal,
  reader,
  onSaid,
}: {
  proposal: AssistantProposal
  reader: Reader
  onSaid: (said: string) => void
}) {
  const fieldId = useId()
  const [intents] = useState(() => createCommandIntentManager(newCommand))
  const { settle, readAgain } = useSettle(reader)
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<AssistantDismissalReason>()
  const [showProblem, setShowProblem] = useState(false)
  const [failure, setFailure] = useState<string>()

  const dismiss = useStudioSessionMutation({
    mutationFn: (
      { chosen, command }: { chosen: AssistantDismissalReason; command: CommandHeaders },
      signal,
    ) =>
      studioApi.dismissClientAssistantProposal(
        reader.organizationId,
        reader.personId,
        proposal.id,
        chosen,
        command,
        signal,
      ),
  })

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!reason) return setShowProblem(true)
    setFailure(undefined)
    const command = intents.commandFor({
      operation: 'dismiss-assistant-proposal',
      resourceId: proposal.id,
      payload: reason,
    })
    try {
      const state = await dismiss.mutateAsync({ chosen: reason, command })
      intents.reset()
      setOpen(false)
      settle(state)
      onSaid('Descartaste la propuesta. Su plan sigue igual y ella no se entera.')
    } catch (caught) {
      intents.reset()
      if (isStudioQuerySessionCancelled(caught)) return
      const refusal = caught instanceof StudioApiError ? caught : undefined
      setFailure(decisionFailure(refusal?.status ?? 0, refusal?.code))
      if (refusal?.status === 409) void readAgain()
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (dismiss.isPending) return
        setOpen(next)
        if (next) {
          setReason(undefined)
          setShowProblem(false)
          setFailure(undefined)
        }
      }}
    >
      <DialogTrigger
        render={
          <Button type="button" size="sm" variant="outline" data-client-assistant-dismiss-open />
        }
      >
        Descartar
      </DialogTrigger>
      <DialogContent data-client-assistant-dialog>
        <DialogHeader>
          <DialogTitle>Descartar esta propuesta</DialogTitle>
          <DialogDescription>
            Su plan sigue como está y ella no se entera. El motivo le sirve a Spot para proponer
            mejor; nadie más del equipo lo ve.
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={(event) => void submit(event)} data-client-assistant-form>
          <FieldSet>
            <FieldLegend variant="label">Por qué la descartas</FieldLegend>
            <RadioGroup
              value={reason ?? ''}
              aria-label="Por qué la descartas"
              onValueChange={(value) => {
                const chosen = DISMISSAL_REASONS.find((option) => option.value === value)
                if (chosen) setReason(chosen.value)
              }}
            >
              {DISMISSAL_REASONS.map((option) => (
                <Field key={option.value} orientation="horizontal">
                  <RadioGroupItem id={`${fieldId}-${option.value}`} value={option.value} />
                  <FieldLabel htmlFor={`${fieldId}-${option.value}`}>{option.label}</FieldLabel>
                </Field>
              ))}
            </RadioGroup>
            {showProblem && !reason ? <FieldError>Elige un motivo.</FieldError> : null}
          </FieldSet>
          {failure ? (
            <Alert variant="danger" live="assertive" data-client-assistant-failure>
              <AlertTitle>No se descartó</AlertTitle>
              <AlertDescription>{failure}</AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <DialogClose
              render={<Button type="button" variant="ghost" disabled={dismiss.isPending} />}
            >
              Volver
            </DialogClose>
            <Button type="submit" disabled={dismiss.isPending}>
              {dismiss.isPending ? <Spinner label="Descartando" /> : null}
              Descartar propuesta
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** `HU-STUDIO-089`. A notice asks for nothing but to be seen. */
function NoticeCard({
  notice,
  reader,
  muted,
  onSaid,
}: {
  notice: AssistantNotice
  reader: Reader
  muted: boolean
  onSaid: (said: string) => void
}) {
  const queryClient = useQueryClient()
  const [intents] = useState(() => createCommandIntentManager(newCommand))
  const mute = useMute(reader, notice.signal_kind, onSaid)
  const acknowledge = useStudioSessionMutation({
    mutationFn: (command: CommandHeaders, signal) =>
      studioApi.acknowledgeClientAssistantNotice(
        reader.organizationId,
        reader.personId,
        notice.id,
        command,
        signal,
      ),
    onSuccess: (seen) => {
      queryClient.setQueryData<AssistantNoticeList>(
        studioQueryKeys.clientAssistant(reader.organizationId, reader.personId, 'notices'),
        (list) =>
          list
            ? {
                data: list.data.map((item) =>
                  item.id === seen.id ? { ...item, seen_at: seen.seen_at } : item,
                ),
              }
            : list,
      )
    },
  })

  const markSeen = async (): Promise<void> => {
    const command = intents.commandFor({
      operation: 'acknowledge-assistant-notice',
      resourceId: notice.id,
      payload: null,
    })
    try {
      await acknowledge.mutateAsync(command)
      intents.reset()
      onSaid('Marcaste el aviso como visto.')
    } catch (caught) {
      intents.reset()
      if (isStudioQuerySessionCancelled(caught)) return
      onSaid('No se pudo marcar como visto. La conexión falló de forma temporal.')
    }
  }

  return (
    <AssistantCard data-client-assistant-notice={notice.id}>
      <AssistantCardLabel state={noticeMarkState(notice.signal_kind)}>
        Spot · {signalLabel(notice.signal_kind)}
      </AssistantCardLabel>
      <AssistantCardTitle lang={notice.language}>
        {painted(notice.message, notice, reader)}
      </AssistantCardTitle>
      <AssistantCardContent>
        <Text size="xs" color="muted" data-client-assistant-meta>
          Generado por Spot el {instantDay(notice.created_at)}
          {muted ? ' · ya no te aviso de esto' : ''}
        </Text>
      </AssistantCardContent>
      <AssistantCardActions>
        <Button
          size="sm"
          variant="outline"
          disabled={acknowledge.isPending}
          onClick={() => void markSeen()}
          data-client-assistant-seen
        >
          <FoundationIcon name="check" size="sm" decorative />
          Visto
        </Button>
        {muted ? null : (
          <Button
            size="sm"
            variant="ghost"
            disabled={mute.pending}
            onClick={() => void mute.set(true)}
            data-client-assistant-mute
          >
            No me avises de esto
          </Button>
        )}
      </AssistantCardActions>
    </AssistantCard>
  )
}

const STATUS_BADGE: Readonly<
  Record<AssistantProposal['status'], 'default' | 'secondary' | 'outline'>
> = {
  pending: 'outline',
  confirmed: 'default',
  dismissed: 'secondary',
  expired: 'outline',
  superseded: 'outline',
  cancelled: 'outline',
}

/** `HU-STUDIO-089` criterion 7 and `093` criterion 9: what was decided, and how it went. */
function SettledPanel({
  proposals,
  reader,
}: {
  proposals: readonly AssistantProposal[]
  reader: Reader
}) {
  return (
    <Card data-client-assistant-settled>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Propuestas ya decididas
        </CardTitle>
        <CardDescription>
          Un cambio confirmado se mide tres semanas después, con su mejor serie de antes y de
          después.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul data-client-assistant-list>
          {proposals.map((proposal, index) => {
            const unit = planUnit(proposal.changes)
            const movement = proposal.movement ? movementName(proposal.movement.name) : null
            return (
              <li key={proposal.id}>
                {index > 0 ? <Separator aria-hidden data-divider /> : null}
                <div data-client-assistant-row>
                  <div data-client-assistant-row-head>
                    <strong>
                      {proposal.change === 'observation'
                        ? 'Observación'
                        : (movement ?? 'Cambio en su plan')}
                    </strong>
                    <Badge variant={STATUS_BADGE[proposal.status]}>
                      {proposalStatusLabel(proposal.status)}
                    </Badge>
                  </div>
                  {proposal.changes.length > 0 ? (
                    <Text size="sm" tabular data-client-assistant-row-changes>
                      {proposal.changes
                        .map(
                          (change) =>
                            `${changeLabel(change.kind)}: ${changeValue(change.from, change.unit)} → ${changeValue(change.confirmed ?? change.to, change.unit)}`,
                        )
                        .join(' · ')}
                    </Text>
                  ) : null}
                  {proposal.message ? (
                    <Text
                      size="sm"
                      color="secondary"
                      data-client-assistant-row-text
                      lang={proposal.language}
                    >
                      {painted(proposal.message, proposal, reader)}
                    </Text>
                  ) : null}
                  <Text size="xs" color="muted" data-client-assistant-meta>
                    {settledSentence(proposal)}
                  </Text>
                  {proposal.outcome ? (
                    <Text
                      size="sm"
                      color={proposal.outcome.result === 'unknown' ? 'muted' : 'primary'}
                      data-client-assistant-outcome
                    >
                      <strong>{outcomeLabel(proposal.outcome.result)}.</strong>{' '}
                      {outcomeSentence(proposal.outcome, unit)}
                    </Text>
                  ) : proposal.status === 'confirmed' &&
                    proposal.change !== 'observation' &&
                    proposal.settled_at ? (
                    <Text size="sm" color="muted" data-client-assistant-outcome>
                      El resultado se mide el {measuredOn(proposal.settled_at)}.
                    </Text>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}

function SeenPanel({ notices, reader }: { notices: readonly AssistantNotice[]; reader: Reader }) {
  return (
    <Card data-client-assistant-seen-panel>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Avisos que ya viste
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul data-client-assistant-list>
          {notices.map((notice, index) => (
            <li key={notice.id}>
              {index > 0 ? <Separator aria-hidden data-divider /> : null}
              <div data-client-assistant-row>
                <div data-client-assistant-row-head>
                  <strong>{signalLabel(notice.signal_kind)}</strong>
                  <Text as="span" size="xs" color="muted" data-client-assistant-meta>
                    {instantDay(notice.created_at)}
                  </Text>
                </div>
                <Text
                  size="sm"
                  color="secondary"
                  data-client-assistant-row-text
                  lang={notice.language}
                >
                  {painted(notice.message, notice, reader)}
                </Text>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

/** `HU-STUDIO-091` criterion 4: what he silenced, and the way to turn it back on. */
function MutesPanel({
  mutes,
  reader,
  onSaid,
}: {
  mutes: AssistantMuteList
  reader: Reader
  onSaid: (said: string) => void
}) {
  return (
    <Card data-client-assistant-mutes>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Lo que callaste
        </CardTitle>
        <CardDescription>
          Solo para ti y solo de {reader.person}. Nadie más del equipo lo ve, y a ella Spot le sigue
          avisando igual.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul data-client-assistant-list>
          {mutes.data.map((mute, index) => (
            <li key={mute.signal_kind}>
              {index > 0 ? <Separator aria-hidden data-divider /> : null}
              <MuteRow mute={mute} reader={reader} onSaid={onSaid} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

function MuteRow({
  mute,
  reader,
  onSaid,
}: {
  mute: AssistantMuteList['data'][number]
  reader: Reader
  onSaid: (said: string) => void
}) {
  const toggle = useMute(reader, mute.signal_kind, onSaid)
  return (
    <div data-client-assistant-row data-client-assistant-mute-row>
      <div>
        <strong>{signalLabel(mute.signal_kind)}</strong>
        <Text size="xs" color="muted" data-client-assistant-meta>
          Callado el {instantDay(mute.muted_at)}
        </Text>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={toggle.pending}
        onClick={() => void toggle.set(false)}
        data-client-assistant-unmute
      >
        Volver a avisarme
      </Button>
    </div>
  )
}

function LoadingState() {
  return (
    <div data-client-assistant-screen data-client-assistant-loading>
      <Skeleton data-client-assistant-header-placeholder />
      <Skeleton data-client-assistant-card-placeholder />
      <Skeleton data-client-assistant-card-placeholder />
    </div>
  )
}

/**
 * She does not share her training, and everything here is computed from it.
 * No retry: it would refuse again and record another attempt in her log.
 */
function ScopeRequiredState({ cardPath }: { cardPath: string }) {
  return (
    <div data-client-assistant-screen>
      <Alert variant="warning" live="polite" data-client-assistant-scope-required>
        <AlertTitle>No te autorizó su entrenamiento</AlertTitle>
        <AlertDescription>
          Lo que Spot te deja sale de sus sesiones, y sin ese permiso no se entrega nada. El intento
          queda registrado y ella puede verlo. En su ficha está qué categorías sí te autorizó.
        </AlertDescription>
        <AlertAction>
          <Link
            href={cardPath}
            data-slot="button"
            data-variant="outline"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            Ver su ficha
          </Link>
        </AlertAction>
      </Alert>
    </div>
  )
}

function UnreachableState({ directoryPath }: { directoryPath: string }) {
  return (
    <div data-client-assistant-screen>
      <Empty data-client-assistant-unreachable>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FoundationIcon name="person" decorative />
          </EmptyMedia>
          <EmptyTitle>No encontramos esto</EmptyTitle>
          <EmptyDescription>
            Lo que Spot deja de una persona solo lo abre quien la atiende. Vuelve a clientes para
            elegir a alguien.
          </EmptyDescription>
        </EmptyHeader>
        <Link
          href={directoryPath}
          data-slot="button"
          data-variant="outline"
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          Volver a clientes
        </Link>
      </Empty>
    </div>
  )
}

function FailureState({ onRetry }: { onRetry: () => void }) {
  return (
    <div data-client-assistant-screen>
      <Alert variant="danger" live="polite" data-client-assistant-failure>
        <AlertTitle>No pudimos traer lo que Spot dejó</AlertTitle>
        <AlertDescription>
          La conexión falló de forma temporal. Nada cambió en su plan.
        </AlertDescription>
        <AlertAction>
          <Button size="sm" variant="outline" onClick={onRetry}>
            Reintentar
          </Button>
        </AlertAction>
      </Alert>
    </div>
  )
}
