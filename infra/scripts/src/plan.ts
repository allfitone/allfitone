/**
 * Pipeline entry point:
 *   git diff --name-only <release in service> <this commit> | bun infra/scripts/src/plan.ts
 *
 * Prints `true` when the services must roll and `false` when nothing they run
 * changed. The reason goes to stderr, where the log shows it and no step reads it.
 */

import { filesThatShip } from './release-plan.js'

const changed = (await Bun.stdin.text()).split('\n')
const shipping = filesThatShip(changed)

if (shipping.length === 0) {
  console.error('Nothing a container runs changed since the release in service.')
} else {
  console.error(`${shipping.length} changed file(s) reach a container, among them:`)
  for (const file of shipping.slice(0, 10)) console.error(`  ${file}`)
}

process.stdout.write(shipping.length > 0 ? 'true' : 'false')
