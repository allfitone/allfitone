/**
 * Asking a client for more, and her answer (`OP-PRV-026` to `OP-PRV-029`).
 *
 * Thin on purpose. Who attends her, what she already shares, the thirty days after a
 * no and what a yes does to her grant are decided in PostgreSQL, inside the transaction
 * that writes the answer. A second opinion here could only disagree with it.
 */

import type { ScopeRequestDatabase } from '../domain/scope-requests.js'

export type ScopeRequestService = ScopeRequestDatabase

export function createScopeRequestService(database: ScopeRequestDatabase): ScopeRequestService {
  return {
    request: (actorPersonId, command) => database.request(actorPersonId, command),
    read: (actorPersonId, target) => database.read(actorPersonId, target),
    listMine: (personId) => database.listMine(personId),
    decide: (command) => database.decide(command),
  }
}
