-- T-EXE-PHY-04 — comparing twelve periods reads the tables as often as comparing two.
--
-- The comparison read her sessions and her agenda once more for every period and every
-- programme, with the policies of each table every time: over three seconds in production
-- for six weeks. What it reads must not grow with how many periods are asked.
--
-- Watched failing before the migration.

begin;

select plan(3);

insert into identity.people (id, given_name, family_name)
values ('019efd00-0000-7000-8000-000000000001', 'Quien', 'Compara');

insert into execution.executed_sessions (
  id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous,
  started_at, ended_at, timezone, execution_status, requested_level, capture_source)
select extensions.uuid_generate_v7(), '019efd00-0000-7000-8000-000000000001',
       allowed.activity_type_id, contract.id, contract.version_number, true,
       clock_timestamp() - weeks * interval '7 days' - interval '1 hour',
       clock_timestamp() - weeks * interval '7 days', 'America/Bogota', 'completed', 'detailed', 'manual'
from generate_series(0, 11) as weeks
join catalog.activity_type_result_contracts as allowed
  on allowed.activity_type_id = '019c0000-0000-7000-8000-000000000011' and allowed.is_default
join catalog.result_contracts as contract on contract.id = allowed.result_contract_id;

-- The plan is not what this looks at: with no plan published every function is open.
select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', '019efd00-0000-7000-8000-000000000001', true);

set local role allfit_owner;

create function pg_temp.reads()
returns bigint
language sql
as $fn$
  select sum(coalesce(seq_scan, 0) + coalesce(idx_scan, 0))::bigint
  from pg_catalog.pg_stat_xact_user_tables
  where (schemaname, relname) in (('execution', 'executed_sessions'), ('planning', 'planned_sessions'))
$fn$;

create temporary table compared (periods integer primary key, reads bigint, answer jsonb) on commit drop;

do $$
declare
  asked integer;
  before bigint;
  answer jsonb;
begin
  foreach asked in array array[2, 12] loop
    before := pg_temp.reads();
    answer := execution.compare_my_periods(
      '019efd00-0000-7000-8000-000000000001', 'America/Bogota', 'week', asked);
    insert into compared values (asked, pg_temp.reads() - before, answer);
  end loop;
end
$$;

select is((select jsonb_array_length(answer->'periods') from compared where periods = 12), 12,
  'T-EXE-PHY-04 the twelve weeks are answered');
select is(
  (select sum((week->>'sessions')::integer)::integer
   from compared, jsonb_array_elements(answer->'periods') as week where periods = 12), 12,
  'T-EXE-PHY-04 with the session of each');
select is(
  (select reads from compared where periods = 12), (select reads from compared where periods = 2),
  'T-EXE-PHY-04 and the tables are read no more than for two');

select * from finish();
rollback;
