-- The daily count of what each rule would open (ADR-057, decision 3; TECH-346).
--
-- Sums only, over the people with Allfit Pro. It runs with the assistant `off`: it tells
-- nobody anything, and it is what has to run before anything else does.
begin;

select plan(18);

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019f5d00-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid
$$;

insert into identity.people (id, given_name, family_name, status)
select pg_temp.id('001', n), 'Persona', n::text, 'active' from generate_series(1, 5) as n;

insert into identity.people (id, given_name, family_name, status)
select pg_temp.id('002', n), 'Equipo', n::text, 'active' from generate_series(1, 2) as n;

-- Allfit Pro on sale. 1 and 2 pay for it and 5 did until last month; 3 has it from her gym;
-- 4 has none.
insert into support.platform_duty_assignments (
  id, person_id, duty_code, actor_mode, reason_code, granted_by_person_id, valid_from, valid_to, status)
values (pg_temp.id('003', 1), pg_temp.id('002', 1), 'view_billing_metadata', 'A10', 'CASE-CENSUS',
  pg_temp.id('002', 2), clock_timestamp() - interval '1 day', clock_timestamp() + interval '30 days', 'active');
insert into payments.platform_plans (id, code, name, plan_kind, status, created_by_person_id, created_by_duty_assignment_id)
values (pg_temp.id('004', 1), 'pro', 'Pro', 'paid', 'published', pg_temp.id('002', 1), pg_temp.id('003', 1));
insert into payments.platform_plan_versions (
  id, platform_plan_id, plan_kind, version_number, amount_minor, currency_code, billing_period, status,
  proposed_by_person_id, proposed_by_duty_assignment_id, published_by_person_id, published_by_duty_assignment_id, published_at)
values (pg_temp.id('005', 1), pg_temp.id('004', 1), 'paid', 1, 990000, 'COP', 'month', 'published',
  pg_temp.id('002', 1), pg_temp.id('003', 1), pg_temp.id('002', 2), pg_temp.id('003', 1), clock_timestamp());
insert into payments.platform_store_products (store, product_id, platform_plan_version_id)
values ('google_play', 'allfit.pro.monthly.census', pg_temp.id('005', 1));
insert into payments.platform_subscriptions (
  person_id, platform_plan_version_id, store, store_product_id, store_subscription_ref, environment, status,
  auto_renews, current_period_end, last_observed_at)
select pg_temp.id('001', n), pg_temp.id('005', 1), 'google_play', 'allfit.pro.monthly.census', 'ref-census-' || n, 'production', 'active',
  n <> 5, clock_timestamp() + case when n = 5 then interval '-30 days' else interval '10 days' end, clock_timestamp()
from unnest(array[1, 2, 5]) as n;
insert into organizations.organizations (id, type_code, display_name, responsible_party)
values (pg_temp.id('006', 1), 'gym', 'Gimnasio del censo',
  '{"party_kind":"legal_entity","party_name":"Gimnasio del censo SAS","purpose":"studio_operations"}');
insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
values (pg_temp.id('007', 3), pg_temp.id('001', 3), pg_temp.id('006', 1), 'active', clock_timestamp() - interval '90 days');

create function pg_temp.trained(n integer, back integer, status text default 'completed') returns void language sql as $$
  insert into execution.executed_sessions (
    id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous,
    started_at, ended_at, timezone, execution_status, validation_status,
    requested_level, achieved_level, capture_source)
  select extensions.uuid_generate_v7(), pg_temp.id('001', n), '019c0000-0000-7000-8000-000000000011',
    '019c0000-0000-7000-8000-000000000031', 1, true, moment.at, moment.at + interval '1 hour', 'America/Bogota',
    status::execution.execution_status, 'valid', 'detailed', 'detailed', 'manual'
  from (select ((clock_timestamp() at time zone 'America/Bogota')::date - back + time '12:00') at time zone 'America/Bogota' as at) as moment
$$;

-- 1 trained nine days ago: a week without training was told two days ago. Yesterday she left
-- two sessions half done. 2 stopped twenty days ago. 4 and 5, without Pro, stopped too.
select pg_temp.trained(1, 9), pg_temp.trained(1, 1, 'abandoned'), pg_temp.trained(1, 1, 'abandoned'),
       pg_temp.trained(2, 20), pg_temp.trained(4, 9), pg_temp.trained(5, 9);

create function pg_temp.day(back integer) returns date language sql as $$
  select (clock_timestamp() at time zone 'America/Bogota')::date - back
$$;
create function pg_temp.counted(rule text, back integer) returns jsonb language sql as $$
  select jsonb_build_object('evaluated', people_evaluated, 'active', people_active, 'open', people_open,
    'opened', signals_opened, 'week', signals_opened_week, 'people_week', people_opened_week, 'most', most_opened_week)
  from intelligence.signal_census where kind = rule and census_on = pg_temp.day(back)
$$;

select count(*) as looks from privacy.access_events \gset

-- ---------------------------------------------------------------------------
-- Who takes it
-- ---------------------------------------------------------------------------

select set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', pg_temp.id('001', 1)::text, true);
select throws_ok($$ select intelligence.take_census() $$, '42501', 'only the assistant takes its census',
  'T-ITL-CENSUS-01 a person does not take it');
