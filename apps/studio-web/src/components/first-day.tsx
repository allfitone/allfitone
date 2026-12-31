'use client'

import { Button, buttonVariants } from '@allfitone/react/components/button'
import { Card, CardContent } from '@allfitone/react/components/card'
import { IconTile } from '@allfitone/react/components/icon-tile'
import {
  SpotlightCard,
  SpotlightCardCopy,
  SpotlightCardMedia,
  SpotlightCardTitle,
} from '@allfitone/react/components/spotlight-card'
import { Text } from '@allfitone/react/components/text'
import { FoundationIcon } from '@allfitone/react/icons'
import Link from 'next/link'
import { useState } from 'react'

import { HeldInvitationDialog } from './held-invitation-dialog'
import { useOrganizationContext } from './organization-context'
import { dayName } from './organization-workspace'
import { libraryCreatePath } from '@/lib/content-library'
import { onTheWayLines, type OnTheWayLine } from '@/lib/first-day'
import type { OrganizationSetup, StudioToday } from '@/lib/studio-api'

const FIRST_SESSION_PICTURE = '/images/landing/step-plan-3.webp'

/**
 * Inicio before the first session exists: one thing to do, and what is already on its
 * way. The figures would all read zero here, so they wait until there is one to show.
 */
export function FirstDay({ setup, today }: { setup: OrganizationSetup; today: StudioToday }) {
  const { current } = useOrganizationContext()

  return (
    <div data-today-panel="home" data-first-day>
      <header data-today-top>
        <div data-today-lead>
          <Text size="xs" color="secondary">
            <time dateTime={today.generated_at}>{dayName(today.generated_at)}</time>
          </Text>
          <Text as="h2" role="control" size="2xl" data-today-hello>
            Empieza por tu primera sesión
          </Text>
        </div>
      </header>

      <SpotlightCard aria-labelledby="first-session-title">
        <SpotlightCardCopy>
          <SpotlightCardTitle id="first-session-title">
            Arma una sesión. Úsala en todos tus programas.
          </SpotlightCardTitle>
          <Text color="secondary">
            La guardas como plantilla en tu biblioteca. Con dos o tres ya puedes armar un programa
            por semanas y asignárselo a tus clientes.
          </Text>
          <Link
            href={libraryCreatePath(current.organization_id, 'templates')}
            data-slot="button"
            data-variant="default"
            className={buttonVariants({ size: 'lg' })}
          >
            Crear mi primera plantilla
          </Link>
        </SpotlightCardCopy>
        <SpotlightCardMedia src={FIRST_SESSION_PICTURE} />
      </SpotlightCard>

      <OnTheWay setup={setup} today={today} />
    </div>
  )
}

/** Also over the usual home for as long as Allfit One reviews the space. */
export function OnTheWay({ setup, today }: { setup: OrganizationSetup; today: StudioToday }) {
  const { current } = useOrganizationContext()
  const [inviting, setInviting] = useState(false)
  const lines = onTheWayLines(current, setup, today.notices)

  if (lines.length === 0) return null

  return (
    <section data-today-inbox aria-labelledby="on-the-way-heading">
      <div data-today-inbox-head>
        <Text as="h2" id="on-the-way-heading" role="control">
          En camino
        </Text>
      </div>
      <div data-today-group="next">
        {lines.map((line) => (
          <Line key={line.slot} line={line} onHold={() => setInviting(true)} />
        ))}
      </div>
      <HeldInvitationDialog
        open={inviting}
        onOpenChange={setInviting}
        replacing={setup.held_client_invitation !== null}
      />
    </section>
  )
}

function Line({ line, onHold }: { line: OnTheWayLine; onHold: () => void }) {
  return (
    <Card
      size="sm"
      data-today-notice
      data-today-notice-slot={`on-the-way-${line.slot}`}
      data-today-notice-waiting={line.waiting ? '' : undefined}
    >
      <CardContent data-today-notice-body>
        <IconTile tone={line.waiting ? 'warning' : 'accent'} data-today-notice-icon>
          <FoundationIcon name={line.icon} decorative />
        </IconTile>
        <div data-today-notice-text>
          <Text as="h3" role="control" size="sm" data-today-notice-title>
            {line.title}
          </Text>
          <Text size="xs" color="secondary" data-today-notice-note>
            {line.note}
          </Text>
        </div>
        {line.action?.kind === 'hold' ? (
          <Button variant="outline" size="sm" data-on-the-way-action onClick={onHold}>
            {line.action.label}
          </Button>
        ) : line.action ? (
          <Link
            href={line.action.href}
            data-on-the-way-action
            data-slot="button"
            data-variant="outline"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            {line.action.label}
          </Link>
        ) : null}
      </CardContent>
    </Card>
  )
}
