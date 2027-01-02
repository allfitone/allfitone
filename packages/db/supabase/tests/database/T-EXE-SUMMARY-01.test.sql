-- T-EXE-SUMMARY-01 — what a person has trained, all of it, on any plan (HU-SP-137).
--
-- Her Fitness ID adds up her whole history: what she brought from another app and what she
-- recorded here. The plan that shows the last month in the history does not shorten it: it
-- is her own data, and controlling it is never sold.
--
-- Two imported sessions over a year old, one in pounds a month ago and one three days ago.
-- Beside them, what must not count: a heavy warm-up, a set nobody weighed, an annulled
-- session, one still open, and a neighbour stronger than everybody.
--
-- Written before the migration and watched failing.

begin;

select plan(23);

insert into identity.people (id, given_name, family_name)
values ('019eff00-0000-7000-8000-000000000001', 'Quien', 'Entrena'),
       ('019eff00-0000-7000-8000-000000000002', 'La', 'Vecina'),
       ('019eff00-0000-7000-8000-000000000003', 'Quien', 'Empieza');

insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, status)
values ('019eff00-0000-7000-8000-0000000000a1', 'test_strength', 'Press', 'press', 'global', 'published'),
       ('019eff00-0000-7000-8000-0000000000a2', 'test_strength', 'Dominada', 'dominada', 'global', 'published');

-- The free plan, published the only way it can be: proposed by one commercial manager and
-- published by another. Calling it again publishes the next version.
insert into identity.people (id, given_name, family_name, status)
values ('019eff00-0000-7000-8000-0000000000e1', 'Manager', 'Alpha', 'active'),
       ('019eff00-0000-7000-8000-0000000000e2', 'Manager', 'Beta', 'active'),
       ('019eff00-0000-7000-8000-0000000000e3', 'Commerce', 'Gamma', 'active'),
       ('019eff00-0000-7000-8000-0000000000e4', 'Commerce', 'Delta', 'active');
insert into identity.access_accounts (id, provider, issuer, subject, person_id)
values ('019eff00-0000-7000-8000-0000000000f1', 'workos', 'https://issuer.test', 'alpha_summary', null),
       ('019eff00-0000-7000-8000-0000000000f2', 'workos', 'https://issuer.test', 'beta_summary', null),
       ('019eff00-0000-7000-8000-0000000000f3', 'workos', 'https://issuer.test', 'gamma_summary',
         '019eff00-0000-7000-8000-0000000000e3'),
       ('019eff00-0000-7000-8000-0000000000f4', 'workos', 'https://issuer.test', 'delta_summary',
         '019eff00-0000-7000-8000-0000000000e4');
select support.bootstrap_backoffice_administrators(
  '019eff00-0000-7000-8000-0000000000e1', 'alpha_summary',
  '019eff00-0000-7000-8000-0000000000e2', 'beta_summary',
  'https://issuer.test', clock_timestamp() + interval '30 days', 'CEREMONY-EXE-SUMMARY-01');
insert into identity.access_sessions (
  id, access_account_id, provider_session_id, surface, token_hash, token_ciphertext,
  access_token_expires_at, assurance_level, authentication_method,
  assurance_verified_at, last_activity_at, absolute_expires_at)
select session_id, account_id, 'sid_' || suffix, 'backoffice', decode(repeat(hash_byte, 32), 'hex'),
  'v1.' || suffix, clock_timestamp() + interval '5 minutes', 2, 'password_totp',
  clock_timestamp(), clock_timestamp(), clock_timestamp() + interval '8 hours'
from (values
  ('019eff00-0000-7000-8000-0000000000d1'::uuid, '019eff00-0000-7000-8000-0000000000f1'::uuid, 'alpha_summary', 'a1'),
  ('019eff00-0000-7000-8000-0000000000d3'::uuid, '019eff00-0000-7000-8000-0000000000f3'::uuid, 'gamma_summary', 'a3'),
  ('019eff00-0000-7000-8000-0000000000d4'::uuid, '019eff00-0000-7000-8000-0000000000f4'::uuid, 'delta_summary', 'a4')
) as session_row(session_id, account_id, suffix, hash_byte);
select support.assign_platform_role(
  '019eff00-0000-7000-8000-0000000000e1', '019eff00-0000-7000-8000-0000000000d1',
  person_id, 'allfit_admin', gen_random_uuid(), gen_random_uuid(), extensions.gen_random_bytes(32))
from (values ('019eff00-0000-7000-8000-0000000000e3'::uuid), ('019eff00-0000-7000-8000-0000000000e4'::uuid))
  as grant_row(person_id);
