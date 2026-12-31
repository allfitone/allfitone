'use client'

/**
 * How one relationship stands: the link, who attends the person, and which
 * permissions they granted.
 *
 * Two rules worth knowing before editing.
 *
 * **A permission is not the data it covers.** This screen names categories and
 * states and never reaches for content. Adding a field that shows what a
 * permission protects would break the story it implements.
 *
 * **A coach reads a narrower answer than an owner.** The row policy in
 * PostgreSQL shows a coach their own assignment and not the others, so an empty
 * substitutions panel can mean either "there are none" or "none that are yours
 * to see". The panel says which, because a reader who assumes the first would
 * read a missing substitution as a defect.
 */

import { Alert, AlertAction, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import { Avatar, AvatarFallback } from '@allfitone/react/components/avatar'
import { Badge } from '@allfitone/react/components/badge'
import { Button } from '@allfitone/react/components/button'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@allfitone/react/components/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@allfitone/react/components/empty'
import { Separator } from '@allfitone/react/components/separator'
import { Skeleton } from '@allfitone/react/components/skeleton'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@allfitone/react/components/table'
import { Text } from '@allfitone/react/components/text'
import { FoundationIcon } from '@allfitone/react/icons'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useParams } from 'next/navigation'

import { WorkspaceTitle } from '@allfitone/react/components/workspace-shell'
import { useOrganizationContext } from './organization-context'
import { RelationshipHolderChange } from './relationship-holder-change'
import { RelationshipHolderForm } from './relationship-holder-form'
import { RelationshipSubstitutionEnd } from './relationship-substitution-end'
import { RelationshipSubstitutionPropose } from './relationship-substitution-propose'
import { RelationshipTermination } from './relationship-termination'
import { formatCalendarDay } from '@/lib/calendar-day'
import { clientInitials, seesEveryClient } from '@/lib/client-directory'
import {
  assignableCoaches,
  canAssignProfessionals,
  reassignableCoaches,
} from '@/lib/relationship-holder'
import {
  accessLevelLabel,
  grantStatusLabel,
  grantStatusTone,
  orderGrants,
  substitutionStatusLabel,
  substitutionStatusTone,
} from '@/lib/relationship-state'
import {
  canEndSubstitution,
  canProposeSubstitution,
  coversThatStillMatterFirst,
  coversAvailable,
  seesEverySubstitution,
} from '@/lib/relationship-substitution'
import { canTerminateRelationship } from '@/lib/relationship-termination'
import { useCompactTable } from '@/lib/use-compact-table'
import type {
  OrganizationMembership,
  RelationshipGrant,
  RelationshipState,
  RelationshipSubstitution,
} from '@/lib/studio-api'
import {
  flattenMembershipPages,
  isStudioForbidden,
  isStudioNotFound,
  organizationMembershipsQueryOptions,
  organizationRolesQueryOptions,
  relationshipQueryOptions,
} from '@/lib/studio-query'

const DATE_FORMATTER = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium' })
// One page is enough to choose from: a gym with more than fifty active coaches
// needs a search, which is a different story nobody has written.
const COACH_PAGE_SIZE = 50

