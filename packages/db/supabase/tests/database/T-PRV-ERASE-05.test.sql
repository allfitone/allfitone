-- T-PRV-ERASE-05 — OP-PRV-008, whole account: what a gym did with her plan goes too.
--
-- The other erasure files erase people who train alone. Ana trains at a gym: Camilo gave
-- her a programme, the gym manages it, he moved one of its sessions and adjusted a step
-- by hand. Each of those leaves a row about her that is history and refuses to be deleted:
-- the period the gym manages the assignment for, and the adjustment. Her erasure deletes
-- them, and nothing else may. Bruno trains there too, with the same rows, and keeps his.
begin;

select plan(11);

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019f7900-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;

set local session_replication_role = replica;
insert into identity.people (id, given_name, family_name, status) values
  (pg_temp.id('001', 1), 'Ana', 'Alumna', 'active'), (pg_temp.id('001', 2), 'Bruno', 'Vecino', 'active'),
  (pg_temp.id('001', 11), 'Camilo', 'Coach', 'active');
insert into organizations.organizations (id, type_code, display_name, responsible_party)
values (pg_temp.id('002', 1), 'gym', 'Gimnasio del plan',
  '{"party_kind":"legal_entity","party_name":"Gimnasio del plan SAS","purpose":"studio_operations"}');
insert into organizations.organization_memberships (id, organization_id, person_id, status)
values (pg_temp.id('003', 11), pg_temp.id('002', 1), pg_temp.id('001', 11), 'active');
insert into organizations.membership_roles (membership_id, role_code) values (pg_temp.id('003', 11), 'coach');
insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
select pg_temp.id('004', who), pg_temp.id('001', who), pg_temp.id('002', 1), 'active', clock_timestamp() - interval '60 days'
from generate_series(1, 2) as who;
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status)
select pg_temp.id('005', who), pg_temp.id('004', who), pg_temp.id('001', who), pg_temp.id('002', 1), pg_temp.id('003', 11),
       'holder', 'active'
from generate_series(1, 2) as who;

-- The gym's routine, one step of four sets of eight, in a programme of four weeks.
insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, owner_person_id, status)
values (pg_temp.id('006', 1), 'test_strength', 'Press del plan', 'press del plan', 'global', null, 'published');
insert into planning.session_templates (id, content_scope, owner_organization_id, author_person_id, discipline_code, status)
values (pg_temp.id('007', 1), 'organization', pg_temp.id('002', 1), pg_temp.id('001', 11), 'test_strength', 'published');
insert into planning.session_template_versions (id, template_id, version_number, discipline_code, activity_type_id, title, content_hash)
values (pg_temp.id('007', 2), pg_temp.id('007', 1), 1, 'test_strength', '019c0000-0000-7000-8000-000000000011', 'Fuerza',
  decode(repeat('e1', 32), 'hex'));
insert into planning.planned_steps (id, template_version_id, position, movement_id)
values (pg_temp.id('007', 3), pg_temp.id('007', 2), 1, pg_temp.id('006', 1));
insert into planning.strength_targets (planned_step_id, target_sets, target_reps)
values (pg_temp.id('007', 3), 4, 8);
insert into planning.programs (id, content_scope, owner_organization_id, author_person_id, status)
values (pg_temp.id('008', 1), 'organization', pg_temp.id('002', 1), pg_temp.id('001', 11), 'published');
insert into planning.program_versions (id, program_id, version_number, title, content_hash, status, repeats_forever)
values (pg_temp.id('008', 2), pg_temp.id('008', 1), 1, 'Cuatro semanas', decode(repeat('e2', 32), 'hex'), 'published', false);
insert into planning.program_version_sessions (program_version_id, template_version_id, position, week, day)
select pg_temp.id('008', 2), pg_temp.id('007', 2), n, n, 1 from generate_series(1, 4) as n;

-- Each of them: the assignment, the period the gym manages it for, a session he moved and a step he adjusted.
insert into planning.program_assignments (id, person_id, program_version_id, origin_relationship_id, lifecycle, starts_on, timezone, display_order)
select pg_temp.id('009', who), pg_temp.id('001', who), pg_temp.id('008', 2), pg_temp.id('004', who), 'active',
       date_trunc('week', current_date)::date, 'UTC', 1
from generate_series(1, 2) as who;
insert into planning.assignment_management_periods (assignment_id, person_id, relationship_id)
select pg_temp.id('009', who), pg_temp.id('001', who), pg_temp.id('004', who) from generate_series(1, 2) as who;
insert into planning.planned_sessions (id, assignment_id, person_id, template_version_id, scheduled_at, timezone, week_starts_on, program_day)
select pg_temp.id('010', who), pg_temp.id('009', who), pg_temp.id('001', who), pg_temp.id('007', 2),
       date_trunc('week', now()) + interval '6 days 7 hours', 'UTC', date_trunc('week', current_date)::date, 1
