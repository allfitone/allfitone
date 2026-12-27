/**
 * How what is said between two sets reaches PostgreSQL (`OP-ITL-030` to `OP-ITL-032`): each
 * value in its place, the list as one document, and the request id a coach's read needs.
 */
import { describe, expect, test } from 'bun:test'
import type postgres from 'postgres'

import { ConsentRequired, type SessionTip } from '../domain/index.js'
import { createSessionTipsDatabase } from './session-tips.js'

type Query = { text: string; values: unknown[] }

function recording(captured: Query[], answer: unknown): ReturnType<typeof postgres> {
  const client = Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('$')
      captured.push({ text, values })
      if (text.includes('set_config')) return Promise.resolve([{}])
      return answer instanceof Error
        ? Promise.reject(answer)
        : Promise.resolve([{ document: answer }])
    },
    { begin: (operation: (transaction: unknown) => Promise<unknown>) => operation(client) },
  )
  return client as unknown as ReturnType<typeof postgres>
}

const PERSON = '019f1400-0000-7000-8000-000000000001'
const COACH = '019f1400-0000-7000-8000-000000000012'
const GYM = '019f1400-0000-7000-8000-000000000101'
const EXECUTION = '019f1400-0000-7000-8000-000000000701'
const VERSION = '2026-12-26'
const command = {
  idempotencyKey: 'f7111111-1111-4111-8111-111111111401',
  commandId: '019f1400-0000-7000-8000-000000000401',
  requestHash: new Uint8Array(32).fill(7),
}
const tip: SessionTip = {
  movement_id: '019f1400-0000-7000-8000-000000000301',
  kind: 'raise',
  after_set: 1,
  load_value: 60,
  suggested_load_value: 62.5,
  load_unit_code: 'kg',
  target_reps: 8,
  achieved_reps: 10,
  answer: null,
}

describe('the advice of a session in PostgreSQL', () => {
  test('T-ITL-API-UNIT-46 reading names her, the session and the text in force', async () => {
    const captured: Query[] = []
    const answer = { enabled: false, managed: false, discomforts: [], movements: [] }
    const tips = createSessionTipsDatabase(recording(captured, answer))
    const input = { personId: PERSON, executionId: EXECUTION, consentVersion: VERSION }
    expect(await tips.readSessionTips(input)).toEqual(answer)
    expect(captured[1]?.text).toContain('intelligence.read_session_tips(')
    expect(captured[1]?.values).toEqual([PERSON, EXECUTION, VERSION])
  })

  test('T-ITL-API-UNIT-47 keeping sends the list as one document with its receipt', async () => {
    const captured: Query[] = []
    const tips = createSessionTipsDatabase(recording(captured, { replayed: true }))
    const input = { personId: PERSON, executionId: EXECUTION, consentVersion: VERSION }
    expect(await tips.keepSessionTips({ ...input, ...command, tips: [tip] })).toEqual({
      replayed: true,
    })
    expect(captured[1]?.values).toEqual([
      PERSON,
      EXECUTION,
      VERSION,
      JSON.stringify([tip]),
      command.idempotencyKey,
      command.commandId,
      command.requestHash,
    ])
    const refusal = Object.assign(new Error('no consent'), { code: 'AF432' })
    const refused = createSessionTipsDatabase(recording([], refusal))
    expect(refused.keepSessionTips({ ...input, ...command, tips: [] })).rejects.toThrow(
      ConsentRequired,
    )
  })

  test('T-ITL-API-UNIT-48 a coach asks in a gym, about a client, with the request it is recorded under', async () => {
    const captured: Query[] = []
    const closed = {
      outcome: 'scope_required',
      required_scope: { code: 'relationship_training', level: 'read' },
    }
    const tips = createSessionTipsDatabase(recording(captured, closed))
    const read = await tips.listClientSessionTips({
      personId: COACH,
      organizationId: GYM,
      subjectPersonId: PERSON,
      executionId: EXECUTION,
      requestId: command.commandId,
    })
    expect(read).toEqual({
      outcome: 'scope_required',
      requiredScope: { code: 'relationship_training', level: 'read' },
    })
    expect(captured[0]?.values).toEqual([COACH, command.commandId])
    expect(captured[1]?.values).toEqual([COACH, GYM, PERSON, EXECUTION])
  })
})
