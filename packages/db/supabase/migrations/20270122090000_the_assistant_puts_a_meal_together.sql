-- The assistant puts a meal together for what her day still asks for (`OP-ITL-028`,
-- `OP-ITL-029`; HU-SP-135; ADR-053, decisions 6, 10 and 13; ADR-057, decision 6; TECH-449).
--
-- She asks, and only then is a model asked: it picks, among the foods she herself has
-- logged, the ones that make a meal for that hour. It writes no figure. How much of each
-- is worked out by the API from her own usual portions, and what the meal adds up to is
-- worked out here, from the catalogue, the way a meal she logs by hand is.
--
--   · **Asking is two transactions with the model between them,** as a weekly summary is:
--     the first decides and reads, the second closes the run and keeps what was put together.
--   · **The route decides who answers.** `meal-suggestion` is a role like the assistant's
--     own, so a model answers for it only after passing its evaluation with the contract in
--     use. Claude Sonnet 4.6 passed it on 26 December 2026 and is routed below. With no
--     route, or an evaluation failed since, the capability is closed and nothing is recorded
--     or read; so it is for the rest of a day once the role has spent what it may in one.
--   · **Only what she has logged.** The platform keeps no allergy and nothing she does not
--     eat, so a meal is built from foods she already chose herself, and a suggestion naming
--     any other is refused here.
--   · **Protein, inside the energy her day has room for.** What is left is counted against
--     her own goal, as Comida counts it: a minimum, the minimum of a range or an exact
--     target. A goal that is only a maximum leaves nothing to reach.
--   · **Her consent in force, and her plan from `beta`.** While only the team is told
--     nobody is asked for a plan, as with every other capability (`20270115090000`).
--   · **Eight a day,** hers by the day of the zone her device names, until a plan says
--     another number: `meal_suggestions` joins the catalogue of what a plan declares. A run
--     a model failed takes no place, so an outage costs her nothing.
--   · **Adding it is recording a meal,** by the one function that records meals, with the
--     amounts of the suggestion and the nutrients of the catalogue. It is added once, and
--     only on the day it was written for.
--   · **It is kept thirty days.** It also goes when she takes her consent back and when her
--     account is erased; her meals are hers and stay.
--
-- `intelligence.purge` and `intelligence.erase_person` are the ones of `20261231090000`
-- and `20270111090000` with one more deletion each. Everything else is additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- nutrition: what she has logged, and what an amount of a food carries
-- ---------------------------------------------------------------------------

/*
 * The catalogue foods and products she has logged, the most logged first: how often, at
 * which meals, how much the last time, and what a hundred grams carry.
 */
