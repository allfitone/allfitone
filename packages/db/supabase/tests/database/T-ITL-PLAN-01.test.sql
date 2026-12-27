-- The ceilings of the assistant live in the plan catalogue (ADR-057, decision 4; TECH-414).
--
-- Ana has Pro through her gym and Carla has no plan. Pro is published five times, and each
-- version says something else about the weekly summary; what each of them may ask for changes
-- with it, and nothing is deployed in between.
--
-- A version from before the function existed declares nothing, and there it goes on as it
-- was: with Pro, one a week and three more tries.
--
-- Written before the migration, and seen to fail.
begin;

select plan(13);

insert into identity.people (id, given_name, family_name, status)
values ('019f5c00-0000-7000-8000-000000000001', 'Ana', 'Resumida', 'active'),
       ('019f5c00-0000-7000-8000-000000000002', 'La', 'Vecina', 'active'),
       ('019f5c00-0000-7000-8000-000000000003', 'Carla', 'Gratis', 'active'),
       ('019f5c00-0000-7000-8000-000000000004', 'Dora', 'Sinpermiso', 'active'),
       ('019f5c00-0000-7000-8000-0000000000e1', 'Manager', 'Alpha', 'active'),
       ('019f5c00-0000-7000-8000-0000000000e2', 'Manager', 'Beta', 'active'),
       ('019f5c00-0000-7000-8000-0000000000e3', 'Commerce', 'Gamma', 'active'),
       ('019f5c00-0000-7000-8000-0000000000e4', 'Commerce', 'Delta', 'active');

-- Pro, published the only way it can be: proposed by one commercial manager and
-- published by another.
insert into identity.access_accounts (id, provider, issuer, subject, person_id)
values ('019f5c00-0000-7000-8000-0000000000f1', 'workos', 'https://issuer.test', 'alpha_plan', null),
       ('019f5c00-0000-7000-8000-0000000000f2', 'workos', 'https://issuer.test', 'beta_plan', null),
       ('019f5c00-0000-7000-8000-0000000000f3', 'workos', 'https://issuer.test', 'gamma_plan',
         '019f5c00-0000-7000-8000-0000000000e3'),
       ('019f5c00-0000-7000-8000-0000000000f4', 'workos', 'https://issuer.test', 'delta_plan',
         '019f5c00-0000-7000-8000-0000000000e4');
select support.bootstrap_backoffice_administrators(
  '019f5c00-0000-7000-8000-0000000000e1', 'alpha_plan',
  '019f5c00-0000-7000-8000-0000000000e2', 'beta_plan',
  'https://issuer.test', clock_timestamp() + interval '30 days', 'CEREMONY-ITL-PLAN-01');
insert into identity.access_sessions (
  id, access_account_id, provider_session_id, surface, token_hash, token_ciphertext,
  access_token_expires_at, assurance_level, authentication_method,
  assurance_verified_at, last_activity_at, absolute_expires_at)
select session_id, account_id, 'sid_' || suffix, 'backoffice', decode(repeat(hash_byte, 32), 'hex'),
  'v1.' || suffix, clock_timestamp() + interval '5 minutes', 2, 'password_totp',
  clock_timestamp(), clock_timestamp(), clock_timestamp() + interval '8 hours'
from (values
  ('019f5c00-0000-7000-8000-0000000000d1'::uuid, '019f5c00-0000-7000-8000-0000000000f1'::uuid, 'alpha_plan', 'b1'),
  ('019f5c00-0000-7000-8000-0000000000d3'::uuid, '019f5c00-0000-7000-8000-0000000000f3'::uuid, 'gamma_plan', 'b3'),
  ('019f5c00-0000-7000-8000-0000000000d4'::uuid, '019f5c00-0000-7000-8000-0000000000f4'::uuid, 'delta_plan', 'b4')
) as session_row(session_id, account_id, suffix, hash_byte);
select support.assign_platform_role(
  '019f5c00-0000-7000-8000-0000000000e1', '019f5c00-0000-7000-8000-0000000000d1',
  person_id, 'allfit_admin', gen_random_uuid(), gen_random_uuid(), extensions.gen_random_bytes(32))
from (values ('019f5c00-0000-7000-8000-0000000000e3'::uuid), ('019f5c00-0000-7000-8000-0000000000e4'::uuid))
  as grant_row(person_id);
select support.assign_platform_duty(
  '019f5c00-0000-7000-8000-0000000000e1', '019f5c00-0000-7000-8000-0000000000d1',
  person_id, 'manage_platform_commercial', clock_timestamp(), clock_timestamp() + interval '30 days',
  'CASE-ITL-PLAN', gen_random_uuid(), gen_random_uuid(), extensions.gen_random_bytes(32))
