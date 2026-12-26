-- T-EXE-PHY-02 — listing her imports does not work out a preview it would throw away.
--
-- A staged import's preview takes its whole staging area apart and asks the catalogue for
-- a suggestion per name it does not know. One import is read with it; the list of imports
-- answered the same work for every staged one and then dropped the result. Counted here
-- by the suggestion it must not ask for: the list asks for none, reading the import does.
--
-- Watched failing with the list reading each import in full (two suggestions asked).

begin;

select plan(3);

set local track_functions = 'all';

insert into identity.people (id, given_name, family_name)
values ('019efb00-0000-7000-8000-000000000001', 'Quien', 'Lista');

select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', '019efb00-0000-7000-8000-000000000001', true);

-- How often this transaction has asked the catalogue for a suggestion so far.
create function pg_temp.suggested()
returns bigint
language sql
as $fn$
  select coalesce(sum(calls), 0)::bigint from pg_catalog.pg_stat_xact_user_functions
  where schemaname = 'catalog' and funcname = 'suggest_movement'
$fn$;

select execution.stage_history_import(
  '019efb00-0000-7000-8000-000000000001', 'hevy_csv', 1, 'test_strength', 'America/Bogota',
  decode(repeat('f1', 32), 'hex'),
  '[{"fingerprint":"f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1","title":"Day","started_local":"2026-03-01T09:00","ended_local":"2026-03-01T10:00","description":null,
     "exercises":[
       {"position":1,"source_name":"Mystery Move","note":null,"superset_group":null,"sets":[
         {"order":1,"kind":"normal","load_kg":50,"reps":5,"rpe":null}]},
       {"position":2,"source_name":"Another Mystery","note":null,"superset_group":null,"sets":[
         {"order":1,"kind":"normal","load_kg":50,"reps":5,"rpe":null}]}]}]'::jsonb,
  '[]'::jsonb, extensions.uuid_generate_v7(), '019efb00-0000-7000-8000-000000000101',
  decode(repeat('f1', 32), 'hex')) as staged \gset

create temporary table asked (step text primary key, calls bigint);

do $$
declare
  before bigint;
  listed jsonb;
begin
  before := pg_temp.suggested();
  listed := execution.list_history_imports('019efb00-0000-7000-8000-000000000001');
  insert into asked values ('list', pg_temp.suggested() - before);
  insert into asked values ('listed', jsonb_array_length(listed));
  before := pg_temp.suggested();
  perform execution.read_history_import(
    '019efb00-0000-7000-8000-000000000001', '019efb00-0000-7000-8000-000000000101');
  insert into asked values ('read', pg_temp.suggested() - before);
end
$$;

select is((select calls from asked where step = 'listed'), 1::bigint, 'the list has her staged import');
select is((select calls from asked where step = 'list'), 0::bigint,
  'T-EXE-PHY-02 listing imports asks the catalogue for no suggestion');
select is((select calls from asked where step = 'read'), 2::bigint,
  'reading the import asks for one per name it does not know');

select * from finish();
rollback;
