import { afterAll, beforeEach, expect, test } from 'bun:test'
import postgres from 'postgres'

/*
 * A confirmed proposal enters her plan once, and never over what the plan asks now
 * (ADR-057, decision 10; OP-ITL-009).
 *
 * A confirmation takes the locks an adjustment by hand takes, in the same order: her
 * relationship, the assignment, then the proposal. So of two that cross at one step the
 * second always sees the first, whichever they are. The proposal, its run and her plan
 * are planted bare: what wrote them is not part of the race. Fixtures are committed so
 * independent sessions see them; every command commits too.
 */
const id = (n: number) => `019f5f0b-0000-7000-8000-${String(n).padStart(12, '0')}`
const key = (n: number) => `019f5f0b-0000-4000-8000-${String(n).padStart(12, '0')}`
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

const CLIENT = id(1)
const OWNER = id(11)
const COACH = id(12)
const ORGANIZATION = id(101)
const MEMBERSHIP = id(212)
const RELATIONSHIP = id(701)
const PROGRAM_VERSION = id(332)
const STEP = id(313)
const ASSIGNMENT = id(901)
const PROPOSAL = id(951)
const KEYS = [key(901), key(902), key(903)]

async function cleanup() {
  await admin.begin(async (tx) => {
    // Adjustments and proposals keep their history by trigger; only this fixture is removed past it.
    await tx`set local session_replication_role = replica`
    await tx`delete from system.idempotency_keys where key = any(${KEYS}::uuid[])`
    await tx`delete from system.outbox_events
      where aggregate_id in (${ASSIGNMENT}::uuid, ${RELATIONSHIP}::uuid, ${PROPOSAL}::uuid)`
    await tx`delete from planning.prescription_revisions where person_id = ${CLIENT}::uuid`
    // Replica mode skips the cascade too, so the changes go by hand.
    await tx`delete from intelligence.proposal_changes where subject_person_id = ${CLIENT}::uuid`
    await tx`delete from intelligence.proposals where subject_person_id = ${CLIENT}::uuid`
    await tx`delete from intelligence.runs where subject_person_id = ${CLIENT}::uuid`
    await tx`delete from intelligence.subject_state where person_id = ${CLIENT}::uuid`
    await tx`delete from planning.assignment_management_periods where person_id = ${CLIENT}::uuid`
    await tx`delete from planning.program_assignments where person_id = ${CLIENT}::uuid`
    await tx`delete from planning.program_version_sessions
      where program_version_id = ${PROGRAM_VERSION}::uuid`
    await tx`delete from planning.program_versions where id = ${PROGRAM_VERSION}::uuid`
    await tx`delete from planning.programs where id = ${id(331)}::uuid`
    await tx`delete from planning.strength_targets where planned_step_id = ${STEP}::uuid`
    await tx`delete from planning.planned_steps where id = ${STEP}::uuid`
    await tx`delete from planning.session_template_versions where id = ${id(312)}::uuid`
    await tx`delete from planning.session_templates where id = ${id(311)}::uuid`
    await tx`delete from privacy.data_grants where relationship_id = ${RELATIONSHIP}::uuid`
    await tx`delete from privacy.consent_events where relationship_id = ${RELATIONSHIP}::uuid`
    await tx`delete from privacy.invitation_scope_options where id = ${id(601)}::uuid`
    await tx`delete from identity.invitation_intents where id = ${id(501)}::uuid`
    await tx`delete from identity.invitations where id = ${id(401)}::uuid`
    await tx`delete from privacy.scope_resource_rules where scope_definition_id = ${id(301)}::uuid`
    await tx`delete from privacy.scope_definitions where id = ${id(301)}::uuid`
    await tx`delete from relationships.relationship_professional_assignments
      where relationship_id = ${RELATIONSHIP}::uuid`
    await tx`delete from relationships.service_relationships where id = ${RELATIONSHIP}::uuid`
    await tx`delete from organizations.membership_events
      where membership_id in (${id(211)}::uuid, ${MEMBERSHIP}::uuid)`
    await tx`delete from organizations.membership_roles
      where membership_id in (${id(211)}::uuid, ${MEMBERSHIP}::uuid)`
    await tx`delete from organizations.organization_memberships
      where organization_id = ${ORGANIZATION}::uuid`
    await tx`delete from organizations.organization_events
      where organization_id = ${ORGANIZATION}::uuid`
    await tx`delete from organizations.organizations where id = ${ORGANIZATION}::uuid`
    await tx`delete from identity.people
      where id in (${CLIENT}::uuid, ${OWNER}::uuid, ${COACH}::uuid)`
  })
}

