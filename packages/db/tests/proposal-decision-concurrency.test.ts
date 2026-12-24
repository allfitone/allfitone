import { afterAll, beforeEach, expect, test } from 'bun:test'
import postgres from 'postgres'

// A proposal ends once (ADR-057, decision 10). Two answers at once, or an answer that
// crosses the withdrawal of her consent, leave one ending, whichever commits first.
// Fixtures are committed so independent sessions see them; every command commits too.
// The proposal, its run and her plan are planted bare: what wrote them is not part of the race.
const id = (n: number) => `019f5f0a-0000-7000-8000-${String(n).padStart(12, '0')}`
const key = (n: number) => `019f5f0a-0000-4000-8000-${String(n).padStart(12, '0')}`
const options = {
  host: process.env.SUPABASE_DB_HOST ?? '127.0.0.1',
  port: Number(process.env.SUPABASE_DB_PORT ?? 54322),
  database: process.env.SUPABASE_DB_NAME ?? 'postgres',
  username: process.env.SUPABASE_DB_USER ?? 'postgres',
  password: process.env.SUPABASE_DB_PASSWORD ?? 'postgres',
  prepare: false,
  max: 1,
  connect_timeout: 2,
} as const
const admin = postgres(options)
const client = postgres(options)
const other = postgres(options)
type Transaction = postgres.TransactionSql

const BEA = id(1)
const PROPOSAL = id(10)
const TEXT = '2099-09-10'
const KEYS = [key(901), key(902), key(903)]

async function cleanup() {
  await admin.begin(async (tx) => {
    // Consents keep their history by trigger; only this fixture is removed past it.
    await tx`set local session_replication_role = replica`
    await tx`delete from intelligence.proposals where subject_person_id = ${BEA}::uuid`
    await tx`delete from intelligence.runs where subject_person_id = ${BEA}::uuid`
    await tx`delete from planning.program_assignments where person_id = ${BEA}::uuid`
    await tx`delete from intelligence.subject_state where person_id = ${BEA}::uuid`
    await tx`delete from system.outbox_events where payload ->> 'person_id' = ${BEA}`
    await tx`delete from system.idempotency_keys where key = any(${KEYS}::uuid[])`
    await tx`delete from intelligence.consents where person_id = ${BEA}::uuid`
    await tx`delete from intelligence.consent_versions where version = ${TEXT}`
    await tx`delete from identity.people where id = ${BEA}::uuid`
  })
}

beforeEach(async () => {
  await cleanup()
  await admin.begin(async (tx) => {
    await tx`insert into identity.people (id, given_name, family_name) values (${BEA}::uuid, 'Bea', 'Race')`
    await tx`insert into intelligence.consent_versions (version) values (${TEXT})`
    await tx`insert into intelligence.consents (person_id, text_version) values (${BEA}::uuid, ${TEXT})`
    await tx`set local session_replication_role = replica`
    await tx`insert into intelligence.runs (
        id, capability, subject_person_id, contract, asked_for, is_shadow, outcome, outcome_reason,
        finished_at)
      values (${id(11)}::uuid, 'signal-response', ${BEA}::uuid, 'signal-response/1', 'proposal',
        false, 'fallback', 'no-model', clock_timestamp())`
    await tx`insert into planning.program_assignments (
        id, person_id, program_version_id, lifecycle, starts_on, timezone, display_order)
      values (${id(12)}::uuid, ${BEA}::uuid, ${id(13)}::uuid, 'personal', current_date,
        'America/Bogota', 1)`
    await tx`insert into intelligence.proposals (
        id, run_id, subject_person_id, signal_kind, change, assignment_id, status, language,
        message, figures)
      values (${PROPOSAL}::uuid, ${id(11)}::uuid, ${BEA}::uuid, 'stalled-progress', 'routine',
        ${id(12)}::uuid, 'pending', 'es', 'Llevas {q1} sin subir la carga.',
        '{"q1": {"kind": "count", "value": 3, "of": "weeks"}}'::jsonb)`
  })
})

afterAll(async () => {
  try {
    await cleanup()
  } finally {
    await Promise.all([
      admin.end({ timeout: 1 }),
      client.end({ timeout: 1 }),
      other.end({ timeout: 1 }),
    ])
  }
})

async function asBea(tx: Transaction) {
  await tx`set local role allfit_api`
  await tx`select set_config('app.actor_kind', 'person', true),
    set_config('app.actor_person_id', ${BEA}, true)`
}

async function decline(tx: Transaction, command: number, reason: string) {
  await asBea(tx)
  const [row] = await tx<{ answer: { status: string; reason: string } }[]>`
    select intelligence.dismiss_my_proposal(${BEA}::uuid, ${PROPOSAL}::uuid, ${reason},
      ${KEYS[command]}::uuid, ${id(900 + command)}::uuid, extensions.digest(${reason}, 'sha256')) as answer`
  return row?.answer
}

async function withdraw(tx: Transaction) {
  await asBea(tx)
  await tx`select intelligence.withdraw_consent(${BEA}::uuid, ${KEYS[2]}::uuid, ${id(902)}::uuid,
    extensions.digest('withdraw', 'sha256'))`
}

async function kept() {
  const [row] = await admin<{ status: string; reason: string; emptied: boolean }[]>`
    select status, reason, message is null and figures is null as emptied
    from intelligence.proposals where id = ${PROPOSAL}::uuid`
  return row
}

const sqlState = (cause: unknown) =>
  typeof cause === 'object' && cause !== null && 'code' in cause ? cause.code : cause
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 200))

test('T-ITL-PROPOSAL-80 two answers at once: the first stands and the second is told it no longer waits', async () => {
  let second: Promise<unknown> | undefined
  const first = await client.begin(async (tx) => {
    const answer = await decline(tx, 0, 'not_now')
    second = other.begin((tx2) => decline(tx2, 1, 'disagree')).catch(sqlState)
    await pause()
    return answer
  })

  expect(first).toMatchObject({ status: 'dismissed', reason: 'not_now' })
  expect(await second).toBe('55000')
  expect(await kept()).toEqual({ status: 'dismissed', reason: 'not_now', emptied: false })
})

test('T-ITL-PROPOSAL-81 an answer that arrives while she withdraws finds it cancelled', async () => {
  let answering: Promise<unknown> | undefined
  await client.begin(async (tx) => {
    await withdraw(tx)
    answering = other.begin((tx2) => decline(tx2, 0, 'not_now')).catch(sqlState)
    await pause()
  })

  expect(await answering).toBe('55000')
  expect(await kept()).toEqual({ status: 'cancelled', reason: 'consent_withdrawn', emptied: true })
})

test('T-ITL-PROPOSAL-82 a withdrawal that arrives while she answers keeps her answer and empties it', async () => {
  let withdrawing: Promise<unknown> | undefined
  await client.begin(async (tx) => {
    expect(await decline(tx, 0, 'not_now')).toMatchObject({ status: 'dismissed' })
    withdrawing = other.begin(withdraw)
    await pause()
  })
  await withdrawing

  expect(await kept()).toEqual({ status: 'dismissed', reason: 'not_now', emptied: true })
})
