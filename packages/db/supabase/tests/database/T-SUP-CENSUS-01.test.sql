-- T-SUP-CENSUS-01 — the Backoffice reads what the assistant's rules would open (`HU-BO-038`).
--
-- Sums only, and with fewer than five people behind them not even those. The reading also says
-- whether two weeks of census let the next phase start, and the days counted with thresholds
-- that are no longer in force do not count towards them.
--
-- The census is a table of days: this test empties it inside its transaction and writes its own.

begin;

select plan(27);

create function pg_temp.id(n integer) returns uuid language sql immutable as $$
  select ('019f6100-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid
$$;

insert into identity.people (id, given_name, family_name, status)
select pg_temp.id(n), 'Equipo', n::text, 'active' from generate_series(1, 4) as n;

insert into identity.access_accounts (id, provider, issuer, subject, person_id)
values
  (pg_temp.id(11), 'workos', 'https://issuer.test', 'one_census', null),
  (pg_temp.id(12), 'workos', 'https://issuer.test', 'two_census', null),
  (pg_temp.id(13), 'workos', 'https://issuer.test', 'three_census', pg_temp.id(3)),
  (pg_temp.id(14), 'workos', 'https://issuer.test', 'four_census', pg_temp.id(4));

select support.bootstrap_backoffice_administrators(
  pg_temp.id(1), 'one_census', pg_temp.id(2), 'two_census',
  'https://issuer.test', clock_timestamp() + interval '30 days', 'CEREMONY-SUP-CENSUS-01');

insert into identity.access_sessions (
  id, access_account_id, provider_session_id, surface, token_hash, token_ciphertext,
  access_token_expires_at, assurance_level, authentication_method,
  assurance_verified_at, last_activity_at, absolute_expires_at)
select pg_temp.id(20 + n), pg_temp.id(10 + n), 'sid_census_' || n, 'backoffice', decode(repeat('e' || n, 32), 'hex'),
  'v1.census' || n, clock_timestamp() + interval '5 minutes', 2, 'password_totp',
  clock_timestamp(), clock_timestamp(), clock_timestamp() + interval '8 hours'
from unnest(array[1, 3, 4]) as n;

select support.assign_platform_role(
  pg_temp.id(1), pg_temp.id(21), pg_temp.id(3), 'allfit_admin',
  '019f6100-0000-7000-8000-000000000103', '019f6100-0000-7000-8000-000000000203', decode(repeat('71', 32), 'hex'));

select set_config('app.actor_kind', 'support', true), set_config('app.actor_person_id', pg_temp.id(3)::text, true);

create function pg_temp.read_it() returns jsonb language sql as $$
  select support.read_signal_census(pg_temp.id(3), pg_temp.id(23))
$$;
create function pg_temp.rule(p_kind text) returns jsonb language sql as $$
  select entry from jsonb_array_elements(pg_temp.read_it() -> 'rules') as entry where entry ->> 'kind' = p_kind
$$;
create function pg_temp.today() returns date language sql as $$
  select (clock_timestamp() at time zone 'America/Bogota')::date
$$;

-- Days `p_from` to `p_to` back, each with the same sums. Every rule holds for nobody but the
-- one named, which opened for `p_week` people in the week.
create function pg_temp.census(p_from integer, p_to integer, p_people integer, p_opened integer,
  p_kind text default 'missed-sessions', p_week integer default 1, p_version integer default null) returns void
language sql as $$
  insert into intelligence.signal_census (census_on, kind, rule_version, people_evaluated, people_active,
    people_open, signals_opened, signals_opened_week, people_opened_week, most_opened_week)
  select pg_temp.today() - back, rule.kind, rule.version, p_people, p_people,
    case when rule.kind in ('any', p_kind) then least(p_week, p_people) else 0 end,
    case when rule.kind in ('any', p_kind) then p_opened else 0 end,
    case when rule.kind in ('any', p_kind) then p_opened * 7 else 0 end,
    case when rule.kind in ('any', p_kind) then least(p_week, p_people) else 0 end,
    case when rule.kind in ('any', p_kind) then 1 else 0 end
  from generate_series(p_from, p_to) as back
  cross join (
    select published.kind, coalesce(p_version, max(published.version)) as version
    from intelligence.signal_rules as published group by published.kind
    union all select 'any', 0) as rule
$$;

delete from intelligence.signal_census;

-- ---------------------------------------------------------------------------
-- Who reads it
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ select support.read_signal_census(pg_temp.id(4), pg_temp.id(24)) $$, '42501', null,
  'a Backoffice session without the admin role does not read the census');
select throws_ok(
  $$ select support.read_signal_census(pg_temp.id(3), pg_temp.id(21)) $$, '42501', null,
  'nor does an admin through the session of somebody else');
