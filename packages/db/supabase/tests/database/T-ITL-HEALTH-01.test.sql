-- T-ITL-HEALTH-01 — what four alarms watch of the models (ADR-057, «How it is measured»; TECH-353).
--
-- `intelligence.model_health()` says four sums about nobody: how near a role is to what it may
-- spend in a day, how much a rule wrote because no model did, how many drafts the check
-- refused, and which models in use may soon be retired.
--
-- Runs, steps and spend are written by hand, with keys and triggers switched off: how they come
-- to be is T-ITL-RUN-01. A database that already has some would be counted too.
begin;

select plan(26);
grant usage on schema extensions to allfit_assistant;

create function pg_temp.id(n integer) returns uuid language sql immutable as $$
  select ('019f6500-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.today() returns date language sql as $$
  select (clock_timestamp() at time zone 'UTC')::date $$;
create function pg_temp.sonnet() returns text language sql immutable as $$
  select 'bedrock/us.anthropic.claude-sonnet-4-6' $$;
-- What the service reads, as the service: its role, and who it says it is.
create function pg_temp.health(out spent integer, out by_rule integer, out refused integer, out retiring integer)
language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true),
          set_config('app.actor_run_id', '', true), set_config('role', 'allfit_assistant', true);
  select said.spent_percent, said.by_rule_percent, said.refused_percent, said.retiring
  into spent, by_rule, refused, retiring from intelligence.model_health() as said;
  perform set_config('role', 'none', true);
end $$;
create function pg_temp.spends(p_role text, p_usd numeric, p_back integer default 0, p_model text default null)
returns void language sql as $$
  insert into intelligence.spend_days (day, role, model, requests, cost_micro_usd)
  values (pg_temp.today() - p_back, p_role, coalesce(p_model, pg_temp.sonnet()), 1, (p_usd * 1000000)::bigint) $$;
create sequence pg_temp.runs;
-- `n` runs of the assistant that ended `minutes` ago.
create function pg_temp.ended(n integer, minutes integer, p_outcome text, p_reason text default null,
  p_capability text default 'signal-response') returns void language sql as $$
  insert into intelligence.runs (id, capability, subject_person_id, contract, started_at, finished_at, outcome, outcome_reason,
    model, actor_person_id, week_starts_on)
  select pg_temp.id(1000 + nextval('pg_temp.runs')::integer), p_capability, pg_temp.id(1), 'test/1',
         clock_timestamp() - make_interval(mins => minutes + 1), clock_timestamp() - make_interval(mins => minutes),
         p_outcome, p_reason, case p_outcome when 'answered' then pg_temp.sonnet() end,
         case p_capability when 'weekly-summary' then pg_temp.id(1) end,
         case p_capability when 'weekly-summary' then date_trunc('week', pg_temp.today())::date end
  from generate_series(1, n) $$;
create function pg_temp.drafted(n integer, minutes integer, p_outcome text) returns void language sql as $$
  insert into intelligence.run_steps (run_id, position, subject_person_id, attempt, kind, outcome, model, duration_ms, finished_at)
  select pg_temp.id(5000 + nextval('pg_temp.runs')::integer), 1, pg_temp.id(1), 1, 'request', p_outcome, pg_temp.sonnet(), 10,
         clock_timestamp() - make_interval(mins => minutes)
  from generate_series(1, n) $$;
create function pg_temp.nothing() returns void language sql as $$
  delete from intelligence.run_steps; delete from intelligence.runs; delete from intelligence.spend_days $$;

set local session_replication_role = replica;
select pg_temp.nothing();

-- ---------------------------------------------------------------------------
-- Who reads
-- ---------------------------------------------------------------------------

select ok(has_function_privilege('allfit_assistant', 'intelligence.model_health()', 'execute')
  and not has_function_privilege('allfit_api', 'intelligence.model_health()', 'execute')
  and not has_function_privilege('public', 'intelligence.model_health()', 'execute'),
  'T-ITL-HEALTH-01 only the assistant executes it');
set local role allfit_assistant;
select throws_ok($$ select * from intelligence.model_health() $$, '42501', null,
  'T-ITL-HEALTH-02 and the role alone is not enough: it says who it is');
reset role;

-- ---------------------------------------------------------------------------
-- Nothing yet
-- ---------------------------------------------------------------------------

select results_eq($$ select * from pg_temp.health() $$, $$ values (0, null::integer, null::integer, 0) $$,
  'T-ITL-HEALTH-03 with nothing behind them the shares are null, and nothing was spent');

-- ---------------------------------------------------------------------------
-- The day's money
-- ---------------------------------------------------------------------------

