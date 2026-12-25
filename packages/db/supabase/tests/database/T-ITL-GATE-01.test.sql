-- The gate decides what is told, to whom and how (ADR-057, decision 4; TECH-350).
--
-- Ana trains at a gym and Camilo is her coach; Dora can cover for him. Bea pays Allfit Pro
-- and trains alone. The clock is the 20th of this month at noon, so that a month and a day
-- have room on both sides. Eva, at the end, has no plan of any kind.
begin;

select plan(69);
grant usage on schema extensions to allfit_assistant;

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019f6000-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;
create function pg_temp.noon() returns timestamptz language sql stable as $$
  select (date_trunc('month', now() at time zone 'UTC') + interval '19 days 12 hours') at time zone 'UTC' $$;

insert into identity.people (id, given_name, family_name, status) values
  (pg_temp.id('001', 1), 'Ana', 'Alumna', 'active'), (pg_temp.id('001', 2), 'Bea', 'Sola', 'active'),
  (pg_temp.id('001', 11), 'Camilo', 'Coach', 'active'), (pg_temp.id('001', 12), 'Dora', 'Suplente', 'active');
insert into organizations.organizations (id, type_code, display_name, responsible_party)
values (pg_temp.id('002', 1), 'gym', 'Gimnasio de la compuerta',
  '{"party_kind":"legal_entity","party_name":"Gimnasio de la compuerta SAS","purpose":"studio_operations"}');
insert into organizations.organization_memberships (id, organization_id, person_id, status) values
  (pg_temp.id('003', 11), pg_temp.id('002', 1), pg_temp.id('001', 11), 'active'),
  (pg_temp.id('003', 12), pg_temp.id('002', 1), pg_temp.id('001', 12), 'active');
insert into organizations.membership_roles (membership_id, role_code)
values (pg_temp.id('003', 11), 'coach'), (pg_temp.id('003', 12), 'coach');
insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
values (pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), 'active', clock_timestamp() - interval '200 days');
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status)
values (pg_temp.id('005', 11), pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), pg_temp.id('003', 11), 'holder', 'active');

-- What surrounds the gate, without the ceremony each of these has in its own tests.
set local session_replication_role = replica;
insert into payments.platform_plans (id, code, name, plan_kind, status, created_by_person_id, created_by_duty_assignment_id)
values (pg_temp.id('006', 1), 'pro', 'Pro', 'paid', 'published', pg_temp.id('001', 11), pg_temp.id('006', 9));
insert into payments.platform_plan_versions (
  id, platform_plan_id, plan_kind, version_number, amount_minor, currency_code, billing_period, status,
  proposed_by_person_id, proposed_by_duty_assignment_id, published_by_person_id, published_by_duty_assignment_id, published_at)
values (pg_temp.id('006', 2), pg_temp.id('006', 1), 'paid', 1, 990000, 'COP', 'month', 'published',
  pg_temp.id('001', 11), pg_temp.id('006', 9), pg_temp.id('001', 12), pg_temp.id('006', 9), clock_timestamp());
insert into payments.platform_subscriptions (
  person_id, platform_plan_version_id, store, store_product_id, store_subscription_ref, environment, status,
  auto_renews, current_period_end, last_observed_at)
values (pg_temp.id('001', 2), pg_temp.id('006', 2), 'google_play', 'allfit.pro.gate', 'ref-gate', 'production', 'active',
  true, clock_timestamp() + interval '10 days', clock_timestamp());
