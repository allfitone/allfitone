-- Changing one programme for another in one step, and repeating one that is over (TECH-428).
--
-- What has to hold: the one that leaves ends with the act that brings the other in. What
-- she trained of it stays and what was only planned goes. A copy of Allfit's that she
-- never touched goes with its routines, as removing it does; one she wrote, or changed in
-- any way, is hers and only stops being followed. Nobody takes another person's out.
--
-- Repeating needs nothing named: the run that is over ends, and the same copy starts
-- again from its first week, also when it is asked for from Allfit's catalogue.
--
-- Written before `self_assign_program` knew how and seen failing.
begin;

select plan(25);

insert into identity.people (id, given_name, family_name)
values ('019edb00-0000-7000-8000-000000000001', 'Quien', 'Cambia'),
       ('019edb00-0000-7000-8000-000000000002', 'Vecina', 'Ajena');

select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', '019edb00-0000-7000-8000-000000000001', true);

-- Three of Allfit's, two weeks each, sharing the routine only in the catalogue: every
-- copy brings its own.
insert into planning.session_templates (id, content_scope, discipline_code, status)
values ('019edb00-0000-7000-8000-000000000201', 'global', 'test_strength', 'published');
insert into planning.programs (id, content_scope, status)
values ('019edb00-0000-7000-8000-000000000301', 'global', 'published'),
       ('019edb00-0000-7000-8000-000000000302', 'global', 'published'),
       ('019edb00-0000-7000-8000-000000000303', 'global', 'published');
select set_config('app.planning_publication', 'true', true);
insert into planning.session_template_versions (
  id, template_id, version_number, discipline_code, activity_type_id, title, content_hash
) values (
  '019edb00-0000-7000-8000-000000000211', '019edb00-0000-7000-8000-000000000201', 1,
  'test_strength', '019c0000-0000-7000-8000-000000000011', 'Pierna', decode(repeat('b1', 32), 'hex'));
insert into planning.planned_steps (id, template_version_id, position)
values ('019edb00-0000-7000-8000-000000000221', '019edb00-0000-7000-8000-000000000211', 1);
insert into planning.strength_targets (planned_step_id, target_sets, target_reps)
values ('019edb00-0000-7000-8000-000000000221', 4, 8);
insert into planning.program_versions (id, program_id, version_number, title, content_hash)
select ('019edb00-0000-7000-8000-00000000031' || n)::uuid, ('019edb00-0000-7000-8000-00000000030' || n)::uuid,
       1, 'Programa ' || n, decode(repeat('c' || n, 32), 'hex')
from generate_series(1, 3) as n;
insert into planning.program_version_sessions (program_version_id, template_version_id, position, week, day)
select ('019edb00-0000-7000-8000-00000000031' || n)::uuid, '019edb00-0000-7000-8000-000000000211', week, week, 1
from generate_series(1, 3) as n cross join generate_series(1, 2) as week;
select set_config('app.planning_publication', '', true);

set local role allfit_owner;

create function pg_temp.change(p_version uuid, p_leaving uuid, p_key uuid default gen_random_uuid())
returns uuid language sql as $fn$
  select planning.self_assign_program(access_control.person(), p_version, 'America/Bogota',
    p_key, extensions.uuid_generate_v7(), decode(repeat('d1', 32), 'hex'), false, p_leaving)
$fn$;

create function pg_temp.mine() returns text[] language sql as $fn$
  select coalesce(array_agg(title order by title), '{}') from planning.read_my_programs(access_control.person())
$fn$;

create function pg_temp.program_of(p_assignment uuid) returns uuid language sql as $fn$
  select version.program_id from planning.program_assignments as assignment
  join planning.program_versions as version on version.id = assignment.program_version_id
  where assignment.id = p_assignment
$fn$;

-- The state of a programme and of the routines its first version composes.
create function pg_temp.kept(p_program uuid) returns text[] language sql as $fn$
  select array[(select status::text from planning.programs where id = p_program)]
    || (select array_agg(distinct routine.status::text)
        from planning.program_versions as version
        join planning.program_version_sessions as composition on composition.program_version_id = version.id
        join planning.session_template_versions as used on used.id = composition.template_version_id
        join planning.session_templates as routine on routine.id = used.template_id
        where version.program_id = p_program)
$fn$;

-- ---------------------------------------------------------------------------
-- One for another
-- ---------------------------------------------------------------------------

select pg_temp.change('019edb00-0000-7000-8000-000000000311', null) as first_id \gset
update planning.planned_sessions set status = 'completed'
where id = (select id from planning.planned_sessions where assignment_id = :'first_id'::uuid
            order by scheduled_at limit 1);

