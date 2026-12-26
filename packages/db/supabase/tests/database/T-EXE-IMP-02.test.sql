-- T-EXE-IMP-02 — what an import leaves behind (ADR-044, OP-EXE-028, OP-EXE-030..032, OP-SYS-012).
--
-- What must hold:
--
-- - a session the database refuses is left out and said, and the rest of its batch enters:
--   one bad session no longer holds a whole history, with undoing as the only way out;
-- - a committed import says its best marks, and the list of imports works out neither
--   those nor a preview it would throw away;
-- - the names that entered without a movement are hers to read, most trained first, and
--   saying which movement one is reaches every session that has it, here and in an
--   import still half way, without revising any of them;
-- - a staging area nobody confirmed in seven days is emptied by the worker, which sees
--   nothing younger and nothing of an import already under way.
--
-- Written before the functions and watched failing; the deny cases depend on the policies.

begin;

select plan(34);

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019efa00-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;

insert into identity.people (id, given_name, family_name)
values (pg_temp.id('001', 1), 'Quien', 'Migra'), (pg_temp.id('001', 2), 'La', 'Vecina'),
       (pg_temp.id('001', 3), 'Mucho', 'Historial');

insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, status)
values (pg_temp.id('00a', 1), 'test_strength', 'Sentadilla que vino', 'sentadilla que vino', 'global', 'published'),
       (pg_temp.id('00a', 2), 'test_strength', 'Press que vino', 'press que vino', 'global', 'published'),
       (pg_temp.id('00a', 3), 'test_strength', 'Dominada que vino', 'dominada que vino', 'global', 'published'),
       (pg_temp.id('00a', 4), 'test_strength', 'Jalón de cara', 'jalon de cara', 'global', 'published'),
       (pg_temp.id('00a', 5), 'test_strength', 'Movimiento en borrador', 'movimiento en borrador', 'global', 'draft');
insert into catalog.external_movement_names (source, external_name, movement_id)
values ('hevy_csv', 'squat (barbell)', pg_temp.id('00a', 1)),
       ('hevy_csv', 'bench press (barbell)', pg_temp.id('00a', 2)),
       ('hevy_csv', 'pull up', pg_temp.id('00a', 3));

-- Three days. The middle one carries a load no set can have, which only the write notices.
create temporary table three_days as select '[
  {"fingerprint":"a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1","title":"Lower","started_local":"2026-02-01T09:00","ended_local":"2026-02-01T10:00","description":null,
   "exercises":[
     {"position":1,"source_name":"Squat (Barbell)","note":null,"superset_group":null,"sets":[
       {"order":1,"kind":"warmup","load_kg":140,"reps":3,"rpe":null},
       {"order":2,"kind":"normal","load_kg":100,"reps":5,"rpe":null}]},
     {"position":2,"source_name":"Bench Press (Barbell)","note":null,"superset_group":null,"sets":[
       {"order":1,"kind":"normal","load_kg":60,"reps":8,"rpe":null}]},
     {"position":3,"source_name":"Face Pull","note":null,"superset_group":null,"sets":[
       {"order":1,"kind":"normal","load_kg":20,"reps":15,"rpe":null},
       {"order":2,"kind":"normal","load_kg":20,"reps":15,"rpe":null}]}]},
  {"fingerprint":"b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2","title":"Broken","started_local":"2026-02-02T09:00","ended_local":"2026-02-02T10:00","description":null,
   "exercises":[
     {"position":1,"source_name":"Squat (Barbell)","note":null,"superset_group":null,"sets":[
       {"order":1,"kind":"normal","load_kg":-5,"reps":5,"rpe":null}]}]},
  {"fingerprint":"c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3","title":"Lower","started_local":"2026-02-03T09:00","ended_local":"2026-02-03T10:00","description":null,
   "exercises":[
     {"position":1,"source_name":"Squat (Barbell)","note":null,"superset_group":null,"sets":[
       {"order":1,"kind":"normal","load_kg":110,"reps":5,"rpe":null},
       {"order":2,"kind":"normal","load_kg":110,"reps":4,"rpe":null}]},
     {"position":2,"source_name":"Bench Press (Barbell)","note":null,"superset_group":null,"sets":[
       {"order":1,"kind":"normal","load_kg":60,"reps":10,"rpe":null}]},
     {"position":3,"source_name":"Pull Up","note":null,"superset_group":null,"sets":[
       {"order":1,"kind":"normal","load_kg":null,"reps":8,"rpe":null},
       {"order":2,"kind":"normal","load_kg":null,"reps":8,"rpe":null},
       {"order":3,"kind":"normal","load_kg":null,"reps":7,"rpe":null},
       {"order":4,"kind":"normal","load_kg":null,"reps":6,"rpe":null},
       {"order":5,"kind":"normal","load_kg":null,"reps":6,"rpe":null}]},
     {"position":4,"source_name":"face  pull","note":null,"superset_group":null,"sets":[
       {"order":1,"kind":"normal","load_kg":25,"reps":12,"rpe":null}]}]}
]'::jsonb as sessions;
grant select on three_days to allfit_owner;

