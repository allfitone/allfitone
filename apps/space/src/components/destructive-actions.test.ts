/**
 * One way to take something away, everywhere in Space (prototype 69, approved 3 Dec 2026).
 *
 * Every screen used to draw it differently: a cyan ghost that deleted on tap, a grey
 * confirm under a cyan «keep», a filled red button that only opened the question. The
 * rule now is short enough to check mechanically, so it is checked here instead of
 * being rediscovered screen by screen:
 *
 * - a button with the trash icon is red: `danger` to confirm, `quietDanger` to ask;
 * - «Cancelar» under a confirmation is the grey `secondary`, never a cyan ghost;
 * - an icon button that removes or discards never shows the X: the X only closes;
 * - the filled red `danger` only confirms: it never just opens the sheet that asks.
 *
 * It reads the source rather than rendering, because the rule is about which design
 * system variant each call site picks, and that is visible in the source as written.
 */
import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

interface Finding {
  readonly file: string
  readonly rule: string
  readonly element: string
}

/** Each `<Button …/>` or `<IconButton …/>` call, as written. */
function elements(source: string, tag: 'Button' | 'IconButton'): string[] {
  const found: string[] = []
  const opening = new RegExp(`<${tag}\\b`, 'g')
  for (let match = opening.exec(source); match; match = opening.exec(source)) {
    const end = source.indexOf('/>', match.index)
    if (end !== -1) found.push(source.slice(match.index, end + 2))
  }
  return found
}

const variantOf = (element: string): string | undefined =>
  /variant="([A-Za-z]+)"/.exec(element)?.[1]

function destructiveFindings(file: string, source: string): Finding[] {
  const findings: Finding[] = []
  const flag = (rule: string, element: string) => findings.push({ file, rule, element })

  for (const button of elements(source, 'Button')) {
    const variant = variantOf(button)
    if (/icon="remove"/.test(button) && variant !== 'danger' && variant !== 'quietDanger')
      flag('trash button is not red', button)
    if (/label=\{[\w.]*common\.cancel\}/.test(button) && variant !== 'secondary')
      flag('cancel is not secondary', button)
    if (variant === 'danger' && /onPress=\{\(\) => set\w+\(true\)\}/.test(button))
      flag('filled red only opens a question', button)
  }
  for (const icon of elements(source, 'IconButton')) {
    const label = /accessibilityLabel=\{([^}]*)\}/.exec(icon)?.[1] ?? ''
    if (/remove|discard|delete/i.test(label) && /icon="close"/.test(icon))
      flag('an X that takes something away', icon)
  }
  return findings
}

function sources(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name)
    if (statSync(path).isDirectory()) return sources(path)
    return path.endsWith('.tsx') ? [path] : []
  })
}

describe('taking something away looks the same everywhere (prototype 69)', () => {
  test('T-SPC-UNIT-782 a trash button that is not red is caught, a red one passes', () => {
    expect(
      destructiveFindings('x', '<Button label={a} variant="ghost" icon="remove" onPress={b} />'),
    ).toHaveLength(1)
    expect(
      destructiveFindings('x', '<Button label={a} variant="danger" icon="remove" onPress={b} />'),
    ).toEqual([])
    expect(
      destructiveFindings('x', '<Button label={a} variant="quietDanger" icon="remove" />'),
    ).toEqual([])
  })

  test('T-SPC-UNIT-783 «Cancelar» in a cyan ghost is caught, the grey secondary passes', () => {
    expect(
      destructiveFindings('x', '<Button label={text.common.cancel} variant="ghost" />'),
    ).toHaveLength(1)
    expect(
      destructiveFindings('x', '<Button label={text.common.cancel} variant="secondary" />'),
    ).toEqual([])
  })

  test('T-SPC-UNIT-784 an X that discards is caught, the trash passes, an X that closes passes', () => {
    expect(
      destructiveFindings('x', '<IconButton icon="close" accessibilityLabel={words.discard} />'),
    ).toHaveLength(1)
    expect(
      destructiveFindings('x', '<IconButton icon="remove" accessibilityLabel={words.discard} />'),
    ).toEqual([])
    expect(
      destructiveFindings('x', '<IconButton icon="close" accessibilityLabel={words.close} />'),
    ).toEqual([])
  })

  test('T-SPC-UNIT-785 a filled red button that only opens the sheet is caught', () => {
    expect(
      destructiveFindings(
        'x',
        '<Button label={a} variant="danger" onPress={() => setAsking(true)} />',
      ),
    ).toHaveLength(1)
    expect(
      destructiveFindings(
        'x',
        '<Button label={a} variant="quietDanger" onPress={() => setAsking(true)} />',
      ),
    ).toEqual([])
  })

  test('T-SPC-UNIT-786 no screen or component of Space breaks the rule', () => {
    const root = join(import.meta.dir, '..', '..')
    const files = [...sources(join(root, 'app')), ...sources(join(root, 'src', 'components'))]
    expect(files.length).toBeGreaterThan(50)
    const findings = files.flatMap((file) => destructiveFindings(file, readFileSync(file, 'utf8')))
    expect(findings).toEqual([])
  })
})
