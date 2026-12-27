-- What the models cost and how they do is watched, and the Backoffice reads the bill (ADR-057,
-- «How it is measured»; `HU-BO-041`; TECH-353).
--
-- Two readings, both sums about nobody:
--
--   · **`intelligence.model_health()`** is what four alarms of `infra/production` watch: how
--     near a role is to what it may spend in a day, how much a rule wrote because no model did,
--     how many drafts the check refused, and which models in use may soon be retired.
--   · **`support.read_assistant_spend()`** is the bill by role and model: today, this month and
--     the one before. The day and the month are of UTC, as `spend_days` counts them.
--
-- **A share needs enough behind it.** One run by rule out of one is 100 % and says nothing, so
-- a share is null under five runs or ten drafts, and an alarm does not ring on a null.
--
-- **Food recognised from a photo is not here.** Its requests leave no line in `spend_days`
-- until they are moved to it (TECH-344), and the screen says so.
--
-- Additive: two indexes, one policy, two functions, and one date set right.

set lock_timeout = '5s';
set statement_timeout = '60s';

create index idx_runs_ended on intelligence.runs (finished_at)
  where capability = 'signal-response' and finished_at is not null;
create index idx_run_steps_requests on intelligence.run_steps (finished_at) where kind = 'request';

-- ---------------------------------------------------------------------------
-- When the model may be retired
-- ---------------------------------------------------------------------------

/*
 * AWS keeps a model for a year after its launch, which is what the date said, and also leaves
 * it six months in `LEGACY` before retiring it. On 27 December 2026 it was still `ACTIVE`
 * (`bedrock get-foundation-model`), so it stays until 27 June 2027 at the least.
 */
update intelligence.model_catalog set retires_not_before = '2027-06-27'
where model = 'bedrock/us.anthropic.claude-sonnet-4-6';

comment on column intelligence.model_catalog.retires_not_before is
  'The first day its vendor may retire it. An alarm rings 90 days before: look again and move it, or change the model.';

-- ---------------------------------------------------------------------------
-- What the alarms watch
-- ---------------------------------------------------------------------------

create function intelligence.model_health()
returns table (spent_percent integer, by_rule_percent integer, refused_percent integer, retiring integer)
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  runs_needed constant integer := 5;
  runs_looked constant integer := 10;
  drafts_needed constant integer := 10;
  retiring_days constant integer := 90;
  today constant date := (clock_timestamp() at time zone 'UTC')::date;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  perform intelligence.open_queue();
  return query
  with spent as (
    select floor(100 * sum(line.cost_micro_usd) / nullif(role.usd_a_day * 1000000, 0))::integer as percent
    from intelligence.spend_days as line
    join intelligence.model_roles as role on role.role = line.role
    where line.day = today
    group by role.role, role.usd_a_day
  ),
  -- What is not for a model was never going to be written by one.
  ended as (
    select run.outcome, run.finished_at > clock_timestamp() - interval '1 hour' as is_recent,
           row_number() over (order by run.finished_at desc, run.id desc) as place
    from intelligence.runs as run
    where run.capability = 'signal-response' and run.finished_at > clock_timestamp() - interval '1 day'
      and run.outcome in ('answered', 'fallback') and run.outcome_reason is distinct from 'not-for-a-model'
  ),
  -- The last hour; when it had few, the last ones of the day.
  looked as (
    select ended.outcome from ended where ended.is_recent or ended.place <= runs_looked
  ),
  drafts as (
    select step.outcome from intelligence.run_steps as step
    where step.kind = 'request' and step.outcome in ('final', 'refused')
      and step.finished_at > clock_timestamp() - interval '1 day'
  ),
  latest as (
    select distinct on (route.role) route.incumbent, route.fallback, route.challenger
    from intelligence.model_routes as route
    order by route.role, route.set_at desc, route.id desc
  ),
  used as (
    select unnest(array[latest.incumbent, latest.fallback, latest.challenger]) as model from latest
    union
    -- A role whose model its configuration names has no route, and leaves its spend.
    select line.model from intelligence.spend_days as line where line.day > today - 30
  )
  select
    (select coalesce(max(spent.percent), 0) from spent),
    (select case when count(*) >= runs_needed
       then round(100.0 * count(*) filter (where looked.outcome = 'fallback') / count(*))::integer end from looked),
    (select case when count(*) >= drafts_needed
       then round(100.0 * count(*) filter (where drafts.outcome = 'refused') / count(*))::integer end from drafts),
    (select count(*)::integer from used
     join intelligence.model_catalog as known on known.model = used.model
     where known.retires_not_before < today + retiring_days);
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

