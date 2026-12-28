/**
 * PostgreSQL access for contact messages: one closed function and no actor to set, because
 * a visitor is anonymous and the runtime role cannot read the tables behind it.
 */

import { database } from '../../../platform/db/index.js'
import type { ContactDatabase, ContactOutcome } from '../application/index.js'

export function createContactDatabase(): ContactDatabase {
  return {
    async submit(message, connection) {
      // `true` is the authorization: the route refuses a message that arrives without it.
      const [row] = await database()<Array<{ outcome: ContactOutcome }>>`
        select contact.submit_message(
          ${message.name}, ${message.email}, ${message.body}, ${message.language}, true,
          ${Buffer.from(connection)}
        ) as outcome`
      if (!row) throw new Error('PostgreSQL did not answer the contact message')
      return row.outcome
    },
  }
}