select ok(has_function_privilege('allfit_api', 'support.read_signal_census(uuid, uuid)', 'execute'),
  'the API may ask for it');
select ok(not has_function_privilege('allfit_assistant', 'support.read_signal_census(uuid, uuid)', 'execute'),
  'the assistant may not');
select ok(not has_table_privilege('allfit_api', 'intelligence.signal_census', 'select'),
  'and nobody reads the table around it');

-- ---------------------------------------------------------------------------
-- Before there is anything
-- ---------------------------------------------------------------------------

select is(pg_temp.read_it() -> 'days', '[]'::jsonb, 'with no census there are no days');
select is(pg_temp.read_it() #>> '{summary,verdict}', 'waiting', 'and nothing to judge');
select is(jsonb_array_length(pg_temp.read_it() -> 'rules'), 6, 'the six rules are there with their thresholds');
select is(pg_temp.rule('missed-sessions') -> 'thresholds', '{"idle_days": 7, "idle_days_most": 28, "sessions_in_a_row": 2}'::jsonb,
  'the ones in force');

-- ---------------------------------------------------------------------------
-- A small group is withheld, nobody at all is a zero
-- ---------------------------------------------------------------------------

select pg_temp.census(2, 2, 0, 0), pg_temp.census(1, 1, 4, 3);

select is(pg_temp.read_it() #>> '{days,0,availability}', 'below_threshold', 'four people are too few to publish');
select is(pg_temp.read_it() #> '{days,0,people_evaluated}', 'null'::jsonb, 'not even how many they were');
select is(pg_temp.read_it() #> '{days,0,signals_opened}', 'null'::jsonb, 'nor what would open for them');
select is(pg_temp.read_it() #>> '{days,1,availability}', 'available', 'a day with nobody is a day measured');
select is(pg_temp.read_it() #>> '{days,1,people_evaluated}', '0', 'and it reads zero');
select is(pg_temp.read_it() #>> '{summary,days_counted}', '0', 'neither counts towards the two weeks');
select is(pg_temp.rule('missed-sessions') -> 'signals_per_person_week', 'null'::jsonb,
  'and no rule gets a figure from them');

-- ---------------------------------------------------------------------------
-- Two weeks
-- ---------------------------------------------------------------------------

delete from intelligence.signal_census;
select pg_temp.census(2, 20, 20, 4, 'missed-sessions', 5);

-- Four signals a day among twenty people are 1.4 per person and week; five of twenty, one in four.
select is(jsonb_array_length(pg_temp.read_it() -> 'days'), 14, 'the last fourteen days are read');
select is(pg_temp.read_it() #>> '{days,0,census_on}', (pg_temp.today() - 2)::text, 'the newest first');
select is(pg_temp.read_it() -> 'summary',
  '{"days_counted": 14, "signals_per_person_week": 1.40, "verdict": "met"}'::jsonb,
  'fourteen days under three signals per person and week let the phase end');
select is(pg_temp.rule('missed-sessions') - 'thresholds',
  '{"kind": "missed-sessions", "rule_version": 1, "people_open": 5, "signals_per_person_week": 1.40,
    "people_share_most": 0.250, "verdict": "met"}'::jsonb,
  'a rule that opens for exactly one person in four is within the limit');

delete from intelligence.signal_census where census_on = pg_temp.today() - 2;
select pg_temp.census(2, 2, 20, 4, 'missed-sessions', 6);
select is(pg_temp.rule('missed-sessions') ->> 'verdict', 'exceeded', 'one week over one person in four is over it');
select is(pg_temp.read_it() #>> '{summary,verdict}', 'exceeded', 'and one rule over it holds the phase');
select is(pg_temp.rule('progress') ->> 'verdict', 'met', 'the others stay as they were');

delete from intelligence.signal_census;
select pg_temp.census(1, 14, 10, 5, 'progress', 1);
select is(pg_temp.read_it() -> 'summary',
  '{"days_counted": 14, "signals_per_person_week": 3.50, "verdict": "exceeded"}'::jsonb,
  'more than three signals per person and week hold it too');

-- ---------------------------------------------------------------------------
-- New thresholds start the two weeks again
-- ---------------------------------------------------------------------------

insert into intelligence.signal_rules (kind, version, parameter, value)
values ('plan-ending', 2, 'days_left', 5);
select is(pg_temp.read_it() #>> '{summary,days_counted}', '0', 'days measured with the old thresholds do not count');
select is(pg_temp.read_it() #>> '{days,0,counts}', 'false', 'and each says so');
select is(pg_temp.rule('plan-ending') -> 'thresholds', '{"days_left": 5}'::jsonb, 'the rule shows the new ones');

select * from finish();

rollback;
