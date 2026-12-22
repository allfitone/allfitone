/**
 * The worker's half of erasing an account (TECH-398, `OP-PRV-008`): the database closed
 * the account in one transaction and left an outbox event naming the provider users;
 * this deletes them. A failure is retried until the queue's last attempt, an event that
 * names nobody is refused at once, and nothing here logs who.
 */
import { describe, expect, test } from 'bun:test'

import type { Queue } from '@allfitone/queue'

import { ACCOUNT_ERASED_TOPIC, createAccountErasureBatchProcessor } from './account-erasure.js'

interface Trace {
  acknowledged: string[]
  rejected: [string, string, boolean][]
  deleted: string[]
}

function trace(): Trace {
  return { acknowledged: [], rejected: [], deleted: [] }
}

function queue(seen: Trace, payload: unknown, attempt = 1): Queue {
  return {
    claim: async (topic) =>
      topic === ACCOUNT_ERASED_TOPIC ? [{ id: 'event-9', topic, payload, attempt }] : [],
    ack: async (id) => {
      seen.acknowledged.push(id)
    },
    nack: async (id, code, retryable) => {
      seen.rejected.push([id, code, retryable])
    },
  }
}

function identity(seen: Trace, failure?: Error) {
  return {
    deleteUser: async (subject: string) => {
      if (failure) throw failure
      seen.deleted.push(subject)
    },
  }
}

const ERASED = { provider: 'workos', subjects: ['user_paula', 'user_paula_studio'] }

describe('deleting the provider users of an erased account', () => {
  test('T-WRK-ERASE-01 deletes every user the event names, then acknowledges it', async () => {
    const seen = trace()
    const result = await createAccountErasureBatchProcessor({
      queue: queue(seen, ERASED),
      identity: identity(seen),
    })()

    expect(seen.deleted).toEqual(['user_paula', 'user_paula_studio'])
    expect(seen.acknowledged).toEqual(['event-9'])
    expect(result).toEqual({ claimed: 1, delivered: 1, deadOrDelayed: 0, skipped: 0 })
  })

  test('T-WRK-ERASE-02 a provider failure is retried, and the last attempt dead-letters', async () => {
    const early = trace()
    await createAccountErasureBatchProcessor({
      queue: queue(early, ERASED, 1),
      identity: identity(early, new Error('provider unavailable')),
    })()
    expect(early.rejected).toEqual([['event-9', 'user_deletion_unavailable', true]])

    const last = trace()
    await createAccountErasureBatchProcessor({
      queue: queue(last, ERASED, 5),
      identity: identity(last, new Error('provider unavailable')),
    })()
    expect(last.rejected).toEqual([['event-9', 'user_deletion_failed', false]])
  })

  test('T-WRK-ERASE-03 an event that names nobody is refused, not retried', async () => {
    const seen = trace()
    await createAccountErasureBatchProcessor({
      queue: queue(seen, { provider: 'workos', subjects: [] }),
      identity: identity(seen),
    })()
    expect(seen.deleted).toEqual([])
    expect(seen.rejected).toEqual([['event-9', 'invalid_erasure_payload', false]])
  })

  test('T-WRK-ERASE-04 switched off, it claims nothing', async () => {
    const seen = trace()
    const result = await createAccountErasureBatchProcessor({
      queue: queue(seen, ERASED),
      identity: identity(seen),
      deliveryEnabled: false,
    })()
    expect(result.claimed).toBe(0)
    expect(seen.deleted).toEqual([])
  })
})