select support.assign_platform_duty(
  '019eff00-0000-7000-8000-0000000000e1', '019eff00-0000-7000-8000-0000000000d1',
  person_id, 'manage_platform_commercial', clock_timestamp(), clock_timestamp() + interval '30 days',
  'CASE-EXE-SUMMARY', gen_random_uuid(), gen_random_uuid(), extensions.gen_random_bytes(32))
from (values ('019eff00-0000-7000-8000-0000000000e3'::uuid), ('019eff00-0000-7000-8000-0000000000e4'::uuid))
  as duty_row(person_id);

create function pg_temp.free_plan(p_limits jsonb)
returns void
language plpgsql
as $fn$
declare
  plan_id uuid;
  version_id uuid;
  kind text := current_setting('app.actor_kind', true);
  actor text := current_setting('app.actor_person_id', true);
begin
  perform set_config('app.actor_kind', 'support', true);
  perform set_config('app.actor_person_id', '019eff00-0000-7000-8000-0000000000e3', true);
  select id into plan_id from payments.platform_plans where plan_kind = 'free';
  if plan_id is null then
    select (result->>'id')::uuid into plan_id from payments.create_platform_plan(
      '019eff00-0000-7000-8000-0000000000e3', '019eff00-0000-7000-8000-0000000000d3',
      'free', 'Gratis', 'free', gen_random_uuid(), extensions.uuid_generate_v7(), extensions.gen_random_bytes(32));
  end if;
  select (result->'proposal'->>'id')::uuid into version_id
  from payments.propose_platform_plan_version(
    '019eff00-0000-7000-8000-0000000000e3', '019eff00-0000-7000-8000-0000000000d3',
    plan_id, 0, null, null,
    (select jsonb_agg(jsonb_build_object(
       'feature_code', feature.code,
       'enabled', coalesce((p_limits->feature.code->>'enabled')::boolean, true),
       'limit_value', (p_limits->feature.code->>'limit_value')::integer))
     from payments.platform_features as feature),
    gen_random_uuid(), extensions.uuid_generate_v7(), extensions.gen_random_bytes(32));
  perform set_config('app.actor_person_id', '019eff00-0000-7000-8000-0000000000e4', true);
  perform payments.publish_platform_plan_version(
    '019eff00-0000-7000-8000-0000000000e4', '019eff00-0000-7000-8000-0000000000d4',
    plan_id, version_id, gen_random_uuid(), extensions.uuid_generate_v7(), extensions.gen_random_bytes(32));
  perform set_config('app.actor_kind', kind, true);
  perform set_config('app.actor_person_id', actor, true);
end
$fn$;

-- 01 and 02 came from another app; 05 is annulled, 06 is open, 0a is the neighbour's.
insert into execution.executed_sessions (
  id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous,
  started_at, ended_at, timezone, execution_status, requested_level, capture_source,
  annulled_at, annulment_reason)
select ('019eff00-0000-7000-8000-0000000007' || given.suffix)::uuid,
       ('019eff00-0000-7000-8000-00000000000' || given.person)::uuid,
       allowed.activity_type_id, contract.id, contract.version_number, true, given.started_at,
       case when given.status = 'completed' then given.started_at + interval '45 minutes' end,
       'America/Bogota', given.status::execution.execution_status, 'detailed', given.capture,
       case when given.annulled then given.started_at + interval '1 hour' end,
       case when given.annulled then 'duplicada' end
from (values
  ('01', 1, '2025-08-04 23:30-05'::timestamptz, 'completed', 'import', false),
  ('02', 1, '2025-08-11 18:00-05', 'completed', 'import', false),
  ('03', 1, clock_timestamp() - interval '30 days', 'completed', 'manual', false),
  ('04', 1, clock_timestamp() - interval '3 days', 'completed', 'manual', false),
  ('05', 1, clock_timestamp() - interval '2 days', 'completed', 'manual', true),
  ('06', 1, clock_timestamp() - interval '1 day', 'in_progress', 'manual', false),
  ('0a', 2, clock_timestamp() - interval '2 days', 'completed', 'manual', false)
) as given(suffix, person, started_at, status, capture, annulled)
join catalog.activity_type_result_contracts as allowed
  on allowed.activity_type_id = '019c0000-0000-7000-8000-000000000011' and allowed.is_default
join catalog.result_contracts as contract on contract.id = allowed.result_contract_id;