select pg_temp.change('019edb00-0000-7000-8000-000000000312', :'first_id'::uuid,
  'd2222222-2222-4222-8222-222222222201') as second_id \gset

select is(pg_temp.mine(), array['Programa 2'], 'T-PLN-CHANGE-01 the one that enters takes the place of the other');
select is((select lifecycle::text from planning.program_assignments where id = :'first_id'::uuid), 'ended',
  'T-PLN-CHANGE-02 the one that leaves ends');
select is(
  (select array_agg(status) from planning.planned_sessions where assignment_id = :'first_id'::uuid),
  array['completed'],
  'T-PLN-CHANGE-03 what she trained of it stays and what was only planned goes');
select is(pg_temp.kept(pg_temp.program_of(:'first_id'::uuid)), array['archived', 'archived'],
  'T-PLN-CHANGE-04 a copy of Allfit''s she never touched goes with its routines');
select is(
  (select count(*)::integer from system.outbox_events
   where event_type = 'planning.assignment_ended.v1' and aggregate_id = :'first_id'::uuid),
  1, 'T-PLN-CHANGE-05 and its end is announced once');

select is(
  pg_temp.change('019edb00-0000-7000-8000-000000000312', :'first_id'::uuid,
    'd2222222-2222-4222-8222-222222222201'),
  :'second_id'::uuid, 'T-PLN-CHANGE-IDEM-01 a retry answers the same programme');
select is(pg_temp.mine(), array['Programa 2'], 'T-PLN-CHANGE-IDEM-02 and changes nothing more');

-- ---------------------------------------------------------------------------
-- What is hers does not go
-- ---------------------------------------------------------------------------

-- A routine opened and changed, without publishing it: the draft is her work.
select used.template_id as touched_id
from planning.planned_sessions as session
join planning.session_template_versions as used on used.id = session.template_version_id
where session.assignment_id = :'second_id'::uuid limit 1 \gset
update planning.session_template_drafts
set content = jsonb_set(content, '{title}', '"Pierna, a mi manera"')
where template_id = :'touched_id'::uuid;

select pg_temp.change('019edb00-0000-7000-8000-000000000313', :'second_id'::uuid) as third_id \gset
select is(pg_temp.kept(pg_temp.program_of(:'second_id'::uuid)), array['published', 'published'],
  'T-PLN-CHANGE-06 a copy whose routine she changed is not archived, nor is the routine');
select is(pg_temp.mine(), array['Programa 3'], 'T-PLN-CHANGE-07 but it stops being one she follows');

-- The programme itself changed, not yet published.
update planning.program_drafts set content = jsonb_set(content, '{title}', '"Mi programa 3"')
where program_id = pg_temp.program_of(:'third_id'::uuid);
select pg_temp.change('019edb00-0000-7000-8000-000000000311', :'third_id'::uuid) as fourth_id \gset
select is(pg_temp.kept(pg_temp.program_of(:'third_id'::uuid)), array['published', 'published'],
  'T-PLN-CHANGE-08 nor is one she changed herself');

-- Written by her, over a routine that came with Allfit's.
select (planning.create_my_program(access_control.person(), 'El mío', gen_random_uuid(),
  extensions.uuid_generate_v7(), extensions.gen_random_bytes(32))).program as own \gset
select (planning.replace_my_program_draft(access_control.person(), (:'own'::jsonb->>'id')::uuid,
  :'own'::jsonb->'draft'->>'etag',
  format('{"title":"El mío","notes":null,"repeats_forever":false,"sessions":[{"position":1,"week":1,"day":1,"template_version_id":%s}]}',
    (select to_json(template_version_id) from planning.planned_sessions
     where assignment_id = :'fourth_id'::uuid limit 1))::jsonb,
  gen_random_uuid(), extensions.uuid_generate_v7(), extensions.gen_random_bytes(32))).draft as own_draft \gset
select (planning.publish_my_program(access_control.person(), (:'own'::jsonb->>'id')::uuid,
  :'own_draft'::jsonb->>'etag', gen_random_uuid(), extensions.uuid_generate_v7(),
  extensions.gen_random_bytes(32))).version as own_version \gset

select pg_temp.change((:'own_version'::jsonb->>'id')::uuid, :'fourth_id'::uuid) as own_id \gset
select is(pg_temp.kept(pg_temp.program_of(:'fourth_id'::uuid)), array['archived', 'published'],
  'T-PLN-CHANGE-09 a routine another programme of hers uses stays when its copy goes');

select pg_temp.change('019edb00-0000-7000-8000-000000000312', :'own_id'::uuid) as fifth_id \gset
select is(pg_temp.kept(pg_temp.program_of(:'own_id'::uuid)), array['published', 'published'],
  'T-PLN-CHANGE-10 and one she wrote is not archived');

