/**
 * Where the email of an outbox event goes, for the events that carry no address
 * (ADR-057, decision 11).
 *
 * What the assistant leaves for a person is announced with identifiers only, so the
 * consumer asks the database (`identity.email_contact_for_event`). It answers the address
 * she verified, or none: an address nobody proved is hers receives nothing about her
 * training. The worker learns an address for one event, never her record.
 */

import type postgres from 'postgres'

export type EmailContact = (eventId: string) => Promise<string | null>

export function createEmailContact(sql: postgres.Sql): EmailContact {
  return async (eventId) => {
    const answer = await sql.begin(async (transaction) => {
      await transaction`select set_config('app.actor_kind', 'worker', true)`
      const [row] = await transaction<{ contact: string | null }[]>`
        select identity.email_contact_for_event(${eventId}::uuid) as contact
      `
      if (!row) throw new Error('PostgreSQL did not answer where the email goes')
      return { value: row.contact }
    })
    return answer.value
  }
}
