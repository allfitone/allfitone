-- A signal of a person opens, closes and rests (ADR-057, decision 3; TECH-346, TECH-343).
--
-- 1 consented and stopped training eight days ago. 2 stopped too and never consented. 3
-- consented, and her last session carries a time zone that does not exist. 4 consented and
-- has nothing to tell.
begin;

select plan(41);
grant usage on schema extensions to allfit_assistant;

create function pg_temp.person(n integer) returns uuid language sql immutable as $$
  select ('019f5f00-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into identity.people (id, given_name, family_name, status)
select pg_temp.person(n), 'Persona', n::text, 'active' from generate_series(1, 4) as n;
insert into intelligence.consent_versions (version) values ('2099-08-01');

create function pg_temp.act(n integer) returns void language sql as $$
  select set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', pg_temp.person(n)::text, true),
         set_config('app.request_id', extensions.uuid_generate_v7()::text, true);
$$;
create function pg_temp.assist() returns void language sql as $$
  select set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true),
         set_config('app.actor_run_id', '', true);
$$;
create function pg_temp.trained(n integer, days integer, zone text default 'America/Bogota') returns uuid language sql as $$
  insert into execution.executed_sessions (
    id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous,
    started_at, ended_at, timezone, execution_status, validation_status,
    requested_level, achieved_level, capture_source)
  values (extensions.uuid_generate_v7(), pg_temp.person(n), '019c0000-0000-7000-8000-000000000011',
    '019c0000-0000-7000-8000-000000000031', 1, true, clock_timestamp() - make_interval(days => days, hours => 1),
    clock_timestamp() - make_interval(days => days), zone, 'completed', 'valid', 'detailed', 'detailed', 'manual')
  returning id
$$;
create function pg_temp.said(kind text, n integer) returns uuid language sql as $$
  select system.enqueue_outbox_event('test', extensions.uuid_generate_v7(), kind, jsonb_build_object('person_id', pg_temp.person(n))) $$;
create function pg_temp.quiet() returns void language sql as $$
  update intelligence.inbox set run_after = clock_timestamp() - interval '1 minute' where settled_at is null $$;
create function pg_temp.kept(n integer) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'days', evidence->'days_without_training',
    'open', closed_at is null, 'version', rule_version) order by opened_at, id), '[]')
  from intelligence.signals where subject_person_id = pg_temp.person(n) $$;
-- As the service runs them.
create function pg_temp.sweep() returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform pg_temp.assist();
  perform set_config('role', 'allfit_assistant', true);
  -- What the gate decides is `T-ITL-GATE-01`.
  select to_jsonb(row) - array['proposals', 'notices', 'silenced'] into answer from intelligence.sweep_next() as row;
  perform set_config('role', 'postgres', true);
  return answer;
end
$$;
create function pg_temp.hear() returns jsonb language plpgsql as $$
declare answer jsonb; claim uuid;
begin
  perform pg_temp.assist();
  perform set_config('role', 'allfit_assistant', true);
  select claim_id into claim from intelligence.claim_subject();
  select to_jsonb(row) - array['proposals', 'notices', 'silenced'] into answer from intelligence.evaluate_claim(claim) as row;
  if claim is not null then answer := answer || jsonb_build_object('settled', intelligence.settle_claim(claim)); end if;
  perform set_config('role', 'postgres', true);
  return answer;
end
$$;
create function pg_temp.next_day() returns void language sql as $$
  update intelligence.subject_state set swept_on = swept_on - 1 where person_id = pg_temp.person(1) $$;

insert into intelligence.consents (person_id, text_version)
select pg_temp.person(n), '2099-08-01' from unnest(array[1, 3, 4]) as n;
select pg_temp.trained(1, 8) as first_session \gset
select pg_temp.trained(2, 8), pg_temp.trained(3, 8, 'Mars/Olympus_Mons'), pg_temp.trained(4, 1);

-- ---------------------------------------------------------------------------
-- When her day ends
-- ---------------------------------------------------------------------------

select is(pg_temp.sweep(), null, 'T-ITL-SIGNAL-39 with the assistant off nobody is measured');
select is((select count(*)::integer from intelligence.subject_state), 0, 'T-ITL-SIGNAL-40 and nothing is written about anybody');

insert into intelligence.exposure (level) values ('shadow');
select is(pg_temp.sweep(), '{"opened":1,"closed":0,"failed":null}'::jsonb, 'T-ITL-SIGNAL-41 let out, what holds for her opens');
select is(pg_temp.sweep(), '{"opened":0,"closed":0,"failed":"22023"}'::jsonb,
  'T-ITL-SIGNAL-42 who cannot be read answers why');
select is(pg_temp.sweep(), '{"opened":0,"closed":0,"failed":null}'::jsonb, 'T-ITL-SIGNAL-43 and stops nobody after her');
select is(pg_temp.sweep(), null, 'T-ITL-SIGNAL-44 each one is looked at once a day');
select is(pg_temp.kept(1), '[{"kind":"missed-sessions","days":8,"open":true,"version":1}]'::jsonb,
  'T-ITL-SIGNAL-45 it keeps its numbers and the version of its rule');
