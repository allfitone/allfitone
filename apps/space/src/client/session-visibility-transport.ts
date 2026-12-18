/**
 * The native half of hiding a session from a gym (OP-PRV-006, OP-PRV-007, OP-PRV-017):
 * the stored session, the bearer header and `expo-crypto`. Split from
 * `session-visibility.ts` so that file stays loadable by the test runner.
 *
 * Hiding and showing again both converge, so a retry after a dropped connection with a
 * fresh command answers the same state rather than a conflict.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'
import { newCommand } from '@allfitone/contracts/commands'
import * as Crypto from 'expo-crypto'

import { authorizedGet, authorizedSend } from './index'
import { authenticated } from './session'
import type { VisibilityDenial } from './session-visibility'

type DenialPage = AllfitV1Schemas['SessionVisibilityDenialPage']

/** The contract's ceiling per page. */
const PAGE_SIZE = 100
/** Two thousand hidden sessions is not a history somebody keeps by hand. */
const MAX_PAGES = 20

const command = () =>
  newCommand(
    { randomBytes: (length) => Crypto.getRandomValues(new Uint8Array(length)) },
    Date.now(),
  )

export const sessionVisibility = {
  denials: () =>
    authenticated(async (token) => {
      const all: VisibilityDenial[] = []
      let cursor: string | null = null
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const path: string =
          cursor === null
            ? `/space/v1/visibility-denials?limit=${String(PAGE_SIZE)}`
            : `/space/v1/visibility-denials?limit=${String(PAGE_SIZE)}&cursor=${encodeURIComponent(cursor)}`
        const found: DenialPage = await authorizedGet<DenialPage>(path, token)
        all.push(...found.data)
        if (!found.page.has_more || found.page.next_cursor === null) return all
        cursor = found.page.next_cursor
      }
      return all
    }),

  hide: (executionId: string, relationshipId: string) =>
    authenticated((token) =>
      authorizedSend<VisibilityDenial>(
        'PUT',
        `/space/v1/executions/${executionId}/visibility`,
        command(),
        { relationship_id: relationshipId },
        token,
      ),
    ),

  show: (executionId: string, relationshipId: string) =>
    authenticated((token) =>
      authorizedSend<VisibilityDenial>(
        'DELETE',
        `/space/v1/executions/${executionId}/visibility/${relationshipId}`,
        command(),
        undefined,
        token,
      ),
    ),
}
