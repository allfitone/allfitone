-- The programmes of hers that she does not follow (TECH-429, HU-SP-040).
--
-- A programme was only ever listed by its assignment, so one she wrote and left, or that
-- the plan refused to start once it was published, existed and nobody could open it. What
-- has to hold: everything of hers without an assignment in force is here, once, and what
-- she follows, what she removed and what is somebody else's are not.
--
-- Written before the read existed and seen failing.
begin;

select plan(14);

insert into identity.people (id, given_name, family_name)
values ('019edc00-0000-7000-8000-000000000001', 'Quien', 'Guarda'),
       ('019edc00-0000-7000-8000-000000000002', 'Vecina', 'Ajena');

select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', '019edc00-0000-7000-8000-000000000001', true);

set local role allfit_owner;

create function pg_temp.hash() returns bytea language sql as $fn$ select decode(repeat('a7', 32), 'hex') $fn$;

-- A routine of whoever asks, published, for her programmes to be made of.
create function pg_temp.routine() returns uuid language plpgsql as $fn$
declare
  person constant uuid := access_control.person();
  template uuid;
  saved jsonb;
begin
  template := ((planning.create_my_session_template(person, 'test_strength', 'Pierna',
    gen_random_uuid(), extensions.uuid_generate_v7(), pg_temp.hash())).template->>'id')::uuid;
  saved := (planning.replace_my_session_template_draft(person, template,
    planning.read_my_session_template_draft(person, template)->>'etag',
    jsonb_build_object('title', 'Pierna', 'activity_type_id', '019c0000-0000-7000-8000-000000000011',
      'steps', '[{"position":1,"movement_id":"019edc00-0000-7000-8000-0000000000a1","target":{"family":"strength","sets":[{"set_order":1,"kind":"normal","target_reps":8}]}}]'::jsonb),
    gen_random_uuid(), extensions.uuid_generate_v7(), pg_temp.hash())).draft;
  return ((planning.publish_my_session_template(person, template, saved->>'etag',
    gen_random_uuid(), extensions.uuid_generate_v7(), pg_temp.hash())).version->>'id')::uuid;
end
$fn$;

-- Saves a draft of two days a week; null weeks is a programme without an end.
create function pg_temp.write_program(p_title text, p_weeks integer, p_routine uuid, p_program uuid default null)
returns uuid language plpgsql as $fn$
declare
  person constant uuid := access_control.person();
  program uuid := p_program;
begin
  if program is null then
    program := ((planning.create_my_program(person, p_title,
      gen_random_uuid(), extensions.uuid_generate_v7(), pg_temp.hash())).program->>'id')::uuid;
  end if;
  perform planning.replace_my_program_draft(person, program,
    planning.read_my_program_draft(person, program)->>'etag',
    jsonb_build_object('title', p_title, 'notes', null, 'repeats_forever', p_weeks is null,
      'sessions', (select jsonb_agg(jsonb_build_object('position', (week - 1) * 2 + place, 'week', week,
                                      'day', place * 2, 'template_version_id', p_routine)
                                    order by week, place)
                   from generate_series(1, coalesce(p_weeks, 1)) as week, generate_series(1, 2) as place)),
    gen_random_uuid(), extensions.uuid_generate_v7(), pg_temp.hash());
  return program;
end
$fn$;

create function pg_temp.publish(p_program uuid) returns uuid language sql as $fn$
  select ((planning.publish_my_program(access_control.person(), p_program,
    planning.read_my_program_draft(access_control.person(), p_program)->>'etag',
    gen_random_uuid(), extensions.uuid_generate_v7(), pg_temp.hash())).version->>'id')::uuid
$fn$;

create function pg_temp.follow(p_version uuid, p_leaving uuid default null) returns uuid language sql as $fn$
  select planning.self_assign_program(access_control.person(), p_version, 'America/Bogota',
    gen_random_uuid(), extensions.uuid_generate_v7(), pg_temp.hash(), false, p_leaving)
$fn$;

create function pg_temp.saved() returns text[] language sql as $fn$
  select coalesce(array_agg(title), '{}') from planning.read_my_saved_programs(access_control.person())
$fn$;

reset role;
insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, status)
values ('019edc00-0000-7000-8000-0000000000a1', 'test_strength', 'Sentadilla', 'sentadilla', 'global', 'published');
set local role allfit_owner;

select is(pg_temp.saved(), '{}', 'T-PLN-SAVED-01 somebody with nothing of hers has nothing saved');