create function pg_temp.stage(p_person integer, p_sessions jsonb, p_tag text)
returns jsonb
language sql
as $fn$
  select execution.stage_history_import(
    pg_temp.id('001', p_person), 'hevy_csv', 1, 'test_strength', 'America/Bogota',
    decode(repeat(p_tag, 32), 'hex'), p_sessions, '[{"row":7,"code":"unsupported_set"}]'::jsonb,
    extensions.uuid_generate_v7(), extensions.uuid_generate_v7(), decode(repeat(p_tag, 32), 'hex'))
$fn$;

create function pg_temp.commit(p_person integer, p_import uuid, p_tag text)
returns jsonb
language sql
as $fn$
  select execution.commit_history_import(
    pg_temp.id('001', p_person), p_import, 'America/Bogota', '[]'::jsonb,
    extensions.uuid_generate_v7(), extensions.uuid_generate_v7(), decode(repeat(p_tag, 32), 'hex'))
$fn$;

-- `p_call` numbers the command: the same number is the same command sent again.
create function pg_temp.assign(p_person integer, p_name text, p_movement uuid, p_call integer)
returns jsonb
language plpgsql
as $fn$
begin
  return execution.assign_imported_movement(
    pg_temp.id('001', p_person), 'hevy_csv', p_name, p_movement,
    pg_temp.id('0f1', p_call), pg_temp.id('0f2', p_call),
    sha256(convert_to(p_name || coalesce(p_movement::text, ''), 'UTF8')));
end
$fn$;

-- The movement every live exercise of hers with that name carries, and its sets with it.
create function pg_temp.carried(p_person integer, p_name text)
returns jsonb
language sql
as $fn$
  select jsonb_build_object(
    'exercises', (select coalesce(jsonb_agg(distinct item.movement_id), '[]'::jsonb)
                  from execution.imported_exercises as origin
                  join execution.session_exercises as item on item.id = origin.session_exercise_id
                  join execution.imported_sessions as imported on imported.executed_session_id = item.executed_session_id
                  where imported.person_id = pg_temp.id('001', p_person)
                    and execution.external_name_key(origin.source_name) = p_name),
    'sets', (select coalesce(jsonb_agg(distinct sets.movement_id), '[]'::jsonb)
             from execution.imported_exercises as origin
             join execution.strength_sets as sets on sets.session_exercise_id = origin.session_exercise_id
             join execution.imported_sessions as imported on imported.executed_session_id = sets.executed_session_id
             where imported.person_id = pg_temp.id('001', p_person)
               and execution.external_name_key(origin.source_name) = p_name))
$fn$;

select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', pg_temp.id('001', 1)::text, true);
select set_config('app.request_id', gen_random_uuid()::text, true);

set local role allfit_owner;

-- ———————————————————————————————————————— a session the database refuses

select pg_temp.stage(1, (select sessions from three_days), 'a1') as staged \gset
select pg_temp.commit(1, (:'staged'::jsonb->>'id')::uuid, 'a2') as committed \gset

select is(
  (select jsonb_build_object('status', :'committed'::jsonb->>'status',
     'imported', (:'committed'::jsonb->>'imported_count')::integer,
     'issues', :'committed'::jsonb->'issues')),
  '{"status":"committed","imported":2,"issues":[{"row":7,"code":"unsupported_set"},{"row":null,"code":"refused_session","started_local":"2026-02-02T09:00"}]}'::jsonb,
  'T-EXE-IMP-41 a session the database refuses is left out and said; the import ends');

select is(
  (select array_agg(imported.source_title order by executed.started_at)
   from execution.executed_sessions as executed
   join execution.imported_sessions as imported on imported.executed_session_id = executed.id
   where executed.person_id = pg_temp.id('001', 1)),
  array['Lower', 'Lower'],
  'T-EXE-IMP-42 the sessions around it entered, and nothing of the refused one stayed');

select is(
  (select count(*)::integer from execution.history_import_sessions),
  0,
  'T-EXE-IMP-43 and the staging area is empty: the refused session does not wait to fail again');

