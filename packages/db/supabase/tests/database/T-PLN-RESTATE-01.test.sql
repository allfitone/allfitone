-- Editing a program leaves the week as it was, minus the edit (TECH-423, HU-SP-047).
--
-- The restate used to count how many sessions were trained and skip that many from the
-- start of the week: with Wednesday trained first, it asked for Wednesday again and
-- dropped Monday. What it matches now is the session itself: its day and its routine.
--
-- One table of cases, each through the operations the app calls. «1A 3B» is routine A on
-- Monday and B on Wednesday; `A2` is a second version of A; «1A/1B» is a cycle of two weeks.
begin;

select plan(15);

insert into identity.people (id, given_name, family_name)
values ('019efa00-0000-7000-8000-000000000001', 'Quien', 'Edita');

insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, status)
values ('019efa00-0000-7000-8000-0000000000a1', 'test_strength', 'Press', 'press', 'global', 'published');

select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', '019efa00-0000-7000-8000-000000000001', true);

set local role allfit_owner;

create temporary table routine_versions (name text primary key, template_id uuid, version_id uuid);

-- Publishes a routine under that name; given an existing one, its next version.
create function pg_temp.publish_routine(p_name text, p_template_id uuid default null) returns void
language plpgsql as $$
declare
  person constant uuid := '019efa00-0000-7000-8000-000000000001';
  hash constant bytea := decode(repeat('0a', 32), 'hex');
  template uuid := p_template_id;
  saved jsonb;
begin
  if template is null then
    template := ((planning.create_my_session_template(person, 'test_strength', p_name,
      gen_random_uuid(), extensions.uuid_generate_v7(), hash)).template->>'id')::uuid;
  end if;
  saved := (planning.replace_my_session_template_draft(person, template,
    planning.read_my_session_template_draft(person, template)->>'etag',
    jsonb_build_object('title', p_name, 'activity_type_id', '019c0000-0000-7000-8000-000000000011',
      'steps', '[{"position":1,"movement_id":"019efa00-0000-7000-8000-0000000000a1","target":{"family":"strength","sets":[{"set_order":1,"kind":"normal","target_reps":8}]}}]'::jsonb),
    gen_random_uuid(), extensions.uuid_generate_v7(), hash)).draft;
  insert into routine_versions
  select p_name, template, ((planning.publish_my_session_template(person, template, saved->>'etag',
    gen_random_uuid(), extensions.uuid_generate_v7(), hash)).version->>'id')::uuid;
end
$$;

select pg_temp.publish_routine(name) from unnest(array['A', 'B', 'C', 'D']) as name;
select pg_temp.publish_routine('A2', (select template_id from routine_versions where name = 'A'));

create function pg_temp.publish_program(p_program_id uuid, p_title text, p_week text, p_weeks integer)
returns uuid
language plpgsql as $$
declare
  person constant uuid := '019efa00-0000-7000-8000-000000000001';
  hash constant bytea := decode(repeat('0b', 32), 'hex');
  saved jsonb;
begin
  saved := (planning.replace_my_program_draft(person, p_program_id,
    planning.read_my_program_draft(person, p_program_id)->>'etag',
    jsonb_build_object('title', p_title, 'notes', null, 'repeats_forever', p_weeks is null,
      'sessions', (
        select jsonb_agg(jsonb_build_object(
                 'position', placed.position, 'week', placed.week,
                 'day', left(placed.entry, 1)::integer, 'template_version_id', routine.version_id))
        from (
          select asked.entry, lap.week, row_number() over (order by lap.week, asked.place) as position
          from unnest(case when p_weeks is null then string_to_array(p_week, '/')
                           else array_fill(p_week, array[p_weeks]) end) with ordinality as lap(days, week)
          cross join regexp_split_to_table(lap.days, ' ') with ordinality as asked(entry, place)
        ) as placed
        join routine_versions as routine on routine.name = substr(placed.entry, 2))),
    gen_random_uuid(), extensions.uuid_generate_v7(), hash)).draft;
  return ((planning.publish_my_program(person, p_program_id, saved->>'etag',
    gen_random_uuid(), extensions.uuid_generate_v7(), hash)).version->>'id')::uuid;