create function pg_temp.share(scope text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  insert into privacy.data_grants (person_id, relationship_id, organization_id, scope_definition_id, scope_code,
    consent_event_id, access_level, purpose)
  values (pg_temp.id('001', 1), pg_temp.id('004', 1), pg_temp.id('002', 1), extensions.uuid_generate_v7(), scope,
    extensions.uuid_generate_v7(), 'read', 'Follow the training');
  set local session_replication_role = origin;
end $$;
create function pg_temp.follows(n integer, assignment integer, managed boolean) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  insert into planning.program_assignments (id, person_id, program_version_id, origin_relationship_id, lifecycle, starts_on, timezone, display_order)
  values (pg_temp.id('007', assignment), pg_temp.id('001', n), pg_temp.id('007', 99), case when managed then pg_temp.id('004', 1) end,
    case when managed then 'active' else 'personal' end::planning.assignment_lifecycle, current_date, 'UTC', assignment);
  insert into planning.assignment_management_periods (assignment_id, person_id, relationship_id)
  select pg_temp.id('007', assignment), pg_temp.id('001', n), pg_temp.id('004', 1) where managed;
  set local session_replication_role = origin;
end $$;
create function pg_temp.trained(n integer, days integer, autonomous boolean) returns uuid language plpgsql as $$
declare made uuid;
begin
  set local session_replication_role = replica;
  insert into execution.executed_sessions (
    id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous, context_relationship_id, context_organization_id,
    started_at, ended_at, timezone, execution_status, validation_status, requested_level, achieved_level, capture_source)
  values (extensions.uuid_generate_v7(), pg_temp.id('001', n), '019c0000-0000-7000-8000-000000000011',
    '019c0000-0000-7000-8000-000000000031', 1, autonomous, case when not autonomous then pg_temp.id('004', 1) end,
    case when not autonomous then pg_temp.id('002', 1) end, pg_temp.noon() - make_interval(days => days), pg_temp.noon() - make_interval(days => days) + interval '1 hour', 'UTC',
    'completed', 'valid', 'detailed', 'detailed', 'manual') returning id into made;
  set local session_replication_role = origin;
  return made;
end $$;
create function pg_temp.features(proposals jsonb, notices jsonb) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  delete from payments.platform_plan_features;
  insert into payments.platform_plan_features (platform_plan_version_id, feature_code, enabled, limit_value)
  select pg_temp.id('006', 2), said.code, (said.what ->> 0)::boolean, (said.what ->> 1)::integer
  from (values ('assistant_proposals', proposals), ('assistant_notices', notices)) as said(code, what)
  where said.what is not null;
  set local session_replication_role = origin;
end $$;
set local session_replication_role = origin;
select pg_temp.share('relationship_training'), pg_temp.follows(1, 1, true), pg_temp.follows(2, 2, false),
       pg_temp.trained(1, 8, false), pg_temp.trained(2, 8, true), pg_temp.features('[true,4]', '[true,8]');

create function pg_temp.opens(n integer, kind text, about text default 'training', what integer default null)
returns uuid language sql as $$
  insert into intelligence.signals (subject_person_id, kind, subject_kind, subject_id, rule_version, evidence)
  values (pg_temp.id('001', n), kind, about, case when what is not null then pg_temp.id('007', what) end, 1, '{}')
  returning id $$;
-- Runs as the owner of the functions, whom the row policies bind.
create function pg_temp.gated(n integer, at timestamptz default null) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true);
  perform set_config('role', 'allfit_owner', true);
  perform intelligence.decide_signals(pg_temp.id('001', n), coalesce(at, pg_temp.noon()));
  perform set_config('role', 'postgres', true);
  select coalesce(jsonb_object_agg(
    signal.kind || case when decision.recipient_membership_id is null then ' to her' else ' to ' || person.given_name end,
    decision.answer || ', ' || decision.reason), '{}') into answer
  from intelligence.gate_decisions as decision
  join intelligence.signals as signal on signal.id = decision.signal_id and signal.closed_at is null
  left join organizations.organization_memberships as membership on membership.id = decision.recipient_membership_id
  left join identity.people as person on person.id = membership.person_id
  where decision.subject_person_id = pg_temp.id('001', n);
  return answer;
