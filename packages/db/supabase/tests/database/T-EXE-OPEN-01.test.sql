-- Every session a person left open can be found again (TECH-421, HU-SP-053, HU-SP-090).
--
-- The week plan only knows the sessions of this week and of the current program. A session
-- left open anywhere else was on no screen, and still kept «Repetir este entreno» shut.
-- The three ways of getting there: repeating a workout of another week, the week turning
-- while a session is open, and changing program with one open.
--
-- Written before the function and watched failing: it does not exist.
begin;

select plan(11);

insert into identity.people (id, given_name, family_name, username)
values ('019ef900-0000-7000-8000-000000000001', 'Quien', 'Entrena', 'deja_abierto'),
       ('019ef900-0000-7000-8000-000000000002', 'La', 'Vecina', null);

insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, status)
values ('019ef900-0000-7000-8000-0000000000a1', 'test_strength', 'Press', 'press', 'global', 'published');

select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', '019ef900-0000-7000-8000-000000000001', true);

set local role allfit_owner;

-- One routine, in two programs of her own.
select (planning.create_my_session_template(
  '019ef900-0000-7000-8000-000000000001', 'test_strength', 'Tirón',
  'f9111111-1111-4111-8111-111111111101', extensions.uuid_generate_v7(),
  decode(repeat('01', 32), 'hex'))).template as tpl \gset
select (:'tpl'::jsonb->>'id') as tpl_id, (:'tpl'::jsonb->'draft'->>'etag') as etag0 \gset

select (planning.replace_my_session_template_draft(
  '019ef900-0000-7000-8000-000000000001', :'tpl_id'::uuid, :'etag0',
  '{"title":"Tirón","activity_type_id":"019c0000-0000-7000-8000-000000000011","steps":[
     {"position":1,"movement_id":"019ef900-0000-7000-8000-0000000000a1","target":{"family":"strength","target_rest_seconds":60,"sets":[{"set_order":1,"kind":"normal","target_reps":8}]}}]}'::jsonb,
  'f9111111-1111-4111-8111-111111111102', extensions.uuid_generate_v7(),
  decode(repeat('02', 32), 'hex'))).draft as draft \gset
select (:'draft'::jsonb->>'etag') as etag1 \gset

select (planning.publish_my_session_template(
  '019ef900-0000-7000-8000-000000000001', :'tpl_id'::uuid, :'etag1',
  'f9111111-1111-4111-8111-111111111103', extensions.uuid_generate_v7(),
  decode(repeat('03', 32), 'hex'))).version->>'id' as version_id \gset

create function pg_temp.program(p_title text, p_seed integer, p_version uuid) returns uuid
language plpgsql as $$
declare
  made jsonb;
  draft jsonb;
  person constant uuid := '019ef900-0000-7000-8000-000000000001';
  hash constant bytea := decode(repeat(lpad(p_seed::text, 2, '0'), 32), 'hex');
begin
  made := (planning.create_my_program(person, p_title, gen_random_uuid(),
    extensions.uuid_generate_v7(), hash)).program;
  draft := (planning.replace_my_program_draft(person, (made->>'id')::uuid, made->'draft'->>'etag',
    jsonb_build_object('title', p_title, 'notes', null, 'repeats_forever', false, 'sessions',
      jsonb_build_array(jsonb_build_object(
        'position', 1, 'week', 1, 'day', 1, 'template_version_id', p_version))),
    gen_random_uuid(), extensions.uuid_generate_v7(), hash)).draft;
  return ((planning.publish_my_program(person, (made->>'id')::uuid, draft->>'etag',
    gen_random_uuid(), extensions.uuid_generate_v7(), hash)).version->>'id')::uuid;
end
$$;

select pg_temp.program('Primero', 11, :'version_id'::uuid) as first_program \gset
select pg_temp.program('Segundo', 12, :'version_id'::uuid) as second_program \gset

select planning.self_assign_program(
  '019ef900-0000-7000-8000-000000000001', :'first_program'::uuid, 'America/Bogota',
  'f9111111-1111-4111-8111-111111111107', extensions.uuid_generate_v7(),
  decode(repeat('07', 32), 'hex')) as assignment \gset
select id as planned_id from planning.planned_sessions
where assignment_id = :'assignment'::uuid limit 1 \gset

-- What the screens read, as they read it.
create function pg_temp.open_ids() returns uuid[] language sql as $$
  select coalesce(array_agg(open.id), '{}')
  from execution.read_open_sessions('019ef900-0000-7000-8000-000000000001') as open
$$;
create function pg_temp.in_week_plan() returns bigint language sql as $$
  select count(*)
  from planning.read_week_plan('019ef900-0000-7000-8000-000000000001', 'America/Bogota') as week,
       jsonb_array_elements(week.sessions) as session
  where session->>'open_execution_id' is not null
$$;

-- Records one set, because an empty session cannot be finished, and finishes it.
create function pg_temp.finish_session(p_id uuid, p_ended_at timestamptz) returns void
language plpgsql as $$
declare
  person constant uuid := '019ef900-0000-7000-8000-000000000001';
  hash constant bytea := decode(repeat('0f', 32), 'hex');
begin
  perform execution.replace_execution_results(person, p_id, 0,
    '[{"family":"strength","set_order":1,"movement_id":"019ef900-0000-7000-8000-0000000000a1","achieved_reps":8,"load_value":60,"load_unit_code":"kg","kind":"normal"}]'::jsonb,
    gen_random_uuid(), extensions.uuid_generate_v7(), hash);
  perform execution.finalize_execution(person, p_id, p_ended_at,
    gen_random_uuid(), extensions.uuid_generate_v7(), hash);
end
$$;