-- ---------------------------------------------------------------------------
-- What cannot be changed
-- ---------------------------------------------------------------------------

select is(pg_temp.change('019edb00-0000-7000-8000-000000000313', :'own_id'::uuid) is not null, true,
  'T-PLN-CHANGE-11 naming one that already ended takes the new one, and nothing else leaves');
select is(pg_temp.mine(), array['Programa 2', 'Programa 3'],
  'T-PLN-CHANGE-12 so both are followed');

select set_config('app.actor_person_id', '019edb00-0000-7000-8000-000000000002', true);
select throws_ok(
  format('select pg_temp.change(%L, %L)', '019edb00-0000-7000-8000-000000000311', :'fifth_id'),
  '42501', null, 'T-PLN-CHANGE-RLS-01 nobody takes another person''s programme out');
select is(pg_temp.mine(), '{}'::text[], 'T-PLN-CHANGE-RLS-02 and the refusal leaves her without a new one');
select set_config('app.actor_person_id', '019edb00-0000-7000-8000-000000000001', true);
select is((select lifecycle::text from planning.program_assignments where id = :'fifth_id'::uuid), 'personal',
  'T-PLN-CHANGE-RLS-03 nor does it touch the other person''s');

-- ---------------------------------------------------------------------------
-- Again, from the first week
-- ---------------------------------------------------------------------------

create function pg_temp.is_over(p_assignment uuid) returns void language sql as $fn$
  update planning.planned_sessions
  set week_starts_on = week_starts_on - 21, scheduled_at = scheduled_at - interval '21 days'
  where assignment_id = p_assignment;
$fn$;

select pg_temp.is_over(:'fifth_id'::uuid);
select program_version_id as copy_version from planning.program_assignments where id = :'fifth_id'::uuid \gset
select pg_temp.change(:'copy_version'::uuid, null) as again_id \gset

select is((select lifecycle::text from planning.program_assignments where id = :'fifth_id'::uuid), 'ended',
  'T-PLN-CHANGE-13 repeating a programme ends the run that was over');
select is(pg_temp.mine(), array['Programa 2', 'Programa 3'],
  'T-PLN-CHANGE-14 so it is not listed twice');
select is(
  (select row(mine.finished, mine.sessions_done, mine.sessions_planned)::text
   from planning.read_my_programs(access_control.person()) as mine where mine.assignment_id = :'again_id'::uuid),
  row(false, 0, 2)::text, 'T-PLN-CHANGE-15 and it starts again from its first week');
select is(pg_temp.kept(pg_temp.program_of(:'again_id'::uuid)), array['published', 'published'],
  'T-PLN-CHANGE-16 with the same copy, which does not go anywhere');

select count(*) as programmes from planning.programs where owner_person_id = access_control.person() \gset
select pg_temp.is_over(:'again_id'::uuid);
select pg_temp.change('019edb00-0000-7000-8000-000000000312', :'again_id'::uuid) as from_catalogue_id \gset
select is(
  (select program_version_id from planning.program_assignments where id = :'from_catalogue_id'::uuid),
  :'copy_version'::uuid, 'T-PLN-CHANGE-17 asked for from the catalogue it is the copy she already had');
select is(
  (select count(*) from planning.programs where owner_person_id = access_control.person()),
  :'programmes'::bigint, 'T-PLN-CHANGE-18 and no second one is made');
select is(pg_temp.kept(pg_temp.program_of(:'from_catalogue_id'::uuid)), array['published', 'published'],
  'T-PLN-CHANGE-19 nor does naming the run that was over take away the one that starts');

-- A change she published and then undid in the draft: what she published is still hers.
select mine.assignment_id as last_id, used.template_id as published_id
from planning.read_my_programs(access_control.person()) as mine
join planning.planned_sessions as session on session.assignment_id = mine.assignment_id
join planning.session_template_versions as used on used.id = session.template_version_id
where mine.title = 'Programa 3' limit 1 \gset
select set_config('app.planning_publication', 'true', true);
insert into planning.session_template_versions (
  template_id, version_number, discipline_code, activity_type_id, title, content_hash
) values (:'published_id'::uuid, 2, 'test_strength', '019c0000-0000-7000-8000-000000000011',
  'Pierna, publicada', decode(repeat('b2', 32), 'hex'));
select set_config('app.planning_publication', '', true);
select pg_temp.change('019edb00-0000-7000-8000-000000000311', :'last_id'::uuid);
select is(pg_temp.kept(pg_temp.program_of(:'last_id'::uuid)), array['published', 'published'],
  'T-PLN-CHANGE-20 a copy whose routine she published again is not archived');

select * from finish();
rollback;
