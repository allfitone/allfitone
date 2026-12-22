'use client'

import { buttonVariants } from '@allfitone/react/components/button'
import { Skeleton } from '@allfitone/react/components/skeleton'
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
import { noticeHref, teamRoles } from '@/lib/studio-today'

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
          <p data-today-day>
            <time dateTime={today.generated_at}>{dayName(today.generated_at)}</time>
          </p>
          <h2 data-today-hello>Cómo va la organización</h2>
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
        <p data-today-indicator-nothing>Tu rol no abre indicadores de esta organización.</p>
      ) : null}
    </div>
  )
}

/**
 * How the team divides by role: one mark per member under each, the names and
 * counts in text, so the marks add nothing a reader of the text is missing.
 */
function TeamState({ notice, organizationId }: { notice: TodayTeam; organizationId: string }) {
  const href = noticeHref(notice.link, organizationId)
  const roles = teamRoles(notice.by_role)

  return (
    <section data-today-state aria-labelledby="today-team-heading">
      <div data-today-state-head>
        <h2 id="today-team-heading" data-today-state-title>
          Tu equipo
        </h2>
        {href ? (
          <Link
            href={href}
            data-slot="button"
            data-variant="outline"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            Ver equipo
          </Link>
        ) : null}
      </div>
      {roles.length > 0 ? (
        <ul data-today-roles>
          {roles.map((role) => (
            <li key={role.role_code} data-today-role>
              <span data-today-role-name>
                <strong data-today-role-count>{role.count}</strong> {role.name}
              </span>
              {role.marks > 0 ? (
                <span data-today-ticks="role" aria-hidden="true">
                  {Array.from({ length: role.marks }, (_, index) => (
                    // Position is identity here: the marks are a count.
                    <span key={index} data-today-tick="logged" />
                  ))}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