select is(pg_temp.open_ids(), '{}'::uuid[], 'T-EXE-OPEN-01 with nothing open there is nothing to answer');

-- A workout finished last week.
select execution.start_planned_session_attempt(
  '019ef900-0000-7000-8000-000000000001', :'planned_id'::uuid, clock_timestamp() - interval '7 days',
  'America/Bogota', 'detailed', 'manual', 'f9111111-1111-4111-8111-111111111201',
  '019ef900-0000-7000-8000-000000000801', decode(repeat('21', 32), 'hex'));
select pg_temp.finish_session(
  '019ef900-0000-7000-8000-000000000801', clock_timestamp() - interval '7 days' + interval '1 hour');

-- The week turns: what was planned for this one is now last week's.
create function pg_temp.a_week_passes() returns void language sql as $$
  update planning.planned_sessions
  set week_starts_on = week_starts_on - 7, scheduled_at = scheduled_at - interval '7 days'
  where person_id = '019ef900-0000-7000-8000-000000000001'
$$;
set local role postgres;
select pg_temp.a_week_passes();
set local role allfit_owner;

-- ———————————————————————————————— repeating a workout of another week

select execution.repeat_execution(
  '019ef900-0000-7000-8000-000000000001', '019ef900-0000-7000-8000-000000000801',
  clock_timestamp() - interval '40 minutes', 'America/Bogota', 'f9111111-1111-4111-8111-111111111203',
  '019ef900-0000-7000-8000-000000000802', decode(repeat('23', 32), 'hex'));

select is(pg_temp.in_week_plan(), 0::bigint,
  'T-EXE-OPEN-02 the week plan does not hold a repeat of another week');
select results_eq(
  $$ select id, title from execution.read_open_sessions('019ef900-0000-7000-8000-000000000001') $$,
  $$ values ('019ef900-0000-7000-8000-000000000802'::uuid, 'Tirón'::text) $$,
  'T-EXE-OPEN-03 and it is found, with the name of its routine');
select is(
  (select open.started_at from execution.read_open_sessions('019ef900-0000-7000-8000-000000000001') as open),
  (select started_at from execution.executed_sessions where id = '019ef900-0000-7000-8000-000000000802'),
  'T-EXE-OPEN-04 and since when it has been open');

select pg_temp.finish_session('019ef900-0000-7000-8000-000000000802', clock_timestamp());
select is(pg_temp.open_ids(), '{}'::uuid[], 'T-EXE-OPEN-05 once finished it is not open');

-- ———————————————————————————————— the week turns, and the program changes

select execution.start_planned_session_attempt(
  '019ef900-0000-7000-8000-000000000001', session.id, clock_timestamp() - interval '30 minutes',
  'America/Bogota', 'detailed', 'manual', 'f9111111-1111-4111-8111-111111111205',
  '019ef900-0000-7000-8000-000000000803', decode(repeat('25', 32), 'hex'))
from planning.planned_sessions as session where session.id = :'planned_id'::uuid;
set local role postgres;
select pg_temp.a_week_passes();
set local role allfit_owner;
select is(pg_temp.open_ids(), array['019ef900-0000-7000-8000-000000000803']::uuid[],
  'T-EXE-OPEN-06 a session left open is found after the week turns');

select planning.self_assign_program(
  '019ef900-0000-7000-8000-000000000001', :'second_program'::uuid, 'America/Bogota',
  'f9111111-1111-4111-8111-111111111206', extensions.uuid_generate_v7(),
  decode(repeat('26', 32), 'hex'));
select is(
  array[(select program_title
         from planning.read_week_plan('019ef900-0000-7000-8000-000000000001', 'America/Bogota')),
        pg_temp.open_ids()::text],
  array['Segundo', '{019ef900-0000-7000-8000-000000000803}'],
  'T-EXE-OPEN-07 and after its program is changed for another');

-- ———————————————————————————————— a free session, and more than one

select execution.start_free_session(
  '019ef900-0000-7000-8000-000000000001', 'test_strength', clock_timestamp() - interval '5 minutes',
  'America/Bogota', 'detailed', 'manual', 'f9111111-1111-4111-8111-111111111207',
  '019ef900-0000-7000-8000-000000000804', decode(repeat('27', 32), 'hex'));
select results_eq(
  $$ select id, title from execution.read_open_sessions('019ef900-0000-7000-8000-000000000001') $$,
  $$ values ('019ef900-0000-7000-8000-000000000804'::uuid, null::text),
            ('019ef900-0000-7000-8000-000000000803'::uuid, 'Tirón'::text) $$,
  'T-EXE-OPEN-08 the last one started comes first, and a free session has no name');

select execution.abandon_execution(
  '019ef900-0000-7000-8000-000000000001', '019ef900-0000-7000-8000-000000000804', clock_timestamp(),
  'f9111111-1111-4111-8111-111111111208', extensions.uuid_generate_v7(), decode(repeat('28', 32), 'hex'));
select is(pg_temp.open_ids(), array['019ef900-0000-7000-8000-000000000803']::uuid[],
  'T-EXE-OPEN-09 leaving one brings back the one behind it');

-- ———————————————————————————————— only hers

select throws_ok(
  $$ select * from execution.read_open_sessions('019ef900-0000-7000-8000-000000000002') $$,
  '42501', null, 'T-EXE-OPEN-10 nobody asks for somebody else''s');
select set_config('app.actor_person_id', '019ef900-0000-7000-8000-000000000002', true);
select is_empty(
  $$ select * from execution.read_open_sessions('019ef900-0000-7000-8000-000000000002') $$,
  'T-EXE-OPEN-11 and the neighbour, who has none open, sees none');

select * from finish();
rollback;
