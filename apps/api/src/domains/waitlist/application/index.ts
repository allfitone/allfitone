/**
 * Use cases of the Allfit Space waitlist: join, confirm the email, ask for the email
 * again, read «mi link» and leave (`OP-WL-001` to `OP-WL-005`).
 *
 * The rules that decide anything live in PostgreSQL: one sign-up per mailbox, what does
 * not count, the limits per connection, which token is still good. What happens here is
 * what the database cannot do for itself:
 *
 * - **Fingerprints.** The visitor's address is hashed with a key the database never
 *   sees, so a copy of its tables cannot be turned back into it (ADR-050, invariant 3).
 *   An IPv6 address is cut to its `/64`, the block a home or a phone gets, so one
 *   visitor is one connection.
 * - **Tokens.** Each email carries tokens derived from fresh identifiers with the
 *   versioned invitation key. Only their hashes travel to the database; the worker
 *   derives them again when it writes the email.
 * - **Disposable addresses** are refused before anything is written.
 */

import { randomUUID } from 'node:crypto'

import {
  activeInvitationTokenKeyVersion,
  createWaitlistToken,
  hashInvitationToken,
  invitationTokenKey,
} from '@allfitone/notifications'

import { connectionFingerprint } from '../../../platform/http/connection.js'
import { isDisposableEmail } from '../domain/disposable-email-domains.js'
import {
  WaitlistError,
  type WaitlistConfirmationResult,
  type WaitlistDatabase,
  type WaitlistEmailRequestResult,
  type WaitlistEmailTokens,
  type WaitlistFingerprints,
  type WaitlistJoinInput,
  type WaitlistJoinResult,
  type WaitlistLeaveResult,
  type WaitlistLinkResult,
  type WaitlistVisitor,
} from '../domain/index.js'

export interface WaitlistService {
  join(input: WaitlistJoinInput, visitor: WaitlistVisitor): Promise<WaitlistJoinResult>
  confirm(token: string, visitor: WaitlistVisitor): Promise<WaitlistConfirmationResult>
  requestEmail(email: string, visitor: WaitlistVisitor): Promise<WaitlistEmailRequestResult>
  readLink(token: string, visitor: WaitlistVisitor): Promise<WaitlistLinkResult>
  leave(token: string, visitor: WaitlistVisitor): Promise<WaitlistLeaveResult>
}

export function createWaitlistService(
  database: WaitlistDatabase,
  environment: NodeJS.ProcessEnv = process.env,
): WaitlistService {
  function emailTokens(): WaitlistEmailTokens {
    const keyVersion = activeInvitationTokenKeyVersion(environment)
    const key = invitationTokenKey(keyVersion, environment)
    const record = () => {
      const id = randomUUID()
      return { id, hash: hashInvitationToken(createWaitlistToken(id, key)) }
    }
    return { confirmation: record(), privateLink: record(), keyVersion }
  }

  return {
    async join(input, visitor) {
      if (isDisposableEmail(input.email)) throw new WaitlistError('disposable-email')
      return database.join(input, fingerprints(visitor, environment), emailTokens())
    },

    async confirm(token, visitor) {
      return database.confirm(
        hashInvitationToken(token),
        fingerprints(visitor, environment).connection,
      )
    },

    async requestEmail(email, visitor) {
      return database.requestEmail(
        email,
        fingerprints(visitor, environment).connection,
        emailTokens(),
      )
    },

    async readLink(token, visitor) {
      return database.readLink(
        hashInvitationToken(token),
        fingerprints(visitor, environment).connection,
      )
    },

    async leave(token, visitor) {
      return database.leave(
        hashInvitationToken(token),
        fingerprints(visitor, environment).connection,
      )
    },
  }
}

function fingerprints(
  visitor: WaitlistVisitor,
  environment: NodeJS.ProcessEnv,
): WaitlistFingerprints {
  const connection = connectionFingerprint('connection', visitor.address, environment)
  if (!connection) throw new WaitlistError('invalid-visitor')
  return { connection }
}