end
$$;
-- Something already told about her this month, before today unless said.
create function pg_temp.told(n integer, answer text, times integer, days integer default 3) returns void language sql as $$
  with past as (
    insert into intelligence.signals (subject_person_id, kind, subject_kind, rule_version, evidence, opened_at, measured_at, closed_at)
    select pg_temp.id('001', n), 'progress', 'training', 1, '{}', pg_temp.noon() - interval '9 days', pg_temp.noon(), pg_temp.noon()
    from generate_series(1, times) returning id)
  insert into intelligence.gate_decisions (signal_id, subject_person_id, answer, reason, is_shadow, allowed_at)
  select past.id, pg_temp.id('001', n), answer, 'allowed', true, pg_temp.noon() - make_interval(days => days) from past $$;

-- ---------------------------------------------------------------------------
-- Who may touch it
-- ---------------------------------------------------------------------------

select is(
  (select bool_or(has_any_column_privilege(role, relation, 'select, insert, update, references'))
   from unnest(array['allfit_api', 'allfit_assistant']) as role,
        unnest(array['intelligence.settings', 'intelligence.mutes', 'intelligence.gate_outcomes', 'intelligence.gate_decisions']) as relation),
  false, 'T-ITL-GATE-01 neither the API nor the service touches its tables');
select is(
  (select bool_or(has_function_privilege(role, routine.oid, 'execute'))
   from unnest(array['allfit_api', 'allfit_assistant']) as role, pg_proc as routine
   where routine.pronamespace = 'intelligence'::regnamespace
     and routine.proname in ('gate', 'decide_signals', 'recipients_of', 'is_shared', 'is_let_out')),
  false, 'T-ITL-GATE-02 nor asks it anything');
insert into intelligence.settings (person_id, level) values (pg_temp.id('001', 2), 'proposes');
insert into intelligence.mutes (subject_person_id, signal_kind) values (pg_temp.id('001', 2), 'progress');
select pg_temp.opens(2, 'missed-sessions') as probe \gset
insert into intelligence.gate_decisions (signal_id, subject_person_id, answer, reason, is_shadow)
values (:'probe', pg_temp.id('001', 2), 'suppress', 'muted', true);
create function pg_temp.seen(scope integer) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform set_config('role', 'allfit_owner', true);
  if scope is not null then perform access_control.open_contract_scope('assistant_signals', pg_temp.id('001', scope));
  else perform planning.resume_contract_scope('', '', ''); end if;
  select jsonb_build_array((select count(*) from intelligence.settings), (select count(*) from intelligence.mutes),
    (select count(*) from intelligence.gate_decisions)) into answer;
  perform planning.resume_contract_scope('', '', '');
  perform set_config('role', 'postgres', true);
  return answer;
end
$$;
select is(pg_temp.seen(null), '[0,0,0]'::jsonb, 'T-ITL-GATE-03 with nobody being measured no row is visible');
select is(pg_temp.seen(1), '[0,0,0]'::jsonb, 'T-ITL-GATE-04 nor those of somebody else');
select is(pg_temp.seen(2), '[1,1,1]'::jsonb, 'T-ITL-GATE-05 and hers are while she is measured');
delete from intelligence.settings;
delete from intelligence.mutes;
delete from intelligence.signals;

-- ---------------------------------------------------------------------------
-- Who receives it
-- ---------------------------------------------------------------------------

insert into intelligence.exposure (level) values ('shadow');
savepoint clean;
select pg_temp.opens(1, 'missed-sessions'), pg_temp.opens(2, 'missed-sessions');
select is(pg_temp.gated(1), '{"missed-sessions to Camilo":"proposal, allowed","missed-sessions to her":"notice, allowed"}'::jsonb,
  'T-ITL-GATE-06 with a coach, the coach gets something to confirm and she a note');
select is(pg_temp.gated(2), '{"missed-sessions to her":"notice, allowed"}'::jsonb, 'T-ITL-GATE-07 alone, only she');
rollback to savepoint clean;

select pg_temp.opens(1, 'performance-drop', 'movement', 50), pg_temp.opens(2, 'performance-drop', 'movement', 50);
select is(pg_temp.gated(1), '{"performance-drop to Camilo":"proposal, allowed","performance-drop to her":"suppress, not_for_them"}'::jsonb,
  'T-ITL-GATE-08 a change goes to the coach and she is not told before');