select is(pg_temp.kept(2), '[]'::jsonb, 'T-ITL-SIGNAL-46 of who never consented nothing is kept');
select is((select count(*)::integer from intelligence.subject_state where person_id = pg_temp.person(2)), 0,
  'T-ITL-SIGNAL-47 not even that she was looked at');
select is((select timezone from intelligence.subject_state where person_id = pg_temp.person(1)), 'America/Bogota',
  'T-ITL-SIGNAL-48 her day is the one of where she trains');

update execution.executed_sessions set started_at = started_at - interval '1 day', ended_at = ended_at - interval '1 day'
where id = :'first_session';
select pg_temp.next_day();
select is(pg_temp.sweep() ->> 'opened', '0', 'T-ITL-SIGNAL-49 the next day it does not open again');
select is(pg_temp.kept(1), '[{"kind":"missed-sessions","days":9,"open":true,"version":1}]'::jsonb,
  'T-ITL-SIGNAL-50 and its numbers follow what is measured');

-- ---------------------------------------------------------------------------
-- After what she does
-- ---------------------------------------------------------------------------

select pg_temp.act(1);
select pg_temp.trained(1, 0) as second_session \gset
select pg_temp.said('execution.session_completed.v1', 1);
select is(pg_temp.hear(), null, 'T-ITL-SIGNAL-51 within the ten minutes nothing is measured');
select pg_temp.quiet();
select is(pg_temp.hear(), '{"opened":0,"closed":1,"settled":1}'::jsonb, 'T-ITL-SIGNAL-52 she trains, and it closes');
select is(pg_temp.kept(1) -> 0 -> 'open', 'false'::jsonb, 'T-ITL-SIGNAL-53 it stays, closed');

update execution.executed_sessions set validation_status = 'annulled', annulled_at = clock_timestamp(), annulment_reason = 'Duplicada'
where id = :'second_session';
select pg_temp.act(1);
select pg_temp.said('execution.session_annulled.v1', 1);
select pg_temp.quiet();
select is(pg_temp.hear() ->> 'opened', '1', 'T-ITL-SIGNAL-54 she annuls that session, and what nobody told opens again');
select is(jsonb_array_length(pg_temp.kept(1)), 2, 'T-ITL-SIGNAL-55 as another one');

select pg_temp.assist();
select is((select count(*)::integer from intelligence.evaluate_claim(extensions.uuid_generate_v7())), 0,
  'T-ITL-SIGNAL-56 a claim nobody holds measures nobody');

-- ---------------------------------------------------------------------------
-- Told
-- ---------------------------------------------------------------------------

update intelligence.signals set delivered_at = clock_timestamp() where subject_person_id = pg_temp.person(1) and closed_at is null;
update execution.executed_sessions set started_at = started_at - interval '1 day', ended_at = ended_at - interval '1 day'
where id = :'first_session';
select pg_temp.next_day();
select pg_temp.sweep();
select is(pg_temp.kept(1) -> 1 -> 'days', '9'::jsonb, 'T-ITL-SIGNAL-57 once told, its numbers stay as they were told');

update intelligence.signals set closed_at = clock_timestamp() where subject_person_id = pg_temp.person(1) and closed_at is null;
select pg_temp.next_day();
select is(pg_temp.sweep() ->> 'opened', '0', 'T-ITL-SIGNAL-58 what was told rests');
update intelligence.signals set opened_at = opened_at - interval '20 days', measured_at = measured_at - interval '13 days',
  delivered_at = delivered_at - interval '14 days' + interval '1 hour', closed_at = closed_at - interval '13 days'
where subject_person_id = pg_temp.person(1) and delivered_at is not null;
select pg_temp.next_day();
select is(pg_temp.sweep() ->> 'opened', '0', 'T-ITL-SIGNAL-59 for fourteen days');
update intelligence.signals set delivered_at = delivered_at - interval '1 hour'
where subject_person_id = pg_temp.person(1) and delivered_at is not null;
select pg_temp.next_day();
select is(pg_temp.sweep() ->> 'opened', '1', 'T-ITL-SIGNAL-60 and then it may open again');

select throws_ok(
  $$ insert into intelligence.signals (subject_person_id, kind, subject_kind, rule_version, evidence)
     select subject_person_id, kind, subject_kind, 1, '{}' from intelligence.signals where closed_at is null limit 1 $$,
  '23505', null, 'T-ITL-SIGNAL-61 the table itself refuses two open ones about the same');
select throws_ok(
  $$ insert into intelligence.signals (subject_person_id, kind, subject_kind, rule_version, evidence)
     values (pg_temp.person(4), 'progress', 'movement', 1, '{}') $$,
  '23514', null, 'T-ITL-SIGNAL-62 and one about a movement that does not say which');

-- ---------------------------------------------------------------------------
-- Who reaches them
-- ---------------------------------------------------------------------------

