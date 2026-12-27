'use client'

import { AssistantMark } from '@allfitone/react/components/assistant-mark'
import { Button } from '@allfitone/react/components/button'
import { Separator } from '@allfitone/react/components/separator'
import { Skeleton } from '@allfitone/react/components/skeleton'
import { Text } from '@allfitone/react/components/text'
import { ToggleGroup, ToggleGroupItem } from '@allfitone/react/components/toggle-group'
import { WorkspaceTitle } from '@allfitone/react/components/workspace-shell'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { useStudioSessionMutation } from './studio-query-provider'
import {
  ASSISTANT_LEVELS,
  isAssistantLevel,
  levelFailure,
  teamMaximumSentence,
} from '@/lib/assistant-settings'
import { createCommandIntentManager } from '@/lib/command-intent'
import {
  newCommand,
  studioApi,
  StudioApiError,
  type AssistantLevel,
  type CommandHeaders,
} from '@/lib/studio-api'
import {
  assistantMaximumLevelQueryOptions,
  isStudioQuerySessionCancelled,
} from '@/lib/studio-query'

const TITLE_ID = 'organization-assistant-title'

/**
 * The most the assistant may do for anybody of the team.
 *
 * `HU-STUDIO-091` criterion 3, and only the owner reaches it: the route asks
 * for `set_assistant_maximum`, so the caller renders this for nobody else.
 * It is a ceiling and not a setting for each one: lowering it holds everybody
 * under it without erasing what they chose, and it never silences the
 * assistant for the people who train there.
 */
export function OrganizationAssistant({
  organizationId,
  organizationName,
}: {
  organizationId: string
  organizationName: string
}) {
  const queryClient = useQueryClient()
  const options = assistantMaximumLevelQueryOptions(organizationId)
  const query = useQuery(options)
  const [failure, setFailure] = useState<string | null>(null)
  const [commandIntent] = useState(() => createCommandIntentManager(newCommand))
  const mutation = useStudioSessionMutation({
    mutationFn: ({ level, command }: { level: AssistantLevel; command: CommandHeaders }, signal) =>
      studioApi.putAssistantMaximumLevel(organizationId, level, command, signal),
  })

  async function choose(level: AssistantLevel) {
    setFailure(null)
    const command = commandIntent.commandFor({
      operation: 'assistant-maximum:put',
      resourceId: organizationId,
      payload: { level },
    })
    try {
      const saved = await mutation.mutateAsync({ level, command })
      queryClient.setQueryData(options.queryKey, saved)
      commandIntent.reset()
    } catch (error) {
      commandIntent.reset()
      if (isStudioQuerySessionCancelled(error)) return
      setFailure(levelFailure(error instanceof StudioApiError ? error.status : 0))
    }
  }

  const maximum = query.data?.level

  return (
    <section data-workspace-section data-organization-assistant aria-labelledby={TITLE_ID}>
      <Separator aria-hidden data-divider />
      <header data-workspace-section-heading>
        <div data-workspace-section-heading-text>
          <WorkspaceTitle as="h2" id={TITLE_ID}>
            <span data-organization-assistant-title>
              <AssistantMark size={20} />
              Spot en el equipo
            </span>
          </WorkspaceTitle>
          {/* One string: a name set apart would be a second match for the gym's own name. */}
          <Text color="muted" data-workspace-section-lead>
            {`Lo máximo que Spot hace por cualquier profesional de ${organizationName}. Cada quien elige su nivel en «Mi cuenta», sin pasar de este.`}
          </Text>
        </div>
      </header>

      <div data-organization-assistant-body>
        {maximum ? (
          <ToggleGroup
            value={[maximum]}
            onValueChange={([next]) => {
              // Pressing the level in force clears the group: nothing to save.
              if (mutation.isPending || !isAssistantLevel(next) || next === maximum) return
              void choose(next)
            }}
            aria-busy={mutation.isPending || undefined}
            aria-labelledby={TITLE_ID}
          >
            {ASSISTANT_LEVELS.map((entry) => (
              <ToggleGroupItem key={entry.value} value={entry.value}>
                {entry.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        ) : query.isPending ? (
          <Skeleton data-organization-assistant-placeholder />
        ) : (
          <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
            Reintentar
          </Button>
        )}
        {maximum ? (
          <Text size="sm" color="secondary" data-organization-assistant-sentence>
            {teamMaximumSentence(maximum)} Si lo bajas, cada profesional conserva lo que eligió y lo
            recupera cuando vuelvas a subirlo.
          </Text>
        ) : query.isPending ? null : (
          <Text size="sm" color="secondary" data-organization-assistant-sentence>
            No pudimos leer el máximo del equipo.
          </Text>
        )}
        {failure ? (
          <div role="alert">
            <Text size="sm" color="danger">
              {failure}
            </Text>
          </div>
        ) : null}
      </div>
    </section>
  )
}
