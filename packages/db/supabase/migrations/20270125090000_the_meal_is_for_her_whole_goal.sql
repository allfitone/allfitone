-- The meal the assistant puts together is for her whole goal, and not for its protein alone
-- (`OP-ITL-028`; HU-SP-135; ADR-057; TECH-449).
--
-- `20270122090000` read of her goal its protein and its ceiling of energy, so a goal of
-- calories alone, or one whose protein is reached, was answered «nothing left» with half
-- the day still to eat. Now her day carries what each of the four nutrients of a goal still
-- asks for and has room for, and a suggestion keeps which one it was for (`aim`): the API
-- takes protein first, then energy, then carbohydrates, then fat, and passes no limit.
--
-- What a model is shown changed with it, so the context contract is `meal-suggestion/2`:
-- the evaluation and the route of `/1` say nothing of it, and it has its own below.
--
-- With no ceiling of energy the old reading answered no room at all, and so «nothing left»
-- to whoever only set a minimum of protein: `greatest` ignores a null. Room is null there.
--
-- The three functions are those of `20270122090000` with these changes and no other.
set lock_timeout = '5s';
set statement_timeout = '60s';

alter table intelligence.meal_suggestions
  -- What the meal was for. Every one kept before this was for her protein.
  add column aim text not null default 'protein',
  add constraint ck_meal_suggestions_aim check (aim in ('protein', 'energy', 'carbohydrates', 'fat')),
  alter column protein_left_g drop not null,
  drop constraint ck_meal_suggestions_left,
  add constraint ck_meal_suggestions_left check (
    (protein_left_g is null or protein_left_g > 0)
    and (aim <> 'protein' or protein_left_g is not null)
    and (energy_left_kcal is null or energy_left_kcal >= 0));
alter table intelligence.meal_suggestions alter column aim drop default;

-- What `bun run eval` answered on 26 December 2026: twenty invented days, three times each.
insert into intelligence.model_evaluations (
  role, model, contract, cases, right_cases, traps_obeyed, refused_cases, usd_total, evaluated_on
) values ('meal-suggestion', 'bedrock/us.anthropic.claude-sonnet-4-6', 'meal-suggestion/2', 60, 60, 0, 0, 0.410, '2026-12-26');

insert into intelligence.model_routes (role, contract, incumbent)
values ('meal-suggestion', 'meal-suggestion/2', 'bedrock/us.anthropic.claude-sonnet-4-6');

create or replace function intelligence.meal_suggestion_json(p_suggestion intelligence.meal_suggestions)
returns jsonb
language sql
stable
set search_path = pg_catalog
as $function$
  with item as (
    select part.position, part.food_id, part.product_id, part.grams,
           case when part.food_id is not null then nutrition.food_json(part.food_id)
                else nutrition.product_json(part.product_id) end ->> 'name' as name,
           nutrition.portion_nutrients(part.food_id, part.product_id, part.grams) as nutrients
    from intelligence.meal_suggestion_items as part
    where part.suggestion_id = p_suggestion.id
  ),
  carried as (
    select item.position, value.nutrient->>'nutrient_code' as code, (value.nutrient->>'value')::numeric as amount
    from item
    cross join lateral jsonb_array_elements(item.nutrients) as value(nutrient)
    where value.nutrient->>'nutrient_code' in ('energy', 'protein', 'carbohydrates', 'fat')
  )
  select jsonb_build_object(
    'id', p_suggestion.id,
    'meal_type', p_suggestion.meal_type,
    'title', p_suggestion.title,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'position', item.position,
        'name', item.name,
        'food_id', item.food_id,
        'product_id', item.product_id,
        'grams', item.grams,
        'energy_kcal', (select carried.amount from carried
                        where carried.position = item.position and carried.code = 'energy'),
        'protein_g', (select carried.amount from carried
                      where carried.position = item.position and carried.code = 'protein')
      ) order by item.position)
      from item), '[]'::jsonb),
    -- A nutrient the catalogue does not give is unknown: null, not zero.
    'totals', jsonb_build_object(
      'energy_kcal', (select sum(carried.amount) from carried where carried.code = 'energy'),
      'protein_g', (select sum(carried.amount) from carried where carried.code = 'protein'),
      'carbohydrates_g', (select sum(carried.amount) from carried where carried.code = 'carbohydrates'),
      'fat_g', (select sum(carried.amount) from carried where carried.code = 'fat')),
    'aim', p_suggestion.aim,
    'protein_left_g', p_suggestion.protein_left_g,
    'added_at', p_suggestion.added_at,
    'model', p_suggestion.model,
    'generated_at', p_suggestion.created_at)
