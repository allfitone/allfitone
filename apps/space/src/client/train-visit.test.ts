import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { askForWeek, takeWeekAsked } from './train-visit'

const source = (path: string) => readFileSync(join(import.meta.dir, '../..', path), 'utf8')

describe('landing on the week of Entrenamiento', () => {
  test('T-SPC-UNIT-1052 it is taken once, so the next visit keeps the half she chose', () => {
    expect(takeWeekAsked()).toBe(false)
    askForWeek()
    expect(takeWeekAsked()).toBe(true)
    expect(takeWeekAsked()).toBe(false)
  })

  // Everything about training lives in Entrenamiento now, so these land there, on the week.
  test.each([
    ['choosing a programme', 'app/programs/[versionId].tsx'],
    ['publishing her own', 'src/components/program-editor.tsx'],
    ['discarding a session', 'app/session/[executionId].tsx'],
  ])('T-SPC-UNIT-1053 %s lands on the week', (_act, path) => {
    const code = source(path)

    // Asserted as booleans: a failure would otherwise print the whole screen.
    expect(/askForWeek\(\)\s+router\.dismissTo\('\/train'\)/.test(code)).toBe(true)
    expect(code.includes("dismissTo('/today')")).toBe(false)
  })
})
