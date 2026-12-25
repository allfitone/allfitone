import { afterAll, beforeEach, expect, test } from 'bun:test'
import postgres from 'postgres'

// The signals of a person against themselves (ADR-057, decision 3). Two copies of the
// service never open the same one twice, and a sweep that crosses a withdrawal or the
// closing of an account leaves nothing, whichever of the two commits first.
// Fixtures are committed so independent sessions see them; every command commits too.
const id = (n: number) => `019f5f01-0000-7000-8000-${String(n).padStart(12, '0')}`
const key = '019f5f01-0000-4000-8000-000000000901'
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

const ANA = id(1)
const LEVEL = id(50)
const TEXT = '2099-09-01'

async function cleanup() {
  await admin.begin(async (tx) => {
    // Consents keep their history by trigger; only this fixture is removed past it.
    await tx`set local session_replication_role = replica`
    await tx`delete from intelligence.exposure where id = ${LEVEL}::uuid`
    await tx`delete from intelligence.gate_decisions where subject_person_id = ${ANA}::uuid`
    await tx`delete from intelligence.signals where subject_person_id = ${ANA}::uuid`
    await tx`delete from intelligence.inbox where subject_person_id = ${ANA}::uuid`
    await tx`delete from intelligence.subject_state where person_id = ${ANA}::uuid`
    await tx`delete from system.outbox_events where payload ->> 'person_id' = ${ANA}`
    await tx`delete from system.idempotency_keys where command_id = ${key}::uuid`
    await tx`delete from execution.executed_sessions where person_id = ${ANA}::uuid`
    await tx`delete from intelligence.consents where person_id = ${ANA}::uuid`
    await tx`delete from intelligence.consent_versions where version = ${TEXT}`
    await tx`delete from identity.people where id = ${ANA}::uuid`
  })
}

beforeEach(async () => {
  await cleanup()
  await admin.begin(async (tx) => {
    await tx`insert into identity.people (id, given_name, family_name) values (${ANA}::uuid, 'Ana', 'Race')`
    // She stopped training nine days ago.
    await tx`insert into execution.executed_sessions (
        id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous,
        started_at, ended_at, timezone, execution_status, validation_status,
        requested_level, achieved_level, capture_source)
      values (${id(2)}::uuid, ${ANA}::uuid, '019c0000-0000-7000-8000-000000000011',
        '019c0000-0000-7000-8000-000000000031', 1, true, now() - interval '9 days',
        now() - interval '9 days', 'America/Bogota', 'completed', 'valid', 'detailed', 'detailed', 'manual')`
    await tx`insert into intelligence.consent_versions (version) values (${TEXT})`
    await tx`insert into intelligence.consents (person_id, text_version) values (${ANA}::uuid, ${TEXT})`
    await tx`insert into intelligence.exposure (id, level) values (${LEVEL}::uuid, 'shadow')`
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

async function sweep(tx: Transaction): Promise<number[]> {
  await tx`set local role allfit_assistant`
  await tx`select set_config('app.actor_kind', 'assistant', true)`
  const rows = await tx<{ opened: number }[]>`select opened from intelligence.sweep_next()`
  return rows.map((row) => row.opened)
}

async function withdraw(tx: Transaction) {
  await tx`set local role allfit_api`
  await tx`select set_config('app.actor_kind', 'person', true),
    set_config('app.actor_person_id', ${ANA}, true)`
  await tx`select intelligence.withdraw_consent(${ANA}::uuid, ${key}::uuid, ${key}::uuid,
    extensions.digest('withdraw', 'sha256'))`
}

/** As the erasure of an account does it: her row is locked first, and closed at the end. */
async function close(tx: Transaction, meanwhile: () => Promise<void>) {
  await tx`select from identity.people where id = ${ANA}::uuid for update`
  await meanwhile()
  await tx`update identity.people set status = 'closed' where id = ${ANA}::uuid`
}

async function rowsOf() {
  const [row] = await admin<{ total: number }[]>`
    select (select count(*) from intelligence.signals where subject_person_id = ${ANA}::uuid)::integer
      + (select count(*) from intelligence.subject_state where person_id = ${ANA}::uuid)::integer as total`
  return row?.total
}

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 200))

test('T-ITL-SIGNAL-80 two copies sweeping at once measure her once', async () => {
  let second: number[] = [9]
  const first = await client.begin(async (tx) => {
    const opened = await sweep(tx)
    // The first has not committed: the second passes her by instead of waiting for her.
    second = await other.begin(sweep)
    return opened
  })

  expect(first).toEqual([1])
  expect(second).toEqual([])
  expect(await other.begin(sweep)).toEqual([])
})

test('T-ITL-SIGNAL-81 a sweep that arrives while she withdraws opens nothing', async () => {
  let sweeping: Promise<number[]> | undefined
  await client.begin(async (tx) => {
    await withdraw(tx)
    sweeping = other.begin(sweep)
    await pause()
  })

  expect(await sweeping).toEqual([])
  expect(await rowsOf()).toBe(0)
})

test('T-ITL-SIGNAL-82 a withdrawal that arrives while she is measured waits, and takes it away', async () => {
  let withdrawing: Promise<unknown> | undefined
  await client.begin(async (tx) => {
    expect(await sweep(tx)).toEqual([1])
    withdrawing = other.begin(withdraw)
    await pause()
  })
  await withdrawing

  expect(await rowsOf()).toBe(0)
})

test('T-ITL-SIGNAL-83 a sweep that arrives while her account closes opens nothing', async () => {
  let sweeping: Promise<number[]> | undefined
  await client.begin((tx) =>
    close(tx, async () => {
      sweeping = other.begin(sweep)
      await pause()
    }),
  )

  expect(await sweeping).toEqual([])
  expect(await rowsOf()).toBe(0)
})

test('T-ITL-SIGNAL-84 an account that closes while she is measured takes it away', async () => {
  let closing: Promise<unknown> | undefined
  await client.begin(async (tx) => {
    expect(await sweep(tx)).toEqual([1])
    closing = other.begin((tx2) => close(tx2, async () => {}))
    await pause()
  })
  await closing

  expect(await rowsOf()).toBe(0)
})
