import { describe, expect, test } from 'bun:test'

import { canFollowBoth, programmeInTheWay } from './programme-change'
import type { ProFeature } from './pro'
import type { MyProgram } from './programs'

function programme(title: string, overrides: Partial<MyProgram> = {}): MyProgram {
  return {
    assignment_id: title,
    program_version_id: `${title}-version`,
    program_id: `${title}-program`,
    editable: false,
    title,
    weeks: 8,
    days_per_week: 3,
    starts_on: '2026-12-07',
    sessions_done: 7,
    sessions_planned: 24,
    finished: false,
    cover_url: null,
    routine_cover: null,
    managed_by: null,
    ...overrides,
  }
}

const atMost = (limit: number | null, enabled = true): readonly ProFeature[] => [
  { code: 'active_personal_programs', enabled, limit_value: limit } as ProFeature,
]

const gyms = programme('Del gimnasio', { managed_by: 'Station 24' })
const over = programme('Terminado', { finished: true })
const running = programme('Fuerza base')
const second = programme('Movilidad')

describe('taking a programme while another is running', () => {
  test.each([
    ['nothing of hers', [], undefined],
    ['a gym programme is not hers to end', [gyms], undefined],
    ['one that is over is not in the way', [over], undefined],
    ['hers, behind those two', [gyms, over, running], 'Fuerza base'],
    ['the first of her order', [running, second], 'Fuerza base'],
  ])('T-SPC-UNIT-1068 the one that leaves: %s', (_case, mine, leaving) => {
    expect(programmeInTheWay(mine)?.title).toBe(leaving as string)
  })

  test.each([
    ['no limit declared', [running], [], true],
    ['unlimited', [running, second], atMost(null), true],
    ['the only place is taken', [running], atMost(1), false],
    ['a finished one and a gym one take no place', [gyms, over], atMost(1), true],
    ['two of three', [running, second], atMost(3), true],
    ['closed by the plan', [], atMost(null, false), false],
  ])('T-SPC-UNIT-1069 room for both: %s', (_case, mine, features, room) => {
    expect(canFollowBoth(mine, features)).toBe(room)
  })
})
