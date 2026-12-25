import { afterAll, beforeEach, expect, test } from 'bun:test'
import postgres from 'postgres'

/*
 * A proposal confirmed over her own routine enters it once, and never over what she did
 * meanwhile (ADR-057, decision 10; OP-ITL-010).
 *
 * A confirmation takes the locks publishing by hand takes, in the same order: her routine,
 * its draft, her programmes and her assignments, then the proposal. So of two that cross
 * at one routine the second always sees the first, whichever they are. Her routine and her
 * programme are written by the functions that publish them; the proposal and its run are
 * planted bare, since what wrote them is not part of the race. Fixtures are committed so
 * independent sessions see them; every command commits too.
 */
const id = (n: number) => `019f7b0c-0000-7000-8000-${String(n).padStart(12, '0')}`
const key = (n: number) => `019f7b0c-0000-4000-8000-${String(n).padStart(12, '0')}`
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

const PERSON = id(1)
const MOVEMENT = id(61)
const TEMPLATE = id(311)
const PROGRAM = id(331)
const ASSIGNMENT = id(901)
const PROPOSAL = id(951)
const KEYS = [key(901), key(902), key(903)]
const ACTIVITY = '019c0000-0000-7000-8000-000000000011'

// Her press: three working sets of eight at 80 kg.
const routine = (title: string) => ({
  title,
  activity_type_id: ACTIVITY,
  steps: [
    {
      position: 1,
      movement_id: MOVEMENT,
      target: {
        family: 'strength',
        sets: [1, 2, 3].map((order) => ({
          set_order: order,
          kind: 'normal',
          target_reps: 8,
          target_load_value: 80,
          target_load_unit_code: 'kg',
        })),
      },
    },
  ],
})

async function asPerson(tx: Transaction) {
  await tx`select set_config('app.actor_kind', 'person', true),
    set_config('app.actor_person_id', ${PERSON}, true),
    set_config('app.request_id', gen_random_uuid()::text, true)`
}

async function cleanup() {
  await admin.begin(async (tx) => {
    // Published content and proposals keep their history by trigger; only this fixture is removed past it.
    await tx`set local session_replication_role = replica`
    await tx`delete from system.idempotency_keys where key = any(${KEYS}::uuid[])`
    await tx`delete from system.outbox_events
      where aggregate_id in (${ASSIGNMENT}::uuid, ${PROPOSAL}::uuid)
         or aggregate_id in (select version.id from planning.session_template_versions as version
                             where version.template_id = ${TEMPLATE}::uuid)
         or aggregate_id in (select version.id from planning.program_versions as version
                             where version.program_id = ${PROGRAM}::uuid)`
    // Replica mode skips the cascades too, so every child goes by hand.
    await tx`delete from intelligence.proposal_changes where subject_person_id = ${PERSON}::uuid`
    await tx`delete from intelligence.proposals where subject_person_id = ${PERSON}::uuid`
    await tx`delete from intelligence.runs where subject_person_id = ${PERSON}::uuid`
    await tx`delete from intelligence.subject_state where person_id = ${PERSON}::uuid`
    await tx`delete from planning.planned_sessions where person_id = ${PERSON}::uuid`
    await tx`delete from planning.program_assignments where person_id = ${PERSON}::uuid`
    await tx`delete from planning.program_version_sessions where program_version_id in (
      select version.id from planning.program_versions as version
      where version.program_id = ${PROGRAM}::uuid)`
    await tx`delete from planning.program_versions where program_id = ${PROGRAM}::uuid`
    await tx`delete from planning.program_drafts where program_id = ${PROGRAM}::uuid`
    await tx`delete from planning.programs where id = ${PROGRAM}::uuid`
    await tx`delete from planning.planned_sets where planned_step_id in (
      select step.id from planning.planned_steps as step
      join planning.session_template_versions as version on version.id = step.template_version_id
      where version.template_id = ${TEMPLATE}::uuid)`
    await tx`delete from planning.strength_targets where planned_step_id in (
      select step.id from planning.planned_steps as step
      join planning.session_template_versions as version on version.id = step.template_version_id
      where version.template_id = ${TEMPLATE}::uuid)`
    await tx`delete from planning.planned_steps where template_version_id in (
      select version.id from planning.session_template_versions as version
      where version.template_id = ${TEMPLATE}::uuid)`
    await tx`delete from planning.session_template_versions where template_id = ${TEMPLATE}::uuid`
    await tx`delete from planning.session_template_drafts where template_id = ${TEMPLATE}::uuid`
    await tx`delete from planning.session_templates where id = ${TEMPLATE}::uuid`
    await tx`delete from catalog.movements where id = ${MOVEMENT}::uuid`
    await tx`delete from identity.people where id = ${PERSON}::uuid`
  })
}

