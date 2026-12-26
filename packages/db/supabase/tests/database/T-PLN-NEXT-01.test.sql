-- What comes next, which is what Inicio says on a day the week asks for nothing.
--
-- What has to hold: `read_week_plan` names the first session of the programme in force
-- that falls after today — its title, its day, and the planned session when one exists.
-- Today's own session is not what comes next, nor is one already finished ahead of its
-- day, nor a cancelled one. A programme with an end that has nothing left answers null.
-- A programme without an end plants one week at a time, so past the planted week the
-- answer is what the next week's planting will put first, with no planned session yet.
--
-- Each session of the week also says the day it falls on, in its own zone: the first
-- week is moved forward and a coach can move a session, so its programme day does not
-- say it. And of two sessions on one instant, the programme's order decides which is next.
--
-- Written before `read_week_plan` carried the field and seen failing: the column did not
-- exist. Days are placed from today and not from the calendar, so the assertions hold on
-- any weekday; the week a session belongs to is always the Monday of its own day.
begin;

select plan(12);

insert into identity.people (id, given_name, family_name)
values ('019ed000-0000-7000-8000-000000000001', 'Quien', 'Sigue');

select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', '019ed000-0000-7000-8000-000000000001', true);

set local role allfit_owner;

-- Two routines of her own, so the answer can be told apart by its title.
select (planning.create_my_session_template(
  '019ed000-0000-7000-8000-000000000001', 'test_strength', 'Pierna',
  'd1111111-1111-4111-8111-111111111101', extensions.uuid_generate_v7(),
  decode(repeat('01', 32), 'hex'))).template as leg \gset
select (:'leg'::jsonb->>'id') as leg_id,
       (:'leg'::jsonb->'draft'->>'etag') as leg_etag0 \gset
select (planning.replace_my_session_template_draft(
  '019ed000-0000-7000-8000-000000000001', :'leg_id'::uuid, :'leg_etag0',
  '{"title":"Pierna","activity_type_id":"019c0000-0000-7000-8000-000000000011","steps":[{"position":1,"target":{"family":"strength","target_sets":4,"target_reps":8}}]}'::jsonb,
  'd1111111-1111-4111-8111-111111111102', extensions.uuid_generate_v7(),
  decode(repeat('02', 32), 'hex'))).draft as leg_draft \gset
select (:'leg_draft'::jsonb->>'etag') as leg_etag1 \gset
select (planning.publish_my_session_template(
  '019ed000-0000-7000-8000-000000000001', :'leg_id'::uuid, :'leg_etag1',
  'd1111111-1111-4111-8111-111111111103', extensions.uuid_generate_v7(),
  decode(repeat('03', 32), 'hex'))).version as leg_version \gset
select (:'leg_version'::jsonb->>'id') as leg_version_id \gset

select (planning.create_my_session_template(
  '019ed000-0000-7000-8000-000000000001', 'test_strength', 'Empuje',
  'd1111111-1111-4111-8111-111111111104', extensions.uuid_generate_v7(),
  decode(repeat('04', 32), 'hex'))).template as push \gset
select (:'push'::jsonb->>'id') as push_id,
       (:'push'::jsonb->'draft'->>'etag') as push_etag0 \gset
select (planning.replace_my_session_template_draft(
  '019ed000-0000-7000-8000-000000000001', :'push_id'::uuid, :'push_etag0',
  '{"title":"Empuje","activity_type_id":"019c0000-0000-7000-8000-000000000011","steps":[{"position":1,"target":{"family":"strength","target_sets":3,"target_reps":10}}]}'::jsonb,
  'd1111111-1111-4111-8111-111111111105', extensions.uuid_generate_v7(),
  decode(repeat('05', 32), 'hex'))).draft as push_draft \gset
select (:'push_draft'::jsonb->>'etag') as push_etag1 \gset
select (planning.publish_my_session_template(
  '019ed000-0000-7000-8000-000000000001', :'push_id'::uuid, :'push_etag1',
  'd1111111-1111-4111-8111-111111111106', extensions.uuid_generate_v7(),
  decode(repeat('06', 32), 'hex'))).version as push_version \gset
select (:'push_version'::jsonb->>'id') as push_version_id \gset