insert into execution.history_imports (
  id, person_id, source, model_version, discipline_code, timezone, content_sha256, status,
  session_count, set_count, imported_count, committed_at)
values ('019eff00-0000-7000-8000-000000000601', '019eff00-0000-7000-8000-000000000001',
  'hevy_csv', 1, 'test_strength', 'America/Bogota', decode(repeat('ab', 32), 'hex'), 'committed',
  2, 4, 2, clock_timestamp());
insert into execution.imported_sessions (
  executed_session_id, person_id, import_id, source, fingerprint, source_title)
values ('019eff00-0000-7000-8000-000000000701', '019eff00-0000-7000-8000-000000000001',
         '019eff00-0000-7000-8000-000000000601', 'hevy_csv', repeat('1', 64), 'Pierna'),
       ('019eff00-0000-7000-8000-000000000702', '019eff00-0000-7000-8000-000000000001',
         '019eff00-0000-7000-8000-000000000601', 'hevy_csv', repeat('2', 64), 'Pierna');

-- An exercise nobody matched speaks through the name its source gave it.
insert into execution.session_exercises (id, executed_session_id, position, movement_id)
values ('019eff00-0000-7000-8000-000000000801', '019eff00-0000-7000-8000-000000000701', 1, null),
       ('019eff00-0000-7000-8000-000000000802', '019eff00-0000-7000-8000-000000000702', 1, null);
insert into execution.imported_exercises (session_exercise_id, executed_session_id, source_name)
values ('019eff00-0000-7000-8000-000000000801', '019eff00-0000-7000-8000-000000000701', 'Hip-Thrust (Barbell)'),
       ('019eff00-0000-7000-8000-000000000802', '019eff00-0000-7000-8000-000000000702', 'Hip Thrust (Barbell)');

insert into execution.strength_sets (
  executed_session_id, set_order, movement_id, session_exercise_id, achieved_reps, load_value,
  load_unit_code, kind)
select ('019eff00-0000-7000-8000-0000000007' || given.suffix)::uuid, given.set_order,
       ('019eff00-0000-7000-8000-0000000000' || given.movement)::uuid,
       ('019eff00-0000-7000-8000-0000000008' || given.exercise)::uuid,
       given.reps, given.load_value, given.unit, given.kind::planning.set_kind
from (values
  ('01', 1, null, '01', 10, 90, 'kg', 'normal'),
  ('01', 2, 'a1', null, 8, 60, 'kg', 'normal'),
  ('02', 1, null, '02', 10, 110, 'kg', 'normal'),
  ('02', 2, 'a1', null, 8, 65, 'kg', 'normal'),
  -- Eighty kilos, written in pounds, after a warm-up heavier than any work set.
  ('03', 1, 'a1', null, 2, 150, 'kg', 'warmup'),
  ('03', 2, 'a1', null, 8, 176.37, 'lb', 'normal'),
  ('04', 1, 'a1', null, 8, 70, 'kg', 'normal'),
  ('04', 2, 'a2', null, 12, null, null, 'normal'),
  ('05', 1, 'a1', null, 8, 200, 'kg', 'normal'),
  ('06', 1, 'a1', null, 8, 210, 'kg', 'normal'),
  ('0a', 1, 'a1', null, 8, 300, 'kg', 'normal')
) as given(suffix, set_order, movement, exercise, reps, load_value, unit, kind);

-- The plan that shows one month, in force for her.
select pg_temp.free_plan('{"training_history_months":{"enabled":true,"limit_value":1}}'::jsonb);

select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', '019eff00-0000-7000-8000-000000000001', true);

set local role allfit_owner;

select isnt(
  payments.history_cutoff('019eff00-0000-7000-8000-000000000001', 'training_history_months', 'America/Bogota'),
  null, 'T-EXE-SUMMARY-01 her plan does shorten the history');

reset role;
set local role allfit_api;
select execution.read_training_summary(
  '019eff00-0000-7000-8000-000000000001', 'America/Bogota') as summary \gset
reset role;
set local role allfit_owner;

select is((:'summary'::jsonb->'sessions'->>'total')::integer, 4,
  'T-EXE-SUMMARY-01 every finished session counts, on a plan that shows one month');
select is((:'summary'::jsonb->'sessions'->>'imported')::integer, 2,
  'T-EXE-SUMMARY-01 two of them came from another app');
select is((:'summary'::jsonb->'sessions'->>'recorded')::integer, 2,
  'T-EXE-SUMMARY-01 and two were recorded here');
select is(:'summary'::jsonb->>'training_since', '2025-08-04',
  'T-EXE-SUMMARY-01 since the day of the first one where she was, not in UTC');