beforeEach(async () => {
  await cleanup()
  await admin.begin(async (tx) => {
    await tx`insert into identity.people (id, given_name, family_name, contact_email)
      values (${PERSON}::uuid, 'Routine', 'Owner', null)`
    await tx`set local session_replication_role = replica`
    await tx`insert into catalog.movements
        (id, discipline_code, name, normalized_name, content_scope, status)
      values (${MOVEMENT}::uuid, 'test_strength', 'Routine race press', 'routine race press',
        'global', 'published')`
    await tx`set local session_replication_role = origin`
    await tx`insert into planning.session_templates
        (id, content_scope, owner_person_id, author_person_id, discipline_code, status)
      values (${TEMPLATE}::uuid, 'person', ${PERSON}::uuid, ${PERSON}::uuid, 'test_strength', 'draft')`
    await tx`insert into planning.session_template_drafts (template_id, content)
      values (${TEMPLATE}::uuid, ${tx.json(routine('Race'))})`
    await tx`insert into planning.programs (id, content_scope, owner_person_id, author_person_id, status)
      values (${PROGRAM}::uuid, 'person', ${PERSON}::uuid, ${PERSON}::uuid, 'draft')`
    // Published as she would: her own content is checked as hers.
    await asPerson(tx)
    const [version] = await tx<{ id: string }[]>`
      select planning.publish_session_content(${TEMPLATE}::uuid, 'test_strength',
        ${tx.json(routine('Race'))}, null, null) as id`
    const week = {
      title: 'Race block',
      notes: null,
      repeats_forever: true,
      sessions: [{ position: 1, week: 1, day: 1, template_version_id: version?.id }],
    }
    await tx`insert into planning.program_drafts (program_id, content)
      values (${PROGRAM}::uuid, ${tx.json(week)})`
    const [program] = await tx<{ id: string }[]>`
      select planning.publish_program_content(${PROGRAM}::uuid, ${tx.json(week)}) as id`
    await tx`insert into planning.program_assignments
        (id, person_id, program_version_id, lifecycle, starts_on, timezone, assigned_at, display_order)
      values (${ASSIGNMENT}::uuid, ${PERSON}::uuid, ${program?.id ?? null}::uuid, 'personal',
        current_date, 'America/Bogota', clock_timestamp() - interval '1 day', 1)`
    await tx`set local session_replication_role = replica`
    await tx`insert into intelligence.runs (
        id, capability, subject_person_id, contract, asked_for, is_shadow, outcome, outcome_reason,
        finished_at)
      values (${id(950)}::uuid, 'signal-response', ${PERSON}::uuid, 'signal-response/1', 'proposal',
        false, 'fallback', 'no-model', clock_timestamp())`
    await tx`insert into intelligence.proposals (
        id, run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind,
        change, assignment_id, status, language, message, for_person, figures)
      values (${PROPOSAL}::uuid, ${id(950)}::uuid, ${PERSON}::uuid, null, null, 'stalled-progress',
        'routine', ${ASSIGNMENT}::uuid, 'pending', 'es', 'Llevas {q1} semanas igual.', null,
        '{"q1": {"kind": "count", "value": 3, "of": "weeks"}}'::jsonb)`
    await tx`insert into intelligence.proposal_changes (
        proposal_id, subject_person_id, kind, planned_step_id, from_value, to_value, unit)
      select ${PROPOSAL}::uuid, ${PERSON}::uuid, 'target_load', step.id, 80, 75, 'kg'
      from planning.planned_steps as step
      where step.template_version_id = ${version?.id ?? null}::uuid`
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

type Answer = { status: string; reason: string | null }

async function confirm(tx: Transaction, command: number) {
  await tx`set local role allfit_api`
  await asPerson(tx)
  const [row] = await tx<{ answer: Answer }[]>`
    select intelligence.confirm_my_proposal(${PERSON}::uuid, ${PROPOSAL}::uuid, null,
      ${KEYS[command]}::uuid, ${id(960 + command)}::uuid,
      extensions.digest('confirm', 'sha256')) as answer`
  return row?.answer
}

async function dismiss(tx: Transaction, command: number) {
  await tx`set local role allfit_api`
  await asPerson(tx)
  const [row] = await tx<{ answer: Answer }[]>`
    select intelligence.dismiss_my_proposal(${PERSON}::uuid, ${PROPOSAL}::uuid, 'not_now',
      ${KEYS[command]}::uuid, ${id(960 + command)}::uuid,
      extensions.digest('dismiss', 'sha256')) as answer`
  return row?.answer
}

// What her editor holds: the tag of the draft it last read.
async function draftTag() {
  const [row] = await admin<{ etag: string }[]>`
    select planning.content_etag(draft.content) as etag
    from planning.session_template_drafts as draft where draft.template_id = ${TEMPLATE}::uuid`
  return row?.etag ?? ''
}

// She renames her routine by hand; her editor saved the draft a moment ago.
async function rename() {
  await admin`update planning.session_template_drafts
    set content = ${admin.json(routine('Race day'))} where template_id = ${TEMPLATE}::uuid`
}

async function publish(tx: Transaction, command: number, etag: string) {
  await tx`set local role allfit_api`
  await asPerson(tx)
  await tx`select * from planning.publish_my_session_template(${PERSON}::uuid, ${TEMPLATE}::uuid,
    ${etag}, ${KEYS[command]}::uuid, ${id(960 + command)}::uuid,
    extensions.digest('publish', 'sha256'))`
}

async function kept() {
  const [row] = await admin<Answer[]>`
    select status, reason from intelligence.proposals where id = ${PROPOSAL}::uuid`
  return row
}

// The versions of her routine, the oldest first: the load each asks and where it came from.
async function versions() {
  return admin<{ title: string; load: number; proposed: boolean }[]>`
    select version.title, max(drawn.target_load_value)::float8 as load,
           version.proposal_id is not null as proposed
    from planning.session_template_versions as version
    join planning.planned_steps as step on step.template_version_id = version.id
    join planning.planned_sets as drawn on drawn.planned_step_id = step.id
    where version.template_id = ${TEMPLATE}::uuid
    group by version.id
    order by version.version_number`
}

const sqlState = (cause: unknown) =>
  typeof cause === 'object' && cause !== null && 'code' in cause ? cause.code : cause
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 200))

test('T-ITL-ROUTINE-80 two confirmations at once: her routine gains one version', async () => {
  let second: Promise<unknown> | undefined
  const first = await client.begin(async (tx) => {
    const answer = await confirm(tx, 0)
    second = other.begin((tx2) => confirm(tx2, 1)).catch(sqlState)
    await pause()
    return answer
  })

  expect(first).toMatchObject({ status: 'confirmed' })
  expect(await second).toBe('55000')
  expect(await versions()).toEqual([
    { title: 'Race', load: 80, proposed: false },
    { title: 'Race', load: 75, proposed: true },
  ])
})

test('T-ITL-ROUTINE-81 a confirmation that arrives while she publishes by hand overwrites nothing', async () => {
  await rename()
  const etag = await draftTag()
  let confirming: Promise<unknown> | undefined
  await client.begin(async (tx) => {
    await publish(tx, 0, etag)
    confirming = other.begin((tx2) => confirm(tx2, 1))
    await pause()
  })

  expect(await confirming).toMatchObject({ status: 'superseded', reason: 'plan_changed' })
  expect(await kept()).toEqual({ status: 'superseded', reason: 'plan_changed' })
  expect(await versions()).toEqual([
    { title: 'Race', load: 80, proposed: false },
    { title: 'Race day', load: 80, proposed: false },
  ])
})

test('T-ITL-ROUTINE-82 publishing by hand that arrives while she confirms is told her draft moved', async () => {
  const etag = await draftTag()
  let publishing: Promise<unknown> | undefined
  await client.begin(async (tx) => {
    expect(await confirm(tx, 0)).toMatchObject({ status: 'confirmed' })
    publishing = other.begin((tx2) => publish(tx2, 1, etag)).catch(sqlState)
    await pause()
  })

  expect(await publishing).toBe('40001')
  expect(await kept()).toEqual({ status: 'confirmed', reason: null })
  expect(await versions()).toEqual([
    { title: 'Race', load: 80, proposed: false },
    { title: 'Race', load: 75, proposed: true },
  ])
})

test('T-ITL-ROUTINE-83 a dismissal that arrives while she confirms is told it no longer waits', async () => {
  let dismissing: Promise<unknown> | undefined
  await client.begin(async (tx) => {
    expect(await confirm(tx, 0)).toMatchObject({ status: 'confirmed' })
    dismissing = other.begin((tx2) => dismiss(tx2, 1)).catch(sqlState)
    await pause()
  })

  expect(await dismissing).toBe('55000')
  expect(await kept()).toEqual({ status: 'confirmed', reason: null })
  expect(await versions()).toHaveLength(2)
})

test('T-ITL-ROUTINE-84 a confirmation that arrives while she dismisses changes nothing in her routine', async () => {
  let confirming: Promise<unknown> | undefined
  await client.begin(async (tx) => {
    expect(await dismiss(tx, 0)).toMatchObject({ status: 'dismissed' })
    confirming = other.begin((tx2) => confirm(tx2, 1)).catch(sqlState)
    await pause()
  })

  expect(await confirming).toBe('55000')
  expect(await kept()).toEqual({ status: 'dismissed', reason: 'not_now' })
  expect(await versions()).toEqual([{ title: 'Race', load: 80, proposed: false }])
})
