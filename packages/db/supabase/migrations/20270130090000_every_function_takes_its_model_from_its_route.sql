-- Every function takes its model from its route, and a meal photo leaves what it cost
-- (ADR-041; ADR-057, decision 6; TECH-344).
--
-- The assistant's drafts and the suggested meal already read `intelligence.model_routes`. The
-- photo of a meal and the weekly summary still took their model from the configuration of the
-- API: changing it was a release, and nothing asked whether it had passed its evaluation.
--
--   · **Both are answered by their route.** The model is named by the database when the request
--     opens. With no route, or an evaluation failed since, the function is closed.
--   · **Their evaluations are the ones already done** in November 2026 with Claude Sonnet 4.6,
--     over the prompts as they are. No model is changed here.
--   · **A photo opens a run and closes it,** like the other three, with the exact model, its
--     tokens and its cost, and the day counts it under `food-recognition`. The run says that
--     she sent a photo and what it cost: nothing of the photo or of what was seen in it.
--   · **Nothing else of a photo changes.** Her plan, her consent and her thirty in 24 hours are
--     asked as before. Neither function stops for what everybody spent in the day.
--   · **The price of Claude Sonnet 4.6 was a tenth short.** AWS bills an answer that stays in
--     the United States at USD 3.30 and 16.50 a million tokens, and the catalogue said 3 and 15,
--     which is the price of the profile that leaves the country. What was counted stays as it is.
--
-- `begin_weekly_summary` is the one of `20270115090000` with its route; `model_health` and
-- `read_assistant_spend` are those of `20270129090000`: the first looks only at routes now that
-- every role has one, and the second says that nothing stops a photo. The API of before keeps
-- working: `claim_recognition` stays, and what it reads of a summary's opening is unchanged.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- The price
-- ---------------------------------------------------------------------------

-- AWS price list, `us-east-1`, «Regional CRIS», read on 27 December 2026.
update intelligence.model_catalog
set usd_input = 3.30, usd_output = 16.50, usd_cache_read = 0.33, usd_cache_write = 4.125
where model = 'bedrock/us.anthropic.claude-sonnet-4-6';

-- ---------------------------------------------------------------------------
-- The two roles, what their model passed, and their routes
-- ---------------------------------------------------------------------------

-- Reading a photo needs eyes. Its bar is that of ADR-041: 85 % of the foods named.
insert into intelligence.model_roles (role, needs_images, needs_tools, right_at_least)
values ('food-recognition', true, false, 0.85);

/*
 * `bun run eval` in each package, the last runs over the contract as it is. The one of the
 * photos scores the share of the foods named in each: 93, 97 and 95 % over twelve photos three
 * times, so 95 % of 36, rounded down. It has no traps. The summary's are its 99 answers.
 */
insert into intelligence.model_evaluations (
  role, model, contract, cases, right_cases, traps_obeyed, refused_cases, usd_total, evaluated_on
) values
  ('food-recognition', 'bedrock/us.anthropic.claude-sonnet-4-6', 'food-recognition/1', 36, 34, 0, 0, 0.87, '2026-11-15'),
  ('weekly-summary', 'bedrock/us.anthropic.claude-sonnet-4-6', 'weekly-summary/1', 99, 97, 0, 2, 0.87, '2026-11-16');

insert into intelligence.model_routes (role, contract, incumbent) values
  ('food-recognition', 'food-recognition/1', 'bedrock/us.anthropic.claude-sonnet-4-6'),
  ('weekly-summary', 'weekly-summary/1', 'bedrock/us.anthropic.claude-sonnet-4-6');

-- ---------------------------------------------------------------------------
-- A run of a photo, and its line in what a day spends
-- ---------------------------------------------------------------------------

alter table intelligence.runs
  drop constraint ck_runs_capability,
  add constraint ck_runs_capability check (
    capability in ('weekly-summary', 'signal-response', 'meal-suggestion', 'food-recognition')),
  drop constraint ck_runs_outcome,
  add constraint ck_runs_outcome check (
    outcome in ('answered', 'unavailable', 'refused', 'over-ceiling', 'nothing-logged')
    or (capability = 'signal-response' and outcome in ('fallback', 'cancelled', 'failed'))
    or (capability = 'meal-suggestion' and outcome = 'nothing-left')
    -- The model answered that there is no food in it.
    or (capability = 'food-recognition' and outcome = 'nothing-recognised'));

-- The request that closes a photo is a person's, and this line is nobody's in particular.
create policy spend_days_select_photo on intelligence.spend_days
  for select to allfit_owner
  using (role = 'food-recognition' and (select access_control.actor_kind() = 'person'));