select is(pg_temp.gated(2), '{"performance-drop to her":"proposal, allowed"}'::jsonb,
  'T-ITL-GATE-09 whoever trains alone gets it herself');
select throws_ok(
  $$ update intelligence.gate_outcomes set answer = 'proposal', change = 'routine' where audience = 'attended' and signal_kind = 'progress' $$,
  '23514', null, 'T-ITL-GATE-10 and no row can propose a change to who has a coach');
rollback to savepoint clean;

select pg_temp.opens(1, 'missed-sessions');
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status, covers_membership_id, accepted_by_person_at, ends_on)
values (pg_temp.id('005', 12), pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), pg_temp.id('003', 12), 'substitute',
  'active', pg_temp.id('003', 11), clock_timestamp(), current_date + 7);
select is(pg_temp.gated(1) ->> 'missed-sessions to Dora', 'proposal, allowed', 'T-ITL-GATE-11 whoever covers for the holder receives it');
select is(pg_temp.gated(1) ? 'missed-sessions to Camilo', false, 'T-ITL-GATE-12 and the holder does not');
rollback to savepoint clean;

select pg_temp.opens(1, 'missed-sessions');
select pg_temp.gated(1);
update relationships.relationship_professional_assignments set status = 'ended', valid_to = clock_timestamp();
select is(pg_temp.gated(1), '{"missed-sessions to Camilo":"suppress, recipient_left","missed-sessions to her":"notice, allowed"}'::jsonb,
  'T-ITL-GATE-13 a coach who left holds nothing');
select is((select count(*)::integer from intelligence.gate_decisions where answer = 'suppress' and allowed_at is not null), 0,
  'T-ITL-GATE-14 and gives the place back');
rollback to savepoint clean;

select pg_temp.opens(1, 'missed-sessions');
delete from privacy.data_grants;
select is(pg_temp.gated(1), '{"missed-sessions to her":"notice, allowed"}'::jsonb,
  'T-ITL-GATE-15 without sharing her training nobody receives it but her');
rollback to savepoint clean;
select pg_temp.opens(1, 'missed-sessions');
update organizations.organizations set status = 'suspended', suspended_at = clock_timestamp() where id = pg_temp.id('002', 1);
select is(pg_temp.gated(1) ? 'missed-sessions to Camilo', false, 'T-ITL-GATE-16 nor does a gym that is not active');
rollback to savepoint clean;

-- ---------------------------------------------------------------------------
-- What a coach could not open
-- ---------------------------------------------------------------------------

select pg_temp.opens(1, 'missed-sessions'), pg_temp.trained(1, 20, true) as own_session \gset
select is(pg_temp.gated(1) ->> 'missed-sessions to Camilo', 'suppress, not_shared',
  'T-ITL-GATE-17 a session of her own that is not shared is in the measure: the coach is not told');
select is(pg_temp.gated(1) ->> 'missed-sessions to her', 'notice, allowed', 'T-ITL-GATE-18 she is');
select pg_temp.share('prior_training_history');
select is(pg_temp.gated(1) ->> 'missed-sessions to Camilo', 'proposal, allowed', 'T-ITL-GATE-19 shared, the coach is');
insert into privacy.session_visibility_denials (person_id, executed_session_id, relationship_id)
values (pg_temp.id('001', 1), :'own_session', pg_temp.id('004', 1));
select is(pg_temp.gated(1) ->> 'missed-sessions to Camilo', 'suppress, not_shared', 'T-ITL-GATE-20 and hiding it takes it back');
update privacy.session_visibility_denials set status = 'reverted', restored_at = clock_timestamp();
select is(pg_temp.gated(1) ->> 'missed-sessions to Camilo', 'proposal, allowed', 'T-ITL-GATE-21 until she shows it again');
rollback to savepoint clean;
select pg_temp.opens(1, 'missed-sessions'), pg_temp.trained(1, 90, true);
select is(pg_temp.gated(1) ->> 'missed-sessions to Camilo', 'proposal, allowed',
  'T-ITL-GATE-22 what no rule looks at any more silences nothing');