-- ———————————————————————————————————————— what a committed import says

select is(
  :'committed'::jsonb->'highlights',
  jsonb_build_array(
    jsonb_build_object('movement', jsonb_build_object('id', pg_temp.id('00a', 1), 'name', 'Sentadilla que vino'),
                       'load_kg', 110, 'reps', 5, 'performed_on', '2026-02-03'),
    jsonb_build_object('movement', jsonb_build_object('id', pg_temp.id('00a', 2), 'name', 'Press que vino'),
                       'load_kg', 60, 'reps', 10, 'performed_on', '2026-02-03')),
  'T-EXE-IMP-44 its best marks: the most trained movements, each with its heaviest work set');

select is(
  (select execution.read_history_import(pg_temp.id('001', 1), (:'staged'::jsonb->>'id')::uuid)->'highlights'),
  :'committed'::jsonb->'highlights',
  'T-EXE-IMP-45 reading it later says the same');

select is(
  (select jsonb_build_array(:'committed'::jsonb->'first_session_on',
     execution.read_history_import(pg_temp.id('001', 1), (:'staged'::jsonb->>'id')::uuid)->'first_session_on')),
  '["2026-02-01", "2026-02-01"]'::jsonb,
  'T-EXE-IMP-74 and since which day it reaches, counting only what entered');

select is(
  (select jsonb_agg(jsonb_build_array(item->'highlights', item->'preview', item->'first_session_on',
     item->>'status'))
   from jsonb_array_elements(execution.list_history_imports(pg_temp.id('001', 1))) as item),
  '[[[], null, null, "committed"]]'::jsonb,
  'T-EXE-IMP-46 the list of imports says neither its marks, nor a preview, nor its first day');

-- ———————————————————————————————————————— the names that entered as they came

select is(
  execution.list_imported_names(pg_temp.id('001', 1)),
  '[{"source":"hevy_csv","external_name":"face pull","source_name":"Face Pull","session_count":2,"set_count":3}]'::jsonb,
  'T-EXE-IMP-47 the names left without a movement, with how much she trained them');

select set_config('app.actor_person_id', pg_temp.id('001', 2)::text, true);
select is(
  execution.list_imported_names(pg_temp.id('001', 2)),
  '[]'::jsonb,
  'T-EXE-IMP-48 the neighbour has none');
select throws_ok(
  format($$ select execution.list_imported_names(%L) $$, pg_temp.id('001', 1)),
  '42501', null,
  'T-EXE-IMP-49 and nobody reads somebody else''s');
select throws_ok(
  format($$ select pg_temp.assign(1, 'Face Pull', %L, 1) $$, pg_temp.id('00a', 4)),
  '42501', null,
  'T-EXE-IMP-50 nor says which movement somebody else''s name is');
select set_config('app.actor_person_id', pg_temp.id('001', 1)::text, true);

select throws_ok(
  format($$ select pg_temp.assign(1, 'Face Pull', %L, 2) $$, pg_temp.id('00a', 5)),
  '23514', 'a chosen movement is not in the catalogue',
  'T-EXE-IMP-51 a movement that is not published cannot be chosen');

select pg_temp.assign(1, 'Face Pull', pg_temp.id('00a', 4), 3) as assigned \gset

select is(
  :'assigned'::jsonb,
  jsonb_build_object('source', 'hevy_csv', 'external_name', 'face pull',
    'movement', jsonb_build_object('id', pg_temp.id('00a', 4), 'name', 'Jalón de cara'), 'exercise_count', 2),
  'T-EXE-IMP-52 saying which movement a name is answers the name, the movement and how many exercises it reached');

select is(
  pg_temp.carried(1, 'face pull'),
  jsonb_build_object('exercises', jsonb_build_array(pg_temp.id('00a', 4)), 'sets', jsonb_build_array(pg_temp.id('00a', 4))),
  'T-EXE-IMP-53 every session that has that name carries the movement, and so do its sets');

select is(
  (select jsonb_build_array(
     execution.list_imported_names(pg_temp.id('001', 1)),
     (select movement_id from execution.person_movement_choices
      where person_id = pg_temp.id('001', 1) and external_name = 'face pull'))),
  jsonb_build_array('[]'::jsonb, pg_temp.id('00a', 4)),
  'T-EXE-IMP-54 the name is no longer waiting, and her choice is kept for the next import');