-- A programme with an end and a single session, which is materialised whole.
select (planning.create_my_program(
  '019ed000-0000-7000-8000-000000000001', 'Con fin',
  'd1111111-1111-4111-8111-111111111107', extensions.uuid_generate_v7(),
  decode(repeat('07', 32), 'hex'))).program as prog \gset
select (:'prog'::jsonb->>'id') as prog_id,
       (:'prog'::jsonb->'draft'->>'etag') as prog_etag0 \gset
select (planning.replace_my_program_draft(
  '019ed000-0000-7000-8000-000000000001', :'prog_id'::uuid, :'prog_etag0',
  ('{"title":"Con fin","notes":null,"repeats_forever":false,"sessions":['
    || '{"position":1,"week":1,"day":1,"template_version_id":"' || :'leg_version_id' || '"}]}')::jsonb,
  'd1111111-1111-4111-8111-111111111108', extensions.uuid_generate_v7(),
  decode(repeat('08', 32), 'hex'))).draft as prog_draft \gset
select (:'prog_draft'::jsonb->>'etag') as prog_etag1 \gset
select (planning.publish_my_program(
  '019ed000-0000-7000-8000-000000000001', :'prog_id'::uuid, :'prog_etag1',
  'd1111111-1111-4111-8111-111111111109', extensions.uuid_generate_v7(),
  decode(repeat('09', 32), 'hex'))).version as prog_published \gset
select (:'prog_published'::jsonb->>'id') as prog_version_id \gset

select planning.self_assign_program(
  '019ed000-0000-7000-8000-000000000001', :'prog_version_id'::uuid, 'America/Bogota',
  'd1111111-1111-4111-8111-11111111110a', extensions.uuid_generate_v7(),
  decode(repeat('0a', 32), 'hex')) as assignment_id \gset

-- Its only session moved to yesterday: the programme has nothing left ahead.
update planning.planned_sessions
set scheduled_at = ((clock_timestamp() at time zone 'America/Bogota')::date - 1)::timestamp
                   at time zone 'America/Bogota',
    week_starts_on = date_trunc(
      'week', ((clock_timestamp() at time zone 'America/Bogota')::date - 1)::timestamp)::date,
    program_day = extract(
      isodow from (clock_timestamp() at time zone 'America/Bogota')::date - 1)::smallint
where assignment_id = :'assignment_id'::uuid;

select is(
  (select plan.next_session
   from planning.read_week_plan('019ed000-0000-7000-8000-000000000001', 'America/Bogota') as plan),
  null::jsonb,
  'T-PLN-NEXT-01 a programme with an end and nothing left ahead names no next session');

-- Today, in two days and in five: placed by hand, each in the week of its own day.
insert into planning.planned_sessions (
  id, assignment_id, person_id, template_version_id, program_day, week_starts_on,
  scheduled_at, timezone
)
select placed.id, :'assignment_id'::uuid, '019ed000-0000-7000-8000-000000000001',
       placed.template_version_id,
       extract(isodow from placed.day)::smallint,
       date_trunc('week', placed.day::timestamp)::date,
       placed.day::timestamp at time zone 'America/Bogota',
       'America/Bogota'
from (
  values
    ('019ed000-0000-7000-8000-000000000601'::uuid, :'leg_version_id'::uuid,
     (clock_timestamp() at time zone 'America/Bogota')::date),
    ('019ed000-0000-7000-8000-000000000602'::uuid, :'push_version_id'::uuid,
     (clock_timestamp() at time zone 'America/Bogota')::date + 2),
    ('019ed000-0000-7000-8000-000000000603'::uuid, :'leg_version_id'::uuid,
     (clock_timestamp() at time zone 'America/Bogota')::date + 5)
) as placed(id, template_version_id, day);

select is(
  (select plan.next_session->>'title'
   from planning.read_week_plan('019ed000-0000-7000-8000-000000000001', 'America/Bogota') as plan),
  'Empuje',
  'T-PLN-NEXT-02 the next session is the first one after today, not today''s own');

select is(
  (select (plan.next_session->>'scheduled_on')::date
   from planning.read_week_plan('019ed000-0000-7000-8000-000000000001', 'America/Bogota') as plan),
  (clock_timestamp() at time zone 'America/Bogota')::date + 2,
  'T-PLN-NEXT-03 and it says the day it falls on, in her zone');