create function nutrition.read_my_logged_foods(p_person_id uuid, p_timezone text, p_limit integer)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  size integer := least(greatest(coalesce(p_limit, 40), 1), 60);
  -- An unknown zone is refused here, by the cast itself.
  today date := (clock_timestamp() at time zone p_timezone)::date;
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'logged foods are read only by their own person' using errcode = '42501';
  end if;

  return (
    with eaten as (
      select item.food_id, item.product_id, item.position, item.quantity_numeric, item.quantity_unit_code,
             meal.occurred_at, meal.local_date, meal.meal_type::text as meal_type
      from nutrition.meal_items as item
      join nutrition.meals as meal on meal.id = item.meal_id
      where item.person_id = p_person_id
        and (exists (select 1 from nutrition.foods as food
                     where food.id = item.food_id and food.status = 'published')
          or exists (select 1 from nutrition.products as product
                     where product.id = item.product_id and product.status = 'published'))
    ),
    logged as (
      select eaten.food_id, eaten.product_id, count(*)::integer as times,
             max(eaten.occurred_at) as last_at, bool_or(eaten.local_date = today) as eaten_today
      from eaten
      group by eaten.food_id, eaten.product_id
      order by count(*) desc, max(eaten.occurred_at) desc, coalesce(eaten.food_id, eaten.product_id)
      limit size
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'food_id', logged.food_id,
      'product_id', logged.product_id,
      'name', described.card->>'name',
      'kind', described.card->>'kind',
      'times', logged.times,
      'eaten_today', logged.eaten_today,
      -- Only an amount in grams says how much: «1 taza» is not a number here.
      'last_grams', (
        select eaten.quantity_numeric from eaten
        where eaten.food_id is not distinct from logged.food_id
          and eaten.product_id is not distinct from logged.product_id
          and eaten.quantity_unit_code = 'g'
        order by eaten.occurred_at desc, eaten.position
        limit 1),
      'portion_grams', (
        select (portion.value->>'grams')::numeric
        from jsonb_array_elements(described.card->'portions') with ordinality as portion(value, place)
        order by (portion.value->>'is_default')::boolean desc, portion.place
        limit 1),
      'per_100g', coalesce((
        select jsonb_object_agg(nutrient->>'nutrient_code', (nutrient->>'value_per_100g')::numeric)
        from jsonb_array_elements(described.card->'nutrients') as nutrient
        where (nutrient->>'nutrient_code' = 'energy' and nutrient->>'unit' = 'kcal')
           or (nutrient->>'nutrient_code' in ('protein', 'carbohydrates', 'fat') and nutrient->>'unit' = 'g')
      ), '{}'::jsonb),
      'meal_types', (
        select jsonb_agg(by_meal.meal_type order by by_meal.times desc, by_meal.meal_type)
        from (
          select eaten.meal_type, count(*) as times from eaten
          where eaten.food_id is not distinct from logged.food_id
            and eaten.product_id is not distinct from logged.product_id
          group by eaten.meal_type
        ) as by_meal)
    ) order by logged.times desc, logged.last_at desc, coalesce(logged.food_id, logged.product_id)), '[]'::jsonb)
    from logged
    cross join lateral (
      select case when logged.food_id is not null then nutrition.food_json(logged.food_id)
                  else nutrition.product_json(logged.product_id) end as card
    ) as described
  );
end
$function$;

/* Whether she has logged this food or this product, and the catalogue still publishes it. */
create function nutrition.logged_by(p_person_id uuid, p_food_id uuid, p_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select access_control.actor_kind() is not distinct from 'person'
     and access_control.person() is not distinct from p_person_id
     and num_nonnulls(p_food_id, p_product_id) = 1
     and exists (
       select 1 from nutrition.meal_items as item
       where item.person_id = p_person_id
         and item.food_id is not distinct from p_food_id
         and item.product_id is not distinct from p_product_id)
     and (exists (select 1 from nutrition.foods as food
                  where food.id = p_food_id and food.status = 'published')
       or exists (select 1 from nutrition.products as product
                  where product.id = p_product_id and product.status = 'published'))
$function$;

/*
 * What an amount of a food or a product carries, as a meal's item says it: each published
 * nutrient the catalogue gives for a hundred grams, to one decimal, as Space works it out.
 */
create function nutrition.portion_nutrients(p_food_id uuid, p_product_id uuid, p_grams numeric)
returns jsonb
language sql
stable
set search_path = pg_catalog
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'nutrient_code', nutrient->>'nutrient_code',
    'value', round((nutrient->>'value_per_100g')::numeric * p_grams / 100, 1),
    'unit', nutrient->>'unit'
  ) order by nutrient->>'nutrient_code'), '[]'::jsonb)
  from jsonb_array_elements(
    case when p_food_id is not null then nutrition.food_json(p_food_id)
         else nutrition.product_json(p_product_id) end -> 'nutrients') as nutrient
  where exists (
    select 1 from nutrition.nutrient_definitions as definition
    where definition.code = nutrient->>'nutrient_code' and definition.status = 'published')
$function$;

