import { Badge } from '@allfitone/react/components/badge'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@allfitone/react/components/card'
import { Button } from '@allfitone/react/components/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@allfitone/react/components/collapsible'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@allfitone/react/components/empty'
import { StatStrip, StatStripItem } from '@allfitone/react/components/stat-strip'
import { Text } from '@allfitone/react/components/text'
import { WorkspaceTitle } from '@allfitone/react/components/workspace-shell'
import { FoundationIcon } from '@allfitone/react/icons'

import { MembershipResignation } from './membership-resignation'
import { organizationTypeLabel } from './membership-selector'
import { canResign, whyResignationUnavailable } from '@/lib/membership-resignation'
import { membershipRoleLabels, membershipRoleSummary } from '@/lib/membership-roles'
import type { Membership } from '@/lib/studio-api'

export function ProfessionalMemberships({ memberships }: { memberships: Membership[] }) {
  const active = memberships
    .filter((membership) => membership.status === 'active')
    .toSorted((left, right) => left.display_name.localeCompare(right.display_name, 'es'))
  const terminated = memberships
    .filter((membership) => membership.status === 'terminated')
    .toSorted((left, right) => {
      const byEndDate = (right.ended_at ?? '').localeCompare(left.ended_at ?? '')
      return byEndDate || left.display_name.localeCompare(right.display_name, 'es')
    })
  return (
    <section data-profile-section aria-labelledby="memberships-title">
      <header data-profile-section-heading>
        <div data-profile-section-heading-text>
          {/* No kicker, for the reason the credentials section gives: «Actividad
              en Studio» said what the heading and the sentence under it already
              say, and only one of the three sections on this screen carried
              one. */}
          <WorkspaceTitle as="h2" id="memberships-title">
            Vinculaciones
          </WorkspaceTitle>
          {/* It used to end «esta vista no cambia roles ni permisos», which
              renouncing makes false: it closes your roles along with the
              membership. Says what can be done here instead. */}
          <p data-page-header-description>
            Consulta tus vinculaciones y renuncia a la que ya no quieras mantener.
          </p>
        </div>
      </header>
      {/* Always two figures, so the strip always shares the row. */}
      <div data-profile-signals data-signals-multiple>
        <StatStrip>
          <StatStripItem value={active.length} label="Vinculaciones activas" />
          <StatStripItem value={terminated.length} label="Vinculaciones finalizadas" />
        </StatStrip>
      </div>
      {active.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FoundationIcon name="organization" decorative />
            </EmptyMedia>
            <EmptyTitle>Aún no tienes vinculaciones</EmptyTitle>
            <EmptyDescription>
              Puedes crear una organización o aceptar una invitación cuando lo necesites.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div data-membership-context-grid>
          {active.map((membership) => (
            <Card key={membership.membership_id}>
              <CardHeader>
                <CardDescription data-profile-kicker>
                  {organizationTypeLabel(membership.type_code)}
                </CardDescription>
                <CardTitle role="heading" aria-level={3}>
                  {membership.display_name}
                </CardTitle>
              </CardHeader>
              <CardContent data-membership-card-body>
                {/* One badge per role, in the body rather than the header
                    action. Joined into a single badge that cannot wrap,
                    "Propietario · Administrador" ran 7px past the viewport at
                    320px: the header sizes its action column to its content. */}
                <div data-membership-roles>
                  {membershipRoleLabels(membership.roles).map((label) => (
                    <Badge key={label} variant="secondary">
                      {label}
                    </Badge>
                  ))}
                </div>
                <p>Vinculación activa desde {formatDate(membership.joined_at)}.</p>
              </CardContent>
              <ActiveMembershipFooter membership={membership} />
            </Card>
          ))}
        </div>
      )}
      {terminated.length > 0 ? (
        <Collapsible data-membership-history>
          <CollapsibleTrigger render={<Button variant="ghost" />} data-history-trigger>
            Historial de vinculaciones · {terminated.length}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div data-membership-context-grid>
              {terminated.map((membership) => (
                <Card key={membership.membership_id} data-membership-terminated>
                  <CardHeader>
                    <CardDescription data-profile-kicker>
                      {organizationTypeLabel(membership.type_code)}
                    </CardDescription>
                    <CardTitle role="heading" aria-level={3}>
                      {membership.display_name}
                    </CardTitle>
                    <CardAction>
                      <Badge variant="outline">Finalizada</Badge>
                    </CardAction>
                  </CardHeader>
                  <CardContent>
                    <p>
                      {membershipRoleSummary(membership.roles)} · {formatDate(membership.joined_at)}
                      {' — '}
                      {membership.ended_at
                        ? formatDate(membership.ended_at)
                        : 'Sin fecha registrada'}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </section>
  )
}

/**
 * The action, or the reason there is none.
 *
 * An owner gets the reason rather than silence: «¿y cómo salgo de aquí?» is
 * the question a missing control asks, and on this one card the answer is not
 * «no se puede» but «todavía no». Every other membership in this grid is
 * active and resignable, so no third branch renders anything.
 */
function ActiveMembershipFooter({ membership }: { membership: Membership }) {
  if (canResign(membership)) {
    return (
      <CardFooter>
        <div data-card-footer-actions>
          <MembershipResignation membership={membership} />
        </div>
      </CardFooter>
    )
  }
  if (whyResignationUnavailable(membership) !== 'owner') return null
  return (
    <CardFooter>
      <Text size="sm" color="muted" data-membership-resignation-blocked>
        Como propietario no puedes renunciar: primero hay que transferir la propiedad del gimnasio a
        otra persona.
      </Text>
    </CardFooter>
  )
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium' }).format(new Date(value))
}