comment on function intelligence.model_health() is
  'What the alarms watch of the models: spend against the day, written by rule, refused drafts, and retirements. Sums only.';

alter function intelligence.model_health() owner to allfit_owner;
revoke all on function intelligence.model_health() from public, allfit_api;
grant execute on function intelligence.model_health() to allfit_assistant;

-- ---------------------------------------------------------------------------
-- The bill
-- ---------------------------------------------------------------------------

create policy spend_days_select_spend on intelligence.spend_days
  for select to allfit_owner
  using ((select access_control.contract_scope('assistant_spend')) is not null);

create function support.read_assistant_spend(p_actor_person_id uuid, p_actor_session_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  today constant date := (clock_timestamp() at time zone 'UTC')::date;
  month constant date := date_trunc('month', today)::date;
  month_before constant date := (month - interval '1 month')::date;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  answer jsonb;
begin
  perform support.require_platform_metrics_reader(p_actor_person_id, p_actor_session_id);
  perform access_control.open_contract_scope('assistant_spend', p_actor_person_id);

  with counted as (
    select grouping(line.role) = 1 as of_everything, line.role, line.model,
           coalesce(sum(line.requests) filter (where line.day >= month), 0) as requests,
           coalesce(sum(line.cost_micro_usd) filter (where line.day = today), 0) as day_cost,
           coalesce(sum(line.cost_micro_usd) filter (where line.day >= month), 0) as month_cost,
           coalesce(sum(line.cost_micro_usd) filter (where line.day < month), 0) as before_cost
    from intelligence.spend_days as line
    where line.day between month_before and today
    group by grouping sets ((), (line.role, line.model))
  ),
  told as (
    select counted.*, jsonb_build_object(
      'month_requests', counted.requests,
      'today_usd', round(counted.day_cost / 1000000.0, 6),
      'month_usd', round(counted.month_cost / 1000000.0, 6),
      'previous_month_usd', round(counted.before_cost / 1000000.0, 6)) as figures
    from counted
  )
  select jsonb_build_object(
    'generated_at', statement_timestamp(),
    'day', today,
    'month_starts_on', month,
    'previous_month_starts_on', month_before,
    'total', (select told.figures from told where told.of_everything),
    'lines', coalesce((
      select jsonb_agg(told.figures || jsonb_build_object('role', told.role, 'model', told.model)
        order by told.month_cost desc, told.before_cost desc, told.role, told.model)
      from told where not told.of_everything), '[]'::jsonb),
    'ceilings', (
      select jsonb_agg(jsonb_build_object(
        'role', role.role,
        'today_usd', coalesce((
          select round(sum(told.day_cost) / 1000000.0, 6) from told where told.role = role.role), 0),
        -- A summary is asked for by its person and is never refused for what it costs.
        'usd_a_day', case when role.role <> 'weekly-summary' then role.usd_a_day end) order by role.role)
      from intelligence.model_roles as role))
  into answer;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return answer;
end
$function$;

comment on function support.read_assistant_spend(uuid, uuid) is
  'What the assistant spent today, this month and the one before, by role and model. Sums only.';

alter function support.read_assistant_spend(uuid, uuid) owner to allfit_owner;
revoke all on function support.read_assistant_spend(uuid, uuid) from public;
grant execute on function support.read_assistant_spend(uuid, uuid) to allfit_api;
