/**
 * Decides whether what changed since the release in service reaches a container.
 *
 * A rollout restarts the six services, and one merge in five touches nothing they
 * run: the mobile app, which ships through EAS, or a workflow. Those merges waited
 * seven minutes and stopped the worker and the assistant for nothing.
 *
 * The rule names what never ships and treats everything else as shipping, so a
 * path nobody thought of rolls the services out instead of being skipped. What
 * never ships is read from the repository, not judged:
 *
 * - `apps/space/`, except its `package.json`. `.dockerignore` leaves the rest out
 *   of every build, and keeps the manifest because a frozen install reads it.
 * - `.github/`, except the release workflow. No Dockerfile copies it. The release
 *   workflow counts as shipping so that a change to it runs a whole release.
 *
 * The workspace graph would skip more, and wrongly: `infra/` belongs to no package,
 * yet Terraform registers a task definition there and leaves it for the next
 * rollout to put in service. A merge that only changes `infra/` has to roll.
 */

const MOBILE_APP = 'apps/space/'
const MOBILE_APP_MANIFEST = 'apps/space/package.json'
const WORKFLOWS = '.github/'
const RELEASE_WORKFLOW = '.github/workflows/deploy-aws.yml'

function ships(file: string): boolean {
  if (file === MOBILE_APP_MANIFEST || file === RELEASE_WORKFLOW) return true
  return !file.startsWith(MOBILE_APP) && !file.startsWith(WORKFLOWS)
}

/** The changed files that force a rollout. Blank lines of a `git diff` are not files. */
export function filesThatShip(changedFiles: readonly string[]): string[] {
  return changedFiles.filter((file) => file.trim() !== '' && ships(file))
}

export function shipsToContainers(changedFiles: readonly string[]): boolean {
  return filesThatShip(changedFiles).length > 0
}
