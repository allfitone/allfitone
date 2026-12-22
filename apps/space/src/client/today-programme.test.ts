import { describe, expect, test } from 'bun:test'

import type { ProgramAssignment } from './programs'
import { programmeOf } from './today-programme'

const assignment: ProgramAssignment = {
  assignment_id: '019f9000-0000-7000-8000-000000000011',
  program_version_id: '019f9000-0000-7000-8000-000000000012',
  title: 'Empuje · tirón · pierna',
  starts_on: '2026-08-31',
  timezone: 'America/Bogota',
  sessions_planned: 60,
}

describe('the programme Hoy speaks of', () => {
  test('T-SPC-UNIT-789 before today answers there is neither a programme nor the lack of one (TECH-378)', () => {
    expect(programmeOf(undefined)).toBe('unknown')
    expect(programmeOf({ current_assignment: null })).toBe('none')
    expect(programmeOf({ current_assignment: assignment })).toBe('assigned')
  })
})