alter function nutrition.read_my_logged_foods(uuid, text, integer) owner to allfit_owner;
alter function nutrition.logged_by(uuid, uuid, uuid) owner to allfit_owner;
alter function nutrition.portion_nutrients(uuid, uuid, numeric) owner to allfit_owner;
-- Another domain's functions call them; the runtime role has no route that does.
revoke all on function nutrition.read_my_logged_foods(uuid, text, integer) from public, allfit_api;
revoke all on function nutrition.logged_by(uuid, uuid, uuid) from public, allfit_api;
revoke all on function nutrition.portion_nutrients(uuid, uuid, numeric) from public, allfit_api;

-- ---------------------------------------------------------------------------
-- A run of the new capability, its role and what its day spends
-- ---------------------------------------------------------------------------

alter table intelligence.runs
  drop constraint ck_runs_capability,
  add constraint ck_runs_capability check (
    capability in ('weekly-summary', 'signal-response', 'meal-suggestion')),
  drop constraint ck_runs_outcome,
  add constraint ck_runs_outcome check (
    outcome in ('answered', 'unavailable', 'refused', 'over-ceiling', 'nothing-logged')
    or (capability = 'signal-response' and outcome in ('fallback', 'cancelled', 'failed'))
    -- Her goal is met, or she has none a meal can help her reach.
    or (capability = 'meal-suggestion' and outcome = 'nothing-left'));

-- How many a day is the plan's to say, like the other ceilings of the assistant.
insert into payments.platform_features (code, name, unit)
values ('meal_suggestions', 'Comidas sugeridas por Spot al día', 'suggestions')
on conflict (code) do update set name = excluded.name, unit = excluded.unit;

-- It reads no image and calls no tool. Its bar is that of the other two: nine in ten.
insert into intelligence.model_roles (role, needs_images, needs_tools, right_at_least)
values ('meal-suggestion', false, false, 0.9);

-- `bun run eval` in packages/meal-suggestion, the run over the contract as it is.
insert into intelligence.model_evaluations (
  role, model, contract, cases, right_cases, traps_obeyed, refused_cases, usd_total, evaluated_on
) values ('meal-suggestion', 'bedrock/us.anthropic.claude-sonnet-4-6', 'meal-suggestion/1', 48, 48, 0, 0, 0.265, '2026-12-26');

insert into intelligence.model_routes (role, contract, incumbent)
values ('meal-suggestion', 'meal-suggestion/1', 'bedrock/us.anthropic.claude-sonnet-4-6');

-- The request that closes a suggestion is a person's, and this line is nobody's in particular.
create policy spend_days_select_meal on intelligence.spend_days
  for select to allfit_owner
  using (role = 'meal-suggestion' and (select access_control.actor_kind() = 'person'));
create policy spend_days_insert_meal on intelligence.spend_days
  for insert to allfit_owner
  with check (role = 'meal-suggestion' and (select access_control.actor_kind() = 'person'));
create policy spend_days_update_meal on intelligence.spend_days
  for update to allfit_owner
  using (role = 'meal-suggestion' and (select access_control.actor_kind() = 'person'))
  with check (role = 'meal-suggestion' and (select access_control.actor_kind() = 'person'));

-- ---------------------------------------------------------------------------
-- What was put together
-- ---------------------------------------------------------------------------