select pg_temp.spends('signal-response', 4.99, 1);
select is((pg_temp.health()).spent, 0, 'T-ITL-HEALTH-04 yesterday is not today');
select pg_temp.spends('signal-response', 1);
select pg_temp.spends('meal-suggestion', 3.99);
select is((pg_temp.health()).spent, 79, 'T-ITL-HEALTH-05 the role nearest to its day is told, rounded down');
insert into intelligence.model_catalog (model, vendor, takes_images, takes_tools, usd_input, usd_output)
values ('test/other', 'test', false, true, 1, 1);
select pg_temp.spends('meal-suggestion', 0.01, 0, 'test/other');
select is((pg_temp.health()).spent, 80, 'T-ITL-HEALTH-06 with what all its models spent');
update intelligence.model_roles set usd_a_day = 2 where role = 'signal-response';
select is((pg_temp.health()).spent, 80, 'T-ITL-HEALTH-07 each role against its own ceiling');
update intelligence.model_roles set usd_a_day = 1 where role = 'signal-response';
select is((pg_temp.health()).spent, 100, 'T-ITL-HEALTH-08 which is what the table says now');
update intelligence.model_roles set usd_a_day = 0 where role = 'signal-response';
select is((pg_temp.health()).spent, 80, 'T-ITL-HEALTH-09 a role that may spend nothing divides nothing');
select pg_temp.nothing();

-- ---------------------------------------------------------------------------
-- What a rule wrote
-- ---------------------------------------------------------------------------

select pg_temp.ended(4, 5, 'fallback', 'model-unavailable');
select is((pg_temp.health()).by_rule, null, 'T-ITL-HEALTH-10 four runs say nothing');
select pg_temp.ended(1, 5, 'answered');
select is((pg_temp.health()).by_rule, 80, 'T-ITL-HEALTH-11 five do');
select pg_temp.ended(3, 5, 'fallback', 'not-for-a-model'), pg_temp.ended(3, 5, 'cancelled', 'signal-over'),
       pg_temp.ended(3, 5, 'failed', 'attempts'), pg_temp.ended(3, 5, 'unavailable', null, 'weekly-summary');
select is((pg_temp.health()).by_rule, 80,
  'T-ITL-HEALTH-12 what no model was going to write, what ended with nothing, what broke and other features do not count');
select pg_temp.nothing();
select pg_temp.ended(8, 300, 'fallback', 'model-unavailable'), pg_temp.ended(3, 200, 'answered');
select is((pg_temp.health()).by_rule, 70, 'T-ITL-HEALTH-13 in a quiet hour the last ten of the day speak');
select pg_temp.ended(12, 5, 'answered');
select is((pg_temp.health()).by_rule, 0, 'T-ITL-HEALTH-14 and in a busy one, only the hour');
select pg_temp.nothing();
select pg_temp.ended(9, 1500, 'fallback', 'model-unavailable');
select is((pg_temp.health()).by_rule, null, 'T-ITL-HEALTH-15 what ended before the last day is gone');
select pg_temp.nothing();

-- ---------------------------------------------------------------------------
-- What the check refused
-- ---------------------------------------------------------------------------

select pg_temp.drafted(9, 5, 'refused');
select is((pg_temp.health()).refused, null, 'T-ITL-HEALTH-16 nine drafts say nothing');
select pg_temp.drafted(11, 600, 'final');
select is((pg_temp.health()).refused, 45, 'T-ITL-HEALTH-17 twenty in a day do');
select pg_temp.drafted(20, 5, 'read'), pg_temp.drafted(20, 5, 'unavailable'), pg_temp.drafted(20, 1500, 'refused');
select is((pg_temp.health()).refused, 45,
  'T-ITL-HEALTH-18 a turn that read, one with no answer and what is older are no drafts of the day');
select pg_temp.nothing();

-- ---------------------------------------------------------------------------
-- What may be retired
-- ---------------------------------------------------------------------------

select is((select retires_not_before from intelligence.model_catalog where model = pg_temp.sonnet()), '2027-06-27'::date,
  'T-ITL-HEALTH-19 the model in use stays until the end of June at the least');
update intelligence.model_catalog set retires_not_before = pg_temp.today() + 90 where model = pg_temp.sonnet();
select is((pg_temp.health()).retiring, 0, 'T-ITL-HEALTH-20 ninety days away nothing is said');
update intelligence.model_catalog set retires_not_before = pg_temp.today() + 89 where model = pg_temp.sonnet();
select is((pg_temp.health()).retiring, 1, 'T-ITL-HEALTH-21 closer it is, once, whatever roles it has');
update intelligence.model_catalog set retires_not_before = pg_temp.today() where model = 'test/other';
select is((pg_temp.health()).retiring, 1, 'T-ITL-HEALTH-22 a model nobody uses may go');
select pg_temp.spends('weekly-summary', 0.01, 1, 'test/other');
select is((pg_temp.health()).retiring, 1, 'T-ITL-HEALTH-23 nor does one that answered until yesterday and was replaced');
insert into intelligence.model_evaluations (
  role, model, contract, cases, right_cases, traps_obeyed, refused_cases, usd_total, evaluated_on)
values ('weekly-summary', 'test/other', 'weekly-summary/1', 10, 10, 0, 0, 1, pg_temp.today());
insert into intelligence.model_routes (role, contract, incumbent, challenger)
values ('weekly-summary', 'weekly-summary/1', pg_temp.sonnet(), 'test/other');
select is((pg_temp.health()).retiring, 2, 'T-ITL-HEALTH-24 one a route names is in use, whatever its place in it');
update intelligence.model_catalog set retires_not_before = null;
select is((pg_temp.health()).retiring, 0, 'T-ITL-HEALTH-25 without a date nothing is said');

select is(current_setting('app.contract_scope_purpose', true), '', 'T-ITL-HEALTH-26 the scope it opened is closed after');

select * from finish();
rollback;
