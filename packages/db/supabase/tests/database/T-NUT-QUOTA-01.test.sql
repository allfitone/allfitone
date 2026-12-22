-- T-NUT-QUOTA-01 — thirty meal recognitions per account in any 24 hours (TECH-405).
--
-- Each recognition sends a photo to a model that is paid per call, and the plan alone did
-- not bound it: one account with a script could run the bill up. `claim_recognition`
-- counts the person's last 24 hours, claims one or answers how many seconds until one
-- frees up, and keeps no more history than that window. Written before the migration.

begin;

select plan(9);

insert into identity.people (id, given_name, family_name, status)
values
  ('019efa00-0000-7000-8000-000000000001', 'Quien', 'Fotografia', 'active'),
  ('019efa00-0000-7000-8000-000000000002', 'La', 'Vecina', 'active'),
  ('019efa00-0000-7000-8000-000000000003', 'Quien', 'Volvio', 'active'),
  ('019efa00-0000-7000-8000-000000000004', 'Quien', 'Espera', 'active');

create function pg_temp.as_person(p_person uuid)
returns void
language sql
as $fn$
  select set_config('app.actor_kind', 'person', true);
  select set_config('app.actor_person_id', p_person::text, true);
$fn$;

create function pg_temp.claims(p_person uuid, p_times integer)
returns integer[]
language plpgsql
as $fn$
declare
  answers integer[] := '{}';
begin
  perform pg_temp.as_person(p_person);
  for i in 1..p_times loop
    answers := answers || nutrition.claim_recognition(p_person);
  end loop;
  return answers;
end
$fn$;

create function pg_temp.kept(p_person uuid)
returns integer
language sql
as $fn$
  select count(*)::integer from nutrition.meal_recognitions where person_id = p_person
$fn$;

select is(
  pg_temp.claims('019efa00-0000-7000-8000-000000000001', 30),
  array_fill(0, array[30]),
  'T-NUT-QUOTA-01 thirty recognitions in a day are claimed');

select cmp_ok(
  (pg_temp.claims('019efa00-0000-7000-8000-000000000001', 1))[1], '>', 0,
  'T-NUT-QUOTA-02 the thirty-first answers how long to wait instead');

select is(pg_temp.kept('019efa00-0000-7000-8000-000000000001'), 30,
  'T-NUT-QUOTA-03 and is not counted: no photo went to the model');

select is(
  pg_temp.claims('019efa00-0000-7000-8000-000000000002', 1),
  array[0],
  'T-NUT-QUOTA-04 another account has its own thirty');

-- Thirty from yesterday no longer count, and they are not kept.
insert into nutrition.meal_recognitions (person_id, recognized_at)
select '019efa00-0000-7000-8000-000000000003', clock_timestamp() - interval '25 hours'
from generate_series(1, 30);
select is(
  pg_temp.claims('019efa00-0000-7000-8000-000000000003', 1),
  array[0],
  'T-NUT-QUOTA-05 recognitions older than 24 hours do not count');
select is(pg_temp.kept('019efa00-0000-7000-8000-000000000003'), 1,
  'T-NUT-QUOTA-06 and are dropped, so the table holds one window per account');

-- Thirty taken 23 hours ago: the next frees up in about an hour.
insert into nutrition.meal_recognitions (person_id, recognized_at)
select '019efa00-0000-7000-8000-000000000004', clock_timestamp() - interval '23 hours'
from generate_series(1, 30);
select ok(
  (pg_temp.claims('019efa00-0000-7000-8000-000000000004', 1))[1] between 3500 and 3601,
  'T-NUT-QUOTA-07 the wait is until the oldest leaves the window');

select pg_temp.as_person('019efa00-0000-7000-8000-000000000002');
select throws_ok(
  $$ select nutrition.claim_recognition('019efa00-0000-7000-8000-000000000001') $$,
  '42501', null, 'T-NUT-QUOTA-08 only the person asking claims, and only her own');

set local role allfit_api;
select throws_ok(
  $$ select count(*) from nutrition.meal_recognitions $$,
  '42501', null, 'T-NUT-QUOTA-09 the API reaches the count only through the function');

select * from finish();

rollback;
