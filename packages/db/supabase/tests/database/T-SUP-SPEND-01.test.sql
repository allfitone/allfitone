-- T-SUP-SPEND-01 — the Backoffice reads what the assistant spent (`HU-BO-041`, TECH-353).
--
-- Today, this month and the one before, by role and exact model, with what each role may spend
-- in a day. The day and the month are of UTC, as `intelligence.spend_days` counts them.
begin;

select plan(17);

create function pg_temp.id(n integer) returns uuid language sql immutable as $$
  select ('019f6600-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.today() returns date language sql as $$
  select (clock_timestamp() at time zone 'UTC')::date $$;
create function pg_temp.month() returns date language sql as $$
  select date_trunc('month', pg_temp.today())::date $$;
create function pg_temp.sonnet() returns text language sql immutable as $$
  select 'bedrock/us.anthropic.claude-sonnet-4-6' $$;

-- The team: 1 and 2 are the administrators of the ceremony, 3 is the one who reads, 4 is nobody.
insert into identity.people (id, given_name, family_name, status)
select pg_temp.id(n), 'Gasto', n::text, 'active' from generate_series(1, 4) as n;
insert into identity.access_accounts (id, provider, issuer, subject, person_id)
values
  (pg_temp.id(21), 'workos', 'https://issuer.test', 'one_spend', null),
  (pg_temp.id(22), 'workos', 'https://issuer.test', 'two_spend', null),
  (pg_temp.id(23), 'workos', 'https://issuer.test', 'three_spend', pg_temp.id(3)),
  (pg_temp.id(24), 'workos', 'https://issuer.test', 'four_spend', pg_temp.id(4));
select support.bootstrap_backoffice_administrators(
  pg_temp.id(1), 'one_spend', pg_temp.id(2), 'two_spend',
  'https://issuer.test', clock_timestamp() + interval '30 days', 'CEREMONY-SUP-SPEND-01');
insert into identity.access_sessions (
  id, access_account_id, provider_session_id, surface, token_hash, token_ciphertext,
  access_token_expires_at, assurance_level, authentication_method,
  assurance_verified_at, last_activity_at, absolute_expires_at)
select pg_temp.id(30 + n), pg_temp.id(20 + n), 'sid_spend_' || n, 'backoffice', decode(repeat('d' || n, 32), 'hex'),
  'v1.spend' || n, clock_timestamp() + interval '5 minutes', 2, 'password_totp',
  clock_timestamp(), clock_timestamp(), clock_timestamp() + interval '8 hours'
from unnest(array[1, 3, 4]) as n;
select support.assign_platform_role(
  pg_temp.id(1), pg_temp.id(31), pg_temp.id(3), 'allfit_admin',
  '019f6600-0000-7000-8000-000000000103', '019f6600-0000-7000-8000-000000000203', decode(repeat('75', 32), 'hex'));
select set_config('app.actor_kind', 'support', true), set_config('app.actor_person_id', pg_temp.id(3)::text, true);
delete from intelligence.spend_days;
insert into intelligence.model_catalog (model, vendor, takes_images, takes_tools, usd_input, usd_output)
values ('test/other', 'test', false, true, 1, 1);

create function pg_temp.read_it() returns jsonb language sql as $$
  select support.read_assistant_spend(pg_temp.id(3), pg_temp.id(33)) $$;
create function pg_temp.spends(p_day date, p_role text, p_model text, p_requests integer, p_micro bigint)
returns void language sql as $$
  insert into intelligence.spend_days (day, role, model, requests, cost_micro_usd)
  values (p_day, p_role, p_model, p_requests, p_micro)
  on conflict (day, role, model) do update
  set requests = spend_days.requests + excluded.requests, cost_micro_usd = spend_days.cost_micro_usd + excluded.cost_micro_usd $$;
create function pg_temp.figures(requests integer, day numeric, month numeric, before numeric) returns jsonb language sql as $$
  select jsonb_build_object('month_requests', requests, 'today_usd', day, 'month_usd', month, 'previous_month_usd', before) $$;

-- ---------------------------------------------------------------------------
-- Who reads
-- ---------------------------------------------------------------------------

select throws_ok($$ select support.read_assistant_spend(pg_temp.id(4), pg_temp.id(34)) $$, '42501', null,
  'T-SUP-SPEND-01 somebody without the duty does not read it');
select throws_ok($$ select support.read_assistant_spend(pg_temp.id(3), pg_temp.id(34)) $$, '42501', null,
  'T-SUP-SPEND-02 nor with the session of another');
select ok(has_function_privilege('allfit_api', 'support.read_assistant_spend(uuid, uuid)', 'execute')
  and not has_function_privilege('allfit_assistant', 'support.read_assistant_spend(uuid, uuid)', 'execute')
  and not has_function_privilege('public', 'support.read_assistant_spend(uuid, uuid)', 'execute'),
  'T-SUP-SPEND-03 only the API executes it');

-- ---------------------------------------------------------------------------
-- Before anything was spent
-- ---------------------------------------------------------------------------

select is(pg_temp.read_it() - 'generated_at' - 'ceilings', jsonb_build_object(
  'day', pg_temp.today(), 'month_starts_on', pg_temp.month(),
  'previous_month_starts_on', (pg_temp.month() - interval '1 month')::date,
  'total', pg_temp.figures(0, 0, 0, 0), 'lines', '[]'::jsonb),
  'T-SUP-SPEND-04 it says its day and its months, a total of zero and no line');
select is(pg_temp.read_it() -> 'ceilings', '[
  {"role": "food-recognition", "today_usd": 0, "usd_a_day": null},
  {"role": "meal-suggestion", "today_usd": 0, "usd_a_day": 5.00},
  {"role": "signal-response", "today_usd": 0, "usd_a_day": 5.00},
  {"role": "weekly-summary", "today_usd": 0, "usd_a_day": null}]'::jsonb,
  'T-SUP-SPEND-05 every role has its ceiling, and nothing stops a photo nor the weekly summary');