rollback to savepoint clean;
select pg_temp.opens(1, 'missed-sessions'), pg_temp.opens(1, 'stalled-progress', 'movement', 50), pg_temp.follows(1, 3, false);
select is(pg_temp.gated(1) ->> 'missed-sessions to Camilo', 'suppress, not_shared',
  'T-ITL-GATE-23 the sessions due of a programme of her own are not the coach''s');
select is(pg_temp.gated(1) ->> 'stalled-progress to Camilo', 'proposal, allowed', 'T-ITL-GATE-24 a movement is');
rollback to savepoint clean;
select pg_temp.opens(1, 'plan-ending', 'assignment', 3), pg_temp.follows(1, 3, false);
select is(pg_temp.gated(1) ->> 'plan-ending to Camilo', 'suppress, not_shared', 'T-ITL-GATE-25 nor is the end of that programme');
rollback to savepoint clean;
select pg_temp.opens(1, 'plan-ending', 'assignment', 1);
select is(pg_temp.gated(1) ->> 'plan-ending to Camilo', 'notice, allowed', 'T-ITL-GATE-26 the end of the one they manage is');
rollback to savepoint clean;
select pg_temp.opens(1, 'nutrition-gap', 'nutrition');
select is(pg_temp.gated(1), '{"nutrition-gap to Camilo":"suppress, not_shared","nutrition-gap to her":"notice, allowed"}'::jsonb,
  'T-ITL-GATE-27 her meals are shared apart');
select pg_temp.share('nutrition_intake');
select is(pg_temp.gated(1) ->> 'nutrition-gap to Camilo', 'notice, allowed', 'T-ITL-GATE-28 and then they are told');
rollback to savepoint clean;

-- ---------------------------------------------------------------------------
-- Levels and mutes
-- ---------------------------------------------------------------------------

create function pg_temp.at_level(theirs text, most text) returns text language plpgsql as $$
begin
  delete from intelligence.settings;
  insert into intelligence.settings (membership_id, level) select pg_temp.id('003', 11), theirs where theirs is not null;
  insert into intelligence.settings (organization_id, level) select pg_temp.id('002', 1), most where most is not null;
  return pg_temp.gated(1) ->> 'missed-sessions to Camilo';
end
$$;
savepoint levels;
select pg_temp.opens(1, 'missed-sessions'), pg_temp.opens(2, 'missed-sessions');
select is(pg_temp.at_level('flags', null), 'notice, level_flags', 'T-ITL-GATE-29 with «it tells» a proposal is a notice');
select is(pg_temp.at_level('proposes', 'flags'), 'notice, level_flags', 'T-ITL-GATE-30 the maximum of the gym lowers theirs');
select is(pg_temp.at_level('flags', 'proposes'), 'notice, level_flags', 'T-ITL-GATE-31 and never raises it');
select is(pg_temp.at_level('proposes', 'off'), 'suppress, level_off', 'T-ITL-GATE-32 a gym can switch it off for everybody');
select is(pg_temp.gated(1) ->> 'missed-sessions to her', 'notice, allowed', 'T-ITL-GATE-33 but not for her');
select is(pg_temp.at_level('off', null), 'suppress, level_off', 'T-ITL-GATE-34 and a coach, for themself');
insert into intelligence.settings (person_id, level) values (pg_temp.id('001', 1), 'off');
select is(pg_temp.gated(1) ->> 'missed-sessions to her', 'suppress, level_off', 'T-ITL-GATE-35 she switches hers off');
select is(pg_temp.gated(2) ->> 'missed-sessions to her', 'notice, allowed', 'T-ITL-GATE-36 and nobody else''s');
rollback to savepoint levels;

select pg_temp.opens(1, 'missed-sessions'), pg_temp.opens(2, 'missed-sessions');
insert into intelligence.mutes (membership_id, subject_person_id, signal_kind)
values (pg_temp.id('003', 11), pg_temp.id('001', 1), 'missed-sessions'), (pg_temp.id('003', 11), null, 'progress'),
       (null, pg_temp.id('001', 2), 'missed-sessions');
