/**
 * Studio arranges pieces; the Design System draws them.
 *
 * `check:ui-boundaries` already forbids native controls, literal classes and raw
 * colours, and all of it passed while `studio.composition.css` drew cards, chips,
 * separators and headings of its own: a declaration that paints with the Design
 * System's tokens broke no rule. Half of Studio's screens showed one of those
 * pieces (audit of 2026-12-26).
 *
 * So this gate looks at **what a declaration does**, not at the colour it uses.
 * Position, size and spacing are composition and stay free. Colour, border,
 * radius, shadow, type and motion are drawing, and a selector may only draw what
 * `studio-drawing-baseline.json` says it already drew the day the rule arrived.
 *
 * - **Something new fails.** The piece belongs in the Design System. No command
 *   adds to the baseline: a line there is written by hand and seen in review.
 * - **Something that left fails too**, until `--prune` takes it off the list.
 *   Otherwise the room it leaves could be drawn in again unnoticed, and the
 *   list would never say how much is left.
 * - **A selector no screen uses fails.** Moving a piece to the Design System
 *   leaves its rules behind, and nothing else reports them.
 */

import { readdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, URL } from 'node:url'

const repositoryRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))
const appDirectory = resolve(repositoryRoot, 'apps/studio-web')
const baselinePath = resolve(repositoryRoot, 'scripts/studio-drawing-baseline.json')

const drawingProperty = new RegExp(
  `^(?:${[
    '(?:-webkit-)?text-(?:decoration|emphasis|fill|stroke|shadow|transform|underline)(?:-.+)?',
    '(?:.+-)?color',
    '(?:-webkit-)?(?:mask|filter|backdrop-filter|box-shadow|appearance)(?:-.+)?',
    'background(?:-.+)?',
    'border(?!-collapse|-spacing)(?:-.+)?',
    'outline(?:-.+)?',
    'column-rule(?:-.+)?',
    'font(?:-.+)?',
    'line-height',
    'letter-spacing',
    'opacity',
    'fill',
    'stroke(?:-.+)?',
    'clip-path',
    'mix-blend-mode',
    'transition(?:-.+)?',
    'animation(?:-.+)?',
  ].join('|')})$`,
)

/** Generated content is a mark on the screen unless it is empty. */
const emptyContent = /^(?:''|""|none|normal)$/

// Setting a variable the Design System reads counts: it repaints what is under it.
export function draws(property, value, designSystemVariables) {
  if (property.startsWith('--')) {
    return property.startsWith('--afo-') || designSystemVariables.has(property)
  }
  const name = property.toLowerCase()
  if (name === 'content') return !emptyContent.test(value.trim())
  // Which theme the browser's own parts follow, not a colour.
  if (name === 'color-scheme') return false
  return drawingProperty.test(name)
}

const blank = (text) => text.replace(/[^\n]/g, ' ')

