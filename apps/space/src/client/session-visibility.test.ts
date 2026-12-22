/**
 * `T-SPC-UNIT-798..800` — which of her gyms see one session, and what she still hides
 * (HU-SP-032..034, TECH-399).
 */

import { describe, expect, test } from 'bun:test'

import { gymsSeeing, stillHidden, type VisibilityDenial } from './session-visibility'

const SESSION = '019f0000-0000-7000-8000-0000000000e1'
const OTHER_SESSION = '019f0000-0000-7000-8000-0000000000e2'

const gym = (id: string, name: string, status: 'active' | 'terminated' = 'active') => ({
  relationship_id: id,
  organization_name: name,
  status,
})

const denial = (
  relationshipId: string,
  executionId: string,
  status: 'active' | 'reverted',
  deniedAt = '2026-12-10T10:00:00Z',
): VisibilityDenial => ({
  executed_session_id: executionId,
  relationship_id: relationshipId,
  organization: { id: `org-${relationshipId}`, display_name: `Gym ${relationshipId}` },
  status,
  denied_at: deniedAt,
  restored_at: status === 'reverted' ? '2026-12-11T10:00:00Z' : null,
  session: { started_at: '2026-12-09T18:00:00Z', activity_type_name: 'Fuerza' },
})

describe('which gyms see a session', () => {
  test('T-SPC-UNIT-798 a gym sees it unless this session is hidden from that gym now', () => {
    const rows = gymsSeeing(
      [gym('r1', 'Zona Fit'), gym('r2', 'Atlas'), gym('r3', 'Box Norte')],
      [
        denial('r1', SESSION, 'active'),
        // Hidden once and shown again: it sees it.
        denial('r2', SESSION, 'reverted'),
        // Another session hidden from this gym says nothing about this one.
        denial('r3', OTHER_SESSION, 'active'),
      ],
      SESSION,
    )

    expect(rows).toEqual([
      { relationshipId: 'r2', name: 'Atlas', sees: true, ended: false },
      { relationshipId: 'r3', name: 'Box Norte', sees: true, ended: false },
      { relationshipId: 'r1', name: 'Zona Fit', sees: false, ended: false },
    ])
  })

  test('T-SPC-UNIT-799 a gym she left still counts, after the ones she trains with', () => {
    // An ended relationship keeps a frozen history, and hiding a session takes it out.
    const rows = gymsSeeing(
      [gym('r1', 'Antes', 'terminated'), gym('r2', 'Ahora')],
      [denial('r1', SESSION, 'active')],
      SESSION,
    )

    expect(rows.map((row) => [row.name, row.sees, row.ended])).toEqual([
      ['Ahora', true, false],
      ['Antes', false, true],
    ])
  })
})

describe('what she still hides', () => {
  test('T-SPC-UNIT-800 only what is hidden now, newest first', () => {
    const hidden = stillHidden([
      denial('r1', SESSION, 'active', '2026-12-01T10:00:00Z'),
      denial('r2', SESSION, 'reverted', '2026-12-05T10:00:00Z'),
      denial('r3', OTHER_SESSION, 'active', '2026-12-08T10:00:00Z'),
    ])

    expect(hidden.map((one) => one.relationship_id)).toEqual(['r3', 'r1'])
  })
})