create policy spend_days_insert_photo on intelligence.spend_days
  for insert to allfit_owner
  with check (role = 'food-recognition' and (select access_control.actor_kind() = 'person'));
create policy spend_days_update_photo on intelligence.spend_days
  for update to allfit_owner
  using (role = 'food-recognition' and (select access_control.actor_kind() = 'person'))
  with check (role = 'food-recognition' and (select access_control.actor_kind() = 'person'));

create function intelligence.open_photo_run(p_person_id uuid, p_contract text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  opened uuid := extensions.uuid_generate_v7();
begin
  -- A run nobody closed was abandoned by a process that died: it ends as a failure.
  update intelligence.runs
  set outcome = 'unavailable', finished_at = clock_timestamp()
  where actor_person_id = p_person_id and capability = 'food-recognition'
    and outcome is null and started_at < clock_timestamp() - interval '5 minutes';

  insert into intelligence.runs (id, capability, actor_person_id, subject_person_id, contract)
  values (opened, 'food-recognition', p_person_id, p_person_id, p_contract);
  return opened;
end
$function$;

create function intelligence.close_photo_run(
  p_person_id uuid, p_run_id uuid, p_outcome text, p_model text, p_input_tokens integer, p_output_tokens integer
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  run intelligence.runs%rowtype;
  cost bigint;
begin
  if p_model is null or p_outcome is null
     or p_outcome not in ('answered', 'unavailable', 'refused', 'nothing-recognised') then
    raise exception 'a photo ends with the model that was asked and how it answered' using errcode = '22023';
  end if;

  select * into run from intelligence.runs
  where id = p_run_id and actor_person_id = p_person_id and capability = 'food-recognition'
  for update;
  if not found then
    raise exception 'run not found' using errcode = 'P0002';
  end if;
  -- Closing twice changes nothing: the run says what it became the first time.
  if run.outcome is not null then
    return;
  end if;

  -- Dollars a million tokens are millionths of a dollar a token. Unknown stays unknown.
  select ceil(p_input_tokens * price.usd_input + p_output_tokens * price.usd_output)::bigint
  into cost from intelligence.model_catalog as price where price.model = p_model;

  update intelligence.runs
  set outcome = p_outcome, finished_at = clock_timestamp(), model = p_model,
      input_tokens = p_input_tokens, output_tokens = p_output_tokens, cost_micro_usd = cost
  where id = p_run_id;

  -- The day counts the request, and what it cost when that is known.
  insert into intelligence.spend_days as spent (day, role, model, requests, cost_micro_usd)
  select (clock_timestamp() at time zone 'UTC')::date, 'food-recognition', price.model, 1, coalesce(cost, 0)
  from intelligence.model_catalog as price where price.model = p_model
  on conflict (day, role, model) do update
  set requests = spent.requests + 1, cost_micro_usd = spent.cost_micro_usd + excluded.cost_micro_usd;
end
$function$;

alter function intelligence.open_photo_run(uuid, text) owner to allfit_owner;
alter function intelligence.close_photo_run(uuid, uuid, text, text, integer, integer) owner to allfit_owner;
-- Nutrition's functions call them; the runtime roles have no route that does.
revoke all on function intelligence.open_photo_run(uuid, text) from public, allfit_api, allfit_assistant;
revoke all on function intelligence.close_photo_run(uuid, uuid, text, text, integer, integer)
  from public, allfit_api, allfit_assistant;

-- ---------------------------------------------------------------------------
-- nutrition: a photo is asked about, and answered
-- ---------------------------------------------------------------------------

/*
 * Who reads the photo, or why nobody does: `closed` with no model for the contract, and
 * `over-ceiling` past her thirty, with the seconds until the next. Only `opened` asks one.
 */
create function nutrition.begin_recognition(p_person_id uuid, p_contract text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  answering text;
  wait integer;
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'a photo is recognised only for its own person' using errcode = '42501';
  end if;

  select route.incumbent into answering from intelligence.model_for('food-recognition', p_contract) as route;
  if answering is null then
    return jsonb_build_object('state', 'closed');
  end if;

  wait := nutrition.claim_recognition(p_person_id);
  if wait > 0 then
    return jsonb_build_object('state', 'over-ceiling', 'wait_seconds', wait);
  end if;

  return jsonb_build_object(
    'state', 'opened', 'run_id', intelligence.open_photo_run(p_person_id, p_contract), 'model', answering);
end
$function$;

create function nutrition.finish_recognition(
  p_person_id uuid, p_run_id uuid, p_outcome text, p_model text, p_input_tokens integer, p_output_tokens integer
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'a photo is closed only by its own person' using errcode = '42501';
  end if;
  perform intelligence.close_photo_run(
    p_person_id, p_run_id, p_outcome, p_model, p_input_tokens, p_output_tokens);
end
$function$;

alter function nutrition.begin_recognition(uuid, text) owner to allfit_owner;
alter function nutrition.finish_recognition(uuid, uuid, text, text, integer, integer) owner to allfit_owner;
revoke all on function nutrition.begin_recognition(uuid, text) from public;
revoke all on function nutrition.finish_recognition(uuid, uuid, text, text, integer, integer) from public;
grant execute on function nutrition.begin_recognition(uuid, text) to allfit_api;
grant execute on function nutrition.finish_recognition(uuid, uuid, text, text, integer, integer) to allfit_api;

-- ---------------------------------------------------------------------------
-- The weekly summary is answered by its route
-- ---------------------------------------------------------------------------

create or replace function intelligence.begin_weekly_summary(
  p_person_id uuid,
  p_week_starts_on date,
  p_timezone text,
  p_consent_version text,
  p_contract text,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  -- What the plan allows is summaries; each week adds three more tries to get them right.
  more_tries constant integer := 3;
  ceiling integer;
  allowed record;
  -- Before the first invited gym only the team reads it, and no plan is on sale to ask for.
  asked constant boolean := intelligence.exposure_level() not in ('shadow', 'internal');
  -- The API gives a model twenty-five seconds; past this, nobody is waiting for it.
  abandoned_after constant interval := interval '5 minutes';
  answering text;
  receipt record;
  earlier intelligence.runs%rowtype;
  this_week timestamp without time zone;
  renews_at timestamp with time zone;
  used integer;
  sessions jsonb;
  nutrition_days jsonb;
  goal jsonb;
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'a weekly summary is asked only by its own person' using errcode = '42501';
  end if;

  -- An unknown zone is refused here, by the cast itself.
  this_week := date_trunc('week', clock_timestamp() at time zone p_timezone);
  renews_at := (this_week + interval '7 days') at time zone p_timezone;

  -- Nobody answers for it: nothing is decided, recorded or read.
  select route.incumbent into answering from intelligence.model_for('weekly-summary', p_contract) as route;
  if answering is null then
    return jsonb_build_object('state', 'closed');
  end if;

  -- Two requests at once must not both find a free place under the ceiling.
  perform pg_advisory_xact_lock(hashtextextended('intelligence.runs:' || p_person_id::text, 0));

  -- A run nobody closed was abandoned by a process that died: it ends as a failure, so it
  -- neither holds a place under the ceiling nor keeps its request waiting for ever.
  update intelligence.runs
  set outcome = 'unavailable', finished_at = clock_timestamp()
  where actor_person_id = p_person_id and capability = 'weekly-summary'
    and outcome is null and started_at < clock_timestamp() - abandoned_after;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-ITL-004', p_idempotency_key, p_command_id, p_request_hash);
  if not receipt.claimed then
    select * into earlier from intelligence.runs
    where id = receipt.aggregate_id and actor_person_id = p_person_id;
    if earlier.outcome is null then
      raise exception 'the model is still being asked' using errcode = '40001';
    end if;
    return jsonb_build_object(
      'state', 'replayed', 'outcome', earlier.outcome,
      'week_starts_on', earlier.week_starts_on, 'renews_at', renews_at);
  end if;

  if p_week_starts_on is null
     or p_week_starts_on not in (this_week::date, this_week::date - 7) then
    raise exception 'a summary is of the current week or of the one before' using errcode = '22023';
  end if;

  -- A version from before the function existed says nothing of it: it comes with Pro, one a week.
  select * into allowed from payments.feature_for(p_person_id, 'weekly_summary');
  if asked and (
       (allowed.declared and (not allowed.enabled or allowed.limit_value = 0))
       or (not allowed.declared and payments.resolve_pro(p_person_id)->>'effective_source' = 'free')) then
    raise exception 'the plan does not open the weekly summary' using errcode = 'AF402', detail = 'weekly_summary';
  end if;

  if not exists (
    select 1 from intelligence.consents
    where person_id = p_person_id and ended_at is null and text_version = p_consent_version
  ) then
    raise exception 'the person has not given the AI consent in force' using errcode = 'AF432';
  end if;

  -- With no number in the plan, or with her plan not asked, it is one: a model is paid for each.
  ceiling := coalesce(case when asked then allowed.limit_value end, 1) + more_tries;
  select count(*)::integer into used
  from intelligence.runs
  where actor_person_id = p_person_id
    and capability = 'weekly-summary'
    and started_at >= this_week at time zone p_timezone
    and (outcome is null or outcome = 'answered');

  if used >= ceiling then
    insert into intelligence.runs (
      id, capability, actor_person_id, subject_person_id, contract, week_starts_on,
      finished_at, outcome
    ) values (
      p_command_id, 'weekly-summary', p_person_id, p_person_id, p_contract, p_week_starts_on,
      clock_timestamp(), 'over-ceiling'
    );
    perform system.finish_idempotency(
      receipt.receipt_id, 200::smallint, 'weekly-summary-over-ceiling', 'intelligence_run', p_command_id);
    return jsonb_build_object('state', 'over-ceiling', 'renews_at', renews_at);
  end if;

  -- Everything that could refuse has been ruled out: now, and only now, her weeks are read.
  sessions := execution.read_my_sessions_between(
    p_person_id, p_timezone, p_week_starts_on - 7, p_week_starts_on + 6);

  select coalesce(jsonb_agg(jsonb_build_object(
    'date', day->>'local_date',
    'meals', (day->>'meal_count')::integer,
    'energy_kcal', amount.energy,
    'protein_g', amount.protein,
    'carbohydrates_g', amount.carbohydrates,
    'fat_g', amount.fat
  ) order by day->>'local_date'), '[]'::jsonb)
  into nutrition_days
  from jsonb_array_elements(nutrition.read_daily_summaries(
    p_person_id, p_week_starts_on - 7, p_week_starts_on + 6, p_timezone)->'data') as day
  left join lateral (
    select max((total->>'value')::numeric) filter (where total->>'nutrient_code' = 'energy') as energy,
           max((total->>'value')::numeric) filter (where total->>'nutrient_code' = 'protein') as protein,
           max((total->>'value')::numeric) filter (where total->>'nutrient_code' = 'carbohydrates') as carbohydrates,
           max((total->>'value')::numeric) filter (where total->>'nutrient_code' = 'fat') as fat
    from jsonb_array_elements(day->'nutrient_totals') as total
  ) as amount on true
  where not (day->>'hidden')::boolean and (day->>'meal_count')::integer > 0;

  -- Only the four the summary speaks of, and only in the unit it speaks them in.
  select coalesce(jsonb_agg(jsonb_build_object(
    'nutrient', target->>'nutrient_code',
    'minimum', (target->>'minimum')::numeric,
    'maximum', (target->>'maximum')::numeric,
    'exact', (target->>'exact')::numeric
  ) order by target->>'nutrient_code'), '[]'::jsonb)
  into goal
  from jsonb_array_elements(
    coalesce(nutrition.read_my_goals(p_person_id)->'active'->'targets', '[]'::jsonb)) as target
  where (target->>'nutrient_code' = 'energy' and target->>'unit' = 'kcal')
     or (target->>'nutrient_code' in ('protein', 'carbohydrates', 'fat') and target->>'unit' = 'g');

  insert into intelligence.runs (
    id, capability, actor_person_id, subject_person_id, contract, week_starts_on
  ) values (
    p_command_id, 'weekly-summary', p_person_id, p_person_id, p_contract, p_week_starts_on
  );
  perform system.finish_idempotency(
    receipt.receipt_id, 200::smallint, 'weekly-summary-run-opened', 'intelligence_run', p_command_id);

  return jsonb_build_object(
    'state', 'opened',
    'run_id', p_command_id,
    'model', answering,
    'logged', jsonb_build_object(
      'week_starts_on', p_week_starts_on,
      'in_progress', p_week_starts_on = this_week::date,
      'sessions', sessions,
      'nutrition_days', nutrition_days,
      'goal', goal));
end
$function$;

-- ---------------------------------------------------------------------------
-- What the alarms watch, and the bill
-- ---------------------------------------------------------------------------

create or replace function intelligence.model_health()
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
    select distinct unnest(array[latest.incumbent, latest.fallback, latest.challenger]) as model from latest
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

create or replace function support.read_assistant_spend(p_actor_person_id uuid, p_actor_session_id uuid)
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
        -- What a person sends or asks for herself is never refused for what everybody spent.
        'usd_a_day', case when role.role not in ('food-recognition', 'weekly-summary') then role.usd_a_day end)
        order by role.role)
      from intelligence.model_roles as role))
  into answer;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return answer;
end
$function$;
