-- The ceilings of the assistant are data of the plan (ADR-057, decision 4; TECH-414).
--
-- Three functions join the catalogue: what Spot may propose and tell in a month, and how
-- many weekly summaries in a week. Changing one is publishing a version of a plan, signed by
-- two people in the Backoffice, with nothing to deploy. The numbers agreed are 4 proposals,
-- 8 notices and 1 summary; a version sets them, not this migration.
--
-- The weekly summary had its ceiling and its plan written inside its function. It now asks
-- the catalogue. Every version in force today says nothing of it, and there it behaves as it
-- did: with Pro, one a week and three more tries. The other two are read by the gate, which
-- arrives with phase 1; nothing proposes or tells until then.
--
-- From here on a proposal of a plan has to declare these three as well, like the rest.
-- Additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

insert into payments.platform_features (code, name, unit)
values
  ('assistant_proposals', 'Propuestas de Spot al mes', 'proposals'),
  ('assistant_notices', 'Avisos de Spot al mes', 'notices'),
  ('weekly_summary', 'Resumen semanal con IA', 'summaries')
on conflict (code) do update set name = excluded.name, unit = excluded.unit;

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
  -- The API gives a model twenty-five seconds; past this, nobody is waiting for it.
  abandoned_after constant interval := interval '5 minutes';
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
  if (allowed.declared and (not allowed.enabled or allowed.limit_value = 0))
     or (not allowed.declared and payments.resolve_pro(p_person_id)->>'effective_source' = 'free') then
    raise exception 'the plan does not open the weekly summary' using errcode = 'AF402', detail = 'weekly_summary';
  end if;

  if not exists (
    select 1 from intelligence.consents
    where person_id = p_person_id and ended_at is null and text_version = p_consent_version
  ) then
    raise exception 'the person has not given the AI consent in force' using errcode = 'AF432';
  end if;

  -- With no number in the plan it is still one: a model is paid for each.
  ceiling := coalesce(allowed.limit_value, 1) + more_tries;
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
    'logged', jsonb_build_object(
      'week_starts_on', p_week_starts_on,
      'in_progress', p_week_starts_on = this_week::date,
      'sessions', sessions,
      'nutrition_days', nutrition_days,
      'goal', goal));
end
$function$;
