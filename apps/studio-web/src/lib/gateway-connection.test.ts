import { describe, expect, test } from 'bun:test'

import {
  canConnectGateway,
  gatewayDisconnectFailure,
  gatewayNotice,
  gatewayOutcomeFromQuery,
  gatewayStartUrl,
  type GatewayOutcome,
} from './gateway-connection'
import type { OrganizationRole } from './studio-api'

const ORGANIZATION = '01991600-7000-7000-8000-000000000101'

function catalog(code: string, capabilities: string[]): OrganizationRole[] {
  return [
    { code, name: code, capabilities: capabilities.map((name) => ({ code: name, name })) },
  ] as OrganizationRole[]
}

describe('who connects the cuenta de cobro', () => {
  test('the grant is read from the catalogue, never from the role code', () => {
    expect(canConnectGateway(['owner'], catalog('owner', ['connect_billing_account']))).toBe(true)
    expect(canConnectGateway(['owner'], catalog('owner', ['manage_billing']))).toBe(false)
  })

  test('managing billing is not connecting the account', () => {
    expect(canConnectGateway(['admin'], catalog('admin', ['manage_billing']))).toBe(false)
  })

  test('closed while the catalogue has not arrived', () => {
    expect(canConnectGateway(['owner'], undefined)).toBe(false)
    expect(canConnectGateway(['owner'], [])).toBe(false)
  })
})

describe('the flag the callback brings back', () => {
  test('every outcome the API sends is read', () => {
    const outcomes: GatewayOutcome[] = [
      'connected',
      'cancelled',
      'forbidden',
      'conflict',
      'failed',
      'unavailable',
    ]
    for (const outcome of outcomes) expect(gatewayOutcomeFromQuery(outcome)).toBe(outcome)
  })

  test('anything else is ignored', () => {
    expect(gatewayOutcomeFromQuery(null)).toBeUndefined()
    expect(gatewayOutcomeFromQuery('expired')).toBeUndefined()
    expect(gatewayOutcomeFromQuery('CONNECTED')).toBeUndefined()
  })

  test('only a connection is told as a success, and failures as such', () => {
    expect(gatewayNotice('connected', 'Gym').variant).toBe('success')
    expect(gatewayNotice('cancelled', 'Gym').variant).toBe('info')
    expect(gatewayNotice('forbidden', 'Gym').variant).toBe('warning')
    expect(gatewayNotice('conflict', 'Gym').variant).toBe('warning')
    expect(gatewayNotice('failed', 'Gym').variant).toBe('danger')
    expect(gatewayNotice('unavailable', 'Gym').variant).toBe('danger')
  })

  test('every text opens with a capital letter', () => {
    for (const outcome of [
      'connected',
      'cancelled',
      'forbidden',
      'conflict',
      'failed',
      'unavailable',
    ] as const) {
      const notice = gatewayNotice(outcome, 'Gym')
      expect(notice.title).toMatch(/^[A-ZÁÉÍÓÚÑ]/)
      expect(notice.description).toMatch(/^[A-ZÁÉÍÓÚÑ]/)
    }
  })
})

describe('a disconnect that did not happen', () => {
  test('a refused role is told apart from a passing failure', () => {
    expect(gatewayDisconnectFailure(403)).toContain('propietario')
    expect(gatewayDisconnectFailure(503)).toContain('intentarlo otra vez')
    expect(gatewayDisconnectFailure(0)).toMatch(/^[A-ZÁÉÍÓÚÑ]/)
  })
})

describe('where the form posts', () => {
  test('the start operation on the API, whatever the trailing slash', () => {
    const expected = `https://api.example.test/studio/v1/organizations/${ORGANIZATION}/payment-gateway`
    expect(gatewayStartUrl('https://api.example.test', ORGANIZATION)).toBe(expected)
    expect(gatewayStartUrl('https://api.example.test/', ORGANIZATION)).toBe(expected)
  })
})
