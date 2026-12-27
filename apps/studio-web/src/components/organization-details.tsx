'use client'

/**
 * The organization as its own members read it: identity, legal name, type and
 * the sites it operates from. Read-only by design — every write in this area
 * belongs to a story of its own.
 *
 * The one rule worth knowing before editing: a missing organization and one
 * this account has no membership in must render the same screen. PostgreSQL
 * already answers both with the same error, and telling them apart here would
 * hand anyone a way to probe which organizations exist.
 *
 * The shape is the one every other read register in Studio uses: the page
 * header carries the sentence that explains the view, and each region below is
 * a section with its own heading and its own action, set apart by a hairline
 * rather than boxed in a card. The two cards this screen used to stack were
 * the only page regions in Studio drawn as boxes.
 */

import { Alert, AlertAction, AlertDescription, AlertTitle } from '@allfitone/react/components/alert'
import { Badge } from '@allfitone/react/components/badge'
import { Button, buttonVariants } from '@allfitone/react/components/button'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@allfitone/react/components/empty'
import { Separator } from '@allfitone/react/components/separator'
import { Skeleton } from '@allfitone/react/components/skeleton'
import { StatStrip, StatStripItem } from '@allfitone/react/components/stat-strip'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@allfitone/react/components/table'
import { Text } from '@allfitone/react/components/text'
import { WorkspaceTitle } from '@allfitone/react/components/workspace-shell'
import { FoundationIcon } from '@allfitone/react/icons'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import Link from 'next/link'

import { organizationTypeLabel } from './membership-selector'
import { OrganizationAssistant } from './organization-assistant'
import { OrganizationClosure } from './organization-closure'
import { useOrganizationContext } from './organization-context'
import { WorkspacePageHeader } from './workspace-page-header'
import { canSetAssistantMaximum } from '@/lib/assistant-settings'
import { canCloseOrganization, closureBlockedReason } from '@/lib/organization-closure'
import { partitionSites, siteStatusLabel } from '@/lib/organization-details'
import { canManageOrganization } from '@/lib/organization-profile'
import { canManageSites } from '@/lib/organization-sites'
import type { OrganizationSite } from '@/lib/studio-api'
import {
  isStudioForbidden,
  isStudioNotFound,
  organizationQueryOptions,
  organizationRolesQueryOptions,
  organizationSubscriptionsQueryOptions,
} from '@/lib/studio-query'
import { useCompactTable } from '@/lib/use-compact-table'

const LEGAL_NAME_ABSENT = 'Sin razón social registrada'
const SUBSCRIPTION_PAGE_SIZE = 50

export function OrganizationDetails() {
  const { current } = useOrganizationContext()
  const query = useQuery(organizationQueryOptions(current.organization_id))
  const rolesQuery = useQuery(organizationRolesQueryOptions(current.organization_id))
  /*
   * Only the owner can close, so only the owner pays for this read.
   * `payments.check_organization_closure` refuses the closure while any
   * subscription is not `ended` — a suspended one included — so the screen
   * needs them all, not the active ones.
   */
  const mayClose = canCloseOrganization(current.roles, rolesQuery.data?.items)
  const subscriptionsQuery = useInfiniteQuery({
    ...organizationSubscriptionsQueryOptions(
      current.organization_id,
      'all',
      SUBSCRIPTION_PAGE_SIZE,
    ),
    enabled: mayClose,
  })
  const organization = query.data

  if (query.isPending) return <LoadingState />
  if (isStudioNotFound(query.error)) return <UnreachableState />
  if (isStudioForbidden(query.error)) return <DeniedState />
  if (!organization) return <FailureState onRetry={() => void query.refetch()} />

  const sites = partitionSites(organization.sites)
  /*
   * Offered only where the server would accept it, on both axes. The role is
   * the familiar one; the status is the database's: `update_organization`,
   * `create_site` and `update_site` each require `organization.status =
   * 'active'` and raise `P0002` otherwise, which these forms report as «Esta
   * organización ya no existe» — false, and alarming, about an organization
   * that does exist and is closed. A click that can only be refused costs the
   * person a trip and teaches them nothing.
   */
  const organizationIsActive = organization.status === 'active'
  const editPath =
    organizationIsActive && canManageOrganization(current.roles, rolesQuery.data?.items)
      ? `/organizations/${current.organization_id}/organization/edit`
      : null

  return (
    <section data-organization-details aria-label="Organización">
      {query.isFetching ? (
        <p data-query-refreshing role="status" aria-live="polite">
          Actualizando los datos de la organización…
        </p>
      ) : null}

      {/* No title of its own: the workspace bar above already carries the h1
          for this route, and a second one repeated the word it was reading.
          No organization name either — it is one of the three facts below, and
          the bar carries it too. Said three times it informs nobody, and it
          made every locator for that name ambiguous. */}
      <WorkspacePageHeader description="Los datos con los que Allfit identifica a tu organización, y las sedes desde las que opera." />

      <section data-workspace-section aria-labelledby="organization-facts-title">
        <header data-workspace-section-heading>
          <div data-workspace-section-heading-text>
            <WorkspaceTitle as="h2" id="organization-facts-title">
              Datos
            </WorkspaceTitle>
          </div>
          <div data-workspace-section-heading-actions>
            {/* Only the closure is worth a badge. «Activa» said the same thing
                on every visit, which is what made the account screen drop its
                own two: a badge that never varies carries no information. */}
            {organization.status === 'active' ? null : <Badge variant="secondary">Cerrada</Badge>}
            {editPath ? (
              <Link
                href={editPath}
                data-organization-edit
                data-slot="button"
                data-variant="outline"
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                Editar datos
              </Link>
            ) : null}
          </div>
        </header>
        <dl data-organization-facts>
          <DetailFact label="Nombre" value={organization.display_name} />
          <DetailFact
            label="Razón social"
            value={organization.legal_name ?? LEGAL_NAME_ABSENT}
            absent={organization.legal_name === null}
          />
          <DetailFact label="Tipo" value={organizationTypeLabel(organization.type_code)} />
        </dl>
      </section>

      <SitesSection
        sites={sites}
        total={organization.sites.length}
        newSitePath={
          organizationIsActive && canManageSites(current.roles, rolesQuery.data?.items)
            ? `/organizations/${current.organization_id}/organization/sites/new`
            : null
        }
      />

      {organizationIsActive && canSetAssistantMaximum(current.roles, rolesQuery.data?.items) ? (
        <OrganizationAssistant
          organizationId={current.organization_id}
          organizationName={organization.display_name}
        />
      ) : null}

      {/* Last, and only for the owner: a destructive action belongs at the end
          of what it destroys, never beside the link that edits it. An already
          closed organization is not offered it again. */}
      {mayClose && organization.status === 'active' ? (
        <OrganizationClosure
          organizationId={current.organization_id}
          organizationName={organization.display_name}
          blockedReason={closureBlockedReason(
            subscriptionsQuery.data?.pages.flatMap((page) => page.data) ?? [],
          )}
        />
      ) : null}
    </section>
  )
}

