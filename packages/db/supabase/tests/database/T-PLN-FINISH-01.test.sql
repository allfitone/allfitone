-- A programme that is over, told apart from a free week in the middle of one (TECH-428).
--
-- What has to hold: a programme with an end is over once nothing of it is left to train
-- from the Monday of this week on. A week it asks nothing of is not the end, and neither
-- is a session left behind earlier this week, which can still be recovered until Sunday.
-- Finishing the last session ends it that same day. A programme without an end never is.
-- Her week and her programmes say the same, one that is over is no longer in force, and
-- it gives way to the one she still follows.
--
-- Written before the reads carried the field and seen failing. The programme is moved
-- back whole weeks instead of asserting against a date, so it holds on any weekday.
begin;

select plan(15);

insert into identity.people (id, given_name, family_name)
values ('019eda00-0000-7000-8000-000000000001', 'Quien', 'Termina');

select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', '019eda00-0000-7000-8000-000000000001', true);

-- Two of Allfit's: three weeks with the second one free, and one without an end.
insert into planning.session_templates (id, content_scope, discipline_code, status)
values ('019eda00-0000-7000-8000-000000000201', 'global', 'test_strength', 'published');
insert into planning.programs (id, content_scope, status)
values ('019eda00-0000-7000-8000-000000000301', 'global', 'published'),
       ('019eda00-0000-7000-8000-000000000302', 'global', 'published');
select set_config('app.planning_publication', 'true', true);
insert into planning.session_template_versions (
  id, template_id, version_number, discipline_code, activity_type_id, title, content_hash
) values (
  '019eda00-0000-7000-8000-000000000211', '019eda00-0000-7000-8000-000000000201', 1,
  'test_strength', '019c0000-0000-7000-8000-000000000011', 'Pierna', decode(repeat('a1', 32), 'hex'));
insert into planning.program_versions (id, program_id, version_number, title, repeats_forever, content_hash)
values ('019eda00-0000-7000-8000-000000000311', '019eda00-0000-7000-8000-000000000301', 1,
        'Con fin', false, decode(repeat('a2', 32), 'hex')),
       ('019eda00-0000-7000-8000-000000000312', '019eda00-0000-7000-8000-000000000302', 1,
        'Sin fin', true, decode(repeat('a3', 32), 'hex'));
insert into planning.program_version_sessions (program_version_id, template_version_id, position, week, day)
values ('019eda00-0000-7000-8000-000000000311', '019eda00-0000-7000-8000-000000000211', 1, 1, 1),
       ('019eda00-0000-7000-8000-000000000311', '019eda00-0000-7000-8000-000000000211', 2, 3, 1),
       ('019eda00-0000-7000-8000-000000000312', '019eda00-0000-7000-8000-000000000211', 1, 1, 1);
select set_config('app.planning_publication', '', true);

set local role allfit_owner;

create function pg_temp.take(p_version uuid) returns uuid language sql as $fn$
  select planning.self_assign_program('019eda00-0000-7000-8000-000000000001', p_version, 'America/Bogota',
    gen_random_uuid(), extensions.uuid_generate_v7(), extensions.gen_random_bytes(32))
$fn$;

-- As if it had started one week earlier.
create function pg_temp.a_week_goes_by(p_assignment uuid) returns void language sql as $fn$
  update planning.program_assignments set starts_on = starts_on - 7 where id = p_assignment;
  update planning.planned_sessions
  set week_starts_on = week_starts_on - 7, scheduled_at = scheduled_at - interval '7 days'
  where assignment_id = p_assignment;
$fn$;

create function pg_temp.week() returns table (
  assignment_id uuid, program_title text, sessions jsonb, finished boolean
) language sql as $fn$
  select plan.assignment_id, plan.program_title, plan.sessions, plan.finished
  from planning.read_week_plan('019eda00-0000-7000-8000-000000000001', 'America/Bogota') as plan
$fn$;

select pg_temp.take('019eda00-0000-7000-8000-000000000311') as ending_id \gset