select is(pg_temp.gated(1), '{"missed-sessions to Camilo":"suppress, muted","missed-sessions to her":"notice, allowed"}'::jsonb,
  'T-ITL-GATE-37 what a coach muted about her still reaches her');
select is(pg_temp.gated(2), '{"missed-sessions to her":"suppress, muted"}'::jsonb, 'T-ITL-GATE-38 and what she muted does not');
update intelligence.signals set kind = 'progress' where subject_person_id = pg_temp.id('001', 1);
select is(pg_temp.gated(1) ->> 'progress to Camilo', 'suppress, muted', 'T-ITL-GATE-39 a coach can mute a kind for every client');
rollback to savepoint levels;

-- ---------------------------------------------------------------------------
-- The plan and its ceilings
-- ---------------------------------------------------------------------------

create function pg_temp.with_plan(proposals jsonb, notices jsonb) returns text language plpgsql as $$
begin
  perform pg_temp.features(proposals, notices);
  return pg_temp.gated(2) ->> 'performance-drop to her';
end
$$;
savepoint plans;
select pg_temp.opens(2, 'performance-drop', 'movement', 50);
-- At `shadow` her plan is not asked, so these four are asked where she would be told.
insert into intelligence.exposure (level) values ('on');
select is(pg_temp.with_plan(null, null), 'suppress, plan', 'T-ITL-GATE-40 a plan that does not declare them opens nothing');
select is(pg_temp.with_plan('[false,null]', '[true,8]'), 'notice, plan', 'T-ITL-GATE-41 without proposals it is told');
select is(pg_temp.with_plan('[true,4]', '[false,null]'), 'proposal, allowed', 'T-ITL-GATE-42 without notices it is proposed');
select is(pg_temp.with_plan('[true,0]', '[true,0]'), 'suppress, plan', 'T-ITL-GATE-43 none a month is closed');
rollback to savepoint plans;

select pg_temp.opens(2, 'performance-drop', 'movement', 50), pg_temp.told(2, 'proposal', 3);
select is(pg_temp.gated(2) ->> 'performance-drop to her', 'proposal, allowed', 'T-ITL-GATE-44 the fourth proposal of the month enters');
rollback to savepoint plans;
select pg_temp.opens(2, 'performance-drop', 'movement', 50), pg_temp.told(2, 'proposal', 4);
select is(pg_temp.gated(2) ->> 'performance-drop to her', 'notice, proposals_used', 'T-ITL-GATE-45 the fifth is a notice');
select pg_temp.told(2, 'notice', 8);
select is(pg_temp.gated(2) ->> 'performance-drop to her', 'notice, proposals_used',
  'T-ITL-GATE-46 which keeps its place when the notices run out');
rollback to savepoint plans;
select pg_temp.opens(2, 'missed-sessions'), pg_temp.told(2, 'notice', 8);
select is(pg_temp.gated(2) ->> 'missed-sessions to her', 'suppress, notices_used', 'T-ITL-GATE-47 the ninth notice waits');
select is(pg_temp.gated(2, pg_temp.noon() + interval '13 days') ->> 'missed-sessions to her', 'notice, allowed',
  'T-ITL-GATE-48 for the next month');
rollback to savepoint plans;

-- ---------------------------------------------------------------------------
-- One thing a day, and nothing twice
-- ---------------------------------------------------------------------------

select pg_temp.opens(2, 'missed-sessions'), pg_temp.opens(2, 'progress'), pg_temp.opens(2, 'plan-ending', 'assignment', 2);
select is(pg_temp.gated(2),
  '{"progress to her":"notice, allowed","missed-sessions to her":"suppress, told_today","plan-ending to her":"suppress, told_today"}'::jsonb,
  'T-ITL-GATE-49 one a day, and what she has just achieved goes first');
