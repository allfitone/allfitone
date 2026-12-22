/**
 * The worker's half of erasing an account (TECH-398, `OP-PRV-008`).
 *
 * The database deleted, anonymized and kept what each category's policy said, closed the
 * account in the same transaction, and left `identity.account_erased.v1` naming the
 * provider users it signed in with. This deletes them, outside any request, as AGENTS.md
 * asks of anything that crosses systems.
 *
 * Deleting a user already gone succeeds, so a retry after a lost answer walks the same
 * path. A failure is retried until the queue's last attempt; an event that names nobody
 * is refused at once, because no retry will make it name somebody.
 *
 * Nothing here logs a subject.
 */
import type { AccountErasureIdentity } from '@allfitone/auth-provider'
import type { Queue, QueueMessage } from '@allfitone/queue'

import { mapWithConcurrency } from './invitations.js'

export const ACCOUNT_ERASED_TOPIC = 'identity.account_erased.v1'

// The governed queue dead-letters a message on its fifth attempt.
const LAST_ATTEMPT = 5

export interface AccountErasureBatchResult {
  claimed: number
  delivered: number
  deadOrDelayed: number
  skipped: number
}

type Outcome = 'delivered' | 'failed'

export function createAccountErasureBatchProcessor(dependencies: {
  queue: Queue
  identity: Pick<AccountErasureIdentity, 'deleteUser'>
  deliveryEnabled?: boolean
}) {
  return async function processAccountErasureBatch(): Promise<AccountErasureBatchResult> {
    if (dependencies.deliveryEnabled === false) {
      return { claimed: 0, delivered: 0, deadOrDelayed: 0, skipped: 0 }
    }
    const erasures = await dependencies.queue.claim(ACCOUNT_ERASED_TOPIC, 25)
    const outcomes = await mapWithConcurrency(erasures, 5, deleteUsers)
    return {
      claimed: erasures.length,
      delivered: outcomes.filter((outcome) => outcome === 'delivered').length,
      deadOrDelayed: outcomes.filter((outcome) => outcome === 'failed').length,
      skipped: 0,
    }
  }

  async function deleteUsers(message: QueueMessage): Promise<Outcome> {
    const subjects = subjectsOf(message.payload)
    if (!subjects) {
      await dependencies.queue.nack(message.id, 'invalid_erasure_payload', false)
      return 'failed'
    }
    try {
      for (const subject of subjects) await dependencies.identity.deleteUser(subject)
    } catch {
      const last = message.attempt >= LAST_ATTEMPT
      await dependencies.queue.nack(
        message.id,
        last ? 'user_deletion_failed' : 'user_deletion_unavailable',
        !last,
      )
      return 'failed'
    }
    await dependencies.queue.ack(message.id)
    return 'delivered'
  }
}

/** The users the event names, or nothing when it names none a provider would know. */
function subjectsOf(payload: unknown): readonly string[] | undefined {
  if (!payload || typeof payload !== 'object') return undefined
  const { provider, subjects } = payload as { provider?: unknown; subjects?: unknown }
  if (provider !== 'workos' || !Array.isArray(subjects) || subjects.length === 0) return undefined
  return subjects.every((subject) => typeof subject === 'string' && subject !== '')
    ? (subjects as string[])
    : undefined
}