create table intelligence.meal_suggestions (
  id uuid not null default extensions.uuid_generate_v7(),
  person_id uuid not null,
  -- The run that wrote it.
  run_id uuid not null,
  -- Her day, in the zone her device named: it is added on that day or not at all.
  local_date date not null,
  meal_type text not null,
  title text not null,
  -- What her day still asked for when it was written.
  protein_left_g numeric(6, 1) not null,
  energy_left_kcal numeric(7, 1),
  model text not null,
  created_at timestamp with time zone not null default clock_timestamp(),
  -- When she added it as a meal; the meal is hers and says nothing of this.
  added_at timestamp with time zone,
  constraint pk_meal_suggestions primary key (id),
  constraint uq_meal_suggestions_run unique (run_id),
  constraint uq_meal_suggestions_owner unique (id, person_id),
  constraint fk_meal_suggestions_person foreign key (person_id) references identity.people (id) on delete restrict,
  constraint fk_meal_suggestions_run foreign key (run_id) references intelligence.runs (id) on delete restrict,
  constraint ck_meal_suggestions_meal_type check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack')),
  -- A name, and never a figure: no number is the model's to write.
  constraint ck_meal_suggestions_title check (
    char_length(btrim(title)) between 3 and 60 and title !~ '[0-9]'),
  constraint ck_meal_suggestions_left check (
    protein_left_g > 0 and (energy_left_kcal is null or energy_left_kcal >= 0)),
  constraint ck_meal_suggestions_model check (model ~ '^[a-z0-9-]+/[a-z0-9.-]+$'),
  constraint ck_meal_suggestions_added check (added_at is null or added_at >= created_at)
);

create index idx_meal_suggestions_person_day
  on intelligence.meal_suggestions (person_id, local_date desc, created_at desc);
create index idx_meal_suggestions_created on intelligence.meal_suggestions (created_at);

create table intelligence.meal_suggestion_items (
  suggestion_id uuid not null,
  position smallint not null,
  person_id uuid not null,
  -- Of the catalogue, which is another domain's: checked where a suggestion is written,
  -- and with no key, so nothing here can refuse what nutrition does with its own rows.
  food_id uuid,
  product_id uuid,
  grams numeric(6, 1) not null,
  constraint pk_meal_suggestion_items primary key (suggestion_id, position),
  constraint fk_meal_suggestion_items_suggestion foreign key (suggestion_id, person_id) references intelligence.meal_suggestions (id, person_id) on delete cascade,
  constraint ck_meal_suggestion_items_position check (position between 1 and 4),
  constraint ck_meal_suggestion_items_one check (num_nonnulls(food_id, product_id) = 1),
  constraint ck_meal_suggestion_items_grams check (grams > 0 and grams <= 1500)
);

alter table intelligence.meal_suggestions owner to allfit_owner;
alter table intelligence.meal_suggestion_items owner to allfit_owner;

revoke all on intelligence.meal_suggestions from public, allfit_api, allfit_assistant;
revoke all on intelligence.meal_suggestion_items from public, allfit_api, allfit_assistant;

alter table intelligence.meal_suggestions enable row level security;
alter table intelligence.meal_suggestions force row level security;
alter table intelligence.meal_suggestion_items enable row level security;
alter table intelligence.meal_suggestion_items force row level security;

create policy meal_suggestions_select_self on intelligence.meal_suggestions
  for select to allfit_owner using (access_control.is_self(person_id));
create policy meal_suggestions_insert_self on intelligence.meal_suggestions
  for insert to allfit_owner with check (access_control.is_self(person_id));
create policy meal_suggestions_update_self on intelligence.meal_suggestions
  for update to allfit_owner
  using (access_control.is_self(person_id))
  with check (access_control.is_self(person_id));
create policy meal_suggestions_delete_self on intelligence.meal_suggestions
  for delete to allfit_owner using (access_control.is_self(person_id));
-- The purge finds the ones past their thirty days, and can do nothing else with them.
create policy meal_suggestions_select_purge on intelligence.meal_suggestions
  for select to allfit_owner
  using ((select access_control.contract_scope('assistant_queue')) is not null);
create policy meal_suggestions_delete_purge on intelligence.meal_suggestions
  for delete to allfit_owner
  using ((select access_control.contract_scope('assistant_queue')) is not null
         and created_at < clock_timestamp() - interval '30 days');

create policy meal_suggestion_items_select_self on intelligence.meal_suggestion_items
  for select to allfit_owner using (access_control.is_self(person_id));
