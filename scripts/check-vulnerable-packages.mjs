/**
 * Checks the packages in `bun.lock` against the advisories npm publishes.
 *
 * GitHub's own alerts do not read `bun.lock`: this repository showed none while
 * `bun audit` found 157 (2026-12-31). This is the check that sees them.
 *
 * Critical and high advisories fail. Moderate and low ones are counted, so the
 * number is known, and never stop anybody.
 *
 * A package no release of ours can fix yet goes in
 * `scripts/accepted-vulnerable-packages.json` with the reason it does not reach
 * anybody. The reason is per advisory: a new one on the same package fails again.
 *
 *   node scripts/check-vulnerable-packages.mjs            fails on a new one
 *   node scripts/check-vulnerable-packages.mjs --report   says it and passes
 */

import { spawnSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const acceptedFile = 'scripts/accepted-vulnerable-packages.json'
const accepted = JSON.parse(readFileSync(path.join(root, acceptedFile), 'utf8'))
const reportOnly = process.argv.includes('--report')
const BLOCKING = ['critical', 'high']

/** Says it in the log, and in the run's summary when there is one. */
function say(line) {
  console.log(line)
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n\n`)
}

function stop(message) {
  if (process.env.GITHUB_ACTIONS)
    console.log(`::${reportOnly ? 'warning' : 'error'} title=Packages::${message}`)
  process.exit(reportOnly ? 0 : 1)
}

// It exits 1 when it finds something, so the answer is what counts, not the code.
const audit = spawnSync('bun', ['audit', '--json'], { cwd: root, encoding: 'utf8' })
let advisories
try {
  advisories = JSON.parse(audit.stdout)
} catch {
  console.error(audit.stderr || audit.error)
  stop('npm did not answer with its advisories, so nothing was checked.')
}

const found = Object.entries(advisories).flatMap(([name, list]) =>
  list.map((advisory) => ({ name, ...advisory, ghsa: advisory.url.split('/').at(-1) })),
)
const blocking = found.filter(({ severity }) => BLOCKING.includes(severity))
const fresh = blocking.filter(({ name, ghsa }) => !accepted[name]?.advisories.includes(ghsa))

const gone = Object.entries(accepted).flatMap(([name, { advisories: ids }]) =>
  ids
    .filter((id) => !blocking.some((one) => one.name === name && one.ghsa === id))
    .map((id) => `${name} ${id}`),
)

say(
  `${found.length} known advisories: ${fresh.length} new critical or high, ` +
    `${blocking.length - fresh.length} accepted with a reason, ` +
    `${found.length - blocking.length} moderate or low.`,
)
for (const { name, severity, title, vulnerable_versions: versions, url } of fresh)
  say(`- **${name}** (${severity}, ${versions}): ${title} ${url}`)
if (gone.length) say(`No longer needed in \`${acceptedFile}\`: ${gone.join(', ')}.`)

if (fresh.length)
  stop(
    `${fresh.length} critical or high advisories. Update the package; if no release fixes it, add it to ${acceptedFile} with the reason.`,
  )