-- ---------------------------------------------------------------------------
-- Two months of it
-- ---------------------------------------------------------------------------

select pg_temp.spends(pg_temp.today(), 'weekly-summary', pg_temp.sonnet(), 2, 15800),
       pg_temp.spends(pg_temp.month(), 'weekly-summary', pg_temp.sonnet(), 1, 7900),
       pg_temp.spends(pg_temp.month() - 1, 'weekly-summary', pg_temp.sonnet(), 4, 31600),
       pg_temp.spends((pg_temp.month() - interval '1 month')::date, 'weekly-summary', pg_temp.sonnet(), 1, 8),
       pg_temp.spends(pg_temp.month() - 1, 'signal-response', 'test/other', 9, 2500000),
       pg_temp.spends(pg_temp.today(), 'signal-response', pg_temp.sonnet(), 30, 1200000),
       pg_temp.spends(pg_temp.today(), 'signal-response', 'test/other', 1, 40),
       pg_temp.spends((pg_temp.month() - interval '1 month')::date - 1, 'signal-response', pg_temp.sonnet(), 99, 99000000),
       pg_temp.spends(pg_temp.today() + 1, 'signal-response', pg_temp.sonnet(), 77, 77000000);

-- The first day of a month, today and the start of the month are one day.
create function pg_temp.first() returns boolean language sql as $$ select pg_temp.today() = pg_temp.month() $$;
select is(pg_temp.read_it() -> 'total',
  pg_temp.figures(34, case when pg_temp.first() then 1.223740 else 1.215840 end, 1.223740, 2.531608),
  'T-SUP-SPEND-06 the total is of the two months and of no other day');
select is(jsonb_array_length(pg_temp.read_it() -> 'lines'), 3, 'T-SUP-SPEND-07 a line for each role and model');
select is(pg_temp.read_it() #> '{lines,0}',
  pg_temp.figures(30, 1.2, 1.2, 0) || jsonb_build_object('role', 'signal-response', 'model', pg_temp.sonnet()),
  'T-SUP-SPEND-08 what spent the most this month first, by its exact model');
select is(pg_temp.read_it() #> '{lines,1}',
  pg_temp.figures(3, case when pg_temp.first() then 0.0237 else 0.0158 end, 0.0237, 0.031608)
    || jsonb_build_object('role', 'weekly-summary', 'model', pg_temp.sonnet()),
  'T-SUP-SPEND-09 the last day of the month before is of the month before');
select is(pg_temp.read_it() #> '{lines,2}',
  pg_temp.figures(1, 0.00004, 0.00004, 2.5) || '{"role": "signal-response", "model": "test/other"}',
  'T-SUP-SPEND-10 what costs less than a cent is not rounded to nothing');
select is(pg_temp.read_it() #> '{ceilings,2}', '{"role": "signal-response", "today_usd": 1.20004, "usd_a_day": 5.00}'::jsonb,
  'T-SUP-SPEND-11 a ceiling is measured against all the models of its role');

update intelligence.model_roles set usd_a_day = 2.5 where role = 'signal-response';
select is(pg_temp.read_it() #>> '{ceilings,2,usd_a_day}', '2.50', 'T-SUP-SPEND-12 the ceiling is the one in force');

-- ---------------------------------------------------------------------------
-- What the scope opens
-- ---------------------------------------------------------------------------

select pg_temp.first()::integer as first_of_month \gset
create function pg_temp.lines_seen() returns integer language sql as $$ select count(*)::integer from intelligence.spend_days $$;
grant execute on function pg_temp.lines_seen() to allfit_owner;
set local role allfit_owner;
select is(pg_temp.lines_seen(), 0, 'T-SUP-SPEND-13 without the scope the table shows no line');
select access_control.open_contract_scope('assistant_figures', pg_temp.id(3));
select is(pg_temp.lines_seen(), 0, 'T-SUP-SPEND-14 nor with the scope of the figures');
select access_control.open_contract_scope('assistant_spend', pg_temp.id(3));
-- On the first of a month its first day is today: two of the lines are one.
select is(pg_temp.lines_seen(), 9 - :first_of_month, 'T-SUP-SPEND-15 its own scope reads it');
select throws_ok($$ insert into intelligence.spend_days (day, role, model, requests, cost_micro_usd)
  values ('2020-01-01', 'signal-response', 'test/other', 1, 1) $$, '42501', null, 'T-SUP-SPEND-16 and writes nothing');
reset role;

select is((select count(*)::integer from privacy.access_events where actor_person_id = pg_temp.id(3)), 0,
  'T-SUP-SPEND-17 it is money, and leaves no line in the access log');

select * from finish();
rollback;
