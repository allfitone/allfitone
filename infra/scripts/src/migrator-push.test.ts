import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const MIGRATOR = resolve(import.meta.dir, '../../docker/migrator.sh')

// A psql and a supabase on PATH that write down what they are asked, instead of doing it.
let stubDirectory = ''
const calls = () => readFileSync(join(stubDirectory, 'calls'), 'utf8')

beforeEach(() => {
  stubDirectory = mkdtempSync(join(tmpdir(), 'migrator-'))
  const record = (name: string, body: string) => {
    const path = join(stubDirectory, name)
    writeFileSync(path, `#!/bin/sh\n${body}`)
    chmodSync(path, 0o755)
  }
  record('psql', `{ echo "psql $*"; cat; } >> "${stubDirectory}/calls"\n`)
  record('supabase', `echo "supabase $*" >> "${stubDirectory}/calls"\n`)
})

afterEach(() => rmSync(stubDirectory, { recursive: true, force: true }))

function push(input: Record<string, string>) {
  return Bun.spawnSync(['sh', MIGRATOR, 'push'], {
    env: {
      PATH: `${stubDirectory}:${process.env['PATH'] ?? ''}`,
      DB_HOST: 'db.internal',
      DB_PORT: '5432',
      DB_NAME: 'allfitone',
      DB_MASTER_USERNAME: 'dbmaster',
      DB_MASTER_PASSWORD: 'secret',
      ALLFIT_API_DB_PASSWORD: 'for-the-api',
      ...input,
    },
  })
}

describe('migrate push', () => {
  test('T-ITL-SERVICE-08 gives each service role its own password, after the migrations', () => {
    expect(push({ ALLFIT_ASSISTANT_DB_PASSWORD: 'for-the-assistant' }).exitCode).toBe(0)

    const asked = calls()
    expect(asked).toContain('role_password=for-the-api')
    expect(asked).toContain("alter role allfit_api password :'role_password'")
    expect(asked).toContain('role_password=for-the-assistant')
    expect(asked).toContain("alter role allfit_assistant password :'role_password'")
    expect(asked.indexOf('--yes')).toBeLessThan(asked.indexOf('alter role'))
  })

  test('T-ITL-SERVICE-09 without the password of the assistant the rest goes on, and it gets none', () => {
    expect(push({}).exitCode).toBe(0)
    expect(push({ ALLFIT_ASSISTANT_DB_PASSWORD: '' }).exitCode).toBe(0)

    expect(calls()).toContain('alter role allfit_api password')
    expect(calls()).not.toContain('allfit_assistant')
  })
})