select is(has_function_privilege('allfit_api', 'intelligence.take_census()', 'execute'), false,
  'T-ITL-CENSUS-02 nor can the API ask for it');
select is(
  (select bool_or(has_any_column_privilege(role, relation, 'select, insert, update, references'))
   from unnest(array['allfit_api', 'allfit_assistant']) as role,
        unnest(array['intelligence.signal_rules', 'intelligence.signal_census']) as relation),
  false, 'T-ITL-CENSUS-03 and neither role reads the thresholds or the figures by itself');

-- ---------------------------------------------------------------------------
-- What it counts
-- ---------------------------------------------------------------------------

select set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true);
grant usage on schema extensions to allfit_assistant;
set local role allfit_assistant;
select is(intelligence.exposure_level()::text, 'off', 'T-ITL-CENSUS-04 the assistant is off');
select is(intelligence.take_census(), 14, 'T-ITL-CENSUS-05 and it counts the fourteen closed days nobody counted');
select is(intelligence.take_census(), 0, 'T-ITL-CENSUS-06 once');
set local role postgres;

select is(pg_temp.counted('missed-sessions', 1),
  '{"evaluated":3,"active":2,"open":2,"opened":0,"week":1,"people_week":1,"most":1}'::jsonb,
  'T-ITL-CENSUS-07 three have Pro, by paying or by a gym; it holds for two and opened for one this week');
select is(pg_temp.counted('missed-sessions', 2) -> 'opened', '1'::jsonb,
  'T-ITL-CENSUS-08 it opened the day it began to hold');
select is(pg_temp.counted('missed-sessions', 3),
  '{"evaluated":3,"active":2,"open":1,"opened":0,"week":0,"people_week":0,"most":0}'::jsonb,
  'T-ITL-CENSUS-09 and not the day before, when it held for the other one');
select is(pg_temp.counted('missed-sessions', 13) -> 'opened', '1'::jsonb,
  'T-ITL-CENSUS-10 a day that passed is counted as it was');
select is(pg_temp.counted('any', 1),
  '{"evaluated":3,"active":2,"open":2,"opened":1,"week":2,"people_week":1,"most":2}'::jsonb,
  'T-ITL-CENSUS-11 all six together: two in a week for the same person');
select is(
  (select count(*)::integer from intelligence.signal_census), 14 * 7,
  'T-ITL-CENSUS-12 a day has a row for each rule, met or not, and one for all');
select is(
  (select count(*)::integer from intelligence.signal_census where rule_version <> case when kind = 'any' then 0 else 1 end), 0,
  'T-ITL-CENSUS-13 with the version of the rule that counted');

-- ---------------------------------------------------------------------------
-- What it leaves
-- ---------------------------------------------------------------------------

select is((select count(*)::integer from privacy.access_events), :looks,
  'T-ITL-CENSUS-14 no line in anybody''s access log: nobody learned anything about her');
select is(coalesce(current_setting('app.contract_scope_purpose', true), ''), '',
  'T-ITL-CENSUS-15 and no scope left open');

create temp table before as select * from intelligence.signal_census where census_on = pg_temp.day(1);
delete from intelligence.signal_census where census_on = pg_temp.day(1);
set local role allfit_assistant;
select intelligence.take_census() as recovered \gset
set local role postgres;
select is(
  jsonb_build_object('days', :recovered, 'different', (select count(*) from (
    select census_on, kind, people_evaluated, people_active, people_open, signals_opened, signals_opened_week, people_opened_week, most_opened_week from before
    except
    select census_on, kind, people_evaluated, people_active, people_open, signals_opened, signals_opened_week, people_opened_week, most_opened_week
    from intelligence.signal_census) as row)),
  '{"days":1,"different":0}'::jsonb,
  'T-ITL-CENSUS-16 a day it was down is counted later, and gives the same');

create function pg_temp.gyms_seen(scope integer) returns integer language plpgsql as $$
declare seen integer;
begin
  perform set_config('role', 'allfit_owner', true);
  perform access_control.open_contract_scope('assistant_signals', pg_temp.id('001', scope));
  select count(*) into seen from relationships.service_relationships where person_id = pg_temp.id('001', 3);
  perform access_control.close_contract_scope();
  perform set_config('role', 'postgres', true);
  return seen;
end
$$;
select is(array[pg_temp.gyms_seen(3), pg_temp.gyms_seen(1)], array[1, 0],
  'T-ITL-CENSUS-17 her gym is seen with her scope open, and not with another''s');

-- One of them trains where no clock exists: the census of everybody else goes on.
update execution.executed_sessions set timezone = 'Mars/Olympus_Mons' where person_id = pg_temp.id('001', 2);
delete from intelligence.signal_census where census_on = pg_temp.day(1);
select set_config('app.actor_kind', 'assistant', true);
select intelligence.take_census();
select is(
  (select jsonb_build_object('evaluated', people_evaluated, 'unread', people_unread, 'open', people_open)
   from intelligence.signal_census where kind = 'missed-sessions' and census_on = pg_temp.day(1)),
  '{"evaluated":2,"unread":1,"open":1}'::jsonb,
  'T-ITL-CENSUS-18 who cannot be read is told apart, and stops nobody');

select * from finish();
rollback;
