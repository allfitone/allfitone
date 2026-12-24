import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { CURRENT_CONSENT_VERSION } from './index.js'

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
