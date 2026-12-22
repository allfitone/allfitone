import { afterAll, beforeEach, expect, test } from 'bun:test'
import postgres from 'postgres'

// The inbox of the assistant against itself (ADR-057, decision 2). Two copies of the
// service never hold the same person, and an event that crosses a withdrawal, or the closing
// of an account, leaves no row whichever of the two commits first.
// Fixtures are committed so independent sessions see them; every command commits too.
const id = (n: number) => `019f5901-0000-7000-8000-${String(n).padStart(12, '0')}`
const key = (n: number) => `019f5901-0000-4000-8000-${String(n).padStart(12, '0')}`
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
const BRUNO = id(2)
const PEOPLE = [ANA, BRUNO]
const LEVEL = id(50)
const TEXT = '2099-06-01'

async function cleanup() {
  await admin.begin(async (tx) => {
    // Consents keep their history by trigger; only this fixture is removed past it.
    await tx`set local session_replication_role = replica`
    await tx`delete from intelligence.exposure where id = ${LEVEL}::uuid`
    await tx`delete from intelligence.inbox where subject_person_id = any(${PEOPLE}::uuid[])`
    await tx`delete from intelligence.subject_state where person_id = any(${PEOPLE}::uuid[])`
    await tx`delete from system.outbox_events where payload ->> 'person_id' = any(${PEOPLE}::text[])`
    await tx`delete from system.idempotency_keys where command_id = ${key(901)}::uuid`
    await tx`delete from intelligence.consents where person_id = any(${PEOPLE}::uuid[])`
    await tx`delete from intelligence.consent_versions where version = ${TEXT}`
    await tx`delete from identity.people where id = any(${PEOPLE}::uuid[])`
  })
}

beforeEach(async () => {
  await cleanup()
  await admin.begin(async (tx) => {
    await tx`insert into identity.people (id, given_name, family_name)
      values (${ANA}::uuid, 'Ana', 'Race'), (${BRUNO}::uuid, 'Bruno', 'Race')`
    await tx`insert into intelligence.consent_versions (version) values (${TEXT})`
    await tx`insert into intelligence.consents (person_id, text_version)
      values (${ANA}::uuid, ${TEXT}), (${BRUNO}::uuid, ${TEXT})`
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

async function train(tx: Transaction, person: string) {
  await tx`select system.enqueue_outbox_event('executed_session', gen_random_uuid(),
    'execution.session_completed.v1', jsonb_build_object('person_id', ${person}::text))`
}

/** Everything waiting has been quiet long enough. */
async function quiet() {
  await admin`update intelligence.inbox set run_after = clock_timestamp() - interval '1 second'
    where subject_person_id = any(${PEOPLE}::uuid[])`
}

async function claim(tx: Transaction): Promise<string[]> {
  await tx`set local role allfit_assistant`
  await tx`select set_config('app.actor_kind', 'assistant', true)`
  const rows = await tx<{ person_id: string }[]>`select person_id from intelligence.claim_subject()`
  return rows.map((row) => row.person_id)
}

async function withdraw(tx: Transaction) {
  await tx`set local role allfit_api`
  await tx`select set_config('app.actor_kind', 'person', true),
    set_config('app.actor_person_id', ${ANA}, true)`
  await tx`select intelligence.withdraw_consent(${ANA}::uuid, ${key(901)}::uuid, ${key(901)}::uuid,
    extensions.digest('withdraw', 'sha256'))`
}

async function rowsOf(person: string) {
  const [row] = await admin<{ total: number }[]>`
    select (select count(*) from intelligence.inbox where subject_person_id = ${person}::uuid)::integer
      + (select count(*) from intelligence.subject_state where person_id = ${person}::uuid)::integer as total`
  return row?.total
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 200))

test('T-ITL-INBOX-48 two copies claiming at once never hold the same person', async () => {
  await admin.begin((tx) => train(tx, ANA))
  await quiet()

  let second: string[] = [ANA]
  const first = await client.begin(async (tx) => {
    const held = await claim(tx)
    // The first has not committed: the second passes her by instead of waiting for her.
    second = await other.begin(claim)
    return held
  })

  expect(first).toEqual([ANA])
  expect(second).toEqual([])
  expect(await other.begin(claim)).toEqual([])
})

test('T-ITL-INBOX-49 the second copy goes on to somebody else', async () => {
  await admin.begin((tx) => train(tx, ANA))
  await admin.begin((tx) => train(tx, BRUNO))
  await quiet()

  const held = await Promise.all([client.begin(claim), other.begin(claim)])
  const after = await other.begin(claim)

  // Racing, one may find the other's lock and look again at the next turn.
  const people = [...held.flat(), ...after]
  expect(new Set(people).size).toBe(people.length)
  expect(people.toSorted()).toEqual([ANA, BRUNO])
})

test('T-ITL-INBOX-50 an event that arrives while she withdraws leaves no row', async () => {
  let training: Promise<unknown> | undefined
  await client.begin(async (tx) => {
    await withdraw(tx)
    training = other.begin((tx2) => train(tx2, ANA))
    await pause()
  })
  await training

  expect(await rowsOf(ANA)).toBe(0)
})

test('T-ITL-INBOX-51 a withdrawal that arrives while she trains waits, and takes the row away', async () => {
  let withdrawing: Promise<unknown> | undefined
  await client.begin(async (tx) => {
    await train(tx, ANA)
    withdrawing = other.begin(withdraw)
    await pause()
  })
  await withdrawing

  expect(await rowsOf(ANA)).toBe(0)
})

/** As the erasure of an account does it: her row is locked first, and closed at the end. */
async function close(tx: Transaction, meanwhile: () => Promise<void>) {
  await tx`select from identity.people where id = ${ANA}::uuid for update`
  await meanwhile()
  await tx`update identity.people set status = 'closed' where id = ${ANA}::uuid`
}

test('T-ITL-INBOX-53 an event that arrives while her account closes leaves no row', async () => {
  let training: Promise<unknown> | undefined
  await client.begin((tx) =>
    close(tx, async () => {
      training = other.begin((tx2) => train(tx2, ANA))
      await pause()
    }),
  )
  await training

  expect(await rowsOf(ANA)).toBe(0)
})

test('T-ITL-INBOX-54 an account that closes while she trains waits, and takes the row away', async () => {
  let closing: Promise<unknown> | undefined
  await client.begin(async (tx) => {
    await train(tx, ANA)
    closing = other.begin((tx2) => close(tx2, async () => {}))
    await pause()
  })
  await closing

  expect(await rowsOf(ANA)).toBe(0)
})
