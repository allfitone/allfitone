import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { allfitV1ContractSchemas } from '@allfitone/contracts'

import {
  confirmedChanges,
  coversMealPhotos,
  CURRENT_CONSENT_VERSION,
  LEVELS,
  NOTE_REACTIONS,
  SIGNAL_KINDS,
  type ConfirmedChange,
} from './index.js'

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

  // A text left out here is one whose holders are asked for the photo too: say it on purpose.
  test('T-ITL-API-UNIT-41 every published text speaks of the photo of a meal, and no other covers it', () => {
    const held = (accepted_version: string | null) => ({
      accepted_version,
      accepted_at: null,
      withdrawn_at: null,
    })
    for (const version of publishedTexts()) expect(coversMealPhotos(held(version))).toBe(true)
    expect(coversMealPhotos(held(null))).toBe(false)
    expect(coversMealPhotos(held('2099-01-01'))).toBe(false)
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

describe('what there is to choose and to mute (ADR-057, decision 4)', () => {
  // The route refuses what is not in these lists, so a kind missing here could never be muted.
  test('T-ITL-API-UNIT-22 the levels and the kinds of signal are the contract’s, and the gate’s', () => {
    expect(allfitV1ContractSchemas.IntelligenceLevelName).toMatchObject({ enum: [...LEVELS] })
    expect(allfitV1ContractSchemas.IntelligenceSignalKind).toMatchObject({
      enum: [...SIGNAL_KINDS],
    })
    const gate = readFileSync(
      join(MIGRATIONS, '20261224100000_a_gate_says_what_is_told_and_to_whom.sql'),
      'utf8',
    )
    const kinds = /constraint ck_mutes_signal_kind check \(signal_kind in \(([^)]+)\)/.exec(
      gate,
    )?.[1]
    expect([...(kinds?.match(/[a-z-]+/g) ?? [])].sort()).toEqual([...SIGNAL_KINDS].sort())
    expect(gate).toContain("check (level in ('off', 'flags', 'proposes'))")
  })

  // The route refuses what is not in this list, so an answer missing here could never be given.
  test('T-ITL-API-UNIT-27 what a note is answered with is the contract’s, and the table’s', () => {
    expect(allfitV1ContractSchemas.IntelligenceNoteReactionName).toMatchObject({
      enum: [...NOTE_REACTIONS],
    })
    const notes = readFileSync(
      join(MIGRATIONS, '20270106090000_what_the_assistant_said_is_read_and_answered.sql'),
      'utf8',
    )
    const answers =
      /constraint ck_notices_reaction check \(reaction is null or reaction in \(([^)]+)\)/.exec(
        notes,
      )?.[1]
    expect([...(answers?.match(/[a-z_]+/g) ?? [])].sort()).toEqual([...NOTE_REACTIONS].sort())
  })
})