select is((select finished from pg_temp.week()), false,
  'T-PLN-FINISH-01 a programme just taken is not over');

select pg_temp.a_week_goes_by(:'ending_id'::uuid);
select is((select sessions from pg_temp.week()), '[]'::jsonb,
  'T-PLN-FINISH-02 in its second week it asks for nothing');
select is((select finished from pg_temp.week()), false,
  'T-PLN-FINISH-03 and a free week in the middle is not the end');

select pg_temp.a_week_goes_by(:'ending_id'::uuid);
select is((select finished from pg_temp.week()), false,
  'T-PLN-FINISH-04 nor is its last week while a session of it can still be trained');

-- The last session, closed today: the week is still hers and the programme is over.
update planning.planned_sessions set status = 'completed'
where assignment_id = :'ending_id'::uuid
  and week_starts_on = date_trunc('week', (clock_timestamp() at time zone 'America/Bogota'))::date;
select is((select finished from pg_temp.week()), true,
  'T-PLN-FINISH-05 finishing its last session ends it that same day');
update planning.planned_sessions set status = 'cancelled'
where assignment_id = :'ending_id'::uuid and status = 'completed';
select is((select finished from pg_temp.week()), true,
  'T-PLN-FINISH-06 and so does the last one being cancelled');
update planning.planned_sessions set status = 'scheduled' where assignment_id = :'ending_id'::uuid;

select pg_temp.a_week_goes_by(:'ending_id'::uuid);
select is((select finished from pg_temp.week()), true,
  'T-PLN-FINISH-07 past its last week it is over, whatever was left untrained');
select is(
  (select row(mine.finished, mine.sessions_done, mine.sessions_planned)::text
   from planning.read_my_programs('019eda00-0000-7000-8000-000000000001') as mine),
  row(true, 0, 2)::text,
  'T-PLN-FINISH-08 her programmes say the same, with what she trained of it');
select is(
  planning.is_program_in_force('019eda00-0000-7000-8000-000000000001', '019eda00-0000-7000-8000-000000000311'),
  false,
  'T-PLN-FINISH-09 and it is no longer in force, so it can be taken again');

-- One without an end beside it, moved behind so that the order alone would hide it.
select pg_temp.take('019eda00-0000-7000-8000-000000000312') as endless_id \gset
update planning.program_assignments set display_order = 99 where id = :'endless_id'::uuid;
select is((select row(assignment_id, finished)::text from pg_temp.week()),
  row(:'endless_id'::uuid, false)::text,
  'T-PLN-FINISH-10 the week is the one she still follows, and not the one that is over');
select is(
  (select assignment_id from planning.read_current_assignment('019eda00-0000-7000-8000-000000000001')),
  :'endless_id'::uuid,
  'T-PLN-FINISH-11 and so is the programme she is on');
select is(
  (select array_agg(mine.title || ':' || mine.finished order by mine.title)
   from planning.read_my_programs('019eda00-0000-7000-8000-000000000001') as mine),
  array['Con fin:true', 'Sin fin:false'],
  'T-PLN-FINISH-12 the one that is over stays among her programmes');

update planning.planned_sessions set status = 'completed' where assignment_id = :'endless_id'::uuid;
select is((select finished from pg_temp.week()), false,
  'T-PLN-FINISH-13 a programme without an end is not over when its week is done');

-- The rule is only ever asked through her own reads.
reset role;
set local role allfit_api;
select throws_ok(
  $$ select planning.is_assignment_finished('019eda00-0000-7000-8000-000000000001') $$,
  '42501', null, 'T-PLN-FINISH-RLS-01 the runtime role cannot ask about an assignment directly');
select set_config('app.actor_person_id', '019eda00-0000-7000-8000-000000000002', true);
select is_empty(
  $$ select * from planning.read_my_programs('019eda00-0000-7000-8000-000000000001') $$,
  'T-PLN-FINISH-RLS-02 and nobody else reads how her programmes are going');

select * from finish();
rollback;