select is((:'summary'::jsonb->>'sets')::integer, 8,
  'T-EXE-SUMMARY-01 every set is counted, warm-ups too: it is what her file will carry');
select is((:'summary'::jsonb->>'sessions_per_week')::numeric, 0.3,
  'T-EXE-SUMMARY-01 two sessions in eight weeks, to one decimal');
select is(jsonb_array_length(:'summary'::jsonb->'marks'), 2,
  'T-EXE-SUMMARY-01 a movement nobody weighed has no mark, and it is not zero');

select is(:'summary'::jsonb->'marks'->0->>'name', 'Hip Thrust (Barbell)',
  'T-EXE-SUMMARY-01 heaviest first, with the name its source last gave it');
select is(:'summary'::jsonb->'marks'->0->'movement_id', 'null'::jsonb,
  'T-EXE-SUMMARY-01 and no movement of the catalogue behind it');
select is(
  array[(:'summary'::jsonb->'marks'->0->>'first_kg')::numeric,
        (:'summary'::jsonb->'marks'->0->>'best_kg')::numeric,
        (:'summary'::jsonb->'marks'->0->>'sessions')::numeric],
  array[90, 110, 2]::numeric[],
  'T-EXE-SUMMARY-01 two spellings of one name are one exercise');

select is(:'summary'::jsonb->'marks'->1->>'movement_id', '019eff00-0000-7000-8000-0000000000a1',
  'T-EXE-SUMMARY-01 then the press of the catalogue');
select is((:'summary'::jsonb->'marks'->1->>'first_kg')::numeric, 60::numeric,
  'T-EXE-SUMMARY-01 which began at 60');
select is((:'summary'::jsonb->'marks'->1->>'best_kg')::numeric, 80::numeric,
  'T-EXE-SUMMARY-01 and reached 80, with the pounds turned into kilograms');
select is((:'summary'::jsonb->'marks'->1->>'sessions')::integer, 4,
  'T-EXE-SUMMARY-01 over the four sessions that weighed it');

-- Undoing the import takes its sessions out of every figure.
select execution.undo_history_import(
  '019eff00-0000-7000-8000-000000000001', '019eff00-0000-7000-8000-000000000601',
  gen_random_uuid(), extensions.uuid_generate_v7(), decode(repeat('01', 32), 'hex'));
select execution.read_training_summary(
  '019eff00-0000-7000-8000-000000000001', 'America/Bogota') as undone \gset
select is(:'undone'::jsonb->'sessions', '{"total": 2, "imported": 0, "recorded": 2}'::jsonb,
  'T-EXE-SUMMARY-01 an import undone leaves only what was recorded here');
select is(jsonb_array_length(:'undone'::jsonb->'marks'), 1,
  'T-EXE-SUMMARY-01 and takes its marks with it');
select is((:'undone'::jsonb->'marks'->0->>'first_kg')::numeric, 80::numeric,
  'T-EXE-SUMMARY-01 so the press now begins where its first session left does');

-- Somebody who trained for less than eight weeks is measured over the weeks she has.
select is((:'undone'::jsonb->>'sessions_per_week')::numeric, 0.4,
  'T-EXE-SUMMARY-01 two sessions over the five weeks there have been');

select set_config('app.actor_person_id', '019eff00-0000-7000-8000-000000000003', true);
select is(
  execution.read_training_summary('019eff00-0000-7000-8000-000000000003', 'America/Bogota'),
  '{"sessions": {"total": 0, "imported": 0, "recorded": 0}, "training_since": null,
    "sessions_per_week": null, "sets": 0, "marks": []}'::jsonb,
  'T-EXE-SUMMARY-01 a person who has not trained reads zeros, not an error');

-- Denied: somebody else's, and nobody's.
select throws_ok(
  $$select execution.read_training_summary('019eff00-0000-7000-8000-000000000001', 'America/Bogota')$$,
  '42501', null, 'T-EXE-SUMMARY-01 nobody reads the summary of another person');
select set_config('app.actor_person_id', '', true);
select throws_ok(
  $$select execution.read_training_summary('019eff00-0000-7000-8000-000000000001', 'America/Bogota')$$,
  '42501', null, 'T-EXE-SUMMARY-01 and without an actor nobody reads it');
select ok(
  not has_function_privilege('public', 'execution.read_training_summary(uuid, text)', 'execute'),
  'T-EXE-SUMMARY-01 it is granted by name and to no one else');

select * from finish();
rollback;
