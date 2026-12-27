-- T-EXE-PHY-03 — the month and the list count the records in one pass over the history.
--
-- Both asked `execution.session_records` once per session, the month twice, and each call
-- reads every set the person ever did: with an imported history, a month took ten seconds.
-- `execution.record_counts` counts them all at once. It says the same rule a second time,
-- so the two are compared here session by session, over the cases where they could differ.
--
-- Watched failing before the migration, with the month asking twice per session.

begin;

select plan(9);

set local track_functions = 'all';

insert into identity.people (id, given_name, family_name)
values ('019efc00-0000-7000-8000-000000000001', 'Quien', 'Entrena'),
       ('019efc00-0000-7000-8000-000000000002', 'La', 'Vecina');

insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, status)
values ('019efc00-0000-7000-8000-0000000000a1', 'test_strength', 'Press', 'press', 'global', 'published'),
       ('019efc00-0000-7000-8000-0000000000b1', 'test_strength', 'Remo', 'remo', 'global', 'published');

-- 01–05 train in turn; 06 starts at the same instant as 05; 07 is annulled; 08 is left
-- open; 09 follows them; 0a is the neighbour's, heavier than everything.
insert into execution.executed_sessions (
  id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous,
  started_at, ended_at, timezone, execution_status, requested_level, capture_source,
  annulled_at, annulment_reason)
select ('019efc00-0000-7000-8000-0000000007' || given.suffix)::uuid,
       ('019efc00-0000-7000-8000-00000000000' || given.person)::uuid,
       allowed.activity_type_id, contract.id, contract.version_number, true, given.started_at,
       case when given.status = 'completed' then given.started_at + interval '45 minutes' end,
       'America/Bogota', given.status::execution.execution_status, 'detailed', 'manual',
       case when given.annulled then given.started_at + interval '1 hour' end,
       case when given.annulled then 'duplicada' end
from (values
  ('01', 1, '2026-08-03 18:00-05'::timestamptz, 'completed', false),
  ('02', 1, '2026-08-05 18:00-05', 'completed', false),
  ('03', 1, '2026-08-07 18:00-05', 'completed', false),
  ('04', 1, '2026-08-10 18:00-05', 'completed', false),
  ('05', 1, '2026-08-12 18:00-05', 'completed', false),
  ('06', 1, '2026-08-12 18:00-05', 'completed', false),
  ('07', 1, '2026-08-14 18:00-05', 'completed', true),
  ('08', 1, '2026-08-15 18:00-05', 'in_progress', false),
  ('09', 1, '2026-08-17 18:00-05', 'completed', false),
  ('0a', 2, '2026-08-01 18:00-05', 'completed', false)
) as given(suffix, person, started_at, status, annulled)
join catalog.activity_type_result_contracts as allowed
  on allowed.activity_type_id = '019c0000-0000-7000-8000-000000000011' and allowed.is_default
join catalog.result_contracts as contract on contract.id = allowed.result_contract_id;

insert into execution.strength_sets (
  executed_session_id, set_order, movement_id, achieved_reps, load_value, load_unit_code, kind)
select ('019efc00-0000-7000-8000-0000000007' || given.suffix)::uuid, given.set_order,
       ('019efc00-0000-7000-8000-0000000000' || given.movement)::uuid,
       given.reps, given.load_value, given.unit, given.kind::planning.set_kind
from (values
  ('01', 1, 'a1', 8, 60, 'kg', 'normal'),
  -- A heavy warm-up that must not count, and a set with no repetitions written down.
  ('02', 1, 'a1', 3, 150, 'kg', 'warmup'),
  ('02', 2, 'a1', 8, 70, 'kg', 'normal'),
  ('02', 3, 'a1', null, 75, 'kg', 'normal'),
  -- Lighter, with more volume: one kind of record and not the others.
  ('03', 1, 'a1', 12, 50, 'kg', 'normal'),
  ('03', 2, 'a1', 12, 50, 'kg', 'normal'),
  ('03', 3, 'b1', 10, 30, 'kg', 'normal'),
  -- Equal to the best is not a record, and a set without a load says nothing.
  ('04', 1, 'a1', 8, 70, 'kg', 'normal'),
  ('04', 2, 'b1', 15, null, null, 'normal'),
  ('05', 1, 'a1', 8, 80, 'kg', 'normal'),
  ('06', 1, 'a1', 8, 90, 'kg', 'normal'),
  ('07', 1, 'a1', 8, 200, 'kg', 'normal'),
  ('08', 1, 'a1', 8, 210, 'kg', 'normal'),
  ('09', 1, 'a1', 8, 95, 'kg', 'normal'),
  ('09', 2, 'b1', 10, 35, 'kg', 'normal'),
  ('0a', 1, 'a1', 8, 300, 'kg', 'normal')
) as given(suffix, set_order, movement, reps, load_value, unit, kind);