select is(
  (select jsonb_build_array(
     (select max(revision_number) from execution.executed_sessions where person_id = pg_temp.id('001', 1)),
     (select count(*) from execution.execution_revisions where person_id = pg_temp.id('001', 1)),
     (select array_agg(origin.source_name order by origin.source_name collate "C")
      from execution.imported_exercises as origin
      where execution.external_name_key(origin.source_name) = 'face pull'))),
  '[0, 0, ["Face Pull", "face  pull"]]'::jsonb,
  'T-EXE-IMP-55 no session was revised: what she lifted is the same, and the name it came with stays');

select is(
  (select execution.read_finished_execution(pg_temp.id('001', 1), imported.executed_session_id,
                                            'America/Bogota')->'exercises'->3->'record'
   from execution.imported_sessions as imported
   join execution.executed_sessions as executed on executed.id = imported.executed_session_id
   where imported.person_id = pg_temp.id('001', 1) and executed.started_at::date = '2026-02-03'),
  'true'::jsonb,
  'T-EXE-IMP-56 and a heavier face pull is a record from then on');

select is(
  pg_temp.assign(1, 'Face Pull', pg_temp.id('00a', 4), 3),
  :'assigned'::jsonb,
  'T-EXE-IMP-57 a retry with the same key answers the same');

select pg_temp.assign(1, 'FACE-PULL', null, 4) as cleared \gset

select is(
  (select jsonb_build_array(
     :'cleared'::jsonb->'movement',
     pg_temp.carried(1, 'face pull'),
     jsonb_array_length(execution.list_imported_names(pg_temp.id('001', 1))))),
  '[null, {"exercises": [null], "sets": [null]}, 1]'::jsonb,
  'T-EXE-IMP-58 saying it is none takes the movement back, and the name waits again');

select throws_ok(
  $$ select pg_temp.assign(1, '  ', null, 5) $$,
  '22023', null,
  'T-EXE-IMP-59 a name with nothing in it is refused');

-- ———————————————————————————————————————— an import half way hears it too

select set_config('app.actor_person_id', pg_temp.id('001', 3)::text, true);

select pg_temp.stage(3, (
  select jsonb_agg(jsonb_build_object(
    'fingerprint', lpad(to_hex(n), 64, 'd'), 'title', 'Day ' || n,
    'started_local', to_char(timestamp '2025-01-01 09:00' + (n || ' days')::interval, 'YYYY-MM-DD"T"HH24:MI'),
    'ended_local', to_char(timestamp '2025-01-01 10:00' + (n || ' days')::interval, 'YYYY-MM-DD"T"HH24:MI'),
    'description', null,
    'exercises', jsonb_build_array(jsonb_build_object(
      'position', 1, 'source_name', 'Face Pull', 'note', null, 'superset_group', null,
      'sets', jsonb_build_array(jsonb_build_object('order', 1, 'kind', 'normal', 'load_kg', 20, 'reps', 12, 'rpe', null)))))
    order by n)
  from generate_series(1, 30) as n), 'b1') as long \gset

select is(
  (select jsonb_build_array(first->>'status', (first->>'imported_count')::integer, (first->>'pending_count')::integer)
   from pg_temp.commit(3, (:'long'::jsonb->>'id')::uuid, 'b2') as first),
  '["committing", 25, 5]'::jsonb,
  'T-EXE-IMP-60 a long history is half way after its first call');

select is(
  (pg_temp.assign(3, 'Face Pull', pg_temp.id('00a', 4), 6)->>'exercise_count')::integer,
  25,
  'T-EXE-IMP-61 saying the movement then reaches what already entered');

select pg_temp.commit(3, (:'long'::jsonb->>'id')::uuid, 'b3') as rest \gset

select is(
  jsonb_build_array(:'rest'::jsonb->>'status', (:'rest'::jsonb->>'imported_count')::integer, pg_temp.carried(3, 'face pull')),
  jsonb_build_array('committed', 30,
    jsonb_build_object('exercises', jsonb_build_array(pg_temp.id('00a', 4)), 'sets', jsonb_build_array(pg_temp.id('00a', 4)))),
  'T-EXE-IMP-62 and what was still to enter arrives with it');

-- ———————————————————————————————————————— a staging area nobody confirmed