from (values ('019f5c00-0000-7000-8000-0000000000e3'::uuid), ('019f5c00-0000-7000-8000-0000000000e4'::uuid))
  as duty_row(person_id);

-- Two people publish a version: one proposes it and the other signs it. `declared` is what it
-- says of the summary; null is a version from before the function existed.
create function pg_temp.act(kind text, person uuid) returns void language sql as $fn$
  select set_config('app.actor_kind', kind, true), set_config('app.actor_person_id', person::text, true),
         set_config('app.request_id', extensions.uuid_generate_v7()::text, true) $fn$;
create function pg_temp.plan(code text, kind text) returns uuid language plpgsql as $fn$
declare made uuid;
begin
  perform pg_temp.act('support', '019f5c00-0000-7000-8000-0000000000e3');
  select (result->>'id')::uuid into made from payments.create_platform_plan(
    '019f5c00-0000-7000-8000-0000000000e3', '019f5c00-0000-7000-8000-0000000000d3', code, initcap(code), kind,
    gen_random_uuid(), extensions.uuid_generate_v7(), extensions.gen_random_bytes(32));
  return made;
end $fn$;
create function pg_temp.publish(plan uuid, price integer, declared jsonb) returns void language plpgsql as $fn$
declare made uuid;
begin
  perform pg_temp.act('support', '019f5c00-0000-7000-8000-0000000000e3');
  select (result->'proposal'->>'id')::uuid into made from payments.propose_platform_plan_version(
    '019f5c00-0000-7000-8000-0000000000e3', '019f5c00-0000-7000-8000-0000000000d3', plan, price,
    case when price > 0 then 'COP' end, case when price > 0 then 'month' end,
    (select jsonb_agg(jsonb_build_object('feature_code', feature.code,
       'enabled', coalesce((said.what->>'enabled')::boolean, true), 'limit_value', (said.what->>'limit_value')::integer))
     from payments.platform_features as feature
     left join (values ('weekly_summary', declared),
                       ('assistant_proposals', '{"enabled": true, "limit_value": 4}'::jsonb),
                       ('assistant_notices', '{"enabled": true, "limit_value": 8}'::jsonb)) as said(code, what)
       on said.code = feature.code),
    gen_random_uuid(), extensions.uuid_generate_v7(), extensions.gen_random_bytes(32));
  if declared is null then
    set local session_replication_role = replica;
    delete from payments.platform_plan_features
    where platform_plan_version_id = made and feature_code in ('weekly_summary', 'assistant_proposals', 'assistant_notices');
    set local session_replication_role = origin;
  end if;
  perform pg_temp.act('support', '019f5c00-0000-7000-8000-0000000000e4');
  perform payments.publish_platform_plan_version(
    '019f5c00-0000-7000-8000-0000000000e4', '019f5c00-0000-7000-8000-0000000000d4', plan, made,
    gen_random_uuid(), extensions.uuid_generate_v7(), extensions.gen_random_bytes(32));
end $fn$;
select pg_temp.plan('free', 'free') as free_plan \gset
select pg_temp.plan('pro', 'paid') as pro_plan \gset
select pg_temp.publish(:'free_plan', 0, null);
select pg_temp.publish(:'pro_plan', 19900, null);

-- Ana, the neighbour and Dora have Pro through the gym; Carla has no gym.
insert into organizations.organizations (id, type_code, display_name, responsible_party, claimed_at)
values ('019f5c00-0000-7000-8000-000000000301', 'gym', 'Gimnasio del resumen',
  '{"party_kind":"legal_entity","party_name":"Gimnasio del resumen SAS","purpose":"studio_operations"}',
  clock_timestamp());
insert into relationships.service_relationships (id, person_id, organization_id, status)
values ('019f5c00-0000-7000-8000-000000000401', '019f5c00-0000-7000-8000-000000000001',
         '019f5c00-0000-7000-8000-000000000301', 'active'),
       ('019f5c00-0000-7000-8000-000000000402', '019f5c00-0000-7000-8000-000000000002',
         '019f5c00-0000-7000-8000-000000000301', 'active'),
       ('019f5c00-0000-7000-8000-000000000404', '019f5c00-0000-7000-8000-000000000004',
         '019f5c00-0000-7000-8000-000000000301', 'active');

-- A text no migration will ever publish; Dora accepted none.
insert into intelligence.consent_versions (version) values ('2099-02-01'), ('2099-02-02');
insert into intelligence.consents (person_id, text_version)
values ('019f5c00-0000-7000-8000-000000000001', '2099-02-01'),
       ('019f5c00-0000-7000-8000-000000000002', '2099-02-01'),
       ('019f5c00-0000-7000-8000-000000000003', '2099-02-01');

\set ana 019f5c00-0000-7000-8000-000000000001
\set carla 019f5c00-0000-7000-8000-000000000003