select is(pg_temp.gated(2) ->> 'progress to her', 'notice, allowed', 'T-ITL-GATE-50 asking again changes nothing');
select is(pg_temp.gated(2, pg_temp.noon() + interval '1 day') ->> 'missed-sessions to her', 'notice, allowed',
  'T-ITL-GATE-51 the next one has the next day');
select is(pg_temp.gated(2, pg_temp.noon() + interval '1 day') ->> 'plan-ending to her', 'suppress, told_today',
  'T-ITL-GATE-52 and the last one waits another');
rollback to savepoint plans;

select pg_temp.opens(1, 'missed-sessions'), pg_temp.opens(1, 'performance-drop', 'movement', 50);
select is(pg_temp.gated(1) ->> 'missed-sessions to Camilo', 'suppress, told_today', 'T-ITL-GATE-53 a coach hears one thing a day about her');
rollback to savepoint plans;

select pg_temp.opens(2, 'performance-drop', 'movement', 50);
select pg_temp.gated(2);
select pg_temp.opens(2, 'stalled-progress', 'movement', 50);
select is(pg_temp.gated(2, pg_temp.noon() + interval '1 day') ->> 'stalled-progress to her', 'suppress, already_proposed',
  'T-ITL-GATE-54 the same movement is not proposed twice');
update intelligence.signals set subject_id = pg_temp.id('007', 51) where kind = 'stalled-progress';
select is(pg_temp.gated(2, pg_temp.noon() + interval '1 day') ->> 'stalled-progress to her', 'proposal, allowed',
  'T-ITL-GATE-55 another one is');
rollback to savepoint plans;

select pg_temp.opens(2, 'performance-drop', 'movement', 50);
delete from planning.program_assignments where person_id = pg_temp.id('001', 2);
select is(pg_temp.gated(2) ->> 'performance-drop to her', 'notice, nothing_to_change',
  'T-ITL-GATE-56 without a programme there is no step to change');
rollback to savepoint plans;

-- ---------------------------------------------------------------------------
-- How far it is let out
-- ---------------------------------------------------------------------------

create function pg_temp.shadows(everybody text, gym text) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  delete from intelligence.exposure;
  insert into intelligence.exposure (level) values (everybody);
  insert into intelligence.exposure (organization_id, level) select pg_temp.id('002', 1), gym where gym is not null;
  perform pg_temp.gated(1), pg_temp.gated(2);
  select jsonb_build_object('gym', bool_and(is_shadow) filter (where subject_person_id = pg_temp.id('001', 1)),
    'alone', bool_and(is_shadow) filter (where subject_person_id = pg_temp.id('001', 2))) into answer
  from intelligence.gate_decisions;
  return answer;
end
$$;
select pg_temp.opens(1, 'missed-sessions'), pg_temp.opens(2, 'missed-sessions');
select is(
  jsonb_build_array(pg_temp.shadows('shadow', 'internal'), pg_temp.shadows('internal', 'beta'), pg_temp.shadows('beta', null)),
  jsonb_build_array('{"gym":true,"alone":true}'::jsonb, '{"gym":true,"alone":true}'::jsonb, '{"gym":true,"alone":true}'::jsonb),
  'T-ITL-GATE-57 in shadow, or without being invited, nobody is told');
select is(
  jsonb_build_array(pg_temp.shadows('internal', 'internal'), pg_temp.shadows('beta', 'internal'), pg_temp.shadows('beta', 'beta')),
  jsonb_build_array('{"gym":false,"alone":true}'::jsonb, '{"gym":false,"alone":true}'::jsonb, '{"gym":false,"alone":true}'::jsonb),
  'T-ITL-GATE-58 the invited gym is, and who has no gym waits');
select is(jsonb_build_array(pg_temp.shadows('on', null), pg_temp.shadows('on', 'off')),
  jsonb_build_array('{"gym":false,"alone":false}'::jsonb, '{"gym":true,"alone":false}'::jsonb),
  'T-ITL-GATE-59 on is everybody but the gym left out');
