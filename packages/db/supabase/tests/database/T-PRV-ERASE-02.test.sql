-- T-PRV-ERASE-02 — OP-PRV-008, whole account: what she built goes too (TECH-398).
--
-- T-PRV-ERASE-01 counts the records a person makes by using the app. This file counts what
-- she built: her own movement, a routine and a program published from it, the assignment
-- that put it on her calendar, and a nutrition goal with its decision. Each of those sits
-- behind a guard that refuses deletes, and each is deleted here. Next to hers sits
-- somebody else's published program, which must survive the erasure and, outside one, must
-- still refuse to be deleted at all.

begin;

select plan(9);

insert into identity.people (id, given_name, family_name, status)
values
  ('01a39800-0000-7000-8000-000000000021', 'Paula', 'Constructora', 'active'),
  ('01a39800-0000-7000-8000-000000000022', 'Otro', 'Autor', 'active');

-- Her movement, routine and program; the same shape for the other person.
insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, owner_person_id)
values ('01a39800-0000-7000-8000-000000000801', 'test_strength', 'Mi sentadilla', 'mi sentadilla',
  'person', '01a39800-0000-7000-8000-000000000021');

insert into planning.session_templates (id, discipline_code, content_scope, owner_person_id, author_person_id)
values
  ('01a39800-0000-7000-8000-000000000811', 'test_strength', 'person',
    '01a39800-0000-7000-8000-000000000021', '01a39800-0000-7000-8000-000000000021'),
  ('01a39800-0000-7000-8000-000000000812', 'test_strength', 'person',
    '01a39800-0000-7000-8000-000000000022', '01a39800-0000-7000-8000-000000000022');
insert into planning.session_template_versions (
  id, template_id, version_number, discipline_code, activity_type_id, title, content_hash, status, published_at
) values
  ('01a39800-0000-7000-8000-000000000821', '01a39800-0000-7000-8000-000000000811', 1, 'test_strength',
    '019c0000-0000-7000-8000-000000000011', 'Pierna', decode(repeat('c1', 32), 'hex'),
    'published', clock_timestamp()),
  ('01a39800-0000-7000-8000-000000000822', '01a39800-0000-7000-8000-000000000812', 1, 'test_strength',
    '019c0000-0000-7000-8000-000000000011', 'Torso', decode(repeat('c2', 32), 'hex'),
    'published', clock_timestamp());
insert into planning.planned_steps (template_version_id, position, movement_id)
values ('01a39800-0000-7000-8000-000000000821', 1, '01a39800-0000-7000-8000-000000000801');

insert into planning.programs (id, content_scope, owner_person_id, author_person_id)
values
  ('01a39800-0000-7000-8000-000000000831', 'person',
    '01a39800-0000-7000-8000-000000000021', '01a39800-0000-7000-8000-000000000021'),
  ('01a39800-0000-7000-8000-000000000832', 'person',
    '01a39800-0000-7000-8000-000000000022', '01a39800-0000-7000-8000-000000000022');
insert into planning.program_versions (id, program_id, version_number, title, content_hash, status, published_at)
values
  ('01a39800-0000-7000-8000-000000000841', '01a39800-0000-7000-8000-000000000831', 1, 'Mi plan',
    decode(repeat('d1', 32), 'hex'), 'published', clock_timestamp()),
  ('01a39800-0000-7000-8000-000000000842', '01a39800-0000-7000-8000-000000000832', 1, 'Su plan',
    decode(repeat('d2', 32), 'hex'), 'published', clock_timestamp());
insert into planning.program_version_sessions (program_version_id, template_version_id, position, week, day)
values
  ('01a39800-0000-7000-8000-000000000841', '01a39800-0000-7000-8000-000000000821', 1, 1, 1),
  ('01a39800-0000-7000-8000-000000000842', '01a39800-0000-7000-8000-000000000822', 1, 1, 1);

insert into planning.program_assignments (person_id, program_version_id, lifecycle, starts_on, timezone, display_order)
values ('01a39800-0000-7000-8000-000000000021', '01a39800-0000-7000-8000-000000000841',
  'personal', current_date, 'America/Bogota', 1);

-- Her own nutrition goal, and her decision on it.
insert into nutrition.goal_sets (id, person_id)
values ('01a39800-0000-7000-8000-000000000851', '01a39800-0000-7000-8000-000000000021');
insert into nutrition.goal_versions (id, goal_set_id, person_id, version_number, origin, status, author_person_id)
values ('01a39800-0000-7000-8000-000000000852', '01a39800-0000-7000-8000-000000000851',
  '01a39800-0000-7000-8000-000000000021', 1, 'self', 'active', '01a39800-0000-7000-8000-000000000021');
insert into nutrition.goal_decisions (id, goal_version_id, person_id, decision)
values ('01a39800-0000-7000-8000-000000000853', '01a39800-0000-7000-8000-000000000852',
  '01a39800-0000-7000-8000-000000000021', 'accepted');

-- Outside an erasure, published content and a decision are what they were.
select throws_ok(
  $$ delete from planning.program_versions where id = '01a39800-0000-7000-8000-000000000842' $$,
  '55000', 'published content is immutable',
  'outside an erasure a published version cannot be deleted'
);
select throws_ok(
  $$ delete from nutrition.goal_decisions where id = '01a39800-0000-7000-8000-000000000853' $$,
  '42501', 'a goal decision is never rewritten',
  'outside an erasure a goal decision cannot be deleted'
);

select set_config('app.actor_kind', 'person', true),
       set_config('app.actor_person_id', '01a39800-0000-7000-8000-000000000021', true),
       set_config('app.request_id', gen_random_uuid()::text, true);

select lives_ok(
  $$ select * from identity.erase_my_account('01a39800-0000-7000-8000-000000000021',
    'a3980000-0000-4000-8000-000000000021', '01a39800-0000-7000-8000-000000000721',
    decode(repeat('b6', 32), 'hex')) $$,
  'she erases an account with a program, a routine, a movement and a goal'
);

select is(
  (select count(*) from planning.programs where owner_person_id = '01a39800-0000-7000-8000-000000000021')
  + (select count(*) from planning.program_versions where id = '01a39800-0000-7000-8000-000000000841'),
  0::bigint, 'her program and its published version are gone');
select is(
  (select count(*) from planning.session_templates where owner_person_id = '01a39800-0000-7000-8000-000000000021')
  + (select count(*) from planning.planned_steps where template_version_id = '01a39800-0000-7000-8000-000000000821'),
  0::bigint, 'her routine and its steps are gone');
select is(
  (select count(*) from planning.program_assignments where person_id = '01a39800-0000-7000-8000-000000000021'),
  0::bigint, 'nothing is left on her calendar');
select is(
  (select count(*) from catalog.movements where owner_person_id = '01a39800-0000-7000-8000-000000000021'),
  0::bigint, 'her own movement is gone');
select is(
  (select count(*) from nutrition.goal_sets where person_id = '01a39800-0000-7000-8000-000000000021')
  + (select count(*) from nutrition.goal_decisions where person_id = '01a39800-0000-7000-8000-000000000021'),
  0::bigint, 'her goal and her decision on it are gone');
select is(
  (select count(*) from planning.program_versions where id = '01a39800-0000-7000-8000-000000000842')
  + (select count(*) from planning.session_template_versions where id = '01a39800-0000-7000-8000-000000000822'),
  2::bigint, 'somebody else''s published program and routine are untouched');

select * from finish();
rollback;