select is(
  (select (plan.next_session->>'planned_session_id')::uuid
   from planning.read_week_plan('019ed000-0000-7000-8000-000000000001', 'America/Bogota') as plan),
  '019ed000-0000-7000-8000-000000000602'::uuid,
  'T-PLN-NEXT-04 and which planned session it is');

select is(
  (select (plan.next_session->>'template_version_id')::uuid
   from planning.read_week_plan('019ed000-0000-7000-8000-000000000001', 'America/Bogota') as plan),
  :'push_version_id'::uuid,
  'T-PLN-NEXT-05 and which routine, so the client can open it');

-- One the week moved: its programme day is another, and it lives in a zone of its own.
insert into planning.planned_sessions (
  id, assignment_id, person_id, template_version_id, program_day, week_starts_on,
  scheduled_at, timezone
)
select '019ed000-0000-7000-8000-000000000606', :'assignment_id'::uuid,
       '019ed000-0000-7000-8000-000000000001', :'leg_version_id'::uuid,
       (extract(isodow from today.day)::integer % 7 + 1)::smallint,
       date_trunc('week', today.day::timestamp)::date,
       today.day::timestamp at time zone 'Asia/Tokyo',
       'Asia/Tokyo'
from (select (clock_timestamp() at time zone 'America/Bogota')::date as day) as today;

select is(
  (select (entry->>'scheduled_on')::date
   from planning.read_week_plan('019ed000-0000-7000-8000-000000000001', 'America/Bogota') as plan
   cross join lateral jsonb_array_elements(plan.sessions) as entry
   where entry->>'planned_session_id' = '019ed000-0000-7000-8000-000000000606'),
  (clock_timestamp() at time zone 'America/Bogota')::date,
  'T-PLN-NEXT-11 each session of the week says the day it falls on, in its own zone');

-- Done ahead of its day: it is no longer what comes next.
select execution.start_planned_session_attempt(
  '019ed000-0000-7000-8000-000000000001', '019ed000-0000-7000-8000-000000000602',
  clock_timestamp() - interval '40 minutes', 'America/Bogota', 'detailed', 'manual',
  'd1111111-1111-4111-8111-111111111111', '019ed000-0000-7000-8000-000000000501',
  decode(repeat('11', 32), 'hex'));
select execution.replace_execution_results(
  '019ed000-0000-7000-8000-000000000001', '019ed000-0000-7000-8000-000000000501', 0,
  '[{"family":"strength","set_order":1,"achieved_reps":10,"load_value":40,"load_unit_code":"kg"}]'::jsonb,
  'd1111111-1111-4111-8111-111111111112', '019ed000-0000-7000-8000-000000000502',
  decode(repeat('12', 32), 'hex'));
select execution.finalize_execution(
  '019ed000-0000-7000-8000-000000000001', '019ed000-0000-7000-8000-000000000501',
  clock_timestamp(), 'd1111111-1111-4111-8111-111111111113',
  '019ed000-0000-7000-8000-000000000503', decode(repeat('13', 32), 'hex'));

select is(
  (select (plan.next_session->>'planned_session_id')::uuid
   from planning.read_week_plan('019ed000-0000-7000-8000-000000000001', 'America/Bogota') as plan),
  '019ed000-0000-7000-8000-000000000603'::uuid,
  'T-PLN-NEXT-06 a session finished ahead of its day gives way to the one after it');

update planning.planned_sessions
set status = 'cancelled'
where id = '019ed000-0000-7000-8000-000000000603';

select is(
  (select plan.next_session
   from planning.read_week_plan('019ed000-0000-7000-8000-000000000001', 'America/Bogota') as plan),
  null::jsonb,
  'T-PLN-NEXT-07 and a cancelled session is never what comes next');

-- Two sessions the first week moved to one day share an instant.
insert into planning.planned_sessions (
  id, assignment_id, person_id, template_version_id, program_day, week_starts_on,
  scheduled_at, timezone
)
select tied.id, :'assignment_id'::uuid, '019ed000-0000-7000-8000-000000000001',
       tied.template_version_id, tied.program_day,
       date_trunc('week', ahead.day::timestamp)::date,
       ahead.day::timestamp at time zone 'America/Bogota',
       'America/Bogota'
