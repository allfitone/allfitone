import { describe, expect, test } from 'bun:test'

import {
  ASSISTANT_LEVELS,
  assistantLevelLabel,
  canSetAssistantMaximum,
  heldByGymSentence,
  isAssistantLevel,
  levelFailure,
  levelWithinMaximum,
  ownLevelSentence,
  teamMaximumSentence,
} from './assistant-settings'
import type { OrganizationRole, ProfessionalAssistantLevel } from './studio-api'

describe('the three levels', () => {
  test('they are shown in the order a person raises them, each with its name', () => {
    expect(ASSISTANT_LEVELS.map((level) => level.label)).toEqual([
      'Apagado',
      'Avisa',
      'Avisa y propone',
    ])
    expect(assistantLevelLabel('flags')).toBe('Avisa')
  })

  test('only a level of the three is a level', () => {
    expect(isAssistantLevel('proposes')).toBe(true)
    expect(isAssistantLevel('shadow')).toBe(false)
    expect(isAssistantLevel(undefined)).toBe(false)
  })

  test('a level fits under the maximum when it is no higher', () => {
    expect(levelWithinMaximum('flags', 'flags')).toBe(true)
    expect(levelWithinMaximum('off', 'flags')).toBe(true)
    expect(levelWithinMaximum('proposes', 'flags')).toBe(false)
  })
})

describe('what a level means, said to whoever chose it', () => {
  test('each of his own levels says what reaches him', () => {
    expect(ownLevelSentence('off')).toContain('no te avisa ni te propone')
    expect(ownLevelSentence('flags')).toContain('te llega como aviso')
    expect(ownLevelSentence('proposes')).toContain('cambios listos')
  })

  test("the team's maximum is said to the owner who sets it", () => {
    expect(teamMaximumSentence('off')).toContain('no avisa ni propone nada al equipo')
    expect(teamMaximumSentence('proposes')).toContain('Cada profesional puede bajarlo')
  })
})

describe('when the organization holds him under what he chose', () => {
  const level = (overrides: Partial<ProfessionalAssistantLevel>): ProfessionalAssistantLevel => ({
    level: 'proposes',
    maximum_level: 'proposes',
    effective_level: 'proposes',
    ...overrides,
  })

  test('his own choice counts: there is nothing to explain', () => {
    expect(heldByGymSentence(level({}), 'Allfit Gym')).toBeNull()
  })

  test('held lower, it says by whom, to what, and that his choice is kept', () => {
    expect(
      heldByGymSentence(level({ maximum_level: 'flags', effective_level: 'flags' }), 'Allfit Gym'),
    ).toBe(
      'Allfit Gym permite como máximo «Avisa». Tu elección queda guardada para cuando lo suban.',
    )
    expect(
      heldByGymSentence(level({ maximum_level: 'off', effective_level: 'off' }), 'Allfit Gym'),
    ).toBe(
      'Allfit Gym tiene a Spot apagado para todo el equipo. Tu elección queda guardada para cuando lo enciendan.',
    )
  })
})

describe("who sets the team's maximum", () => {
  const role = (code: string, capabilities: readonly string[]) =>
    ({
      code,
      capabilities: capabilities.map((capability) => ({ code: capability })),
    }) as unknown as OrganizationRole
  const catalog = [
    role('owner', ['set_assistant_maximum', 'manage_team']),
    role('coach', ['manage_clients']),
  ]

  test('whoever holds a role with that capability', () => {
    expect(canSetAssistantMaximum(['coach', 'owner'], catalog)).toBe(true)
  })

  test('nobody else, and nobody while the catalogue has not answered', () => {
    expect(canSetAssistantMaximum(['coach'], catalog)).toBe(false)
    expect(canSetAssistantMaximum(['owner'], undefined)).toBe(false)
    expect(canSetAssistantMaximum(['owner'], [])).toBe(false)
  })
})

describe('a level that could not be saved', () => {
  test('a lowered maximum, a lost membership and a dropped connection are told apart', () => {
    expect(levelFailure(409)).toContain('bajó su máximo')
    expect(levelFailure(403)).toContain('membresía')
    expect(levelFailure(500)).toContain('No cambió nada')
  })
})
