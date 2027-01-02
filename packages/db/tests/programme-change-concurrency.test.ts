import { afterAll, beforeAll, expect, test } from 'bun:test'
import postgres from 'postgres'

/*
 * HU-SP-040 under a real race: two changes of the same programme at the same instant
 * (TECH-428).
 *
 * A change asks nothing of the plan's limit, because one leaves and one enters. Two that
 * name the same programme would both pass by that reason and only one would leave, so the
 * command locks the one that leaves: the second waits, finds it already gone, and is one
 * programme more like any other. Fixtures are committed so both connections see them.
 */
const id = (n: number) => `019f4103-0000-7000-8000-${String(n).padStart(12, '0')}`
const key = (n: number) => `019f4103-0000-4000-8000-${String(n).padStart(12, '0')}`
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
const phone = postgres(options)
const tablet = postgres(options)
type Transaction = postgres.TransactionSql

const PERSON = id(1)
const TEMPLATE = id(201)
const ROUTINE = id(211)
const PLAN = id(401)
const PLAN_VERSION = id(411)
/** Three programmes of her own: the one she follows, and the two she changes it for. */
const VERSIONS = [id(311), id(312), id(313)] as const
const [FOLLOWED, FIRST, SECOND] = VERSIONS
const PROGRAMMES = [id(301), id(302), id(303)]
const COMMANDS = [key(1), key(2), key(3)]

async function cleanup() {
  await admin.begin(async (tx) => {
    // Published content and plans are history behind guards; only this fixture goes past them.
    await tx`set local session_replication_role = replica`
    await tx`delete from system.idempotency_keys where command_id = any(${COMMANDS}::uuid[])`
    await tx`delete from system.outbox_events where aggregate_id in (
      select id from planning.program_assignments where person_id = ${PERSON}::uuid)`
    await tx`delete from planning.planned_sessions where person_id = ${PERSON}::uuid`
    await tx`delete from planning.program_assignments where person_id = ${PERSON}::uuid`
    await tx`delete from planning.program_version_sessions
      where program_version_id = any(${[...VERSIONS]}::uuid[])`
    await tx`delete from planning.program_versions where id = any(${[...VERSIONS]}::uuid[])`
    await tx`delete from planning.programs where id = any(${PROGRAMMES}::uuid[])`
    await tx`delete from planning.session_template_versions where id = ${ROUTINE}::uuid`
    await tx`delete from planning.session_templates where id = ${TEMPLATE}::uuid`
    await tx`delete from payments.platform_plan_features
      where platform_plan_version_id = ${PLAN_VERSION}::uuid`
    await tx`delete from payments.platform_plan_versions where id = ${PLAN_VERSION}::uuid`
    await tx`delete from payments.platform_plans where id = ${PLAN}::uuid`
    await tx`delete from identity.people where id = ${PERSON}::uuid`
  })
}

beforeAll(async () => {
  await cleanup()
  await admin.begin(async (tx) => {
    // Who proposed and approved the plan is not what is tested, so its author is not created.
    await tx`set local session_replication_role = replica`
    await tx`insert into identity.people (id, given_name, family_name)
      values (${PERSON}::uuid, 'Changes', 'Twice')`
    await tx`insert into payments.platform_plans
        (id, code, name, plan_kind, created_by_person_id, created_by_duty_assignment_id)
      values (${PLAN}::uuid, 'change_race', 'Change race', 'free', ${id(2)}::uuid, ${id(3)}::uuid)`
    await tx`insert into payments.platform_plan_versions (
        id, platform_plan_id, plan_kind, version_number, amount_minor, status,
        proposed_by_person_id, proposed_by_duty_assignment_id,
        published_by_person_id, published_by_duty_assignment_id, published_at)
      values (${PLAN_VERSION}::uuid, ${PLAN}::uuid, 'free', 1, 0, 'published',
        ${id(2)}::uuid, ${id(3)}::uuid, ${id(4)}::uuid, ${id(5)}::uuid, clock_timestamp())`
    await tx`insert into payments.platform_plan_features
        (platform_plan_version_id, feature_code, enabled, limit_value)
      values (${PLAN_VERSION}::uuid, 'active_personal_programs', true, 1)`
    await tx`insert into planning.session_templates
        (id, content_scope, owner_person_id, author_person_id, discipline_code, status)
      values (${TEMPLATE}::uuid, 'person', ${PERSON}::uuid, ${PERSON}::uuid, 'test_strength', 'published')`
    await tx`insert into planning.session_template_versions
        (id, template_id, version_number, discipline_code, activity_type_id, title, content_hash)
      values (${ROUTINE}::uuid, ${TEMPLATE}::uuid, 1, 'test_strength',
        '019c0000-0000-7000-8000-000000000011', 'Pierna', decode(repeat('b1', 32), 'hex'))`
    for (const [index, version] of VERSIONS.entries()) {
      const programme = PROGRAMMES[index] ?? ''
      await tx`insert into planning.programs (id, content_scope, owner_person_id, author_person_id, status)
        values (${programme}::uuid, 'person', ${PERSON}::uuid, ${PERSON}::uuid, 'published')`
      await tx`insert into planning.program_versions (id, program_id, version_number, title, content_hash)
        values (${version}::uuid, ${programme}::uuid, 1, ${`Programa ${String(index + 1)}`},
          extensions.digest(${version}, 'sha256'))`
      await tx`insert into planning.program_version_sessions
          (program_version_id, template_version_id, position, week, day)
        values (${version}::uuid, ${ROUTINE}::uuid, 1, 1, 7)`
    }
  })
})

afterAll(async () => {
  try {
    await cleanup()
  } finally {
    await Promise.all([
      admin.end({ timeout: 1 }),
      phone.end({ timeout: 1 }),
      tablet.end({ timeout: 1 }),
    ])
  }
})

const take =
  (command: string, version: string, leaving: string | null) => async (tx: Transaction) => {
    await tx`set local role allfit_api`
    await tx`select set_config('app.actor_kind', 'person', true),
    set_config('app.actor_person_id', ${PERSON}, true)`
    const [row] = await tx<{ id: string }[]>`select planning.self_assign_program(
    ${PERSON}::uuid, ${version}::uuid, 'America/Bogota', ${command}::uuid, ${command}::uuid,
    extensions.digest(${command}, 'sha256'), false, ${leaving}::uuid) as id`
    return row?.id ?? ''
  }

/** Until the second change is waiting for the first one, and not for a time that guesses it. */
async function waiting() {
  for (;;) {
    const [row] = await admin<{ blocked: boolean }[]>`select exists (
      select 1 from pg_stat_activity
      where wait_event_type = 'Lock' and query like '%self_assign_program%') as blocked`
    if (row?.blocked) return
  }
}

test('T-PLN-CHANGE-CONC-01 two changes of the same programme at once leave one programme, not two', async () => {
  const followed = await phone.begin(take(key(1), FOLLOWED, null))

  let late: Promise<unknown> | undefined
  await phone.begin(async (tx) => {
    await take(key(2), FIRST, followed)(tx)
    late = tablet.begin(take(key(3), SECOND, followed)).catch((cause: unknown) => cause)
    await waiting()
  })

  expect(await late).toMatchObject({ code: 'AF402', detail: 'active_personal_programs' })
  const following = await admin<{ program_version_id: string }[]>`
    select program_version_id::text from planning.program_assignments
    where person_id = ${PERSON}::uuid and lifecycle = 'personal'`
  expect(following.map((one) => one.program_version_id)).toEqual([FIRST])
})
