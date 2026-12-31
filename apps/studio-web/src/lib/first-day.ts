/**
 * What is already on its way in a space that has no clients yet, as lines to read.
 *
 * Each line is a fact of the server: the invitation that waits for Allfit One, the coach
 * who has not answered, the review itself. With nothing sent, the line offers to send it.
 */
import type { Membership, OrganizationSetup, StudioToday } from './studio-api'
import { canInviteTeam } from './team-invitations'
import { teamInvitePath } from './team-sections'

const DAY_FORMATTER = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long' })

export type OnTheWayAction =
  /** Opens the one-field dialog: while Allfit One reviews, a client is invited nowhere else. */
  { kind: 'hold'; label: string } | { kind: 'link'; label: string; href: string }

export interface OnTheWayLine {
  slot: 'client' | 'coach' | 'review'
  icon: 'mail' | 'person' | 'team' | 'organization'
  /** Somebody else has to act before this moves. */
  waiting: boolean
  title: string
  note: string
  action: OnTheWayAction | null
}

export function onTheWayLines(
  space: Pick<Membership, 'organization_id' | 'display_name' | 'type_code' | 'roles'>,
  setup: OrganizationSetup,
  notices: StudioToday['notices'],
): readonly OnTheWayLine[] {
  const alone = space.type_code === 'professional_practice'
  const held = setup.held_client_invitation
  const lines: OnTheWayLine[] = []

  if (alone || held) lines.push(clientLine(space.organization_id, setup, notices))
  // A coach of the team reads its first days too, and adding to it is not theirs.
  if (!alone && canInviteTeam(space.roles)) {
    lines.push(coachLine(space.organization_id, notices))
  }
  if (setup.awaiting_activation) {
    lines.push({
      slot: 'review',
      icon: 'organization',
      waiting: true,
      title: `Allfit One está revisando ${space.display_name}`,
      note: 'Mientras tanto puedes armar sesiones, programas y tu equipo. Te escribimos cuando puedas recibir clientes.',
      action: null,
    })
  }
  return lines
}

function clientLine(
  organizationId: string,
  setup: OrganizationSetup,
  notices: StudioToday['notices'],
): OnTheWayLine {
  const held = setup.held_client_invitation
  const base = { slot: 'client', waiting: false } as const
  if (held) {
    return {
      ...base,
      icon: 'mail',
      title: `Invitación lista para ${held.contact_hint}`,
      note: 'Sale sola apenas tu espacio quede activo.',
      action: { kind: 'hold', label: 'Cambiar' },
    }
  }
  const sent = notices.client_invitations?.items[0]
  if (sent) {
    return {
      ...base,
      icon: 'mail',
      title: `Invitaste a ${sent.contact}`,
      note: `Le llegó un correo con tu invitación. ${expiry(sent)}`,
      action: null,
    }
  }
  return {
    ...base,
    icon: 'person',
    title: 'Invita a tu primer cliente',
    note: 'Con su correo basta.',
    action: setup.awaiting_activation
      ? { kind: 'hold', label: 'Invitar' }
      : {
          kind: 'link',
          label: 'Invitar',
          href: `/organizations/${organizationId}/clients/invitations/new`,
        },
  }
}

function coachLine(organizationId: string, notices: StudioToday['notices']): OnTheWayLine {
  const base = { slot: 'coach', icon: 'team', waiting: false } as const
  const sent = notices.team_invitations?.items[0]
  if (sent) {
    return {
      ...base,
      title: `Invitaste a ${sent.contact}`,
      note: `Le llegó un correo para entrar a tu equipo. ${expiry(sent)}`,
      action: null,
    }
  }
  return {
    ...base,
    title: 'Suma a tu primer coach',
    note: 'Con su correo basta. Entra apenas acepte.',
    action: { kind: 'link', label: 'Invitar', href: teamInvitePath(organizationId) },
  }
}

function expiry(invitation: { state: string; expires_at: string }): string {
  const day = DAY_FORMATTER.format(new Date(invitation.expires_at))
  return invitation.state === 'lapsed' ? `Venció el ${day}.` : `Vence el ${day}.`
}
