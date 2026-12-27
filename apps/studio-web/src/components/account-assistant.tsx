'use client'

import { AssistantMark } from '@allfitone/react/components/assistant-mark'
import { Button } from '@allfitone/react/components/button'
import { Card, CardContent, CardTitle } from '@allfitone/react/components/card'
import { Field, FieldLabel } from '@allfitone/react/components/field'
import { Separator } from '@allfitone/react/components/separator'
import { Skeleton } from '@allfitone/react/components/skeleton'
import { Switch } from '@allfitone/react/components/switch'
import { Text } from '@allfitone/react/components/text'
import { ToggleGroup, ToggleGroupItem } from '@allfitone/react/components/toggle-group'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'

import { useStudioSessionMutation } from './studio-query-provider'
import {
  ASSISTANT_LEVELS,
  heldByGymSentence,
  isAssistantLevel,
  levelFailure,
  levelWithinMaximum,
  ownLevelSentence,
} from '@/lib/assistant-settings'
import { createCommandIntentManager } from '@/lib/command-intent'
import {
  newCommand,
  studioApi,
  StudioApiError,
  type AssistantLevel,
  type CommandHeaders,
  type Membership,
} from '@/lib/studio-api'
import {
  assistantDailyEmailQueryOptions,
  assistantLevelQueryOptions,
  isStudioForbidden,
  isStudioQuerySessionCancelled,
} from '@/lib/studio-query'

/**
 * How much the assistant does for this professional, gym by gym.
 *
 * `HU-STUDIO-091`. It lives in their account because it is theirs: nobody else
 * of the team learns what they chose, and each gym is chosen apart, since the
 * same person may want proposals where they coach and silence where they only
 * keep the books. The gym's own ceiling is read beside each choice and said,
 * never enforced here: the server refuses a level above it.
 */
export function AccountAssistant({ memberships }: { memberships: readonly Membership[] }) {
  const active = memberships
    .filter((membership) => membership.status === 'active')
    .toSorted((left, right) => left.display_name.localeCompare(right.display_name, 'es'))
  if (active.length === 0) return null

  return (
    <Card data-account-assistant>
      <CardContent>
        <div data-account-assistant-heading>
          <AssistantMark size={22} />
          <CardTitle role="heading" aria-level={2}>
            Spot
          </CardTitle>
        </div>
        <Text size="sm" color="secondary" data-account-assistant-note>
          Cuánto hace Spot por ti en cada organización. Lo eliges tú y nadie más del equipo lo ve.
        </Text>
        <ul data-account-assistant-gyms>
          {active.map((membership) => (
            <GymAssistant key={membership.organization_id} membership={membership} />
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

function GymAssistant({ membership }: { membership: Membership }) {
  const organizationId = membership.organization_id
  const titleId = useId()
  const emailId = useId()
  const queryClient = useQueryClient()
  const levelOptions = assistantLevelQueryOptions(organizationId)
  const emailOptions = assistantDailyEmailQueryOptions(organizationId)
  const levelQuery = useQuery(levelOptions)
  const emailQuery = useQuery(emailOptions)
  const [failure, setFailure] = useState<string | null>(null)
  const [commandIntent] = useState(() => createCommandIntentManager(newCommand))

  const levelMutation = useStudioSessionMutation({
    mutationFn: ({ level, command }: { level: AssistantLevel; command: CommandHeaders }, signal) =>
      studioApi.putAssistantLevel(organizationId, level, command, signal),
  })
  const emailMutation = useStudioSessionMutation({
    mutationFn: ({ enabled, command }: { enabled: boolean; command: CommandHeaders }, signal) =>
      studioApi.putAssistantDailyEmail(organizationId, enabled, command, signal),
  })

  function failed(error: unknown) {
    commandIntent.reset()
    if (isStudioQuerySessionCancelled(error)) return
    setFailure(levelFailure(error instanceof StudioApiError ? error.status : 0))
    // A refusal means what the gym allows moved: read it again rather than guess.
    void levelQuery.refetch()
  }

  async function chooseLevel(level: AssistantLevel) {
    setFailure(null)
    const command = commandIntent.commandFor({
      operation: 'assistant-level:put',
      resourceId: organizationId,
      payload: { level },
    })
    try {
      const saved = await levelMutation.mutateAsync({ level, command })
      queryClient.setQueryData(levelOptions.queryKey, saved)
      commandIntent.reset()
    } catch (error) {
      failed(error)
    }
  }

  async function chooseEmail(enabled: boolean) {
    setFailure(null)
    const command = commandIntent.commandFor({
      operation: 'assistant-daily-email:put',
      resourceId: organizationId,
      payload: { enabled },
    })
    try {
      const saved = await emailMutation.mutateAsync({ enabled, command })
      queryClient.setQueryData(emailOptions.queryKey, saved)
      commandIntent.reset()
    } catch (error) {
      failed(error)
    }
  }

  // A gym that closed answers 403 to both: it has no assistant to tune.
  if (isStudioForbidden(levelQuery.error)) return null

  const level = levelQuery.data
  const busy = levelMutation.isPending || emailMutation.isPending

  return (
    <li>
      {/* In every gym and hidden in the first one: a gym that answers 403 leaves
          the list, so its position is only known once it is drawn. */}
      <Separator aria-hidden data-divider />
      <div data-account-assistant-gym>
        <div data-account-assistant-row>
          <Text as="strong" size="sm" weight="semibold" id={titleId} data-account-assistant-name>
            {membership.display_name}
          </Text>
          {level ? (
            <ToggleGroup
              // What is in force, not what they chose: a gym's ceiling may hold them under it.
              value={[level.effective_level]}
              onValueChange={([next]) => {
                // Pressing the level in force clears the group: nothing to save.
                if (busy || !isAssistantLevel(next) || next === level.level) return
                void chooseLevel(next)
              }}
              aria-busy={levelMutation.isPending || undefined}
              aria-labelledby={titleId}
            >
              {ASSISTANT_LEVELS.map((entry) => (
                <ToggleGroupItem
                  key={entry.value}
                  value={entry.value}
                  disabled={!levelWithinMaximum(entry.value, level.maximum_level)}
                >
                  {entry.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          ) : levelQuery.isPending ? (
            <Skeleton data-account-assistant-placeholder />
          ) : (
            <Button size="sm" variant="outline" onClick={() => void levelQuery.refetch()}>
              Reintentar
            </Button>
          )}
        </div>

        {level ? (
          <Text size="sm" color="secondary" data-account-assistant-sentence>
            {heldByGymSentence(level, membership.display_name) ?? ownLevelSentence(level.level)}
          </Text>
        ) : levelQuery.isPending ? null : (
          <Text size="sm" color="secondary" data-account-assistant-sentence>
            No pudimos leer tu nivel en esta organización.
          </Text>
        )}

        {emailQuery.data ? (
          <Field orientation="horizontal" data-account-assistant-email>
            <Switch
              id={emailId}
              size="sm"
              checked={emailQuery.data.enabled}
              onCheckedChange={(checked) => {
                if (busy) return
                void chooseEmail(checked)
              }}
            />
            <FieldLabel htmlFor={emailId}>
              Correo diario cuando Spot te deje algo aquí, uno al día como mucho
            </FieldLabel>
          </Field>
        ) : null}

        {failure ? (
          <div role="alert" data-account-assistant-status>
            <Text size="sm" color="danger">
              {failure}
            </Text>
          </div>
        ) : null}
      </div>
    </li>
  )
}