-- Asks in a week with nothing standing, until it is refused: how many opened, and why it stopped.
create function pg_temp.asked(person uuid) returns text language plpgsql as $fn$
declare
  opened integer := 0;
  answer jsonb;
  feature text;
begin
  set local session_replication_role = replica;
  delete from intelligence.runs where subject_person_id = person;
  set local session_replication_role = origin;
  perform pg_temp.act('person', person);
  while opened < 12 loop
    answer := intelligence.begin_weekly_summary(
      person, date_trunc('week', clock_timestamp() at time zone 'America/Bogota')::date, 'America/Bogota',
      '2099-02-01', 'weekly-summary/1', gen_random_uuid(), extensions.uuid_generate_v7(), extensions.gen_random_bytes(32));
    exit when answer->>'state' <> 'opened';
    opened := opened + 1;
  end loop;
  return opened || ' ' || (answer->>'state');
exception when sqlstate 'AF402' then
  get stacked diagnostics feature = pg_exception_detail;
  return 'closed: ' || feature;
end $fn$;

select is(
  (select jsonb_object_agg(code, unit) from payments.platform_features
   where code in ('assistant_proposals', 'assistant_notices', 'weekly_summary')),
  '{"assistant_proposals": "proposals", "assistant_notices": "notices", "weekly_summary": "summaries"}'::jsonb,
  'T-ITL-PLAN-01 the catalogue has the three functions of the assistant');

select is(pg_temp.asked(:'ana'), '4 over-ceiling',
  'T-ITL-PLAN-02 under a version that says nothing of the summary, Pro asks for it as before');
select is(pg_temp.asked(:'carla'), 'closed: weekly_summary',
  'T-ITL-PLAN-03 and without Pro it stays closed as before');

select pg_temp.publish(:'pro_plan', 19900, '{"enabled": true, "limit_value": 1}');
select is(pg_temp.asked(:'ana'), '4 over-ceiling',
  'T-ITL-PLAN-04 one a week is what there was: the summary and three more tries');
select is(pg_temp.asked(:'carla'), 'closed: weekly_summary',
  'T-ITL-PLAN-05 and what Pro declares opens nothing without Pro');

select pg_temp.publish(:'pro_plan', 19900, '{"enabled": true, "limit_value": 2}');
select is(pg_temp.asked(:'ana'), '5 over-ceiling',
  'T-ITL-PLAN-06 publishing a version with two is all it takes to raise it');

select pg_temp.publish(:'pro_plan', 19900, '{"enabled": true, "limit_value": null}');
select is(pg_temp.asked(:'ana'), '4 over-ceiling',
  'T-ITL-PLAN-07 a version that sets no number leaves the platform''s own ceiling, never none');

select pg_temp.publish(:'pro_plan', 19900, '{"enabled": false}');
select is(pg_temp.asked(:'ana'), 'closed: weekly_summary',
  'T-ITL-PLAN-08 a version that leaves it out closes it, though she has Pro');

select pg_temp.publish(:'pro_plan', 19900, '{"enabled": true, "limit_value": 0}');
select is(pg_temp.asked(:'ana'), 'closed: weekly_summary', 'T-ITL-PLAN-09 and so does a limit of none');

-- While only the team is told her plan is not asked, and the number is the platform's own.
savepoint unasked;
insert into intelligence.exposure (level) values ('internal');
select is(jsonb_build_array(pg_temp.asked(:'ana'), pg_temp.asked(:'carla')), '["4 over-ceiling", "4 over-ceiling"]'::jsonb,
  'T-ITL-PLAN-13 while only the team is told, neither a plan that closes it nor having none is asked');
rollback to savepoint unasked;

select pg_temp.publish(:'free_plan', 0, '{"enabled": true, "limit_value": 1}');
select is(pg_temp.asked(:'carla'), '4 over-ceiling',
  'T-ITL-PLAN-10 what is asked is whether the function is open, not which plan she has');

select results_eq(
  format($$ select code, declared, enabled, limit_value
     from unnest(array['assistant_proposals', 'assistant_notices']) as code, payments.feature_for(%L, code) $$, :'ana'),
  $$ values ('assistant_proposals', true, true, 4), ('assistant_notices', true, true, 8) $$,
  'T-ITL-PLAN-11 the other two ceilings are read from her plan');

select ok(
  has_function_privilege('allfit_api', 'intelligence.begin_weekly_summary(uuid, date, text, text, text, uuid, uuid, bytea)', 'execute')
  and not has_function_privilege('public', 'intelligence.begin_weekly_summary(uuid, date, text, text, text, uuid, uuid, bytea)', 'execute'),
  'T-ITL-PLAN-12 and who may ask is who could');

select * from finish();
rollback;
