/**
 * PostgreSQL access for the waitlist.
 *
 * Every call is one closed function and one statement, so there is no transaction to
 * open and no actor to set: a visitor of the waitlist is anonymous, and the tables
 * behind these functions are not readable by the runtime role at all.
 */

import { database } from '../../../platform/db/index.js'
import type {
  WaitlistConfirmationResult,
  WaitlistDatabase,
  WaitlistEmailRequestResult,
  WaitlistJoinResult,
  WaitlistLanguage,
  WaitlistLeaveResult,
  WaitlistLinkResult,
} from '../domain/index.js'

type JoinRow = {
  outcome: 'joined' | 'already_listed' | 'rate_limited'
  referral_code: string | null
  referrals: number | null
  // Absent until the migration that adds it runs: the API deploys first.
  active_referrals?: number | null
}

export function createWaitlistDatabase(): WaitlistDatabase {
  return {
    async join(input, fingerprints, tokens): Promise<WaitlistJoinResult> {
      // The sixth argument is the code of whoever invited the person and the eleventh the
      // hash of their device, which only told apart the people one person invited. The
      // list has no referrals since December 2026, so both are always null.
      const [row] = await database()<JoinRow[]>`
        select * from waitlist.join(
          ${input.name}, ${input.email}, ${input.language}, true, ${input.policyVersion},
          ${null}, ${input.utmSource ?? null}, ${input.utmMedium ?? null},
          ${input.utmCampaign ?? null},
          ${Buffer.from(fingerprints.connection)},
          ${null},
          ${tokens.confirmation.id}::uuid, ${Buffer.from(tokens.confirmation.hash)},
          ${tokens.privateLink.id}::uuid, ${Buffer.from(tokens.privateLink.hash)},
          ${tokens.keyVersion}::smallint
        )`
      if (!row) throw new Error('PostgreSQL did not answer the waitlist sign-up')
      if (row.outcome !== 'joined') return { outcome: row.outcome }
      if (!row.referral_code) throw new Error('A waitlist sign-up came back without its code')
      return {
        outcome: 'joined',
        referralCode: row.referral_code,
        referrals: row.referrals ?? 0,
        activeReferrals: row.active_referrals ?? 0,
      }
    },

    async confirm(tokenHash, connection): Promise<WaitlistConfirmationResult> {
      // `founding_number` is absent until the migration that adds it is deployed.
      const [row] = await database()<
        Array<{
          outcome: WaitlistConfirmationResult['outcome']
          founding_number?: number | null
        }>
      >`select * from waitlist.confirm(${Buffer.from(tokenHash)}, ${Buffer.from(connection)})`
      if (!row) throw new Error('PostgreSQL did not answer the waitlist confirmation')
      if (row.outcome === 'invalid' || row.outcome === 'rate_limited') {
        return { outcome: row.outcome }
      }
      return { outcome: row.outcome, ...foundingNumberOf(row.founding_number) }
    },

    async requestEmail(email, connection, tokens): Promise<WaitlistEmailRequestResult> {
      const [row] = await database()<Array<{ outcome: WaitlistEmailRequestResult }>>`
        select * from waitlist.request_email(
          ${email}, ${Buffer.from(connection)},
          ${tokens.confirmation.id}::uuid, ${Buffer.from(tokens.confirmation.hash)},
          ${tokens.privateLink.id}::uuid, ${Buffer.from(tokens.privateLink.hash)},
          ${tokens.keyVersion}::smallint
        )`
      if (!row) throw new Error('PostgreSQL did not answer the waitlist email request')
      return row.outcome
    },

    async readLink(tokenHash, connection): Promise<WaitlistLinkResult> {
      const [row] = await database()<
        Array<{
          outcome: 'found' | 'invalid' | 'rate_limited'
          referral_code: string | null
          referrals: number | null
          active_referrals?: number | null
          language: WaitlistLanguage | null
          confirmed: boolean | null
          founding_number?: number | null
        }>
      >`select * from waitlist.read_my_link(${Buffer.from(tokenHash)}, ${Buffer.from(connection)})`
      if (!row) throw new Error('PostgreSQL did not answer the waitlist link')
      if (row.outcome !== 'found') return { outcome: row.outcome }
      if (!row.referral_code || !row.language) {
        throw new Error('A waitlist link came back without its sign-up')
      }
      return {
        outcome: 'found',
        referralCode: row.referral_code,
        referrals: row.referrals ?? 0,
        activeReferrals: row.active_referrals ?? 0,
        language: row.language,
        confirmed: row.confirmed === true,
        ...foundingNumberOf(row.founding_number),
      }
    },

    async leave(tokenHash, connection): Promise<WaitlistLeaveResult> {
      const [row] = await database()<Array<{ outcome: WaitlistLeaveResult }>>`
        select * from waitlist.leave(${Buffer.from(tokenHash)}, ${Buffer.from(connection)})`
      if (!row) throw new Error('PostgreSQL did not answer the waitlist departure')
      return row.outcome
    },
  }
}

function foundingNumberOf(value: number | null | undefined): { foundingNumber?: number } {
  return typeof value === 'number' ? { foundingNumber: value } : {}
}