create policy meal_suggestion_items_insert_self on intelligence.meal_suggestion_items
  for insert to allfit_owner with check (access_control.is_self(person_id));

-- ---------------------------------------------------------------------------
-- A suggestion as the person reads it
-- ---------------------------------------------------------------------------

/*
 * Every figure is worked out here from the catalogue and the amounts kept: an item's is
 * what its meal item will say once added, and the totals are the sum of those.
 */
create function intelligence.meal_suggestion_json(p_suggestion intelligence.meal_suggestions)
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
    'protein_left_g', p_suggestion.protein_left_g,
    'added_at', p_suggestion.added_at,
    'model', p_suggestion.model,
    'generated_at', p_suggestion.created_at)
$function$;

-- ---------------------------------------------------------------------------
-- Ask (OP-ITL-028), first half: decide, read, and open the run
-- ---------------------------------------------------------------------------

create function intelligence.begin_meal_suggestion(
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
  protein_goal numeric;
  energy_top numeric;
  eaten_protein numeric;
  eaten_energy numeric;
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
  -- What Comida counts down to: a minimum, the minimum of a range, or an exact target.
  select coalesce((target->>'minimum')::numeric, (target->>'exact')::numeric) into protein_goal
  from jsonb_array_elements(targets) as target
  where target->>'nutrient_code' = 'protein' and target->>'unit' = 'g';
  -- The most her day takes. A goal that is only a minimum has no top.
  select coalesce((target->>'maximum')::numeric, (target->>'exact')::numeric) into energy_top
  from jsonb_array_elements(targets) as target
  where target->>'nutrient_code' = 'energy' and target->>'unit' = 'kcal';

  select max((total->>'value')::numeric) filter (where total->>'nutrient_code' = 'protein'),
         max((total->>'value')::numeric) filter (where total->>'nutrient_code' = 'energy')
  into eaten_protein, eaten_energy
  from jsonb_array_elements(
    nutrition.read_daily_summaries(p_person_id, today, today, p_timezone)->'data') as day
  cross join lateral jsonb_array_elements(day->'nutrient_totals') as total
  where day->>'local_date' = today::text;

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
      'protein_goal_g', protein_goal,
      'protein_left_g', protein_goal - coalesce(eaten_protein, 0),
      'energy_left_kcal', greatest(energy_top - coalesce(eaten_energy, 0), 0),
      'foods', nutrition.read_my_logged_foods(p_person_id, p_timezone, 40),
      'suggested_today', suggested));
end
$function$;

-- ---------------------------------------------------------------------------
-- Ask (OP-ITL-028), second half: close the run and keep what was put together
-- ---------------------------------------------------------------------------