select set_config('app.actor_person_id', pg_temp.id('001', 2)::text, true);
select pg_temp.stage(2, (select sessions from three_days), 'c1') as old \gset
select pg_temp.stage(2, (select jsonb_build_array(sessions->0) from three_days), 'c2') as fresh \gset
select set_config('app.actor_person_id', pg_temp.id('001', 3)::text, true);
select pg_temp.stage(3, (
  select jsonb_agg(jsonb_build_object(
    'fingerprint', lpad(to_hex(n), 64, 'e'), 'title', 'Old ' || n,
    'started_local', to_char(timestamp '2024-01-01 09:00' + (n || ' days')::interval, 'YYYY-MM-DD"T"HH24:MI'),
    'ended_local', to_char(timestamp '2024-01-01 10:00' + (n || ' days')::interval, 'YYYY-MM-DD"T"HH24:MI'),
    'description', null,
    'exercises', jsonb_build_array(jsonb_build_object(
      'position', 1, 'source_name', 'Pull Up', 'note', null, 'superset_group', null,
      'sets', jsonb_build_array(jsonb_build_object('order', 1, 'kind', 'normal', 'load_kg', null, 'reps', 8, 'rpe', null)))))
    order by n)
  from generate_series(1, 30) as n), 'c3') as halfway \gset
select pg_temp.commit(3, (:'halfway'::jsonb->>'id')::uuid, 'c4') as begun \gset

-- Eight days go by for the first and for the one half way; the second is from today.
reset role;
set local session_replication_role = replica;
update execution.history_imports set created_at = created_at - interval '8 days'
where id in ((:'old'::jsonb->>'id')::uuid, (:'halfway'::jsonb->>'id')::uuid);
set local session_replication_role = origin;
set local role allfit_owner;

select throws_ok(
  $$ select execution.expire_history_imports(100) $$,
  '42501', 'worker actor required',
  'T-EXE-IMP-63 a person does not run the sweep');

select set_config('app.actor_kind', 'worker', true);
select set_config('app.actor_person_id', '', true);

select is(
  (select jsonb_build_array(
     (select count(*) from execution.history_imports),
     (select count(*) from execution.history_import_sessions),
     (select count(*) from execution.imported_sessions),
     (select count(*) from execution.person_movement_choices))),
  '[1, 3, 0, 0]'::jsonb,
  'T-EXE-IMP-64 RLS: the worker sees the staging area past its seven days and nothing else of anybody');

with gone as (
  delete from execution.history_import_sessions where import_id = (:'fresh'::jsonb->>'id')::uuid returning 1
)
select is((select count(*)::integer from gone), 0,
  'T-EXE-IMP-65 RLS: the worker cannot empty a staging area still within its seven days');
with changed as (
  update execution.history_imports set status = 'expired' where id = (:'fresh'::jsonb->>'id')::uuid returning 1
)
select is((select count(*)::integer from changed), 0,
  'T-EXE-IMP-66 RLS: nor expire it');
select throws_ok(
  format($$ update execution.history_imports set session_count = 0 where id = %L $$, :'old'::jsonb->>'id'),
  '42501', null,
  'T-EXE-IMP-67 RLS: and the one it may touch it can only expire');

select is(execution.expire_history_imports(100), 1, 'T-EXE-IMP-68 the sweep expires the one import past its seven days');
select is(execution.expire_history_imports(100), 0, 'T-EXE-IMP-69 and finds nothing the second time');

select throws_ok(
  $$ select execution.expire_history_imports(0) $$,
  '22023', null,
  'T-EXE-IMP-70 a batch of nothing is refused');

select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', pg_temp.id('001', 2)::text, true);

select is(
  (select jsonb_agg(jsonb_build_array(import.status,
            (select count(*) from execution.history_import_sessions as session where session.import_id = import.id))
          order by import.created_at)
   from execution.history_imports as import),
  '[["expired", 0], ["staged", 1]]'::jsonb,
  'T-EXE-IMP-71 her old staging area is gone and the one from today waits untouched');

select set_config('app.actor_person_id', pg_temp.id('001', 3)::text, true);
select is(
  (select jsonb_build_array(import.status,
            (select count(*) from execution.history_import_sessions as session where session.import_id = import.id))
   from execution.history_imports as import where import.id = (:'halfway'::jsonb->>'id')::uuid),
  '["committing", 5]'::jsonb,
  'T-EXE-IMP-72 an import half way is hers to continue or undo, however old');

select is(
  has_function_privilege('allfit_api', 'execution.expire_history_imports(integer)', 'execute')
  and has_function_privilege('allfit_api', 'execution.list_imported_names(uuid)', 'execute')
  and has_function_privilege('allfit_api', 'execution.assign_imported_movement(uuid, text, text, uuid, uuid, uuid, bytea)', 'execute')
  and not has_table_privilege('allfit_api', 'execution.history_imports', 'select')
  and not has_function_privilege('allfit_api', 'execution.history_import_document(uuid, uuid, boolean)', 'execute'),
  true,
  'T-EXE-IMP-73 the API reaches the three functions and no table');

select * from finish();
rollback;