function SitesSection({
  sites,
  total,
  newSitePath,
}: {
  sites: ReturnType<typeof partitionSites>
  total: number
  newSitePath: string | null
}) {
  const ordered = [...sites.active, ...sites.inactive]
  const editBasePath = newSitePath?.replace(/\/new$/, '') ?? null
  const { compact, measuredRef } = useCompactTable<HTMLElement>()

  return (
    <section
      ref={measuredRef}
      data-workspace-section
      data-organization-sites
      aria-labelledby="organization-sites-title"
    >
      <Separator aria-hidden data-divider />
      <header data-workspace-section-heading>
        <div data-workspace-section-heading-text>
          <WorkspaceTitle as="h2" id="organization-sites-title">
            Sedes
          </WorkspaceTitle>
        </div>
        {/* Only for a role the server would accept. Offering it to everyone
            would spend a click to reach a refusal. */}
        {newSitePath ? (
          <div data-workspace-section-heading-actions>
            <Link
              href={newSitePath}
              data-slot="button"
              data-variant="outline"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Registrar sede
            </Link>
          </div>
        ) : null}
      </header>
      {total === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FoundationIcon name="organization" decorative />
            </EmptyMedia>
            <EmptyTitle>Aún no hay sedes registradas</EmptyTitle>
            <EmptyDescription>
              Cuando registres una sede aparecerá aquí con su dirección y su estado.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          {/* Two figures, so the strip shares the row the way the account
              screen does. Withdrawn sites still count: they are the reason
              a site never disappears from this list. */}
          <div data-organization-signals data-signals-multiple>
            <StatStrip>
              <StatStripItem value={sites.active.length} label="Sedes activas" />
              <StatStripItem value={sites.inactive.length} label="Sedes inactivas" />
            </StatStrip>
          </div>
          {/* Four facts per site do not fit the space a narrow register has,
              so it gets the same data as rows. Only one presentation is
              rendered — see useCompactTable. */}
          {compact ? (
            <ul data-organization-site-list aria-label="Sedes de la organización">
              {ordered.map((site) => (
                <SiteRow
                  key={site.id}
                  site={site}
                  editPath={editBasePath ? `${editBasePath}/${site.id}` : null}
                />
              ))}
            </ul>
          ) : (
            <Table
              aria-label="Sedes de la organización"
              scrollAreaLabel="Tabla de sedes de la organización"
              data-studio-register="sites"
            >
              <TableHeader>
                <TableRow>
                  <TableHead>Sede</TableHead>
                  <TableHead>Dirección</TableHead>
                  <TableHead>Estado</TableHead>
                  {/* No column for an action nobody on this screen may take:
                      an empty one would be four headings and three facts. */}
                  {editBasePath ? <TableHead>Acciones</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {ordered.map((site) => (
                  <SiteTableRow
                    key={site.id}
                    site={site}
                    editPath={editBasePath ? `${editBasePath}/${site.id}` : null}
                    withActions={editBasePath !== null}
                  />
                ))}
              </TableBody>
            </Table>
          )}
        </>
      )}
    </section>
  )
}