rollback to savepoint plans;
select pg_temp.opens(2, 'missed-sessions'), pg_temp.told(2, 'notice', 8, 0);
insert into intelligence.exposure (level) values ('on');
select is(pg_temp.gated(2) ->> 'missed-sessions to her', 'notice, allowed',
  'T-ITL-GATE-60 what was decided in shadow takes no place from what is told');
rollback to savepoint plans;

-- ---------------------------------------------------------------------------
-- Through the service
-- ---------------------------------------------------------------------------

insert into intelligence.consent_versions (version) values ('2099-11-01');
insert into intelligence.consents (person_id, text_version) values (pg_temp.id('001', 2), '2099-11-01');
delete from execution.executed_sessions where person_id = pg_temp.id('001', 2);
delete from planning.program_assignments where person_id = pg_temp.id('001', 2);
insert into execution.executed_sessions (
  id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous,
  started_at, ended_at, timezone, execution_status, validation_status, requested_level, achieved_level, capture_source)
values (extensions.uuid_generate_v7(), pg_temp.id('001', 2), '019c0000-0000-7000-8000-000000000011',
  '019c0000-0000-7000-8000-000000000031', 1, true, clock_timestamp() - interval '9 days', clock_timestamp() - interval '9 days', 'UTC',
  'completed', 'valid', 'detailed', 'detailed', 'manual');
select set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true);
set local role allfit_assistant;
select is((select to_jsonb(row) from intelligence.sweep_next() as row),
  '{"opened":1,"closed":0,"proposals":0,"notices":1,"silenced":0,"failed":null}'::jsonb,
  'T-ITL-GATE-61 whoever is measured passes through it');
set local role postgres;
select is((select answer || ', ' || reason from intelligence.gate_decisions), 'notice, allowed',
  'T-ITL-GATE-62 and what was decided stays written down');

-- ---------------------------------------------------------------------------
-- In shadow nobody is asked for a plan
-- ---------------------------------------------------------------------------

rollback to savepoint plans;
insert into identity.people (id, given_name, family_name, status) values (pg_temp.id('001', 3), 'Eva', 'Libre', 'active');
savepoint unasked;
select pg_temp.opens(2, 'performance-drop', 'movement', 50), pg_temp.opens(3, 'missed-sessions');
select is(pg_temp.with_plan(null, null), 'proposal, allowed', 'T-ITL-GATE-63 in shadow a plan that declares nothing is not asked');
select is(pg_temp.with_plan('[true,0]', '[true,0]'), 'proposal, allowed', 'T-ITL-GATE-64 nor one that closes them');
select is(pg_temp.gated(3) ->> 'missed-sessions to her', 'notice, allowed', 'T-ITL-GATE-65 nor who has no plan at all');
-- While only the team is told it is the team that reads it, and no plan is on sale yet.
insert into intelligence.exposure (level) values ('internal');
select is(jsonb_build_array(pg_temp.with_plan(null, null), pg_temp.gated(3) ->> 'missed-sessions to her'),
  '["proposal, allowed", "notice, allowed"]'::jsonb, 'T-ITL-GATE-66 nor are they while only the team is told');
insert into intelligence.exposure (level) values ('beta');
select is(jsonb_build_array(pg_temp.with_plan(null, null), pg_temp.gated(3) ->> 'missed-sessions to her'),
  '["suppress, plan", "suppress, plan"]'::jsonb, 'T-ITL-GATE-68 from the first invited gym all of them are, told or not');
rollback to savepoint unasked;
select pg_temp.opens(2, 'performance-drop', 'movement', 50), pg_temp.features(null, null), pg_temp.told(2, 'proposal', 4);
select is(pg_temp.gated(2) ->> 'performance-drop to her', 'notice, proposals_used',
  'T-ITL-GATE-67 and its ceilings are the agreed numbers');
insert into intelligence.exposure (level) values ('internal');
select is(pg_temp.gated(2) ->> 'performance-drop to her', 'notice, proposals_used',
  'T-ITL-GATE-69 the same numbers while only the team is told');

select * from finish();
rollback;