/** Splits at the commas that separate selectors, not at those of `:is(a, b)`. */
function selectorsOf(prelude) {
  const selectors = ['']
  let depth = 0
  for (const [token] of prelude.matchAll(/"[^"]*"|'[^']*'|[\s\S]/g)) {
    if (token === '(' || token === '[') depth += 1
    if (token === ')' || token === ']') depth -= 1
    if (token === ',' && depth === 0) selectors.push('')
    else selectors[selectors.length - 1] += token
  }
  return selectors.map((selector) => selector.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

/** Every declaration with the full selectors it applies to and its line. */
export function declarationsOf(source) {
  // Comments become blanks, so a line number still points at the real line.
  const css = source.replace(/\/\*[\s\S]*?\*\//g, blank)
  const found = []
  const open = [{ selectors: [], skipped: false }]
  let text = ''
  let start = 0
  let depth = 0

  const declare = () => {
    const [, property, value] = /^\s*([\w-]+)\s*:([\s\S]*)$/.exec(text) ?? []
    const { selectors, skipped } = open.at(-1)
    if (property && selectors.length > 0 && !skipped) {
      const line = css.slice(0, start + text.search(/\S/)).split('\n').length
      found.push({ selectors, property, value: value.trim(), line })
    }
  }

  // Strings are read whole: `content: "}"` closes nothing.
  for (const { 0: token, index } of css.matchAll(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[\s\S]/g)) {
    if (token === '(') depth += 1
    if (token === ')') depth -= 1
    if (depth > 0 || !'{};'.includes(token)) {
      text += token
      continue
    }
    if (token === '{') {
      const outer = open.at(-1)
      const prelude = text.trim()
      if (prelude.startsWith('@')) {
        // The property that runs an animation is the one that answers for it.
        const keyframes = /^@(?:-\w+-)?keyframes\b/.test(prelude)
        open.push({ selectors: outer.selectors, skipped: outer.skipped || keyframes })
      } else {
        const own = selectorsOf(prelude)
        const selectors =
          outer.selectors.length === 0
            ? own
            : outer.selectors.flatMap((parent) =>
                own.map((selector) =>
                  selector.includes('&')
                    ? selector.replaceAll('&', parent)
                    : `${parent} ${selector}`,
                ),
              )
        open.push({ selectors, skipped: outer.skipped })
      }
    } else {
      declare()
      if (token === '}') open.pop()
    }
    text = ''
    start = index + 1
  }

  if (open.length !== 1 || depth !== 0) throw new Error('A block of the stylesheet never closes.')
  return found
}

/**
 * Selector → property → first line that draws it. The media query is left out:
 * the same piece at another width is not a new piece.
 */
export function drawingOf(css, designSystemVariables) {
  const drawing = new Map()
  for (const { selectors, property, value, line } of declarationsOf(css)) {
    if (!draws(property, value, designSystemVariables)) continue
    const name = property.startsWith('--') ? property : property.toLowerCase()
    for (const selector of selectors) {
      const properties = drawing.get(selector) ?? new Map()
      if (!properties.has(name)) properties.set(name, line)
      drawing.set(selector, properties)
    }
  }
  return drawing
}

/** The `data-*` attributes a stylesheet selects by, with the first line of each. */
export function selectedAttributes(source) {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, blank)
  const attributes = new Map()
  for (const { 1: name, index } of css.matchAll(/\[\s*(data-[a-z0-9-]+)/g)) {
    if (!attributes.has(name)) attributes.set(name, css.slice(0, index).split('\n').length)
  }
  return attributes
}

/** `allowed` is selector → the properties it may draw, separated by spaces. */
export function compare(drawing, allowed) {
  const added = []
  const gone = []
  for (const [selector, properties] of drawing) {
    const known = new Set((allowed[selector] ?? '').split(' '))
    for (const [property, line] of properties) {
      if (!known.has(property)) added.push({ selector, property, line })
    }
  }
  for (const [selector, properties] of Object.entries(allowed)) {
    for (const property of properties.split(' ')) {
      if (!drawing.get(selector)?.has(property)) gone.push({ selector, property })
    }
  }
  return { added, gone }
}

function withoutGone(allowed, gone) {
  const left = {}
  for (const [selector, properties] of Object.entries(allowed)) {
    const kept = properties
      .split(' ')
      .filter(
        (property) =>
          !gone.some((item) => item.selector === selector && item.property === property),
      )
    if (kept.length > 0) left[selector] = kept.join(' ')
  }
  return left
}

async function designSystemVariables() {
  const require = createRequire(join(appDirectory, 'package.json'))
  const names = new Set()
  for (const stylesheet of ['tokens.css', 'app.css', 'styles.css']) {
    const css = await readFile(require.resolve(`@allfitone/react/${stylesheet}`), 'utf8')
    for (const name of css.match(/--[a-zA-Z0-9_-]+(?=\s*:)/g) ?? []) names.add(name)
  }
  return names
}

async function filesUnder(directory, matches) {
  const found = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') found.push(...(await filesUnder(path, matches)))
    } else if (matches(entry.name)) found.push(path)
  }
  return found
}

/** Every `data-*` name Studio's code or the installed Design System can render. */
async function renderedAttributes() {
  const require = createRequire(join(appDirectory, 'package.json'))
  const designSystem = resolve(require.resolve('@allfitone/react/styles.css'), '..')
  // The Design System's own components add theirs, such as `data-nested-dialog-open`.
  const primitives = resolve(
    createRequire(join(designSystem, 'index.js')).resolve('@base-ui/react/package.json'),
    '..',
  )
  const sources = [
    ...(await filesUnder(join(appDirectory, 'src'), (name) => /(?<!\.test)\.tsx?$/.test(name))),
    ...(await filesUnder(designSystem, (name) => name.endsWith('.js'))),
    ...(await filesUnder(primitives, (name) => name.endsWith('DataAttributes.js'))),
  ]
  const names = new Set()
  for (const source of sources) {
    const code = await readFile(source, 'utf8')
    for (const name of code.match(/data-[a-z0-9-]+/g) ?? []) names.add(name)
    // `dataset.sessionLocked` renders `data-session-locked`.
    for (const [, name] of code.matchAll(/\bdataset\.(\w+)/g)) {
      names.add(`data-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`)
    }
  }
  return names
}

function verifyRules() {
  const variables = new Set(['--card'])
  const css = [
    '[data-a] { display: grid; gap: 1rem; content: ""; color-scheme: dark; --studio-measure: 1rem }',
    '[data-b], [data-c] > li { color: red; border-block-start: 1px solid }',
    '@media (width < 40rem) { [data-b] { border-radius: 4px; border-collapse: collapse } }',
    '[data-d] { --card: red; --afo-x: red; &:hover { Box-Shadow: none } }',
    '@keyframes in { from { opacity: 0 } }',
    '[data-e]::before { content: "}"; text-align: center; text-transform: uppercase }',
    '/* [data-f] { color: red } */ [data-f]:is(p, li) { background: url("a;b"), url(c;d) }',
  ].join('\n')
  const drawn = [...drawingOf(css, variables)].map(
    ([selector, properties]) => `${selector}: ${[...properties.keys()].join(' ')}`,
  )
  const expected = [
    '[data-b]: color border-block-start border-radius',
    '[data-c] > li: color border-block-start',
    '[data-d]: --card --afo-x',
    '[data-d]:hover: box-shadow',
    '[data-e]::before: content text-transform',
    '[data-f]:is(p, li): background',
  ]
  if (JSON.stringify(drawn) !== JSON.stringify(expected)) {
    throw new Error(`Composition drawing self-test failed: ${JSON.stringify(drawn, null, 2)}`)
  }

  const allowed = { '[data-b]': 'color border-block-start opacity', '[data-z]': 'color' }
  const { added, gone } = compare(drawingOf('[data-b] { color: red; font: x }', variables), allowed)
  const left = withoutGone(allowed, gone)
  if (
    added.map((item) => item.property).join() !== 'font' ||
    gone.length !== 3 ||
    JSON.stringify(left) !== '{"[data-b]":"color"}'
  ) {
    throw new Error(
      `Composition baseline self-test failed: ${JSON.stringify({ added, gone, left })}`,
    )
  }
}

async function main() {
  verifyRules()

  const prune = process.argv.includes('--prune')
  const baseline = JSON.parse(await readFile(baselinePath, 'utf8'))
  const variables = await designSystemVariables()
  const rendered = await renderedAttributes()
  const stylesheets = await filesUnder(join(appDirectory, 'src'), (name) => name.endsWith('.css'))

  const added = []
  const gone = []
  const unused = []
  const next = {}
  const paths = new Set()

  for (const stylesheet of stylesheets.toSorted()) {
    const path = relative(repositoryRoot, stylesheet).split(sep).join('/')
    paths.add(path)
    const css = await readFile(stylesheet, 'utf8')
    const allowed = baseline[path] ?? {}
    const difference = compare(drawingOf(css, variables), allowed)
    for (const item of difference.added) {
      added.push(`${path}:${String(item.line)} ${item.selector} draws ${item.property}`)
    }
    for (const item of difference.gone)
      gone.push(`${item.selector} no longer draws ${item.property}`)
    for (const [name, line] of selectedAttributes(css)) {
      if (!rendered.has(name)) unused.push(`${path}:${String(line)} [${name}]`)
    }
    const left = withoutGone(allowed, difference.gone)
    if (Object.keys(left).length > 0) next[path] = left
  }
  for (const path of Object.keys(baseline)) {
    if (!paths.has(path)) gone.push(`${path} no longer exists`)
  }

  if (prune && gone.length > 0) {
    await writeFile(baselinePath, `${JSON.stringify(next, null, 2)}\n`)
    console.log(`Taken off the baseline: ${String(gone.length)}.`)
    gone.length = 0
  }

  const report = (title, items, advice) => {
    if (items.length === 0) return
    console.error(title)
    for (const item of items) console.error(`- ${item}`)
    console.error(`\n${advice}\n`)
    process.exitCode = 1
  }
  report(
    'Studio draws something new:',
    added,
    'A stylesheet of Studio places pieces: position, size and spacing. What has colour, border, radius, shadow, type or motion comes from @allfitone/react. If the Design System lacks the piece, add it there first (AGENTS.md, «Studio does not draw»).',
  )
  report(
    'Studio no longer draws this, and the baseline still allows it:',
    gone,
    'Run `bun run check:composition-drawing --prune` and commit the shorter list.',
  )
  report('Selectors no screen of Studio uses:', unused, 'Delete their rules.')

  if (!process.exitCode) {
    const selectors = Object.values(next).reduce((sum, item) => sum + Object.keys(item).length, 0)
    console.log(
      `Studio draws nothing new. Still to move to the Design System: ${selectors} selectors.`,
    )
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