end
$$;

-- Follows `p_before`, does each attempt («3 done, 5 open») in the last week the program has
-- so far, publishes `p_after`, and answers the weeks.
create function pg_temp.weeks_after_edit(
  p_before text, p_attempts text, p_after text, p_weeks integer
) returns text
language plpgsql as $$
declare
  person constant uuid := '019efa00-0000-7000-8000-000000000001';
  hash constant bytea := decode(repeat('0c', 32), 'hex');
  program uuid;
  assignment uuid;
  outcome text;
  attempt uuid;
  answer text;
begin
  program := ((planning.create_my_program(person, 'Mi semana',
    gen_random_uuid(), extensions.uuid_generate_v7(), hash)).program->>'id')::uuid;
  assignment := planning.self_assign_program(person,
    pg_temp.publish_program(program, 'Mi semana', p_before, p_weeks), 'America/Bogota',
    gen_random_uuid(), extensions.uuid_generate_v7(), hash);

  -- A cycle is edited in its second week: started seven days ago, and planted by reading it.
  if p_before like '%/%' then
    update planning.program_assignments set starts_on = starts_on - 7 where id = assignment;
    update planning.planned_sessions set week_starts_on = week_starts_on - 7
    where assignment_id = assignment;
    perform planning.read_week_plan(person, 'America/Bogota');
  end if;

  foreach outcome in array string_to_array(p_attempts, ', ') loop
    attempt := extensions.uuid_generate_v7();
    perform execution.start_planned_session_attempt(person,
      (select planned.id from planning.planned_sessions as planned
       where planned.assignment_id = assignment and planned.program_day = left(outcome, 1)::integer
       order by planned.week_starts_on desc limit 1),
      clock_timestamp() - interval '1 hour', 'America/Bogota', 'detailed', 'manual',
      gen_random_uuid(), attempt, hash);
    if outcome like '% discarded' then
      perform execution.abandon_execution(person, attempt, clock_timestamp(),
        gen_random_uuid(), extensions.uuid_generate_v7(), hash);
    elsif outcome like '% done' then
      perform execution.replace_execution_results(person, attempt, 0,
        '[{"family":"strength","set_order":1,"movement_id":"019efa00-0000-7000-8000-0000000000a1","achieved_reps":8,"load_value":60,"load_unit_code":"kg","kind":"normal"}]'::jsonb,
        gen_random_uuid(), extensions.uuid_generate_v7(), hash);
      perform execution.finalize_execution(person, attempt, clock_timestamp(),
        gen_random_uuid(), extensions.uuid_generate_v7(), hash);
    end if;
  end loop;

  perform planning.restate_my_program_assignment(person,
    pg_temp.publish_program(program, 'Mi semana, editada', p_after, p_weeks),
    gen_random_uuid(), extensions.uuid_generate_v7(), hash);

  select string_agg(week.sessions, ' | ' order by week.week_starts_on) into answer
  from (
    select planned.week_starts_on,
           string_agg(planned.program_day || routine.name || case
             when planned.status = 'completed' then ' done'
             when exists (
               select 1 from execution.planned_session_executions as link
               join execution.executed_sessions as executed on executed.id = link.executed_session_id
               where link.planned_session_id = planned.id and executed.execution_status = 'in_progress'
             ) then ' open'
             else '' end, ', ' order by planned.program_day, routine.name) as sessions
    from planning.planned_sessions as planned
    join routine_versions as routine on routine.version_id = planned.template_version_id
    where planned.assignment_id = assignment
    group by planned.week_starts_on
  ) as week;

  -- One program at a time is what the free plan follows.
  update planning.program_assignments set lifecycle = 'ended' where id = assignment;
  return answer;
end
$$;

select is(
  pg_temp.weeks_after_edit(edit.before, edit.attempts, edit.after, edit.weeks),
  edit.expected,
  'T-PLN-RESTATE-' || lpad(edit.place::text, 2, '0') || ' ' || edit.says)