from (select (clock_timestamp() at time zone 'America/Bogota')::date + 3 as day) as ahead
cross join (
  values
    ('019ed000-0000-7000-8000-000000000604'::uuid, :'leg_version_id'::uuid, 5::smallint),
    ('019ed000-0000-7000-8000-000000000605'::uuid, :'push_version_id'::uuid, 2::smallint)
) as tied(id, template_version_id, program_day);

select is(
  (select plan.next_session->>'title'
   from planning.read_week_plan('019ed000-0000-7000-8000-000000000001', 'America/Bogota') as plan),
  'Empuje',
  'T-PLN-NEXT-12 of two sessions on one instant, the earlier programme day comes next');

-- A programme without an end: a cycle of two weeks, «Pierna» then «Empuje» on Tuesday.
select (planning.create_my_program(
  '019ed000-0000-7000-8000-000000000001', 'Sin fin',
  'd1111111-1111-4111-8111-111111111121', extensions.uuid_generate_v7(),
  decode(repeat('21', 32), 'hex'))).program as open_program \gset
select (:'open_program'::jsonb->>'id') as open_program_id,
       (:'open_program'::jsonb->'draft'->>'etag') as open_etag0 \gset
select (planning.replace_my_program_draft(
  '019ed000-0000-7000-8000-000000000001', :'open_program_id'::uuid, :'open_etag0',
  ('{"title":"Sin fin","notes":null,"repeats_forever":true,"sessions":['
    || '{"position":1,"week":1,"day":1,"template_version_id":"' || :'leg_version_id' || '"},'
    || '{"position":2,"week":2,"day":2,"template_version_id":"' || :'push_version_id' || '"}]}')::jsonb,
  'd1111111-1111-4111-8111-111111111122', extensions.uuid_generate_v7(),
  decode(repeat('22', 32), 'hex'))).draft as open_draft \gset
select (:'open_draft'::jsonb->>'etag') as open_etag1 \gset
select (planning.publish_my_program(
  '019ed000-0000-7000-8000-000000000001', :'open_program_id'::uuid, :'open_etag1',
  'd1111111-1111-4111-8111-111111111123', extensions.uuid_generate_v7(),
  decode(repeat('23', 32), 'hex'))).version as open_published \gset
select (:'open_published'::jsonb->>'id') as open_version_id \gset

-- The first programme steps aside, so the week read is the endless one's.
update planning.program_assignments
set display_order = 9
where id = :'assignment_id'::uuid;

select planning.self_assign_program(
  '019ed000-0000-7000-8000-000000000001', :'open_version_id'::uuid, 'America/Bogota',
  'd1111111-1111-4111-8111-111111111124', extensions.uuid_generate_v7(),
  decode(repeat('24', 32), 'hex')) as open_assignment \gset

-- Whatever its first week planted is behind her: only the next planting is ahead.
update planning.planned_sessions
set status = 'cancelled'
where assignment_id = :'open_assignment'::uuid;

select is(
  (select plan.assignment_id
   from planning.read_week_plan('019ed000-0000-7000-8000-000000000001', 'America/Bogota') as plan),
  :'open_assignment'::uuid,
  'T-PLN-NEXT-08 the week read is the endless programme''s');

select is(
  (select plan.next_session - 'template_version_id'
   from planning.read_week_plan('019ed000-0000-7000-8000-000000000001', 'America/Bogota') as plan),
  jsonb_build_object(
    'planned_session_id', null,
    'title', 'Empuje',
    'scheduled_on',
    date_trunc('week', (clock_timestamp() at time zone 'America/Bogota'))::date + 8),
  'T-PLN-NEXT-09 past the planted week it names what the next planting puts first');

select is(
  (select count(*)::integer from planning.planned_sessions
    where assignment_id = :'open_assignment'::uuid
      and week_starts_on > date_trunc('week', (clock_timestamp() at time zone 'America/Bogota'))::date),
  0,
  'T-PLN-NEXT-10 and naming it plants nothing ahead of its week');

select * from finish();
rollback;