export function RelationshipStateScreen() {
  const { current } = useOrganizationContext()
  const params = useParams<{ relationshipId: string }>()
  const { compact, measuredRef } = useCompactTable<HTMLDivElement>()
  const rolesQuery = useQuery(organizationRolesQueryOptions(current.organization_id))
  const query = useQuery(relationshipQueryOptions(current.organization_id, params.relationshipId))
  const everyClient = seesEveryClient(current.roles, rolesQuery.data?.items)
  const mayAssign = canAssignProfessionals(current.roles, rolesQuery.data?.items)
  /*
   * Only fetched for somebody who could act on it, and only while the link is
   * live. A reader of the relationship has no reason to pull the team roster
   * down, and the command would refuse them anyway.
   *
   * The holder is here too, and is the reason this is not simply `mayAssign`:
   * `OP-REL-004` lets them propose their own cover, so they need the list of
   * who could take it even without the capability to assign anybody.
   */
  const isHolderOfThis =
    query.data?.holder?.membership_id !== undefined &&
    query.data.holder.membership_id === current.membership_id
  const needsCoaches = (mayAssign || isHolderOfThis) && query.data?.status === 'active'
  const coachesQuery = useInfiniteQuery({
    ...organizationMembershipsQueryOptions(current.organization_id, 'active', COACH_PAGE_SIZE),
    enabled: needsCoaches,
  })

  if (query.isPending) return <LoadingState />
  if (isStudioNotFound(query.error)) return <UnreachableState />
  if (isStudioForbidden(query.error)) return <DeniedState />
  if (!query.data) return <FailureState onRetry={() => void query.refetch()} />

  const relationship = query.data

  return (
    <div ref={measuredRef} data-relationship-state>
      {query.isFetching ? (
        <p data-query-refreshing role="status" aria-live="polite">
          Actualizando el estado del vínculo…
        </p>
      ) : null}

      <LinkPanel relationship={relationship} />
      <ProfessionalsPanel
        relationship={relationship}
        everyClient={everyClient}
        viewerMembershipId={current.membership_id}
        mayAssignProfessionals={mayAssign}
        organizationId={current.organization_id}
        roster={
          needsCoaches
            ? {
                memberships: flattenMembershipPages(coachesQuery.data),
                loading: coachesQuery.isPending,
              }
            : null
        }
      />
      <GrantsPanel grants={relationship.grants} compact={compact} />
      {canTerminateRelationship({
        mayAssignProfessionals: mayAssign,
        relationshipActive: relationship.status === 'active',
      }) ? (
        <RelationshipTermination
          organizationId={current.organization_id}
          relationship={relationship}
          clientName={relationship.display_name}
        />
      ) : null}
    </div>
  )
}

/**
 * «Cliente», not «El vínculo». The page is already titled «Vínculo» and the
 * tab «Estado», so a heading repeating either said the word twice and neither
 * time said who the reader was about to read about. This is the word the
 * sidebar entry and the directory already use for her.
 *
 * The sentence under it says what the badge beside it is about, so «Activo»
 * reads as the state of the link and not as something said about her.
 *
 * The sentence that stood here before — «esta vista no cambia nada: ni el
 * vínculo, ni quién atiende, ni los permisos» — is not kept, because the
 * screen contradicts it: it offers to change who attends, to propose a cover
 * and to end the link.
 */
function LinkPanel({ relationship }: { relationship: RelationshipState }) {
  const active = relationship.status === 'active'
  return (
    <section
      data-workspace-section
      data-relationship-link
      aria-labelledby="relationship-link-title"
    >
      <header data-workspace-section-heading>
        <div data-workspace-section-heading-text>
          <WorkspaceTitle as="h2" id="relationship-link-title">
            Cliente
          </WorkspaceTitle>
          <Text size="sm" color="muted" data-workspace-section-lead>
            Con quién es el vínculo y desde cuándo.
          </Text>
        </div>
        <div data-workspace-section-heading-actions>
          <Badge variant={active ? 'success' : 'secondary'}>
            {active ? 'Activo' : 'Terminado'}
          </Badge>
        </div>
      </header>
      <div data-workspace-section-body>
        {/* The person goes on her own full-width line, the way a directory card
            carries a name. Inside the label/value grid her name shared the row
            with the label and broke mid-word on a phone. */}
        <div data-client-identity data-relationship-subject>
          <Avatar decorative>
            <AvatarFallback>{clientInitials(relationship.display_name)}</AvatarFallback>
          </Avatar>
          <strong>{relationship.display_name}</strong>
        </div>
        <dl data-relationship-facts>
          <Text as="dt" role="label" size="xs" color="muted" uppercase>
            Desde
          </Text>
          <dd>{formatDate(relationship.started_at)}</dd>

          {relationship.ended_at ? (
            <>
              <Text as="dt" role="label" size="xs" color="muted" uppercase>
                Finalización
              </Text>
              <dd>{formatDate(relationship.ended_at)}</dd>
            </>
          ) : null}
        </dl>
      </div>
    </section>
  )
}