from (values
  (1, '1A 3B 5C', '3 done', '1A 3B 5C', null::integer, '1A, 3B done, 5C',
   'renaming it keeps the day trained and the two still to train'),
  (2, '1A 3B 5C', '3 done', '1A 3B 5C', 2, '1A, 3B, 5C | 1A, 3B done, 5C',
   'and so does a program with an end, each week on its own'),
  (3, '1A 3B', '3 done', '1A 2D 3B', null, '1A, 2D, 3B done',
   'a day added to the week is asked for'),
  (4, '1A 3B 5C', '3 done', '1A 5C', null, '1A, 3B done, 5C',
   'a trained day taken out of the program stays trained, and costs no other day'),
  (5, '1A 3B 5C', '1 done', '2A 4B 6C', null, '1A done, 4B, 6C',
   'a trained routine moved to another day is not asked for again'),
  (6, '1A 3B 5C', '3 done', '1A 3D 5C', null, '1A, 3B done, 5C',
   'nor is a trained day that changes routine'),
  (7, '1A 3B 5C', '1 done', '1B 3A 5C', null, '1A done, 1B, 5C',
   'two routines that trade days leave the one not trained'),
  (8, '1A 3A 5A', '3 done', '1A 3A 5A', null, '1A, 3A done, 5A',
   'the same routine three times a week is matched by its day'),
  (9, '1A 3B 5C', '1 discarded', '1A2 3B 5C', null, '1A2, 3B, 5C',
   'a workout started and discarded is asked for once, with the new routine'),
  (10, '1A 3B 5C', '1 open', '1A2 3B 5C', null, '1A open, 3B, 5C',
   'one still open is not asked for twice, and keeps the routine it started with'),
  (11, '1A 3A', '1 done, 3 discarded', '1A 3D', null, '1A done, 3D',
   'two sessions never answer the same day of the program'),
  (12, '1A/1B 3C', '3 done', '1A/1B 3C 5D', null, '1B, 3C done, 5D',
   'a cycle of two weeks is edited in the week it is in')
) as edit(place, before, attempts, after, weeks, expected, says)
order by edit.place;

-- ---------------------------------------------------------------------------
-- A programme taken twice: the run that ended is over, whatever comes first in her order
-- ---------------------------------------------------------------------------

select (planning.create_my_program(access_control.person(), 'Otra vuelta',
  gen_random_uuid(), extensions.uuid_generate_v7(), decode(repeat('0d', 32), 'hex'))).program->>'id' as twice \gset
select pg_temp.publish_program(:'twice'::uuid, 'Otra vuelta', '1A 3B', null) as first_version \gset

insert into planning.program_assignments (id, person_id, program_version_id, lifecycle, starts_on, timezone, display_order)
values ('019efa00-0000-7000-8000-0000000000e1', access_control.person(), :'first_version'::uuid, 'ended',
        current_date - 70, 'America/Bogota', 1);

create function pg_temp.edit_twice(p_title text, p_program uuid) returns uuid language sql as $fn$
  select planning.restate_my_program_assignment(access_control.person(),
    pg_temp.publish_program(p_program, p_title, '1A 3B 5C', null),
    gen_random_uuid(), extensions.uuid_generate_v7(), decode(repeat('0e', 32), 'hex'))
$fn$;

select is(pg_temp.edit_twice('Sin seguirlo', :'twice'::uuid), null,
  'T-PLN-RESTATE-13 a programme she no longer follows has no agenda to move');
select is(
  (select count(*)::integer from planning.planned_sessions
   where assignment_id = '019efa00-0000-7000-8000-0000000000e1'),
  0, 'T-PLN-RESTATE-14 and the run that ended is asked for nothing again');

insert into planning.program_assignments (id, person_id, program_version_id, lifecycle, starts_on, timezone, display_order)
values ('019efa00-0000-7000-8000-0000000000e2', access_control.person(), :'first_version'::uuid, 'personal',
        current_date, 'America/Bogota', 2);
select is(pg_temp.edit_twice('Editado', :'twice'::uuid), '019efa00-0000-7000-8000-0000000000e2'::uuid,
  'T-PLN-RESTATE-15 repeated, the edit goes to the run in course and not to the one that ended');

select * from finish();
rollback;