select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', '019efc00-0000-7000-8000-000000000001', true);

set local role allfit_owner;

create temporary table counted on commit drop as
select session.id,
       (select count(*)::integer from execution.session_records(session.person_id, session.id)) as one_by_one,
       coalesce(at_once.record_count, 0) as at_once
from execution.executed_sessions as session
left join execution.record_counts('019efc00-0000-7000-8000-000000000001') as at_once
  on at_once.executed_session_id = session.id
where session.person_id = '019efc00-0000-7000-8000-000000000001';

select is((select count(*)::integer from counted), 9, 'T-EXE-PHY-03 the nine sessions are compared');

select is(
  (select array_agg(right(id::text, 2) || ': ' || at_once order by id) from counted),
  (select array_agg(right(id::text, 2) || ': ' || one_by_one order by id) from counted),
  'T-EXE-PHY-03 at once counts the same records as one by one');

select is(
  (select array_agg(at_once order by id) from counted),
  array[0, 4, 2, 0, 3, 3, 0, 0, 7],
  'T-EXE-PHY-03 and they are the records there were, a shared instant beating neither');

-- What each read has asked session by session so far.
create function pg_temp.asked_one_by_one()
returns bigint
language sql
as $fn$
  select coalesce(sum(calls), 0)::bigint from pg_catalog.pg_stat_xact_user_functions
  where schemaname = 'execution' and funcname = 'session_records'
$fn$;

create temporary table asked (step text primary key, calls bigint, answer jsonb) on commit drop;

do $$
declare
  before bigint := pg_temp.asked_one_by_one();
  answer jsonb;
begin
  answer := execution.read_history_month(
    '019efc00-0000-7000-8000-000000000001', 'America/Bogota', '2026-08-01');
  insert into asked values ('month', pg_temp.asked_one_by_one() - before, answer);
  before := pg_temp.asked_one_by_one();
  answer := execution.list_my_executions(
    '019efc00-0000-7000-8000-000000000001', 'America/Bogota', null, null, null, null, null, null, 20);
  insert into asked values ('list', pg_temp.asked_one_by_one() - before, answer);
end
$$;

select is((select calls from asked where step = 'month'), 0::bigint,
  'T-EXE-PHY-03 the month asks for no session on its own');
select is((select calls from asked where step = 'list'), 0::bigint,
  'T-EXE-PHY-03 and neither does the list');
select is((select (answer->>'records')::integer from asked where step = 'month'), 19,
  'T-EXE-PHY-03 the month still adds up every record');
select is(
  (select array_agg((row_value->>'record_count')::integer order by row_value->>'executed_session_id')
   from asked, jsonb_array_elements(answer->'data') as row_value where step = 'list'),
  array[0, 4, 2, 0, 3, 3, 7],
  'T-EXE-PHY-03 and each row still says its own');

-- Only the functions that check who asks may use it, and it sees no more than they do.
select ok(not has_function_privilege('allfit_api', 'execution.record_counts(uuid)', 'execute'),
  'T-EXE-PHY-03 the API cannot call it directly');

select set_config('app.actor_person_id', '019efc00-0000-7000-8000-000000000002', true);
select is(
  (select count(*)::integer from execution.record_counts('019efc00-0000-7000-8000-000000000001')), 0,
  'T-EXE-PHY-03 the neighbour counts nothing of hers');

select * from finish();
rollback;
