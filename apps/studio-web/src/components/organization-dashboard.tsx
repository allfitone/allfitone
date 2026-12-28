'use client'

import { BarList } from '@allfitone/react/components/bar-list'
import { buttonVariants } from '@allfitone/react/components/button'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@allfitone/react/components/card'
import { Skeleton } from '@allfitone/react/components/skeleton'
import { Text } from '@allfitone/react/components/text'
import { useQuery } from '@tanstack/react-query'
import dynamic from 'next/dynamic'
import Link from 'next/link'

import { useOrganizationContext } from './organization-context'
import {
  DeniedPanel,
  FailurePanel,
  LoadingPanel,
  TodayMetrics,
  dayName,
} from './organization-workspace'
import type { TodayTeam } from '@/lib/studio-api'
import { isStudioForbidden, todayQueryOptions } from '@/lib/studio-query'
import { dashboardTitle, noticeHref, teamRoles } from '@/lib/studio-today'

// Its own download: the charts bring a plotting library nothing else here needs.
const TodayIndicators = dynamic(() => import('./today-indicators'), {
  ssr: false,
  loading: () => <Skeleton data-today-indicators-placeholder />,
})

/**
 * How the organization is doing: the indicators `OP-REL-020` sends beside the
 * notices, and the team, which the contract calls a state.
 *
 * They left the home because nobody has to act on them. The home keeps two
 * figures read from the same answer and a link here; this screen draws the
 * rest. It reads the same answer under the same rule — an indicator the
 * caller's roles do not open is absent, so it has no panel.
 */
export function OrganizationDashboard() {
  const { current } = useOrganizationContext()
  const organizationId = current.organization_id
  const query = useQuery(todayQueryOptions(organizationId))

  if (query.isPending) return <LoadingPanel />
  if (isStudioForbidden(query.error)) return <DeniedPanel />
  if (!query.data) return <FailurePanel onRetry={() => void query.refetch()} />

  const today = query.data
  const indicators = today.indicators
  const hasIndicators = indicators !== undefined && Object.keys(indicators).length > 0
  const team = today.notices.team

  return (
    <div data-today-panel="dashboard">
      <header data-today-top>
        <div data-today-lead>
          <Text size="xs" color="secondary">
            <time dateTime={today.generated_at}>{dayName(today.generated_at)}</time>
          </Text>
          <Text as="h2" role="control" size="2xl">
            {dashboardTitle(current.type_code)}
          </Text>
        </div>
        <Link
          href={`/organizations/${organizationId}`}
          data-slot="button"
          data-variant="outline"
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          Volver a Inicio
        </Link>
      </header>

      <TodayMetrics today={today} />

      {hasIndicators ? (
        <TodayIndicators indicators={indicators} organizationId={organizationId} />
      ) : null}

      {team ? <TeamState notice={team} organizationId={organizationId} /> : null}

      {!hasIndicators && !team ? (
        <Text size="sm" color="muted">
          Tu rol no abre indicadores de esta organización.
        </Text>
      ) : null}
    </div>
  )
}

/** How the team divides by role, drawn like the clients of each professional. */
function TeamState({ notice, organizationId }: { notice: TodayTeam; organizationId: string }) {
  const href = noticeHref(notice.link, organizationId)
  const roles = teamRoles(notice.by_role)

  return (
    <Card role="region" aria-labelledby="today-team-heading" data-today-state>
      <CardHeader>
        <CardTitle role="heading" aria-level={2} id="today-team-heading">
          Tu equipo
        </CardTitle>
        {href ? (
          <CardAction>
            <Link
              href={href}
              data-slot="button"
              data-variant="outline"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Ver equipo
            </Link>
          </CardAction>
        ) : null}
      </CardHeader>
      {roles.length > 0 ? (
        <CardContent>
          <BarList aria-label="Integrantes por rol" items={roles} data-today-roles />
        </CardContent>
      ) : null}
    </Card>
  )
}
