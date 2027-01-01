/**
 * Nothing in Space moves without end behind another screen (TECH-462).
 *
 * The tabs stay mounted and only turn transparent, so a wave in Comida or a loading
 * block in a tab nobody has opened kept moving unseen. On Android every frame of it
 * commits the whole tree, and the app used more than a core with nobody touching it.
 *
 * Two files ask whether the screen is being looked at, and the rest go through them:
 *
 * - an endless repeat is started only by `use-endless-motion.ts`;
 * - the design system's `Skeleton`, which pulses without end, is drawn only by
 *   `loading-block.tsx`, and so is the spinner of a tab. Other screens leave the tree
 *   when they are covered, so a spinner of theirs stops on its own.
 *
 * It reads the source rather than rendering: the rules are about who calls what.
 */
import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const OWNS_ENDLESS = 'use-endless-motion.ts'
const OWNS_SKELETON = 'loading-block.tsx'

/** The source of each `withRepeat(…)` call, up to its own closing parenthesis. */
function repeats(source: string): string[] {
  return [...source.matchAll(/\bwithRepeat\(/g)].map(({ index, 0: opening }) => {
    let depth = 1
    let end = index + opening.length
    while (depth > 0 && end < source.length) {
      if (source[end] === '(') depth += 1
      if (source[end] === ')') depth -= 1
      end += 1
    }
    return source.slice(index, end)
  })
}

function endlessFindings(file: string, source: string): string[] {
  const findings: string[] = []
  // A count below zero is the library's way of saying «for ever».
  if (!file.endsWith(OWNS_ENDLESS) && repeats(source).some((call) => /,\s*-\d/.test(call)))
    findings.push(`${file}: an endless repeat`)
  if (!file.endsWith(OWNS_SKELETON) && source.includes('@allfitone/react-native/skeleton'))
    findings.push(`${file}: a Skeleton of its own`)
  if (/[\\/]\(tabs\)[\\/]/.test(file) && source.includes('ActivityIndicator'))
    findings.push(`${file}: a tab with a spinner of its own`)
  return findings
}

function sources(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name)
    if (statSync(path).isDirectory()) return sources(path)
    return /(?<!\.test)\.tsx?$/.test(path) ? [path] : []
  })
}

describe('nothing moves without end behind another screen (TECH-462)', () => {
  test('T-SPC-UNIT-1056 an endless repeat is caught, a counted one passes', () => {
    const endless = 'withRepeat(\n  withSequence(withTiming(1, a), withTiming(0, a)),\n  -1,\n)'
    expect(endlessFindings('wave.tsx', endless)).toEqual(['wave.tsx: an endless repeat'])
    expect(endlessFindings('scan.tsx', endless.replace('-1', '3'))).toEqual([])
    expect(endlessFindings(OWNS_ENDLESS, endless)).toEqual([])
  })

  test('T-SPC-UNIT-1057 a Skeleton outside the loading block is caught', () => {
    const own = "import { Skeleton } from '@allfitone/react-native/skeleton'"
    expect(endlessFindings('card.tsx', own)).toEqual(['card.tsx: a Skeleton of its own'])
    expect(endlessFindings(OWNS_SKELETON, own)).toEqual([])
  })

  test('T-SPC-UNIT-1058 a spinner of its own is caught in a tab and passes elsewhere', () => {
    const own = "import { ActivityIndicator, View } from 'react-native'"
    expect(endlessFindings('app/(tabs)/progress.tsx', own)).toEqual([
      'app/(tabs)/progress.tsx: a tab with a spinner of its own',
    ])
    expect(endlessFindings('app/nutrition/capture.tsx', own)).toEqual([])
  })

  test('T-SPC-UNIT-1059 no screen or component of Space breaks a rule', () => {
    const root = join(import.meta.dir, '..', '..')
    const files = [...sources(join(root, 'app')), ...sources(join(root, 'src'))]
    expect(files.length).toBeGreaterThan(50)
    expect(files.flatMap((file) => endlessFindings(file, readFileSync(file, 'utf8')))).toEqual([])
  })
})