select pg_temp.routine() as routine \gset
select pg_temp.write_program('Mi fuerza', 8, :'routine'::uuid) as strength \gset

-- ---------------------------------------------------------------------------
-- Never published
-- ---------------------------------------------------------------------------

select is(
  (select array[title, weeks::text, days_per_week::text, editable::text, coalesce(program_version_id::text, 'borrador')]
   from planning.read_my_saved_programs(access_control.person())),
  array['Mi fuerza', '8', '2', 'true', 'borrador'],
  'T-PLN-SAVED-02 a draft is here with what it has, and no version to take');

-- ---------------------------------------------------------------------------
-- Published, and not followed
-- ---------------------------------------------------------------------------

select pg_temp.publish(:'strength'::uuid) as strength_version \gset
select is(
  (select program_version_id from planning.read_my_saved_programs(access_control.person())),
  :'strength_version'::uuid,
  'T-PLN-SAVED-03 one published and never started is here with the version to take');

select pg_temp.follow(:'strength_version'::uuid) as strength_run \gset
select is(pg_temp.saved(), '{}', 'T-PLN-SAVED-04 followed, it is not');

select pg_temp.write_program('Mi descarga', null, :'routine'::uuid) as rest \gset
select pg_temp.publish(:'rest'::uuid) as rest_version \gset
select pg_temp.follow(:'rest_version'::uuid, :'strength_run'::uuid) as rest_run \gset
select is(pg_temp.saved(), array['Mi fuerza'],
  'T-PLN-SAVED-05 the one a change left behind is here, and the one that entered is not');

select pg_temp.write_program('Mi fuerza, otra vez', 4, :'routine'::uuid, :'strength'::uuid) is not null as edited \gset
select is(pg_temp.saved(), array['Mi fuerza'],
  'T-PLN-SAVED-06 an edit not published yet does not change what it says');
select pg_temp.publish(:'strength'::uuid) as strength_second \gset
select is(
  (select array[title, weeks::text, program_version_id::text] from planning.read_my_saved_programs(access_control.person())),
  array['Mi fuerza, otra vez', '4', :'strength_second'],
  'T-PLN-SAVED-07 and published, it is the last version that is offered');

select pg_temp.follow(:'strength_second'::uuid, :'rest_run'::uuid) as strength_again \gset
select is(
  (select array[title, coalesce(weeks::text, 'sin fin'), days_per_week::text]
   from planning.read_my_saved_programs(access_control.person())),
  array['Mi descarga', 'sin fin', '2'],
  'T-PLN-SAVED-08 taken again it leaves, and the other one, without an end, comes back');

-- Over and still hers to repeat: Entrenamiento shows it finished, so it is not here too.
update planning.planned_sessions set status = 'completed' where assignment_id = :'strength_again'::uuid;
select is(pg_temp.saved(), array['Mi descarga'], 'T-PLN-SAVED-09 one that is over is still followed');

select is(
  (select count(*)::integer from planning.remove_my_program(access_control.person(), :'rest'::uuid, false,
     gen_random_uuid(), extensions.uuid_generate_v7(), pg_temp.hash())),
  1, 'T-PLN-SAVED-10 one she does not follow can be removed');
select is(pg_temp.saved(), '{}', 'T-PLN-SAVED-11 and removed it is gone');

-- ---------------------------------------------------------------------------
-- The most recent first
-- ---------------------------------------------------------------------------

select pg_temp.write_program('Vieja', 2, :'routine'::uuid) as older \gset
select pg_temp.write_program('Nueva', 2, :'routine'::uuid) as newer \gset
update planning.programs set updated_at = clock_timestamp() - interval '9 days' where owner_person_id = access_control.person();
update planning.program_drafts set updated_at = clock_timestamp() - interval '2 days' where program_id = :'older'::uuid;
update planning.program_drafts set updated_at = clock_timestamp() - interval '1 day' where program_id = :'newer'::uuid;
select is(pg_temp.saved(), array['Nueva', 'Vieja'], 'T-PLN-SAVED-12 the last one she touched comes first');

-- ---------------------------------------------------------------------------
-- Hers and nobody else's
-- ---------------------------------------------------------------------------

select set_config('app.actor_person_id', '019edc00-0000-7000-8000-000000000002', true);
select is(pg_temp.saved(), '{}', 'T-PLN-SAVED-RLS-01 a neighbour sees none of them');
select is(
  (select count(*)::integer from planning.read_my_saved_programs('019edc00-0000-7000-8000-000000000001')),
  0, 'T-PLN-SAVED-RLS-02 nor by asking in her name');

select * from finish();
rollback;