function ProfessionalsPanel({
  relationship,
  everyClient,
  viewerMembershipId,
  mayAssignProfessionals,
  organizationId,
  roster,
}: {
  relationship: RelationshipState
  everyClient: boolean
  /* Being the holder is an identity, not a role, so no capability answers it. */
  viewerMembershipId: string
  mayAssignProfessionals: boolean
  organizationId: string
  /* Only present for a reader who may assign, on a live relationship. */
  roster: { memberships: readonly OrganizationMembership[]; loading: boolean } | null
}) {
  const { holder, substitutions } = relationship
  const active = relationship.status === 'active'
  const isHolder = holder?.membership_id === viewerMembershipId
  /*
   * `OP-REL-004` accepts the holder as well as an administrator — they are the
   * one who knows they will be away. No other action on this card works that
   * way, so this cannot ride on `roster` alone.
   */
  const mayPropose = canProposeSubstitution({
    isHolder,
    mayAssignProfessionals,
    relationshipActive: active,
    hasHolder: Boolean(holder),
  })
  return (
    <section
      data-workspace-section
      data-relationship-professionals
      aria-labelledby="relationship-professionals-title"
    >
      <Separator aria-hidden data-divider />
      <header data-workspace-section-heading>
        <div data-workspace-section-heading-text>
          {/* Past tense once the link is over: "quién la atiende" on a terminated
              relationship claims somebody still does. */}
          <WorkspaceTitle as="h2" id="relationship-professionals-title">
            {active ? 'Quién la atiende' : 'Quién la atendía'}
          </WorkspaceTitle>
          <Text size="sm" color="muted" data-workspace-section-lead>
            Estar a cargo no es tener permiso: sin el consentimiento de la persona, el profesional
            responsable no ve nada suyo.
          </Text>
        </div>
      </header>
      <div data-workspace-section-body>
        {holder ? (
          <div data-relationship-holder>
            <div data-relationship-holder-head>
              <div data-client-identity data-relationship-subject>
                <Avatar decorative>
                  <AvatarFallback>{clientInitials(holder.display_name)}</AvatarFallback>
                </Avatar>
                <strong>{holder.display_name}</strong>
              </div>
              {roster ? (
                <RelationshipHolderChange
                  organizationId={organizationId}
                  relationshipId={relationship.relationship_id}
                  currentHolderName={holder.display_name}
                  coaches={reassignableCoaches(roster.memberships, holder.membership_id)}
                  loadingCoaches={roster.loading}
                />
              ) : null}
            </div>
            <dl data-relationship-facts>
              <Text as="dt" role="label" size="xs" color="muted" uppercase>
                Desde
              </Text>
              <dd>{formatDate(holder.valid_from)}</dd>
            </dl>
          </div>
        ) : roster ? (
          /*
           * One line and the form, not the empty block as well. The block's
           * description told the reader an administrator could assign somebody
           * — directly above the control that does exactly that, to the
           * administrator reading it. The state is worth saying; the
           * instruction is not.
           */
          <div data-relationship-assign-panel>
            <Text size="sm" color="muted" data-relationship-unattended>
              Nadie la atiende todavía.
            </Text>
            <RelationshipHolderForm
              organizationId={organizationId}
              relationshipId={relationship.relationship_id}
              coaches={assignableCoaches(roster.memberships)}
              loadingCoaches={roster.loading}
            />
          </div>
        ) : (
          /* Not an error and not an empty list: it is a person nobody was put in
             charge of, which is a state somebody has to resolve — and this
             reader cannot, so the block says who can. */
          <Empty data-relationship-no-holder>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FoundationIcon name="organization" decorative />
              </EmptyMedia>
              <EmptyTitle>{active ? 'Nadie la atiende todavía' : 'Nadie quedó a cargo'}</EmptyTitle>
              <EmptyDescription>
                {active
                  ? 'Un administrador puede asignar al profesional responsable de este vínculo.'
                  : 'El vínculo terminó sin un profesional responsable registrado.'}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}

        <div data-relationship-substitutions>
          <Separator aria-hidden data-divider />
          <div data-relationship-substitutions-head>
            <Text as="h3" size="lg" weight="bold" data-relationship-subheading>
              Suplencias
            </Text>
            {mayPropose && holder && roster ? (
              <RelationshipSubstitutionPropose
                organizationId={organizationId}
                relationshipId={relationship.relationship_id}
                holderName={holder.display_name}
                coaches={coversAvailable(roster.memberships, holder.membership_id)}
                loadingCoaches={roster.loading}
              />
            ) : null}
          </div>
          {substitutions.length === 0 ? (
            <Text size="sm" color="muted" data-relationship-no-substitutions>
              {seesEverySubstitution({ everyClient, isHolder })
                ? 'No hay suplencias registradas en este vínculo.'
                : /* The honest sentence for a reader who is neither the holder
                     nor an administrator — an accepted substitute, say. The
                     policy shows them their own assignment and not the others,
                     so "no hay" would be a claim this screen cannot make.
                     Since STUDIO-94 the holder does see them all, so they get
                     the definite sentence above. */
                  'No ves suplencias de este vínculo. Tu rol muestra solo tu propia asignación, así que puede haber otras.'}
            </Text>
          ) : (
            <ul data-relationship-substitution-list aria-label="Suplencias del vínculo">
              {coversThatStillMatterFirst(substitutions).map((substitution) => (
                <SubstitutionRow
                  key={substitution.assignment_id}
                  substitution={substitution}
                  organizationId={organizationId}
                  relationshipId={relationship.relationship_id}
                  holderName={holder?.display_name ?? 'el profesional responsable'}
                  mayEnd={canEndSubstitution({
                    mayAssignProfessionals,
                    relationshipActive: active,
                    status: substitution.status,
                  })}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}

function SubstitutionRow({
  substitution,
  organizationId,
  relationshipId,
  holderName,
  mayEnd,
}: {
  substitution: RelationshipSubstitution
  organizationId: string
  relationshipId: string
  holderName: string
  /*
   * Decided by the card, not here: the rule needs the relationship's state and
   * the reader's capability, and a row that worked it out for itself would be
   * a second copy of `OP-REL-006`'s actors to drift from the first.
   */
  mayEnd: boolean
}) {
  return (
    <li data-relationship-substitution>
      <div data-relationship-substitution-identity>
        <strong>{substitution.display_name}</strong>
        <Text as="span" size="sm" color="muted" data-relationship-substitution-window>
          {substitutionWindow(substitution)}
        </Text>
      </div>
      <Badge variant={substitutionStatusTone(substitution.status)}>
        {substitutionStatusLabel(substitution.status)}
      </Badge>
      {mayEnd ? (
        <RelationshipSubstitutionEnd
          organizationId={organizationId}
          relationshipId={relationshipId}
          substitutionId={substitution.assignment_id}
          substituteName={substitution.display_name}
          holderName={holderName}
        />
      ) : null}
    </li>
  )
}

/**
 * The permissions panel, and the one place where it would be easy to break the
 * story: every column here describes the permission — which category, which
 * version was agreed, whether it still stands — and none of them shows what the
 * permission protects.
 */
function GrantsPanel({
  grants,
  compact,
}: {
  grants: readonly RelationshipGrant[]
  compact: boolean
}) {
  const ordered = orderGrants(grants)
  const note = 'Lo que la persona aceptó compartir. Esta pantalla no muestra ningún dato suyo.'

  return (
    <section
      data-workspace-section
      data-relationship-grants
      aria-labelledby="relationship-grants-title"
    >
      <Separator aria-hidden data-divider />
      <header data-workspace-section-heading>
        <div data-workspace-section-heading-text>
          <WorkspaceTitle as="h2" id="relationship-grants-title">
            Permisos concedidos
          </WorkspaceTitle>
          <Text size="sm" color="muted" data-workspace-section-lead>
            Saber que existe un permiso no es leer lo que ampara. Aquí solo aparecen las categorías
            y su estado.
          </Text>
        </div>
      </header>
      <div data-workspace-section-body>
        {ordered.length === 0 ? (
          <Empty data-relationship-no-grants>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FoundationIcon name="organization" decorative />
              </EmptyMedia>
              <EmptyTitle>No concedió ningún permiso</EmptyTitle>
              <EmptyDescription>
                Es un resultado válido: alguien puede ser cliente del gimnasio sin que el gimnasio
                pueda leer nada suyo.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : compact ? (
          <ul data-relationship-grant-cards>
            {ordered.map((grant) => (
              <li key={grant.grant_id}>
                <GrantCard grant={grant} />
              </li>
            ))}
          </ul>
        ) : (
          <Table
            aria-label="Permisos concedidos"
            scrollAreaLabel="Tabla de permisos concedidos en este vínculo"
            data-studio-register="grants"
          >
            <colgroup>
              <col />
              <col />
              <col />
              <col />
            </colgroup>
            <TableCaption>{note}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Permiso</TableHead>
                <TableHead>Alcance</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Desde</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ordered.map((grant) => (
                <TableRow key={grant.grant_id}>
                  <TableCell>
                    <div data-relationship-grant-identity>
                      <strong>{grant.display_name ?? grant.scope_code}</strong>
                      <Text as="span" size="sm" color="muted" data-relationship-grant-version>
                        {versionLabel(grant)}
                      </Text>
                    </div>
                  </TableCell>
                  <TableCell>{accessLevelLabel(grant.access_level)}</TableCell>
                  <TableCell>
                    <Badge variant={grantStatusTone(grant.status)}>
                      {grantStatusLabel(grant.status)}
                    </Badge>
                  </TableCell>
                  <TableCell>{formatDate(grant.granted_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {ordered.length > 0 && compact ? (
          <Text size="sm" color="muted" data-relationship-grant-note>
            {note}
          </Text>
        ) : null}
      </div>
    </section>
  )
}

function GrantCard({ grant }: { grant: RelationshipGrant }) {
  return (
    <Card data-relationship-grant-card>
      <CardHeader>
        <CardTitle role="heading" aria-level={3}>
          {grant.display_name ?? grant.scope_code}
        </CardTitle>
        <CardAction>
          <Badge variant={grantStatusTone(grant.status)}>{grantStatusLabel(grant.status)}</Badge>
        </CardAction>
      </CardHeader>
      <CardContent>
        <dl data-relationship-facts>
          <Text as="dt" role="label" size="xs" color="muted" uppercase>
            Alcance
          </Text>
          <dd>{accessLevelLabel(grant.access_level)}</dd>

          <Text as="dt" role="label" size="xs" color="muted" uppercase>
            Versión
          </Text>
          <dd>{versionLabel(grant)}</dd>

          <Text as="dt" role="label" size="xs" color="muted" uppercase>
            Desde
          </Text>
          <dd>{formatDate(grant.granted_at)}</dd>

          {/* "Hasta", not "Retirado": the badge above already says the state, so
              repeating the word left the card saying "Retirado" twice, once as a
              state and once as a date. Paired with "Desde" it reads as the
              window the permission covered, which is what the date is. */}
          {grant.revoked_at ? (
            <>
              <Text as="dt" role="label" size="xs" color="muted" uppercase>
                Hasta
              </Text>
              <dd>{formatDate(grant.revoked_at)}</dd>
            </>
          ) : null}
        </dl>
      </CardContent>
    </Card>
  )
}

function LoadingState() {
  return (
    <div data-relationship-state data-relationship-loading>
      <Skeleton data-relationship-header-placeholder />
      <Skeleton data-relationship-card-placeholder />
      <Skeleton data-relationship-card-placeholder />
    </div>
  )
}

/**
 * Absent, or not ours to read. The copy commits to neither on purpose: telling a
 * coach that the relationship exists but is not theirs would reveal that the
 * organization has that person as a client.
 */
function UnreachableState() {
  return (
    <div data-relationship-state>
      <Empty data-relationship-unreachable>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FoundationIcon name="organization" decorative />
          </EmptyMedia>
          <EmptyTitle>No encontramos este vínculo</EmptyTitle>
          <EmptyDescription>
            Puede que no exista o que no esté entre los que atiendes. Vuelve a clientes para elegir
            otro.
          </EmptyDescription>
          {/* The way back is in the page header, where it is on every tab and
              on every state. A second one here was the same control twice. */}
        </EmptyHeader>
      </Empty>
    </div>
  )
}

// A denial, not an outage: a retry here would offer something that cannot
// succeed.
function DeniedState() {
  return (
    <div data-relationship-state>
      <Alert variant="danger" live="polite" data-relationship-denied>
        <AlertTitle>No puedes consultar este vínculo</AlertTitle>
        <AlertDescription>
          Tu rol en esta organización no incluye el directorio de clientes. Puedes seguir trabajando
          en las demás secciones.
        </AlertDescription>
      </Alert>
    </div>
  )
}

function FailureState({ onRetry }: { onRetry: () => void }) {
  return (
    <div data-relationship-state>
      <Alert variant="danger" live="polite" data-relationship-failure>
        <AlertTitle>No pudimos cargar el estado del vínculo</AlertTitle>
        <AlertDescription>
          La conexión falló de forma temporal. El vínculo y sus permisos siguen intactos.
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

/**
 * The version is shown because the story asks for it, and said as a sentence
 * rather than a bare number: "v2" beside a permission name invites the reader to
 * wonder what happened to v1.
 */
function versionLabel(grant: RelationshipGrant): string {
  return `Versión ${grant.version_number} del permiso`
}

/**
 * Both ends of this sentence are calendar days, so both are read as days.
 *
 * A substitution's `valid_from` looks like an instant and is not: `OP-REL-004`
 * stores the day it was given as midnight UTC. Formatted in the reader's own
 * zone that is the evening before, so a cover starting on the 14th was shown
 * starting on the 13th anywhere west of Greenwich — Colombia included. It is
 * the same defect `formatCalendarDay` exists to avoid, on the other half of
 * the same sentence.
 */
function substitutionWindow(substitution: RelationshipSubstitution): string {
  const from = substitutionStart(substitution.valid_from)
  return substitution.ends_on
    ? `Del ${from} al ${formatCalendarDay(substitution.ends_on)}`
    : `Desde ${from}`
}

/**
 * A substitution's start looks like an instant and is not: `OP-REL-004` stores
 * the day it was given as midnight UTC. Formatted in the reader's own zone that
 * is the evening before, so a cover starting on the 14th was shown starting on
 * the 13th anywhere west of Greenwich — Colombia included. The same defect
 * `formatCalendarDay` exists to avoid, on the other half of the same sentence.
 *
 * The day is taken from the instant in UTC rather than from the text, because
 * PostgreSQL writes a `timestamptz` into JSON using its session timezone: the
 * same midnight arrives as `...T00:00:00+00:00` or `...T19:00:00-05:00`
 * depending on a server setting, and only one of those starts with the day.
 */
function substitutionStart(instant: string): string {
  const parsed = new Date(instant)
  if (Number.isNaN(parsed.getTime())) return instant
  return formatCalendarDay(parsed.toISOString().slice(0, 10))
}

function formatDate(value: string): string {
  return DATE_FORMATTER.format(new Date(value))
}
