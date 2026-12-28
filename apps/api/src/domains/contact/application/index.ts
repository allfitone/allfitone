/**
 * Writing to the team from the contact page (`OP-CT-001`).
 *
 * The message is stored only until the worker emails it. What counts repeated messages is
 * a hash of the visitor's connection, made here with a key the database never sees.
 */

import { connectionFingerprint } from '../../../platform/http/connection.js'

export interface ContactMessage {
  name: string
  email: string
  body: string
  /** The language of the page it was written on, which is the one to answer in. */
  language: 'es' | 'en'
}

export type ContactOutcome = 'accepted' | 'rate_limited'

export interface ContactDatabase {
  submit(message: ContactMessage, connection: Uint8Array): Promise<ContactOutcome>
}

export interface ContactService {
  /** `invalid_visitor` when the address the message came from is not one. */
  submit(message: ContactMessage, address: string): Promise<ContactOutcome | 'invalid_visitor'>
}

export function createContactService(
  database: ContactDatabase,
  environment: NodeJS.ProcessEnv = process.env,
): ContactService {
  return {
    async submit(message, address) {
      const connection = connectionFingerprint('contact', address, environment)
      return connection ? database.submit(message, connection) : 'invalid_visitor'
    },
  }
}