create function pg_temp.seen(purpose text, n integer) returns integer language plpgsql as $$
declare seen integer;
begin
  perform set_config('role', 'allfit_owner', true);
  perform access_control.close_contract_scope();
  if purpose is not null then perform access_control.open_contract_scope(purpose, pg_temp.person(n)); end if;
  select count(*) into seen from intelligence.signals;
  perform access_control.close_contract_scope();
  perform set_config('role', 'postgres', true);
  return seen;
end
$$;
select is(pg_temp.seen('assistant_signals', 1), 3, 'T-ITL-SIGNAL-63 with her scope open hers are seen');
select is(pg_temp.seen('assistant_signals', 4), 0, 'T-ITL-SIGNAL-64 with another''s, none');
select is(pg_temp.seen(null, 1), 0, 'T-ITL-SIGNAL-65 and with none open, none');
select is(
  (select bool_or(has_any_column_privilege(role, 'intelligence.signals', 'select, insert, update, references'))
   from unnest(array['allfit_api', 'allfit_assistant']) as role), false,
  'T-ITL-SIGNAL-66 the API and the assistant hold nothing over the table');
select is(
  (select bool_or(has_function_privilege('allfit_api', routine, 'execute'))
   from unnest(array['intelligence.evaluate_claim(uuid)', 'intelligence.sweep_next()', 'intelligence.purge()']) as routine), false,
  'T-ITL-SIGNAL-67 nor does the API measure anybody');
select pg_temp.act(1);
select throws_ok($$ select * from intelligence.sweep_next() $$, '42501', 'only the assistant works its inbox',
  'T-ITL-SIGNAL-68 a person does not sweep');
select throws_ok($$ select * from intelligence.evaluate_claim(extensions.uuid_generate_v7()) $$, '42501', 'only the assistant works its inbox',
  'T-ITL-SIGNAL-69 nor measure');
select throws_ok($$ select intelligence.purge() $$, '42501', 'only the assistant works its inbox', 'T-ITL-SIGNAL-70 nor purge');

-- ---------------------------------------------------------------------------
-- What goes away
-- ---------------------------------------------------------------------------

update intelligence.inbox set settled_at = clock_timestamp() - interval '31 days'
where id = (select id from intelligence.inbox where settled_at is not null order by id limit 1);
update intelligence.signals set opened_at = clock_timestamp() - interval '14 months', measured_at = clock_timestamp() - interval '13 months',
  delivered_at = null, closed_at = clock_timestamp() - interval '13 months'
where id = (select id from intelligence.signals where closed_at is not null order by id limit 1);
select count(*) as heard from intelligence.inbox \gset
select pg_temp.assist();
set local role allfit_assistant;
select is(intelligence.purge(), 2, 'T-ITL-SIGNAL-71 an event settled a month ago and a signal closed a year ago go');
select is(intelligence.purge(), 0, 'T-ITL-SIGNAL-72 and nothing else');
set local role postgres;
select is((select count(*) from intelligence.inbox), :heard::bigint - 1, 'T-ITL-SIGNAL-73 the rest of the inbox stays');

select pg_temp.act(1);
select from intelligence.withdraw_consent(pg_temp.person(1), 'f5f00000-0000-4000-8000-000000000001',
  'f5f00000-0000-7000-8000-000000000001', extensions.digest('w1', 'sha256'));
select is(pg_temp.kept(1), '[]'::jsonb, 'T-ITL-SIGNAL-74 withdrawing the consent takes her signals away');
update intelligence.subject_state set swept_on = swept_on - 1;
select pg_temp.sweep(), pg_temp.sweep(), pg_temp.sweep();
select is(pg_temp.kept(1), '[]'::jsonb, 'T-ITL-SIGNAL-75 and none opens after');

-- ---------------------------------------------------------------------------
-- The rules it follows
-- ---------------------------------------------------------------------------

select pg_temp.trained(4, 0);
update execution.executed_sessions set started_at = started_at - interval '10 days', ended_at = ended_at - interval '10 days'
where person_id = pg_temp.person(4);
insert into intelligence.signal_rules (kind, version, parameter, value)
select kind, 2, parameter, case parameter when 'idle_days' then 5 else value end
from intelligence.signal_rules where kind = 'missed-sessions' and version = 1;
update intelligence.subject_state set swept_on = swept_on - 1;
select pg_temp.sweep(), pg_temp.sweep();
select is(pg_temp.kept(4) -> 0 -> 'version', '2'::jsonb, 'T-ITL-SIGNAL-76 it records the version that opened it');
insert into intelligence.exposure (level) values ('off');
update intelligence.subject_state set swept_on = swept_on - 1;
select is(pg_temp.sweep(), null, 'T-ITL-SIGNAL-77 turned off, nobody else is measured');
select is(intelligence.local_day('Mars/Olympus_Mons', '2026-12-23 03:00Z'), '2026-12-23'::date,
  'T-ITL-SIGNAL-78 a zone that does not exist has the day of UTC');
select is(intelligence.local_day('America/Bogota', '2026-12-23 03:00Z'), '2026-12-22'::date,
  'T-ITL-SIGNAL-79 and one that does, its own');

select * from finish();
rollback;