function SiteRow({ site, editPath }: { site: OrganizationSite; editPath: string | null }) {
  return (
    <li
      data-organization-site
      {...(site.status === 'inactive' ? { 'data-site-inactive': '' } : {})}
    >
      <div data-organization-site-identity>
        <strong data-organization-site-name>{site.name}</strong>
        <Text as="span" size="sm" color="muted" data-organization-site-address>
          {site.address ?? 'Sin dirección registrada'}
        </Text>
      </div>
      <Badge variant={site.status === 'active' ? 'success' : 'secondary'}>
        {siteStatusLabel(site.status)}
      </Badge>
      {/* Named for the site it edits: three rows of bare "Editar" give a
          screen reader three identical links and no way to tell them apart. */}
      {editPath ? (
        <Link
          href={editPath}
          data-organization-site-edit
          aria-label={`Editar ${site.name}`}
          className={buttonVariants({ variant: 'ghost', size: 'sm' })}
          data-slot="button"
          data-variant="ghost"
        >
          Editar
        </Link>
      ) : null}
    </li>
  )
}

/**
 * The same four facts as the row above, in columns. The heading row is what
 * makes them legible once the canvas is wide: without it a name at the left of
 * a 400px column and a badge at the left of the next read as a row that drifted
 * apart, which is the shape the canvas is not allowed to buy.
 */
function SiteTableRow({
  site,
  editPath,
  withActions,
}: {
  site: OrganizationSite
  editPath: string | null
  withActions: boolean
}) {
  return (
    <TableRow
      data-organization-site
      {...(site.status === 'inactive' ? { 'data-site-inactive': '' } : {})}
    >
      <TableCell>
        <strong data-organization-site-name>{site.name}</strong>
      </TableCell>
      <TableCell>
        <Text as="span" size="sm" color="muted" data-organization-site-address>
          {site.address ?? 'Sin dirección registrada'}
        </Text>
      </TableCell>
      <TableCell>
        <Badge variant={site.status === 'active' ? 'success' : 'secondary'}>
          {siteStatusLabel(site.status)}
        </Badge>
      </TableCell>
      {withActions ? (
        <TableCell>
          {editPath ? (
            <Link
              href={editPath}
              data-organization-site-edit
              aria-label={`Editar ${site.name}`}
              className={buttonVariants({ variant: 'ghost', size: 'sm' })}
              data-slot="button"
              data-variant="ghost"
            >
              Editar
            </Link>
          ) : null}
        </TableCell>
      ) : null}
    </TableRow>
  )
}

function DetailFact({
  label,
  value,
  absent = false,
}: {
  label: string
  value: string
  absent?: boolean
}) {
  return (
    <div data-organization-fact>
      <Text as="dt" size="sm" color="muted">
        {label}
      </Text>
      <Text as="dd" color={absent ? 'muted' : 'primary'}>
        {value}
      </Text>
    </div>
  )
}

function LoadingState() {
  return (
    <div data-organization-details data-organization-loading>
      <Skeleton data-organization-details-placeholder />
      <Skeleton data-organization-card-placeholder />
      <Skeleton data-organization-card-placeholder />
    </div>
  )
}

/**
 * Absent, or not ours to read. The copy deliberately commits to neither: see
 * the note at the top of this file.
 */
function UnreachableState() {
  return (
    <div data-organization-details>
      <Empty data-organization-unreachable>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FoundationIcon name="organization" decorative />
          </EmptyMedia>
          <EmptyTitle>No encontramos esta organización</EmptyTitle>
          <EmptyDescription>
            Puede que ya no exista o que tu vinculación haya terminado. Elige otra desde Mis
            espacios.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </div>
  )
}

// A denial, not an outage: offering a retry here would offer something that
// cannot succeed.
function DeniedState() {
  return (
    <div data-organization-details>
      <Alert variant="danger" live="polite" data-organization-denied>
        <AlertTitle>No puedes consultar estos datos</AlertTitle>
        <AlertDescription>
          Tu rol en esta organización no incluye esta vista. Puedes seguir trabajando en las demás
          secciones.
        </AlertDescription>
      </Alert>
    </div>
  )
}

function FailureState({ onRetry }: { onRetry: () => void }) {
  return (
    <div data-organization-details>
      <Alert variant="danger" live="polite" data-organization-failure>
        <AlertTitle>No pudimos cargar los datos de tu organización</AlertTitle>
        <AlertDescription>
          La conexión falló de forma temporal. Los datos siguen intactos.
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
