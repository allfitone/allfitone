'use client'

import { Alert, AlertAction, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import { AssistantMark } from '@allfitone/react/components/assistant-mark'
import { Avatar, AvatarFallback } from '@allfitone/react/components/avatar'
import { Badge } from '@allfitone/react/components/badge'
import { Button, buttonVariants } from '@allfitone/react/components/button'
import { Card, CardContent } from '@allfitone/react/components/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@allfitone/react/components/empty'
import { Skeleton } from '@allfitone/react/components/skeleton'
import { Text } from '@allfitone/react/components/text'
import { FoundationIcon, type IconName } from '@allfitone/react/icons'
import { useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { FirstDay, OnTheWay } from './first-day'
import { useOrganizationContext } from './organization-context'
import { clientInitials } from '@/lib/client-directory'
import { canManageContent } from '@/lib/organization-content'
import { organizationRoleName } from '@/lib/team-directory'
import type {
  StudioToday,
  TodayAssistant,
  TodayInvitations,
  TodayRelationships,
  TodayTerminationRequests,
  TodayTraining,
} from '@/lib/studio-api'
import {
  isStudioForbidden,
  organizationRolesQueryOptions,
  organizationSetupQueryOptions,
  todayQueryOptions,
} from '@/lib/studio-query'
import {
  activeClients,
  adherenceWeeks,
  assistantRowHref,
  assistantWaitingWords,
  hiddenCount,
  invitationExpiryPhrase,
  invitationStateLabel,
  latestAdherence,
  monthChange,
  noticeGroups,
  noticeHref,
  noticeRowHref,
  trainingRowSentence,
  type TodayNotice,
} from '@/lib/studio-today'

const DATE_FORMATTER = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium' })
const DAY_FORMATTER = new Intl.DateTimeFormat('es-CO', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})

/** How a notice that arrived empty is named on the clear line. */
const CLEAR_WORDS: Readonly<Record<TodayNotice, string>> = {
  unassigned_relationships: 'personas sin profesional',
  termination_requests: 'solicitudes para terminar un vínculo',
  client_invitations: 'invitaciones a clientes',
  // Never read: with nothing left the assistant is not named. Kept for the type.
  assistant: 'propuestas o avisos de Spot',
  training: 'clientes por revisar',
  team_invitations: 'invitaciones al equipo',
  new_relationships: 'clientes nuevos',
}

export function dashboardPath(organizationId: string): string {
  return `/organizations/${organizationId}/dashboard`
}

/**
 * The landing of an organization (`HU-STUDIO-081`): two figures, a way to the
 * dashboard, and what needs this caller's attention as an inbox.
 *
 * It renders the notices the server sent and asks no role of its own. That is
 * the whole of the story's fourth criterion — what you see depends on your
 * role — and the server is the only place that can answer it.
 *
 * **Grouped by who waits.** A person waiting on a decision comes first, in the
 * one urgent tone; what keeps the work going follows; a notice that arrived
 * with nothing in it is not a card but a word on one closing line. An absent
 * notice is in none of the three: it was never the caller's to resolve.
 *
 * **The charts live on the dashboard.** The home keeps two figures read from
 * the same indicators, so the page says how things are in one glance and what
 * to do in the next. See `TodayMetrics`.
 *
 * **It reads once, on arrival.** Working the panel out records a line in the
 * access log of every client evaluated. See `todayQueryOptions`.
 */
export function OrganizationWorkspace() {
  const { current } = useOrganizationContext()
  const organizationId = current.organization_id
  const query = useQuery(todayQueryOptions(organizationId))
  // A read that fails is a space that already started: the home stays as it always was.
  const setupQuery = useQuery(organizationSetupQueryOptions(organizationId))
  const setup = setupQuery.data
  const rolesQuery = useQuery({
    ...organizationRolesQueryOptions(organizationId),
    enabled: setup?.first_day === true,
  })

  if (query.isPending || setupQuery.isPending || rolesQuery.isLoading) return <LoadingPanel />
  if (isStudioForbidden(query.error)) return <DeniedPanel />
  if (!query.data) return <FailurePanel onRetry={() => void query.refetch()} />

  const today = query.data
  if (setup?.first_day && canManageContent(current.roles, rolesQuery.data?.items)) {
    return <FirstDay setup={setup} today={today} />
  }
  const groups = noticeGroups(today.notices)
  const pending = [...groups.waiting, ...groups.next].reduce(
    (sum, kind) => sum + (today.notices[kind]?.count ?? 0),
    0,
  )
  // `empty` is the server's word; the count only guards a contradictory answer.
  const calm = today.empty || pending === 0

  return (
    <div data-today-panel="home">
      <header data-today-top>
        <div data-today-lead>
          <Text size="xs" color="secondary">
            <time dateTime={today.generated_at}>{dayName(today.generated_at)}</time>
          </Text>
          <Text as="h2" id="today-heading" role="control" size="2xl" data-today-hello>
            {calm
              ? 'Todo al día'
              : `Hoy tienes ${pending} ${pending === 1 ? 'pendiente' : 'pendientes'}`}
          </Text>
        </div>
        <Link
          href={dashboardPath(organizationId)}
          data-slot="button"
          data-variant="outline"
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          <FoundationIcon name="progress" size="sm" decorative />
          Ver dashboard
        </Link>
      </header>

      <TodayMetrics today={today} />

      {setup?.awaiting_activation ? <OnTheWay setup={setup} today={today} /> : null}

      <section data-today-inbox aria-labelledby="today-inbox-heading">
        <div data-today-inbox-head>
          <Text as="h2" id="today-inbox-heading" role="control">
            Pendientes
          </Text>
          <Text size="sm" color="muted">
            Solo lo que tu rol te permite resolver
          </Text>
        </div>

        {calm ? (
          <Empty data-today-calm>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FoundationIcon name="check" decorative />
              </EmptyMedia>
              <EmptyTitle>Nada espera por ti ahora</EmptyTitle>
              <EmptyDescription>
                Cuando una invitación, un vínculo o una sesión necesite tu atención aparecerá acá.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            <NoticeGroup
              group="waiting"
              label="Alguien espera una decisión"
              kinds={groups.waiting}
              notices={today.notices}
              organizationId={organizationId}
            />
            <NoticeGroup
              group="next"
              label="Para seguir"
              kinds={groups.next}
              notices={today.notices}
              organizationId={organizationId}
            />
            {groups.clear.length > 0 ? (
              <div data-today-clear>
                <FoundationIcon name="check" size="sm" decorative />
                <Text size="sm" color="muted">
                  Sin {joinSpanish(groups.clear.map((kind) => CLEAR_WORDS[kind]))}.
                </Text>
              </div>
            ) : null}
          </>
        )}
      </section>
    </div>
  )
}

/**
 * The two figures at the head of the home and the dashboard, each read from an
 * indicator the answer carried.
 *
 * A figure whose indicator did not arrive is not drawn: a «0 clientes» for a
 * coach would answer a question the server refused. The clients figure is also
 * left out when the load did not list every coach — see `activeClients`.
 */
export function TodayMetrics({ today }: { today: StudioToday }) {
  const indicators = today.indicators
  const clients = activeClients(indicators?.professional_load)
  const month = monthChange(indicators?.relationship_changes)
  const adherence = latestAdherence(indicators?.training_adherence)

  if (clients === null && adherence === null) return null

  const started = indicators?.relationship_changes?.months.map((item) => item.started) ?? []
  const mostStarted = Math.max(0, ...started)
  const weeks = indicators?.training_adherence ? adherenceWeeks(indicators.training_adherence) : []

  return (
    <section data-today-metrics aria-label="Métricas">
      {clients !== null ? (
        <Metric
          slot="clients"
          hero
          label="Clientes activos"
          value={String(clients)}
          muted={clients === 0}
          bars={started.map((value) => (mostStarted > 0 ? (value / mostStarted) * 100 : 0))}
          detail={
            clients === 0 && (!month || month.started + month.ended === 0)
              ? 'Aparecen cuando alguien acepte una invitación.'
              : month
                ? `${month.started} ${month.started === 1 ? 'alta' : 'altas'} · ${month.ended} ${
                    month.ended === 1 ? 'baja' : 'bajas'
                  }`
                : 'Con un profesional asignado o esperando uno.'
          }
          change={
            month && (clients > 0 || month.started + month.ended > 0)
              ? {
                  value: month.net,
                  words: month.net === 0 ? 'Sin cambios este mes' : `${signed(month.net)} este mes`,
                }
              : null
          }
        />
      ) : null}
      {adherence ? (
        <Metric
          slot="adherence"
          label="Adherencia de la última semana"
          value={adherence.rate === null ? '—' : `${adherence.rate} %`}
          muted={adherence.rate === null}
          bars={weeks.map((week) => week.rate)}
          detail={
            adherence.rate === null
              ? 'Sin sesiones planeadas en la última semana.'
              : 'sesiones registradas de las planeadas'
          }
          change={
            adherence.rate !== null && adherence.change !== null
              ? { value: adherence.change, words: `${signed(adherence.change)} pts` }
              : null
          }
        />
      ) : null}
    </section>
  )
}

function Metric({
  slot,
  label,
  value,
  muted,
  bars,
  detail,
  change,
  hero = false,
}: {
  slot: string
  label: string
  value: string
  muted: boolean
  bars: readonly (number | null)[]
  detail: string
  /** Up is the only movement given a colour; the words say the rest. */
  change: { value: number; words: string } | null
  hero?: boolean
}) {
  return (
    // The first figure stands out on a light page: its tokens resolve to dark values.
    <Card role="article" data-today-metric={slot} data-afo-theme={hero ? 'dark' : undefined}>
      <CardContent data-today-metric-body>
        <Text role="eyebrow" size="xs" color="secondary" uppercase>
          {label}
        </Text>
        <div data-today-metric-figure>
          <Text
            as="strong"
            role="data"
            size="4xl"
            color={muted ? 'muted' : 'primary'}
            data-today-metric-value
          >
            {value}
          </Text>
          <MiniBars values={bars} />
        </div>
        <div data-today-metric-detail>
          {change ? (
            <Badge variant={change.value > 0 ? 'success' : 'secondary'}>{change.words}</Badge>
          ) : null}
          <Text as="span" size="xs" color="muted">
            {detail}
          </Text>
        </div>
      </CardContent>
    </Card>
  )
}

/**
 * The recent shape of a figure, one bar per month or week, as a percentage of
 * its own height. Hidden from assistive technology: the figure says the number.
 */
function MiniBars({ values }: { values: readonly (number | null)[] }) {
  if (values.length === 0) return <span aria-hidden="true" />
  return (
    <span data-today-metric-bars aria-hidden="true">
      {values.map((value, index) => (
        // Position is identity here: the bars are a series, never reordered.
        <span
          key={index}
          data-today-metric-bar={value === null ? 'none' : ''}
          data-today-metric-bar-level={barLevel(value)}
        />
      ))}
    </span>
  )
}

/**
 * A bar's height in tenths, from 1 to 10. Studio styles no element inline, so
 * the stylesheet holds one height per level; an empty bar keeps the lowest.
 */
function barLevel(value: number | null): number {
  return Math.min(10, Math.max(1, Math.round((value ?? 0) / 10)))
}

function NoticeGroup({
  group,
  label,
  kinds,
  notices,
  organizationId,
}: {
  group: 'waiting' | 'next'
  label: string
  kinds: readonly TodayNotice[]
  notices: StudioToday['notices']
  organizationId: string
}) {
  if (kinds.length === 0) return null
  const heading = `today-group-${group}`

  return (
    <div data-today-group={group} role="group" aria-labelledby={heading}>
      <Text id={heading} role="control" size="xs" color="muted">
        {label}
      </Text>
      {kinds.map((kind) => (
        <Notice key={kind} kind={kind} notices={notices} organizationId={organizationId} />
      ))}
    </div>
  )
}

/** One notice, by the key the contract filed it under. */
function Notice({
  kind,
  notices,
  organizationId,
}: {
  kind: TodayNotice
  notices: StudioToday['notices']
  organizationId: string
}) {
  switch (kind) {
    case 'unassigned_relationships': {
      const notice = notices.unassigned_relationships
      return notice ? <UnassignedNotice notice={notice} organizationId={organizationId} /> : null
    }
    case 'termination_requests': {
      const notice = notices.termination_requests
      return notice ? <TerminationNotice notice={notice} organizationId={organizationId} /> : null
    }
    case 'client_invitations': {
      const notice = notices.client_invitations
      return notice ? (
        <InvitationsNotice
          notice={notice}
          organizationId={organizationId}
          slot="client-invitations"
          icon="mail"
          one="invitación a cliente sin respuesta"
          many="invitaciones a clientes sin respuesta"
          action="Ver invitados"
        />
      ) : null
    }
    case 'assistant': {
      const notice = notices.assistant
      return notice ? <AssistantNotice notice={notice} organizationId={organizationId} /> : null
    }
    case 'training': {
      const notice = notices.training
      return notice ? <TrainingNotice notice={notice} organizationId={organizationId} /> : null
    }
    case 'team_invitations': {
      const notice = notices.team_invitations
      return notice ? (
        <InvitationsNotice
          notice={notice}
          organizationId={organizationId}
          slot="team-invitations"
          icon="team"
          one="invitación al equipo sin respuesta"
          many="invitaciones al equipo sin respuesta"
          action="Ver invitaciones"
        />
      ) : null
    }
    case 'new_relationships': {
      const notice = notices.new_relationships
      return notice ? <NewClientsNotice notice={notice} organizationId={organizationId} /> : null
    }
  }
}

/**
 * A person accepted and has nobody assigned to her, so she is already waiting.
 * Each chip leads to the link itself, which is where a professional is assigned;
 * no screen lists the links nobody attends, so the remainder is a count.
 */
function UnassignedNotice({
  notice,
  organizationId,
}: {
  notice: TodayRelationships
  organizationId: string
}) {
  return (
    <NoticeCard
      slot="unassigned"
      icon="person"
      waiting
      count={notice.count}
      one="persona sin profesional asignado"
      many="personas sin profesional asignado"
      note="Aceptaron la invitación y nadie las acompaña todavía."
    >
      {notice.items.map((item) => (
        <PersonChip
          key={item.relationship_id}
          href={noticeRowHref(notice.link, organizationId, item)}
          name={item.display_name}
          detail={`desde el ${formatDate(item.started_at)}`}
        />
      ))}
      <Remainder count={hiddenCount(notice)} href={noticeHref(notice.link, organizationId)} />
    </NoticeCard>
  )
}

/** Somebody asked to end a link. It is resolved on the link's own screen. */
function TerminationNotice({
  notice,
  organizationId,
}: {
  notice: TodayTerminationRequests
  organizationId: string
}) {
  return (
    <NoticeCard
      slot="terminations"
      icon="remove"
      waiting
      count={notice.count}
      one="solicitud para terminar un vínculo"
      many="solicitudes para terminar un vínculo"
      note="Esperan una decisión de la organización."
    >
      {notice.items.map((item) => (
        <PersonChip
          key={item.request_id}
          href={noticeRowHref(notice.link, organizationId, item)}
          name={item.display_name}
          detail={`pedida el ${formatDate(item.requested_at)}`}
        />
      ))}
      <Remainder count={hiddenCount(notice)} href={noticeHref(notice.link, organizationId)} />
    </NoticeCard>
  )
}

/**
 * Invitations waiting for an answer, to a client or to the team: one shape, one
 * rule for what they hold, a different register to open. The contact arrives
 * masked and is shown as it arrived.
 */
function InvitationsNotice({
  notice,
  organizationId,
  slot,
  icon,
  one,
  many,
  action,
}: {
  notice: TodayInvitations
  organizationId: string
  slot: string
  icon: IconName
  one: string
  many: string
  action: string
}) {
  const href = noticeHref(notice.link, organizationId)

  return (
    <NoticeCard
      slot={slot}
      icon={icon}
      count={notice.count}
      one={one}
      many={many}
      note="Pendientes, o vencidas en los últimos siete días."
      action={href ? <NoticeAction href={href}>{action}</NoticeAction> : null}
    >
      {notice.items.map((item) => (
        <li key={item.invitation_id}>
          <span data-today-chip>
            <ChipText
              name={item.contact}
              detail={[
                item.proposed_role_code ? organizationRoleName(item.proposed_role_code) : null,
                invitationStateLabel(item.state),
                `${invitationExpiryPhrase(item.state).toLowerCase()} ${formatDate(item.expires_at)}`,
              ]
                .filter((part) => part !== null)
                .join(' · ')}
            />
          </span>
        </li>
      ))}
      <Remainder count={hiddenCount(notice)} href={href} />
    </NoticeCard>
  )
}

/**
 * The caller's own clients: sessions of their last closed week left unlogged,
 * and results finished in the last forty-eight hours. The note is not
 * decoration: building this notice writes a line in each client's access log.
 */
/**
 * `HU-STUDIO-089` criterion 1. Who the assistant left something about, and how
 * much of it waits. The entry carries counts and no words of hers: the client's
 * own screen reads them, where the read is recorded.
 */
function AssistantNotice({
  notice,
  organizationId,
}: {
  notice: TodayAssistant
  organizationId: string
}) {
  return (
    <NoticeCard
      slot="assistant"
      mark={<AssistantMark size={32} state="proposing" />}
      count={notice.count}
      one="cliente con algo de Spot por decidir"
      many="clientes con algo de Spot por decidir"
      note="Cambios listos para confirmar y avisos que no has visto. Nada cambia hasta que decidas."
    >
      {notice.items.map((item) => (
        <PersonChip
          key={item.person_id}
          href={assistantRowHref(organizationId, item)}
          name={item.display_name}
          detail={assistantWaitingWords(item)}
        />
      ))}
      <Remainder count={hiddenCount(notice)} href={noticeHref(notice.link, organizationId)} />
    </NoticeCard>
  )
}

function TrainingNotice({
  notice,
  organizationId,
}: {
  notice: TodayTraining
  organizationId: string
}) {
  return (
    <NoticeCard
      slot="training"
      icon="training"
      count={notice.count}
      one="cliente tuyo por revisar esta semana"
      many="clientes tuyos por revisar esta semana"
      note="Revisar esta lista queda en el registro de accesos de cada cliente."
    >
      {notice.items.map((item) => (
        <PersonChip
          key={item.person_id}
          // With something of the assistant waiting, the row opens where he decides it.
          href={
            item.assistant && assistantWaitingWords(item.assistant)
              ? assistantRowHref(organizationId, item)
              : noticeRowHref(notice.link, organizationId, item)
          }
          name={item.display_name}
          detail={trainingRowSentence(item)}
        />
      ))}
      <Remainder count={hiddenCount(notice)} href={noticeHref(notice.link, organizationId)} />
    </NoticeCard>
  )
}

/** Who joined in the last seven days. Nothing waits on the caller here. */
function NewClientsNotice({
  notice,
  organizationId,
}: {
  notice: TodayRelationships
  organizationId: string
}) {
  const href = noticeHref(notice.link, organizationId)

  return (
    <NoticeCard
      slot="new-clients"
      icon="people"
      count={notice.count}
      one="cliente nuevo esta semana"
      many="clientes nuevos esta semana"
      note="Se sumaron en los últimos siete días."
      action={href ? <NoticeAction href={href}>Ver clientes</NoticeAction> : null}
    >
      {notice.items.map((item) => (
        <PersonChip
          key={item.relationship_id}
          href={null}
          name={item.display_name}
          detail={`desde el ${formatDate(item.started_at)}`}
        />
      ))}
      <Remainder count={hiddenCount(notice)} href={href} />
    </NoticeCard>
  )
}

/**
 * One notice as one card of its own: an icon, the count inside the sentence,
 * why it is here, the one way into its register, and the people it is about.
 *
 * `waiting` marks the two notices where a person waits on the organization, and
 * only those take the urgent tone.
 */
function NoticeCard({
  slot,
  icon,
  mark,
  waiting = false,
  count,
  one,
  many,
  note,
  action = null,
  children,
}: {
  slot: string
  icon?: IconName
  /** Drawn in place of the icon: the assistant is known by its own mark. */
  mark?: ReactNode
  waiting?: boolean
  count: number
  one: string
  many: string
  note: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <Card
      size="sm"
      data-today-notice
      data-today-notice-slot={slot}
      data-today-notice-waiting={waiting ? '' : undefined}
    >
      <CardContent data-today-notice-body>
        <span data-today-notice-icon aria-hidden="true">
          {mark ?? (icon ? <FoundationIcon name={icon} decorative /> : null)}
        </span>
        <div data-today-notice-text>
          <Text as="h3" role="control" size="sm" data-today-notice-title>
            {count} {count === 1 ? one : many}
          </Text>
          <Text size="xs" color="secondary" data-today-notice-note>
            {note}
          </Text>
        </div>
        {action}
        <ul data-today-chips>{children}</ul>
      </CardContent>
    </Card>
  )
}

/**
 * A person on a notice. A link when the notice's operation acts on one thing;
 * a `null` destination means this app has no screen for it, so the chip stays
 * readable rather than becoming a dead link.
 */
function PersonChip({ href, name, detail }: { href: string | null; name: string; detail: string }) {
  const body = (
    <>
      <Avatar decorative size="sm">
        <AvatarFallback>{clientInitials(name)}</AvatarFallback>
      </Avatar>
      <ChipText name={name} detail={detail} />
    </>
  )

  return (
    <li>
      {href ? (
        <Link href={href} data-today-chip data-today-chip-link>
          {body}
        </Link>
      ) : (
        <span data-today-chip>{body}</span>
      )}
    </li>
  )
}

function ChipText({ name, detail }: { name: string; detail: string }) {
  return (
    <span data-today-chip-text>
      <strong data-today-chip-name>{name}</strong>
      <Text as="span" size="xs" color="muted" data-today-chip-detail>
        {detail}
      </Text>
    </span>
  )
}

/**
 * What the notice covers beyond the five it listed. A link when a screen lists
 * the rest, plain text when none does: «y 7 más» leading nowhere is honest.
 */
function Remainder({ count, href }: { count: number; href: string | null }) {
  if (count === 0) return null

  const words = `y ${count} más`
  return (
    <li data-today-chip-remainder>
      {href ? (
        <Link href={href} data-today-chip data-today-chip-link>
          {words}
        </Link>
      ) : (
        <Text as="span" size="xs" color="muted" data-today-chip>
          {words}
        </Text>
      )}
    </li>
  )
}

/** The one way into a notice's register, as a text link with its arrow. */
function NoticeAction({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      data-today-notice-action
      data-slot="button"
      data-variant="link"
      className={buttonVariants({ variant: 'link', size: 'sm' })}
    >
      {children}
      <FoundationIcon name="forward" size="sm" decorative />
    </Link>
  )
}

/** The shape the home will take: the figures, then two notices. */
export function LoadingPanel() {
  return (
    <div data-today-panel="home">
      <Skeleton data-today-metrics-placeholder />
      <Skeleton data-today-notice-placeholder />
      <Skeleton data-today-notice-placeholder />
    </div>
  )
}

/**
 * Not this caller's to read. The copy says what it means for them rather than
 * naming a policy, and offers no way to ask again: this screen grants nothing.
 */
export function DeniedPanel() {
  return (
    <div data-today-panel>
      <Alert variant="danger" live="polite" data-today-denied>
        <AlertTitle>No puedes ver el estado de esta organización</AlertTitle>
        <AlertDescription>
          Tu membresía ya no lo permite. Puedes seguir trabajando en las demás secciones.
        </AlertDescription>
      </Alert>
    </div>
  )
}

export function FailurePanel({ onRetry }: { onRetry: () => void }) {
  return (
    <div data-today-panel>
      <Alert variant="danger" live="polite" data-today-failure>
        <AlertTitle>No pudimos cargar lo que necesita tu atención</AlertTitle>
        <AlertDescription>
          La conexión falló de forma temporal. Nada de lo pendiente cambió.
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

export function dayName(value: string): string {
  const day = DAY_FORMATTER.format(new Date(value))
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}`
}

function formatDate(value: string): string {
  return DATE_FORMATTER.format(new Date(value))
}

/** A change with its sign: a real minus, never a hyphen. */
function signed(value: number): string {
  if (value > 0) return `+${value}`
  if (value < 0) return `−${Math.abs(value)}`
  return '0'
}

/** «a», «a ni b», «a, b ni c»: what the clear line says it has none of. */
function joinSpanish(words: readonly string[]): string {
  if (words.length < 2) return words.join('')
  return `${words.slice(0, -1).join(', ')} ni ${words.at(-1) ?? ''}`
}