from generate_series(1, 2) as who;
insert into planning.planned_session_reschedules (
  planned_session_id, person_id, assignment_id, relationship_id, moved_from, moved_to, rescheduled_by_membership_id)
select pg_temp.id('010', who), pg_temp.id('001', who), pg_temp.id('009', who), pg_temp.id('004', who),
       date_trunc('week', now()) + interval '5 days 7 hours', date_trunc('week', now()) + interval '6 days 7 hours', pg_temp.id('003', 11)
from generate_series(1, 2) as who;
insert into planning.prescription_revisions (
  id, assignment_id, person_id, planned_step_id, override_kind, value_integer, created_by_assignment_id)
select pg_temp.id('011', who), pg_temp.id('009', who), pg_temp.id('001', who), pg_temp.id('007', 3), 'target_reps', 10, pg_temp.id('005', who)
from generate_series(1, 2) as who;
set local session_replication_role = origin;

-- How many rows of her plan are left, by table.
create function pg_temp.plan_of(who integer) returns jsonb language sql as $$
  select jsonb_build_object(
    'assignments', (select count(*) from planning.program_assignments where person_id = pg_temp.id('001', who)),
    'periods', (select count(*) from planning.assignment_management_periods where person_id = pg_temp.id('001', who)),
    'sessions', (select count(*) from planning.planned_sessions where person_id = pg_temp.id('001', who)),
    'moves', (select count(*) from planning.planned_session_reschedules where person_id = pg_temp.id('001', who)),
    'adjustments', (select count(*) from planning.prescription_revisions where person_id = pg_temp.id('001', who))) $$;
select is(pg_temp.plan_of(1), '{"assignments": 1, "periods": 1, "sessions": 1, "moves": 1, "adjustments": 1}'::jsonb,
  'T-PRV-ERASE-05 Ana has a plan the gym manages, a session it moved and a step it adjusted');

-- Outside an erasure they are history, as they always were.
select throws_ok(
  format($$ delete from planning.prescription_revisions where id = %L $$, pg_temp.id('011', 1)),
  '23514', 'a prescription revision is history and is never rewritten',
  'T-PRV-ERASE-05 outside an erasure an adjustment cannot be deleted');
select throws_ok(
  format($$ delete from planning.assignment_management_periods where person_id = %L $$, pg_temp.id('001', 1)),
  '23514', 'a management period only ever closes',
  'T-PRV-ERASE-05 outside an erasure a management period cannot be deleted');

select set_config('app.actor_kind', 'person', true),
       set_config('app.actor_person_id', pg_temp.id('001', 1)::text, true),
       set_config('app.request_id', gen_random_uuid()::text, true);
select lives_ok(
  format($$ select * from identity.erase_my_account(%L, 'a3980000-0000-4000-8000-000000000051',
    '01a39800-0000-7000-8000-000000000751', decode(repeat('b9', 32), 'hex')) $$, pg_temp.id('001', 1)),
  'T-PRV-ERASE-05 she erases an account a gym planned for');
select is(pg_temp.plan_of(1), '{"assignments": 0, "periods": 0, "sessions": 0, "moves": 0, "adjustments": 0}'::jsonb,
  'T-PRV-ERASE-05 nothing of her plan is left, nor of what the gym did with it');
select is((select status::text from relationships.service_relationships where id = pg_temp.id('004', 1)), 'terminated',
  'T-PRV-ERASE-05 what she had with the gym ended');
select is(pg_temp.plan_of(2), '{"assignments": 1, "periods": 1, "sessions": 1, "moves": 1, "adjustments": 1}'::jsonb,
  'T-PRV-ERASE-05 her neighbour keeps his plan and what the gym did with it');
select is((select count(*) from planning.program_versions where id = pg_temp.id('008', 2))
          + (select count(*) from planning.planned_steps where id = pg_temp.id('007', 3)), 2::bigint,
  'T-PRV-ERASE-05 and the gym keeps its programme and its routine');

-- Inside one, only a delete goes through: what is left of somebody else is still not rewritten.
select throws_ok(
  format($$ update planning.prescription_revisions set value_integer = 12 where id = %L $$, pg_temp.id('011', 2)),
  '23514', 'a prescription revision is history and is never rewritten',
  'T-PRV-ERASE-05 an adjustment is not rewritten, not even while an account is erased');
select throws_ok(
  format($$ update planning.assignment_management_periods set started_at = started_at - interval '1 day' where person_id = %L $$,
    pg_temp.id('001', 2)),
  '23514', 'a management period only ever closes',
  'T-PRV-ERASE-05 a management period still only closes');
select lives_ok(
  format($$ update planning.assignment_management_periods set ended_at = clock_timestamp(), end_reason = 'relationship_ended'
    where person_id = %L $$, pg_temp.id('001', 2)),
  'T-PRV-ERASE-05 and closing one is what it always allowed');

select * from finish();
rollback;
