import { describe, expect, test } from 'bun:test'

import {
  activationMessage,
  ACTIVATION_OUTCOME,
  activationState,
  showsActivation,
  WHAT_ACTIVATING_DOES,
  type OrganizationActivation,
} from './organization-activation'

const waiting: OrganizationActivation = {
  organization_id: '019ab000-0000-7000-8000-000000000201',
  awaiting_activation: true,
  requested_at: '2026-12-18T15:00:00.000Z',
  activated_at: null,
}

describe('activating a gym created in Studio (TECH-403)', () => {
  test('a waiting gym is told apart by what it cannot do yet', () => {
    expect(showsActivation(waiting)).toBe(true)
    expect(activationState(waiting)).toContain('no puede invitar clientes')
    expect(WHAT_ACTIVATING_DOES).toContain('Pro')
  })

  test('an activated gym says when, and one that never waited shows nothing', () => {
    const activated = {
      ...waiting,
      awaiting_activation: false,
      activated_at: '2026-12-18T16:00:00.000Z',
    }
    expect(showsActivation(activated)).toBe(true)
    expect(activationState(activated)).toContain('Activado')
    expect(activationState(activated)).not.toContain('..')
    expect(showsActivation({ ...waiting, awaiting_activation: false, requested_at: null })).toBe(
      false,
    )
    expect(ACTIVATION_OUTCOME).toContain('ya puede invitar clientes')
  })

  test('a refusal explains the duty, and a lost connection says nothing changed', () => {
    expect(activationMessage('forbidden')).toContain('«Administrar el ciclo de vida de gimnasios»')
    expect(activationMessage('network-unavailable')).toContain('no cambió')
    expect(activationMessage('something-new')).not.toBe('')
  })
})
