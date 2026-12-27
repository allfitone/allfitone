/**
 * PostgreSQL access for what the assistant says between two sets (`OP-ITL-030` to
 * `OP-ITL-032`). Whose session it is, whether she may be advised in it and whether a coach
 * may read it are decided there, each in one closed function.
 */

import { database } from '../../../platform/db/index.js'
import type { ClientSessionTip, SessionTipReading, SessionTipsDatabase } from '../domain/index.js'
import { nameConsentRefusal, transact } from './transaction.js'

type Document<T> = { document: T | null }[]
type TipsRow =
  | { outcome: 'found'; tips: ClientSessionTip[] }
  | { outcome: 'scope_required'; required_scope: { code: string; level: 'read' } }

export function createSessionTipsDatabase(
  sql: ReturnType<typeof database> = database(),
): SessionTipsDatabase {
  return {
    readSessionTips: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<SessionTipReading>>`
          select intelligence.read_session_tips(
            ${input.personId}::uuid, ${input.executionId}::uuid, ${input.consentVersion}::text
          ) as document
        `
        return answered(row?.document)
      }),

    keepSessionTips: (input) =>
      transact(sql, input.personId, '', async (transaction) => {
        const [row] = await transaction<Document<{ replayed: boolean }>>`
          select intelligence.keep_session_tips(
            ${input.personId}::uuid, ${input.executionId}::uuid, ${input.consentVersion}::text,
            ${JSON.stringify(input.tips)}::text::jsonb,
            ${input.idempotencyKey}::uuid, ${input.commandId}::uuid, ${input.requestHash}
          ) as document
        `
        return answered(row?.document)
      }).catch(nameConsentRefusal),

    listClientSessionTips: (input) =>
      transact(sql, input.personId, input.requestId, async (transaction) => {
        const [row] = await transaction<Document<TipsRow>>`
          select intelligence.list_client_session_tips(
            ${input.personId}::uuid, ${input.organizationId}::uuid,
            ${input.subjectPersonId}::uuid, ${input.executionId}::uuid
          ) as document
        `
        const document = answered(row?.document)
        return document.outcome === 'found'
          ? document
          : { outcome: 'scope_required', requiredScope: document.required_scope }
      }),
  }
}

function answered<T>(document: T | null | undefined): T {
  if (!document) throw new Error('PostgreSQL did not answer about the advice of a session')
  return document
}