beforeEach(async () => {
  await cleanup()
  await admin.begin(async (tx) => {
    await tx`insert into identity.people (id, given_name, family_name, contact_email) values
      (${CLIENT}::uuid, 'Confirmed', 'Client', null),
      (${OWNER}::uuid, 'Confirmed', 'Owner', null),
      (${COACH}::uuid, 'Confirmed', 'Coach', null)`
    await tx`insert into organizations.organizations (id, type_code, display_name, responsible_party)
      values (${ORGANIZATION}::uuid, 'gym', 'Confirmation race',
      '{"party_kind":"legal_entity","party_name":"Confirmation race","purpose":"studio_operations"}')`
    await tx`insert into organizations.organization_memberships (id, organization_id, person_id) values
      (${id(211)}::uuid, ${ORGANIZATION}::uuid, ${OWNER}::uuid),
      (${MEMBERSHIP}::uuid, ${ORGANIZATION}::uuid, ${COACH}::uuid)`
    await tx`insert into organizations.membership_roles (membership_id, role_code) values
      (${id(211)}::uuid, 'owner'), (${MEMBERSHIP}::uuid, 'coach')`
    await tx`insert into relationships.service_relationships
        (id, person_id, organization_id, status, started_at)
      values (${RELATIONSHIP}::uuid, ${CLIENT}::uuid, ${ORGANIZATION}::uuid, 'active',
        clock_timestamp() - interval '30 days')`
    await tx`insert into relationships.relationship_professional_assignments
        (relationship_id, person_id, organization_id, membership_id, kind, status, valid_from)
      values (${RELATIONSHIP}::uuid, ${CLIENT}::uuid, ${ORGANIZATION}::uuid, ${MEMBERSHIP}::uuid,
        'holder', 'active', clock_timestamp() - interval '29 days')`
    // A version number no other fixture uses: scope versions are unique per code.
    await tx`insert into privacy.scope_definitions (id, scope_code, version_number, status, published_at)
      values (${id(301)}::uuid, 'relationship_training', 9171, 'draft', null)`
    // IX-06: contributing is offered only where the published version admits it.
    await tx`insert into privacy.scope_resource_rules
        (scope_definition_id, resource, field, data_classification_code, max_action)
      values (${id(301)}::uuid, 'planning.program_assignments', '*', 'training', 'contribute')`
    await tx`update privacy.scope_definitions
      set status = 'published', published_at = clock_timestamp() where id = ${id(301)}::uuid`
    await tx`insert into identity.invitations (
        id, organization_id, issued_by_membership_id, channel, contact, token_hash,
        token_key_version, proposal_hash, responsible_party, status, expires_at)
      values (${id(401)}::uuid, ${ORGANIZATION}::uuid, ${id(211)}::uuid, 'email',
        'confirmed-client@example.test', extensions.digest('confirmed-token', 'sha256'), 1,
        extensions.digest('confirmed-proposal', 'sha256'),
        '{"party_kind":"legal_entity","party_name":"Confirmation race","purpose":"studio_operations"}',
        'completed', clock_timestamp() + interval '7 days')`
    await tx`insert into identity.invitation_intents (id, invitation_id, kind, status)
      values (${id(501)}::uuid, ${id(401)}::uuid, 'service_relationship', 'pending')`
    await tx`insert into privacy.invitation_scope_options (
        id, invitation_intent_id, scope_definition_id, scope_code, offered_access_level,
        purpose, presented_snapshot, decision, decided_at)
      values (${id(601)}::uuid, ${id(501)}::uuid, ${id(301)}::uuid, 'relationship_training',
        'contribute', 'Plan the training', '{"title":"Training"}'::jsonb, 'accepted',
        clock_timestamp())`
    await tx`insert into privacy.consent_events (
        id, person_id, relationship_id, organization_id, invitation_scope_option_id,
        scope_definition_id, scope_code, decision, presented_snapshot)
      values (${id(801)}::uuid, ${CLIENT}::uuid, ${RELATIONSHIP}::uuid, ${ORGANIZATION}::uuid,
        ${id(601)}::uuid, ${id(301)}::uuid, 'relationship_training', 'accepted',
        '{"title":"Training"}'::jsonb)`
    await tx`insert into privacy.data_grants (
        id, person_id, relationship_id, organization_id, scope_definition_id, scope_code,
        consent_event_id, access_level, purpose)
      values (${id(802)}::uuid, ${CLIENT}::uuid, ${RELATIONSHIP}::uuid, ${ORGANIZATION}::uuid,
        ${id(301)}::uuid, 'relationship_training', ${id(801)}::uuid, 'contribute',
        'Plan the training')`
    await tx`insert into planning.session_templates
        (id, content_scope, owner_organization_id, author_person_id, discipline_code, status)
      values (${id(311)}::uuid, 'organization', ${ORGANIZATION}::uuid, ${COACH}::uuid,
        'test_strength', 'published')`
    await tx`insert into planning.programs
        (id, content_scope, owner_organization_id, author_person_id, status)
      values (${id(331)}::uuid, 'organization', ${ORGANIZATION}::uuid, ${COACH}::uuid, 'published')`
    await tx`select set_config('app.planning_publication', 'true', true)`
    await tx`insert into planning.session_template_versions
        (id, template_id, version_number, discipline_code, activity_type_id, title, content_hash)
      values (${id(312)}::uuid, ${id(311)}::uuid, 1, 'test_strength',
        '019c0000-0000-7000-8000-000000000011', 'Confirmed', decode(repeat('b1', 32), 'hex'))`
    await tx`insert into planning.planned_steps (id, template_version_id, position)
      values (${STEP}::uuid, ${id(312)}::uuid, 1)`
    // IX-22 resolves the family under FORCE RLS: only a coach of the gym sees its content.
    await tx`select set_config('app.actor_kind', 'person', true),
      set_config('app.actor_person_id', ${COACH}, true),
      set_config('app.actor_org_id', ${ORGANIZATION}, true),
      set_config('app.actor_membership_id', ${MEMBERSHIP}, true)`
    await tx`insert into planning.strength_targets
        (planned_step_id, target_sets, target_reps, target_load_value, target_load_unit_code)
      values (${STEP}::uuid, 3, 8, 80, 'kg')`
    await tx`insert into planning.program_versions
        (id, program_id, version_number, title, content_hash, repeats_forever)
      values (${PROGRAM_VERSION}::uuid, ${id(331)}::uuid, 1, 'Confirmed block',
        decode(repeat('b2', 32), 'hex'), false)`
    await tx`insert into planning.program_version_sessions
        (program_version_id, template_version_id, position, week, day)
      values (${PROGRAM_VERSION}::uuid, ${id(312)}::uuid, 1, 1, 1)`
    await tx`select set_config('app.planning_publication', '', true)`
    await tx`insert into planning.program_assignments
        (id, person_id, program_version_id, origin_relationship_id, lifecycle, starts_on,
         timezone, assigned_at, display_order)
      values (${ASSIGNMENT}::uuid, ${CLIENT}::uuid, ${PROGRAM_VERSION}::uuid, ${RELATIONSHIP}::uuid,
        'active', current_date, 'America/Bogota', clock_timestamp() - interval '1 day', 1)`
    await tx`insert into planning.assignment_management_periods
        (assignment_id, person_id, relationship_id, started_at)
      values (${ASSIGNMENT}::uuid, ${CLIENT}::uuid, ${RELATIONSHIP}::uuid,
        clock_timestamp() - interval '1 day')`
    await tx`set local session_replication_role = replica`
    await tx`insert into intelligence.runs (
        id, capability, subject_person_id, contract, asked_for, is_shadow, outcome, outcome_reason,
        finished_at)
      values (${id(950)}::uuid, 'signal-response', ${CLIENT}::uuid, 'signal-response/1', 'proposal',
        false, 'fallback', 'no-model', clock_timestamp())`
    await tx`insert into intelligence.proposals (
        id, run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind,
        change, assignment_id, status, language, message, for_person, figures)
      values (${PROPOSAL}::uuid, ${id(950)}::uuid, ${CLIENT}::uuid, ${RELATIONSHIP}::uuid,
        ${MEMBERSHIP}::uuid, 'stalled-progress', 'prescription', ${ASSIGNMENT}::uuid, 'pending',
        'es', '{person} lleva {q1} semanas igual.', 'Bajamos un poco esta semana.',
        '{"q1": {"kind": "count", "value": 3, "of": "weeks"}}'::jsonb)`
    await tx`insert into intelligence.proposal_changes (
        proposal_id, subject_person_id, kind, planned_step_id, from_value, to_value, unit)
      values (${PROPOSAL}::uuid, ${CLIENT}::uuid, 'target_load', ${STEP}::uuid, 80, 75, 'kg')`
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

async function asCoach(tx: Transaction) {
  await tx`set local role allfit_api`
  await tx`select set_config('app.actor_kind', 'person', true),
    set_config('app.actor_person_id', ${COACH}, true),
    set_config('app.request_id', gen_random_uuid()::text, true)`
}

type Answer = { status: string; reason: string | null }

async function confirm(tx: Transaction, command: number) {
  await asCoach(tx)
  const [row] = await tx<{ answer: Answer }[]>`
    select intelligence.confirm_client_proposal(${COACH}::uuid, ${ORGANIZATION}::uuid,
      ${CLIENT}::uuid, ${PROPOSAL}::uuid, null, null, ${KEYS[command]}::uuid,
      ${id(960 + command)}::uuid, extensions.digest('confirm', 'sha256')) as answer`
  return row?.answer
}

async function dismiss(tx: Transaction, command: number) {
  await asCoach(tx)
  const [row] = await tx<{ answer: Answer }[]>`
    select intelligence.dismiss_client_proposal(${COACH}::uuid, ${ORGANIZATION}::uuid,
      ${CLIENT}::uuid, ${PROPOSAL}::uuid, 'not_now', ${KEYS[command]}::uuid,
      ${id(960 + command)}::uuid, extensions.digest('dismiss', 'sha256')) as answer`
  return row?.answer
}

// The coach lowers the same load by hand, to 70 kg.
async function adjust(tx: Transaction, command: number) {
  await asCoach(tx)
  await tx`select * from planning.revise_prescription(${COACH}::uuid, ${ORGANIZATION}::uuid,
    ${ASSIGNMENT}::uuid, ${STEP}::uuid, 'target_load', '70'::jsonb, 'kg', ${KEYS[command]}::uuid,
    ${id(960 + command)}::uuid, extensions.digest('adjust', 'sha256'))`
}

async function kept() {
  const [row] = await admin<Answer[]>`
    select status, reason from intelligence.proposals where id = ${PROPOSAL}::uuid`
  return row
}

// Her adjustments at that step, the oldest first: the load each asks and where it came from.
async function plan() {
  return admin<{ load: number; proposed: boolean }[]>`
    select value_numeric::float8 as load, proposal_id is not null as proposed
    from planning.prescription_revisions
    where person_id = ${CLIENT}::uuid
    order by created_at, id`
}

const sqlState = (cause: unknown) =>
  typeof cause === 'object' && cause !== null && 'code' in cause ? cause.code : cause
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 200))

test('T-ITL-CONFIRM-80 two confirmations at once: the change enters her plan once', async () => {
  let second: Promise<unknown> | undefined
  const first = await client.begin(async (tx) => {
    const answer = await confirm(tx, 0)
    second = other.begin((tx2) => confirm(tx2, 1)).catch(sqlState)
    await pause()
    return answer
  })

  expect(first).toMatchObject({ status: 'confirmed' })
  expect(await second).toBe('55000')
  expect(await plan()).toEqual([{ load: 75, proposed: true }])
})

test('T-ITL-CONFIRM-81 a confirmation that arrives while he adjusts by hand overwrites nothing', async () => {
  let confirming: Promise<unknown> | undefined
  await client.begin(async (tx) => {
    await adjust(tx, 0)
    confirming = other.begin((tx2) => confirm(tx2, 1)).catch(sqlState)
    await pause()
  })

  expect(await confirming).toBe('55000')
  expect(await kept()).toEqual({ status: 'superseded', reason: 'plan_changed' })
  expect(await plan()).toEqual([{ load: 70, proposed: false }])
})

test('T-ITL-CONFIRM-82 an adjustment by hand that arrives while he confirms goes after it', async () => {
  let adjusting: Promise<unknown> | undefined
  await client.begin(async (tx) => {
    expect(await confirm(tx, 0)).toMatchObject({ status: 'confirmed' })
    adjusting = other.begin((tx2) => adjust(tx2, 1))
    await pause()
  })
  await adjusting

  expect(await kept()).toEqual({ status: 'confirmed', reason: null })
  expect(await plan()).toEqual([
    { load: 75, proposed: true },
    { load: 70, proposed: false },
  ])
})

test('T-ITL-CONFIRM-83 a dismissal that arrives while he confirms is told it no longer waits', async () => {
  let dismissing: Promise<unknown> | undefined
  await client.begin(async (tx) => {
    expect(await confirm(tx, 0)).toMatchObject({ status: 'confirmed' })
    dismissing = other.begin((tx2) => dismiss(tx2, 1)).catch(sqlState)
    await pause()
  })

  expect(await dismissing).toBe('55000')
  expect(await kept()).toEqual({ status: 'confirmed', reason: null })
  expect(await plan()).toEqual([{ load: 75, proposed: true }])
})

test('T-ITL-CONFIRM-84 a confirmation that arrives while he dismisses changes nothing in her plan', async () => {
  let confirming: Promise<unknown> | undefined
  await client.begin(async (tx) => {
    expect(await dismiss(tx, 0)).toMatchObject({ status: 'dismissed' })
    confirming = other.begin((tx2) => confirm(tx2, 1)).catch(sqlState)
    await pause()
  })

  expect(await confirming).toBe('55000')
  expect(await kept()).toEqual({ status: 'dismissed', reason: 'not_now' })
  expect(await plan()).toEqual([])
})
