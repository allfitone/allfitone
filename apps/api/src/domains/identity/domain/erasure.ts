/**
 * Erasing one's own account (TECH-398, `OP-PRV-008`, whole-account scope).
 *
 * What each category becomes is decided in PostgreSQL, by its retention policy, in one
 * transaction. What travels back is the resolution the person reads before she signs out:
 * per category, what was done and, for what is kept, until when. Nothing in it names her.
 */

import type { AllfitV1Schemas } from '@allfitone/contracts'

export type AccountErasure = AllfitV1Schemas['AccountErasure']
export type AccountErasureCategory = AllfitV1Schemas['AccountErasureCategory']

export interface AccountErasureCommand {
  personId: string
  requestId: string
  idempotencyKey: string
  commandId: string
  requestHash: Uint8Array
}

export interface AccountErasureResult {
  erasure: AccountErasure
  replayed: boolean
}

export interface AccountErasureDatabase {
  erase(input: AccountErasureCommand): Promise<AccountErasureResult>
}
