import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { confirmedChanges, CURRENT_CONSENT_VERSION, type ConfirmedChange } from './index.js'

const MIGRATIONS = join(
  import.meta.dir,
  ...Array<string>(6).fill('..'),
  'packages/db/supabase/migrations',
)
const PUBLISHES = /insert into intelligence\.consent_versions \(version\) values \('([^']+)'\)/g

/** Every text of the AI consent a migration has published, by its date. */
function publishedTexts(): string[] {
  return readdirSync(MIGRATIONS)
    .filter((file) => file.endsWith('.sql'))
    .flatMap((file) =>
      [...readFileSync(join(MIGRATIONS, file), 'utf8').matchAll(PUBLISHES)].flatMap(
        (match) => match[1] ?? [],
      ),
    )
}

describe('the text of the AI consent in force (ADR-053, decision 4)', () => {
  // A text the database never published is refused there, so nobody could give it.
  test('T-ITL-API-UNIT-18 the text in force is one a migration published', () => {
    const published: readonly (string | null)[] = publishedTexts()
    expect(published).toContain(CURRENT_CONSENT_VERSION)
  })
})

describe('the values whoever confirms may give (ADR-057, decision 10)', () => {
  test('T-ITL-API-UNIT-21 one positive value per kind a proposal may change, whole for sets and repetitions', () => {
    const values: ConfirmedChange[] = [
      { kind: 'target_load', value: 72.5 },
      { kind: 'target_sets', value: 3 },
      { kind: 'target_reps', value: 10 },
    ]
    expect(confirmedChanges(values)).toEqual(values)
    expect(confirmedChanges([{ kind: 'target_reps', value: 12 }])).toEqual([
      { kind: 'target_reps', value: 12 },
    ])
    for (const sent of [
      undefined,
      null,
      {},
      'target_load',
      [],
      [...values, { kind: 'target_load', value: 70 }],
      [{ kind: 'target_load' }],
      [{ value: 70 }],
      [{ kind: 'rounds', value: 3 }],
      [{ kind: 'target_load', value: '70' }],
      [{ kind: 'target_load', value: 0 }],
      [{ kind: 'target_load', value: -5 }],
      [{ kind: 'target_load', value: Number.POSITIVE_INFINITY }],
      [{ kind: 'target_sets', value: 2.5 }],
      [{ kind: 'target_reps', value: 8.1 }],
      [{ kind: 'target_load', value: 70, unit: 'kg' }],
      [
        { kind: 'target_reps', value: 8 },
        { kind: 'target_reps', value: 10 },
      ],
      [['target_load', 70]],
    ]) {
      expect(confirmedChanges(sent)).toBeUndefined()
    }
  })
})
