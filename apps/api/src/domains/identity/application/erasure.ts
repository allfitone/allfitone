/**
 * The erasure use case. The refusals — an owner, an administrator — and every category's
 * fate live in PostgreSQL, in the transaction that erases.
 */

import type {
  AccountErasureCommand,
  AccountErasureDatabase,
  AccountErasureResult,
} from '../domain/erasure.js'

export interface AccountErasureService {
  erase(input: AccountErasureCommand): Promise<AccountErasureResult>
}

export function createAccountErasureService(
  database: AccountErasureDatabase,
): AccountErasureService {
  return { erase: (input) => database.erase(input) }
}