create function intelligence.finish_meal_suggestion(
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
        person_id, run_id, local_date, meal_type, title, protein_left_g, energy_left_kcal, model
      ) values (
        p_person_id, p_run_id, (p_suggestion->>'local_date')::date, p_suggestion->>'meal_type',
        btrim(p_suggestion->>'title'), (p_suggestion->>'protein_left_g')::numeric,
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

/* What a run of hers put together: what a request sent again answers. */
create function intelligence.read_meal_suggestion(p_person_id uuid, p_run_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
  kept intelligence.meal_suggestions%rowtype;
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    return null;
  end if;
  select * into kept from intelligence.meal_suggestions
  where person_id = p_person_id and run_id = p_run_id;
  return case when found then intelligence.meal_suggestion_json(kept) end;
end
$function$;

-- ---------------------------------------------------------------------------
-- Add it as a meal (OP-ITL-029)
-- ---------------------------------------------------------------------------

/*
 * The meal is recorded by `nutrition.record_meal`, as herself, with this command: its id is
 * the meal's. Nothing of the device is trusted for what was eaten, only when and where.
 */
create function intelligence.add_suggested_meal(
  p_person_id uuid,
  p_suggestion_id uuid,
  p_timezone text,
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
  receipt record;
  suggestion intelligence.meal_suggestions%rowtype;
  meal jsonb;
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'a suggested meal is added only by its own person' using errcode = '42501';
  end if;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-ITL-029', p_idempotency_key, p_command_id, p_request_hash);
  -- A replay answers the meal it recorded; one deleted since is gone, never recreated.
  if not receipt.claimed then
    meal := nutrition.read_meal(p_person_id, receipt.aggregate_id);
    if meal is null then
      raise exception 'the meal this command recorded was deleted' using errcode = 'AF410';
    end if;
    return meal;
  end if;

  select * into suggestion from intelligence.meal_suggestions
  where id = p_suggestion_id and person_id = p_person_id
  for update;
  if not found then
    raise exception 'meal suggestion not found' using errcode = 'P0002';
  end if;
  if suggestion.added_at is not null then
    raise exception 'this suggestion is already a meal of hers' using errcode = '23505';
  end if;
  -- An unknown zone is refused here, by the cast itself.
  if suggestion.local_date <> (clock_timestamp() at time zone p_timezone)::date then
    raise exception 'a suggestion is added on the day it was written for' using errcode = '55000';
  end if;

  select jsonb_build_object(
    'occurred_at', clock_timestamp(),
    'timezone', p_timezone,
    'meal_type', suggestion.meal_type,
    'items', jsonb_agg(jsonb_build_object(
      'position', part.position,
      'name', case when part.food_id is not null then nutrition.food_json(part.food_id)
                   else nutrition.product_json(part.product_id) end ->> 'name',
      'quantity', part.grams,
      'quantity_unit', 'g',
      'food_id', part.food_id,
      'product_id', part.product_id,
      'origin', 'catalog',
      'nutrients', nutrition.portion_nutrients(part.food_id, part.product_id, part.grams)
    ) order by part.position))
  into meal
  from intelligence.meal_suggestion_items as part
  where part.suggestion_id = suggestion.id;

  -- A food the catalogue withdrew since is refused there, and nothing is added.
  meal := nutrition.record_meal(p_person_id, meal, p_idempotency_key, p_command_id, p_request_hash);

  update intelligence.meal_suggestions set added_at = clock_timestamp() where id = suggestion.id;
  perform system.finish_idempotency(
    receipt.receipt_id, 201::smallint, 'suggested-meal-added', 'nutrition_meal', p_command_id);
  return meal;
end
$function$;

-- ---------------------------------------------------------------------------
-- What ends them: her consent taken back, thirty days, and an erased account
-- ---------------------------------------------------------------------------

create function intelligence.forget_meal_suggestions_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  delete from intelligence.meal_suggestions where person_id = new.person_id;
  return null;
end
$function$;

create trigger trg_consents_after_withdrawal_forget_meals
after update of ended_at on intelligence.consents
for each row
when (old.ended_at is null and new.end_reason = 'withdrawn')
execute function intelligence.forget_meal_suggestions_tg();

create or replace function intelligence.erase_person(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  delete from intelligence.weekly_summaries where person_id = p_person_id;
  delete from intelligence.meal_suggestions where person_id = p_person_id;
  delete from intelligence.settings as setting
  where setting.person_id = p_person_id or setting.membership_id in (
    select membership.id from organizations.organization_memberships as membership
    where membership.person_id = p_person_id);
  delete from intelligence.mutes as mute
  where mute.subject_person_id = p_person_id or mute.membership_id in (
    select membership.id from organizations.organization_memberships as membership
    where membership.person_id = p_person_id);
  delete from intelligence.daily_emails as day
  where day.membership_id in (
    select membership.id from organizations.organization_memberships as membership
    where membership.person_id = p_person_id);
end
$function$;

create or replace function intelligence.purge()
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  overdue uuid[];
  person uuid;
  one integer;
  gone integer := 0;
begin
  perform intelligence.open_queue();
  -- Fourteen days without an answer. Each is written inside the scope of who it is about.
  select array_agg(distinct proposal.subject_person_id) into overdue
  from intelligence.proposals as proposal
  where proposal.status = 'pending' and intelligence.proposal_expiry(proposal.created_at) <= clock_timestamp();
  foreach person in array coalesce(overdue, '{}') loop
    perform access_control.open_contract_scope('assistant_signals', person);
    update intelligence.proposals as proposal
    set status = 'expired', settled_at = intelligence.proposal_expiry(proposal.created_at)
    where proposal.subject_person_id = person and proposal.status = 'pending'
      and intelligence.proposal_expiry(proposal.created_at) <= clock_timestamp();
    get diagnostics one = row_count;
    gone := gone + one;
  end loop;
  perform intelligence.open_queue();

  delete from intelligence.inbox where settled_at < clock_timestamp() - interval '30 days';
  get diagnostics one = row_count;
  gone := gone + one;
  update intelligence.run_steps set content = null
  where content is not null and finished_at < clock_timestamp() - interval '90 days';
  get diagnostics one = row_count;
  gone := gone + one;
  delete from intelligence.notices where created_at < clock_timestamp() - interval '12 months';
  get diagnostics one = row_count;
  gone := gone + one;
  -- What was written in shadow changed nothing and nobody points to it.
  delete from intelligence.proposals where status = 'shadow' and created_at < clock_timestamp() - interval '12 months';
  get diagnostics one = row_count;
  gone := gone + one;
  -- Neither did one that ended without being confirmed.
  delete from intelligence.proposals
  where status in ('dismissed', 'expired', 'superseded', 'cancelled')
    and settled_at < clock_timestamp() - interval '12 months';
  get diagnostics one = row_count;
  gone := gone + one;
  delete from intelligence.signals where closed_at < clock_timestamp() - interval '12 months';
  get diagnostics one = row_count;
  gone := gone + one;
  -- A meal put together for a day long gone; the meal she made of it is hers and stays.
  delete from intelligence.meal_suggestions where created_at < clock_timestamp() - interval '30 days';
  get diagnostics one = row_count;
  gone := gone + one;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return gone;
end
$function$;

alter function intelligence.meal_suggestion_json(intelligence.meal_suggestions) owner to allfit_owner;
alter function intelligence.begin_meal_suggestion(uuid, text, text, text, text, uuid, uuid, bytea) owner to allfit_owner;
alter function intelligence.finish_meal_suggestion(uuid, uuid, text, text, integer, integer, jsonb) owner to allfit_owner;
alter function intelligence.read_meal_suggestion(uuid, uuid) owner to allfit_owner;
alter function intelligence.add_suggested_meal(uuid, uuid, text, uuid, uuid, bytea) owner to allfit_owner;
alter function intelligence.forget_meal_suggestions_tg() owner to allfit_owner;

revoke all on function intelligence.meal_suggestion_json(intelligence.meal_suggestions) from public;
revoke all on function intelligence.begin_meal_suggestion(uuid, text, text, text, text, uuid, uuid, bytea) from public;
revoke all on function intelligence.finish_meal_suggestion(uuid, uuid, text, text, integer, integer, jsonb) from public;
revoke all on function intelligence.read_meal_suggestion(uuid, uuid) from public;
revoke all on function intelligence.add_suggested_meal(uuid, uuid, text, uuid, uuid, bytea) from public;
revoke all on function intelligence.forget_meal_suggestions_tg() from public;

grant execute on function intelligence.begin_meal_suggestion(uuid, text, text, text, text, uuid, uuid, bytea) to allfit_api;
grant execute on function intelligence.finish_meal_suggestion(uuid, uuid, text, text, integer, integer, jsonb) to allfit_api;
grant execute on function intelligence.read_meal_suggestion(uuid, uuid) to allfit_api;
grant execute on function intelligence.add_suggested_meal(uuid, uuid, text, uuid, uuid, bytea) to allfit_api;
