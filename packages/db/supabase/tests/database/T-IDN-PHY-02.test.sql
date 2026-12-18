-- TECH-394 — a row rule reads who is asking inline, without a function call per row.
--
-- `access_control.person()`, `account()`, `actor_kind()` and `is_self()` carried
-- `set search_path`, and PostgreSQL never inlines a function with a `SET`: every row a
-- rule looked at paid a full call. One page of a hundred movements made about ten
-- thousand calls to `person()` alone, because the rules of the link tables check the
-- movement and the muscle again for every row.
--
-- The claim is physical, so it is counted rather than timed: `track_functions` counts
-- the calls of this transaction, and an inlined function makes none. What each one
-- answers is proven by the RLS tests across the suite, which run through all four.
--
-- The counts were written first and seen to fail with one call per row.

begin;

select plan(4);

-- Counted in this transaction only, and only for this test.
set local track_functions = 'all';

insert into identity.people (id, given_name, family_name)
values
  ('019f9500-0000-7000-8000-000000000001', 'Quien', 'Pregunta'),
  ('019f9500-0000-7000-8000-000000000002', 'Otra', 'Persona'),
  ('019f9500-0000-7000-8000-000000000003', 'Una', 'Más');

insert into catalog.muscles (id, code, name, region, body_slug, status, display_order)
values
  ('019f9500-0000-7000-8000-0000000000a1', 'test_inline_a', 'Músculo A', 'lower', 'quadriceps', 'published', 1),
  ('019f9500-0000-7000-8000-0000000000a2', 'test_inline_b', 'Músculo B', 'upper', 'chest', 'published', 2),
  ('019f9500-0000-7000-8000-0000000000a3', 'test_inline_c', 'Músculo C', 'upper', 'biceps', 'published', 3);

select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', '019f9500-0000-7000-8000-000000000001', true);

create function pg_temp.calls(fn regprocedure) returns bigint
language sql as $$ select coalesce(pg_stat_get_xact_function_calls(fn), 0) $$;

select pg_temp.calls('access_control.person()') as person_before,
       pg_temp.calls('access_control.is_self(uuid)') as self_before \gset

-- The muscles' rule asks `person() is not null` of every published row.
set local role allfit_owner;
select count(*) as muscles_seen from catalog.muscles
where id::text like '019f9500-%' \gset
reset role;

select is(
  pg_temp.calls('access_control.person()') - :person_before,
  0::bigint,
  'T-IDN-PHY-02 a rule that asks who is asking reads it inline, not once per row');

-- And it still filters: the three published muscles are visible to a person.
select is(:muscles_seen::integer, 3, 'T-IDN-PHY-03 and the rows it lets through are the same');

-- People's own rule is `is_self(id)`, asked of every row the runtime role scans.
set local role allfit_api;
select count(*) as people_seen from identity.people
where id::text like '019f9500-%' \gset
reset role;

select is(
  pg_temp.calls('access_control.is_self(uuid)') - :self_before,
  0::bigint,
  'T-IDN-PHY-04 and asking whether a row is the caller makes no call per row either');

select is(:people_seen::integer, 1, 'T-IDN-PHY-05 and she still sees herself and nobody else');

select * from finish();

rollback;