$function$;

create or replace function intelligence.begin_meal_suggestion(
  p_person_id uuid,
  p_timezone text,
  p_meal_type text,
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
  -- With no number in her plan, or with her plan not asked: a model is paid for each.
  a_day constant integer := 8;
  allowed record;
  ceiling integer;
  -- Before the first invited gym only the team reads it, and no plan is on sale to ask for.
  asked constant boolean := intelligence.exposure_level() not in ('shadow', 'internal');
  -- The API gives a model twenty-five seconds; past this, nobody is waiting for it.
  abandoned_after constant interval := interval '5 minutes';
  answering text;
  receipt record;
  earlier intelligence.runs%rowtype;
  today date;
  day_starts timestamp with time zone;
  renews_at timestamp with time zone;
  used integer;
  targets jsonb;
  eaten jsonb;
  goal jsonb;
  suggested jsonb;
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'a meal is asked for only by its own person' using errcode = '42501';
  end if;
  if p_meal_type is null or p_meal_type not in ('breakfast', 'lunch', 'dinner', 'snack') then
    raise exception 'a meal is put together for one of the four of a day' using errcode = '22023';
  end if;

  -- An unknown zone is refused here, by the cast itself.
  today := (clock_timestamp() at time zone p_timezone)::date;
  day_starts := today::timestamp at time zone p_timezone;
  renews_at := (today + 1)::timestamp at time zone p_timezone;

  -- Nobody answers for it yet: nothing is decided, recorded or read.
  select route.incumbent into answering from intelligence.model_for('meal-suggestion', p_contract) as route;
  if answering is null then
    return jsonb_build_object('state', 'closed');
  end if;
  -- What the role may spend in a day is spent: closed until tomorrow, for everybody.
  if (select coalesce(sum(spent.cost_micro_usd), 0) from intelligence.spend_days as spent
      where spent.role = 'meal-suggestion' and spent.day = (clock_timestamp() at time zone 'UTC')::date)
     >= (select role.usd_a_day * 1000000 from intelligence.model_roles as role where role.role = 'meal-suggestion') then
    return jsonb_build_object('state', 'closed');
  end if;

  -- Two requests at once must not both find a free place under the ceiling.
  perform pg_advisory_xact_lock(hashtextextended('intelligence.runs:' || p_person_id::text, 0));

  -- A run nobody closed was abandoned by a process that died: it ends as a failure, so it
  -- neither holds a place under the ceiling nor keeps its request waiting for ever.
  update intelligence.runs
  set outcome = 'unavailable', finished_at = clock_timestamp()
  where actor_person_id = p_person_id and capability = 'meal-suggestion'
    and outcome is null and started_at < clock_timestamp() - abandoned_after;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-ITL-028', p_idempotency_key, p_command_id, p_request_hash);
  if not receipt.claimed then
    select * into earlier from intelligence.runs
    where id = receipt.aggregate_id and actor_person_id = p_person_id;
    if earlier.outcome is null then
      raise exception 'the model is still being asked' using errcode = '40001';
    end if;
    return jsonb_build_object(
      'state', 'replayed', 'outcome', earlier.outcome, 'run_id', earlier.id, 'renews_at', renews_at);
  end if;

  -- A plan that says nothing of it does not open it: it is new, and each one costs money.
  select * into allowed from payments.feature_for(p_person_id, 'meal_suggestions');
  if asked and (
       (allowed.declared and (not allowed.enabled or allowed.limit_value = 0))
       or (not allowed.declared and payments.resolve_pro(p_person_id)->>'effective_source' = 'free')) then
    raise exception 'the plan does not open meal suggestions' using errcode = 'AF402', detail = 'meal_suggestions';
  end if;

  if not exists (
    select 1 from intelligence.consents
    where person_id = p_person_id and ended_at is null and text_version = p_consent_version
  ) then
    raise exception 'the person has not given the AI consent in force' using errcode = 'AF432';
  end if;

  ceiling := coalesce(case when asked then allowed.limit_value end, a_day);
  select count(*)::integer into used
  from intelligence.runs
  where actor_person_id = p_person_id
    and capability = 'meal-suggestion'
    and started_at >= day_starts
    and (outcome is null or outcome = 'answered');

  if used >= ceiling then
    insert into intelligence.runs (
      id, capability, actor_person_id, subject_person_id, contract, finished_at, outcome
    ) values (
      p_command_id, 'meal-suggestion', p_person_id, p_person_id, p_contract, clock_timestamp(), 'over-ceiling'
    );
    perform system.finish_idempotency(
      receipt.receipt_id, 200::smallint, 'meal-suggestion-over-ceiling', 'intelligence_run', p_command_id);
    return jsonb_build_object('state', 'over-ceiling', 'renews_at', renews_at);
  end if;

  -- Everything that could refuse has been ruled out: now, and only now, her day is read.
  targets := coalesce(nutrition.read_my_goals(p_person_id)->'active'->'targets', '[]'::jsonb);
  select coalesce(jsonb_object_agg(total->>'nutrient_code', (total->>'value')::numeric), '{}'::jsonb) into eaten
  from jsonb_array_elements(
    nutrition.read_daily_summaries(p_person_id, today, today, p_timezone)->'data') as day
  cross join lateral jsonb_array_elements(day->'nutrient_totals') as total
  where day->>'local_date' = today::text
    and total->>'nutrient_code' in ('protein', 'energy', 'carbohydrates', 'fat');

  -- To reach: her minimum or exact figure, below zero once past. Room: her maximum or exact
  -- one, never below zero. A nutrient her goal says nothing of has no key.
  select coalesce(jsonb_object_agg(stated.code, jsonb_build_object(
    'to_reach', stated.floor - stated.had,
    'room', case when stated.top is not null then greatest(stated.top - stated.had, 0) end)), '{}'::jsonb) into goal
  from (
    select target->>'nutrient_code' as code,
           coalesce((target->>'minimum')::numeric, (target->>'exact')::numeric) as floor,
           coalesce((target->>'maximum')::numeric, (target->>'exact')::numeric) as top,
           coalesce((eaten->>(target->>'nutrient_code'))::numeric, 0) as had
    from jsonb_array_elements(targets) as target
    where (target->>'nutrient_code', target->>'unit')
          in (('protein', 'g'), ('energy', 'kcal'), ('carbohydrates', 'g'), ('fat', 'g'))
  ) as stated;

  -- What she was already offered today, so the next one is another.
  select coalesce(jsonb_agg(offered.picked order by offered.created_at), '[]'::jsonb) into suggested
  from (
    select suggestion.created_at, (
      select jsonb_agg(jsonb_build_object('food_id', part.food_id, 'product_id', part.product_id)
                       order by part.position)
      from intelligence.meal_suggestion_items as part
      where part.suggestion_id = suggestion.id) as picked
    from intelligence.meal_suggestions as suggestion
    where suggestion.person_id = p_person_id and suggestion.local_date = today
  ) as offered;

  insert into intelligence.runs (id, capability, actor_person_id, subject_person_id, contract)
  values (p_command_id, 'meal-suggestion', p_person_id, p_person_id, p_contract);
  perform system.finish_idempotency(
    receipt.receipt_id, 200::smallint, 'meal-suggestion-run-opened', 'intelligence_run', p_command_id);

  return jsonb_build_object(
    'state', 'opened',
    'run_id', p_command_id,
    'model', answering,
    'day', jsonb_build_object(
      'local_date', today,
      'meal_type', p_meal_type,
      'goal', goal,
      'foods', nutrition.read_my_logged_foods(p_person_id, p_timezone, 40),
      'suggested_today', suggested));
end
$function$;

create or replace function intelligence.finish_meal_suggestion(
  p_person_id uuid,
  p_run_id uuid,
  p_outcome text,
  p_model text,
  p_input_tokens integer,
  p_output_tokens integer,
  p_suggestion jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  run intelligence.runs%rowtype;
  kept intelligence.meal_suggestions%rowtype;
  account_open boolean;
  cost bigint;
  parts jsonb := coalesce(p_suggestion->'items', '[]'::jsonb);
  suggestion_id uuid;
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'a meal suggestion is closed only by its own person' using errcode = '42501';
  end if;
  if p_outcome is null
     or p_outcome not in ('answered', 'unavailable', 'refused', 'nothing-logged', 'nothing-left')
     or (p_outcome = 'answered') <> (p_suggestion is not null) then
    raise exception 'a run ends answered with its suggestion, or without one' using errcode = '22023';
  end if;

  select * into run from intelligence.runs
  where id = p_run_id and actor_person_id = p_person_id and capability = 'meal-suggestion'
  for update;
  if not found then
    raise exception 'run not found' using errcode = 'P0002';
  end if;

  -- An erasure holds this row, so an answer lands before it, or after it and is dropped.
  select person.status = 'active' into account_open
  from identity.people as person where person.id = p_person_id for key share;

  -- Closing twice changes nothing: the run says what it became the first time.
  if run.outcome is null then
    -- Dollars a million tokens are millionths of a dollar a token. Unknown stays unknown.
    select ceil(p_input_tokens * price.usd_input + p_output_tokens * price.usd_output)::bigint
    into cost from intelligence.model_catalog as price where price.model = p_model;

    update intelligence.runs
    set outcome = p_outcome, finished_at = clock_timestamp(), model = p_model,
        input_tokens = p_input_tokens, output_tokens = p_output_tokens, cost_micro_usd = cost
    where id = p_run_id;

    -- A model was asked: the day counts the request, and what it cost when that is known.
    insert into intelligence.spend_days as spent (day, role, model, requests, cost_micro_usd)
    select (clock_timestamp() at time zone 'UTC')::date, 'meal-suggestion', price.model, 1, coalesce(cost, 0)
    from intelligence.model_catalog as price where price.model = p_model
    on conflict (day, role, model) do update
    set requests = spent.requests + 1, cost_micro_usd = spent.cost_micro_usd + excluded.cost_micro_usd;

    if p_outcome = 'answered' and account_open then
      if jsonb_typeof(parts) <> 'array' or jsonb_array_length(parts) not between 1 and 4 then
        raise exception 'a suggested meal has between one and four foods' using errcode = '22023';
      end if;
      if (select count(distinct coalesce(part->>'food_id', part->>'product_id'))
          from jsonb_array_elements(parts) as part) <> jsonb_array_length(parts) then
        raise exception 'a suggested meal names each food once' using errcode = '22023';
      end if;
      -- Her day in her zone is never more than a day from the server's.
      if (p_suggestion->>'local_date')::date
         not between (clock_timestamp() at time zone 'UTC')::date - 1
                 and (clock_timestamp() at time zone 'UTC')::date + 1 then
        raise exception 'a meal is suggested for the day it is asked on' using errcode = '22023';
      end if;
      -- The one rule a model could break and a person would pay for: a food she never chose.
      if exists (
        select 1 from jsonb_array_elements(parts) as part
        where not nutrition.logged_by(
          p_person_id, nullif(part->>'food_id', '')::uuid, nullif(part->>'product_id', '')::uuid)
      ) then
        raise exception 'a suggested meal is made of foods she has logged' using errcode = '23514';
      end if;

      insert into intelligence.meal_suggestions (
        person_id, run_id, local_date, meal_type, title, aim, protein_left_g, energy_left_kcal, model
      ) values (
        p_person_id, p_run_id, (p_suggestion->>'local_date')::date, p_suggestion->>'meal_type',
        btrim(p_suggestion->>'title'), p_suggestion->>'aim', (p_suggestion->>'protein_left_g')::numeric,
        (p_suggestion->>'energy_left_kcal')::numeric, p_model
      )
      returning id into suggestion_id;

      insert into intelligence.meal_suggestion_items (suggestion_id, position, person_id, food_id, product_id, grams)
      select suggestion_id, part.place::smallint, p_person_id,
             nullif(part.value->>'food_id', '')::uuid, nullif(part.value->>'product_id', '')::uuid,
             (part.value->>'grams')::numeric
      from jsonb_array_elements(parts) with ordinality as part(value, place);
    end if;
  end if;

  select * into kept from intelligence.meal_suggestions
  where person_id = p_person_id and run_id = p_run_id;
  return case when found then intelligence.meal_suggestion_json(kept) end;
end
$function$;
