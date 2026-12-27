-- A meal put together for what her day still asks for (`OP-ITL-028`, `OP-ITL-029`;
-- HU-SP-135; ADR-053, decisions 6, 10 and 13; ADR-057, decision 6).
--
-- Ana holds the AI consent, has a protein goal with a ceiling of energy, and has logged
-- chicken, rice, an egg, a yogurt and a food the catalogue withdrew since. Her neighbour
-- logged a food Ana never did. First what the migration routed, which is then taken away
-- so the rest is told from the start: nobody answers for the role and nothing happens;
-- then the refusals, which read nothing; then her day, the run, what is kept, the ceiling
-- of eight, the meal she makes of it, and what the neighbour, the runtime role, thirty
-- days, a consent taken back and an erasure do.
--
-- No model is asked here: the API does that between the two halves, so each test plays
-- its part by closing the run the way the API would.
--
-- `T-ITL-RLS-24`, `-26` to `-30`, `-33` and `-34` were watched failing against this
-- migration without its policies, its revokes and its actor checks: every forbidden act
-- succeeded. `-25` rests on each function's own filter, and `-31` and `-32` on the policies
-- of the day's spend, without which no run here could be closed at all.
begin;

select plan(65);

-- ———————————————————————————————— fixture

insert into identity.people (id, given_name, family_name, status)
values ('019f6d00-0000-7000-8000-000000000001', 'Ana', 'Sugerida', 'active'),
       ('019f6d00-0000-7000-8000-000000000002', 'La', 'Vecina', 'active'),
       ('019f6d00-0000-7000-8000-000000000004', 'Dora', 'Sinpermiso', 'active');

-- Only the team is told: nobody is asked for a plan, and none is on sale here.
insert into intelligence.exposure (level) values ('internal');

-- A text no migration will ever publish; Dora accepted none.
insert into intelligence.consent_versions (version) values ('2099-03-01'), ('2099-03-02');
insert into intelligence.consents (person_id, text_version)
values ('019f6d00-0000-7000-8000-000000000001', '2099-03-01'),
       ('019f6d00-0000-7000-8000-000000000002', '2099-03-01');

create function pg_temp.food(p_n integer)
returns uuid
language sql
immutable
as $fn$ select ('019f6d00-0000-7000-8000-000000000' || p_n::text)::uuid $fn$;

insert into nutrition.foods (id, name, kind, source, source_ref, status, published_at)
values (pg_temp.food(101), 'Pechuga de la sugerencia', 'ingredient', 'usda', '99990101', 'published', clock_timestamp()),
       (pg_temp.food(102), 'Arroz de la sugerencia', 'ingredient', 'usda', '99990102', 'published', clock_timestamp()),
       (pg_temp.food(103), 'Huevo de la sugerencia', 'ingredient', 'usda', '99990103', 'published', clock_timestamp()),
       (pg_temp.food(104), 'Retirado de la sugerencia', 'ingredient', 'usda', '99990104', 'published', clock_timestamp()),
       (pg_temp.food(105), 'Ajeno de la sugerencia', 'ingredient', 'usda', '99990105', 'published', clock_timestamp());
insert into nutrition.products (id, barcode, name, brand, icon, status, published_at)
values (pg_temp.food(201), '7700000099915', 'Yogur de la sugerencia', 'Marca Zeta', 'dairy', 'published', clock_timestamp());

insert into nutrition.food_nutrients (food_id, nutrient_definition_id, value_per_100g, unit_code)
select pg_temp.food(per.n), definition.id, per.value, definition.canonical_unit_code
from (values
  (101, 'energy', 165), (101, 'protein', 31), (101, 'carbohydrates', 0), (101, 'fat', 3.6),
  (102, 'energy', 130), (102, 'protein', 2.7), (102, 'carbohydrates', 28), (102, 'fat', 0.3),
  (103, 'energy', 155), (103, 'protein', 13), (103, 'carbohydrates', 1.1), (103, 'fat', 11),
  (104, 'energy', 120), (104, 'protein', 25),
  (105, 'energy', 100), (105, 'protein', 20)
) as per(n, code, value)
join nutrition.nutrient_definitions as definition on definition.code = per.code;
insert into nutrition.product_nutrients (product_id, nutrient_definition_id, value_per_100g, unit_code)
select pg_temp.food(201), definition.id, per.value, definition.canonical_unit_code
from (values ('energy', 60), ('protein', 10)) as per(code, value)
join nutrition.nutrient_definitions as definition on definition.code = per.code;

insert into nutrition.food_portions (food_id, label, grams, position, is_default)
values (pg_temp.food(101), '1 pechuga', 200, 1, false), (pg_temp.food(101), '1 filete', 120, 2, true),
       (pg_temp.food(102), '1 taza', 160, 1, true),
       (pg_temp.food(103), '1 huevo', 50, 1, true);
insert into nutrition.product_portions (product_id, label, grams, position, is_default)
values (pg_temp.food(201), '1 vaso', 150, 1, true);

-- Her day, in her zone.
create function pg_temp.today()
returns date
language sql
stable
as $fn$ select (clock_timestamp() at time zone 'America/Bogota')::date $fn$;

-- One item of a meal as Space sends it: the amount, and what it carries.
create function pg_temp.item(
  p_position integer, p_food uuid, p_product uuid, p_amount numeric, p_unit text, p_protein numeric, p_energy numeric
)
returns jsonb
language sql
as $fn$
  select jsonb_build_object('position', p_position, 'name', 'Lo que comió', 'quantity', p_amount,
    'quantity_unit', p_unit, 'food_id', p_food, 'product_id', p_product, 'origin', 'catalog',
    'nutrients', jsonb_build_array(
      jsonb_build_object('nutrient_code', 'protein', 'value', p_protein, 'unit', 'g'),
      jsonb_build_object('nutrient_code', 'energy', 'value', p_energy, 'unit', 'kcal')))
$fn$;

create function pg_temp.ate(p_person uuid, p_day date, p_hour text, p_meal text, p_items jsonb)
returns void
language sql
as $fn$
  select nutrition.record_meal(p_person,
    jsonb_build_object(
      'occurred_at', to_char(p_day, 'YYYY-MM-DD') || 'T' || p_hour || ':00-05:00',
      'timezone', 'America/Bogota', 'meal_type', p_meal, 'items', p_items),
    gen_random_uuid(), extensions.uuid_generate_v7(), extensions.gen_random_bytes(32))
$fn$;

select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', '019f6d00-0000-7000-8000-000000000001', true);

-- Chicken twice, the last time 150 g; rice and the withdrawn one once. Today, at the
-- first minute of her day, an egg and a yogurt she measured in millilitres.
select pg_temp.ate('019f6d00-0000-7000-8000-000000000001', pg_temp.today() - 2, '19:00', 'dinner',
  jsonb_build_array(pg_temp.item(1, pg_temp.food(101), null, 180, 'g', 55.8, 297)));
select pg_temp.ate('019f6d00-0000-7000-8000-000000000001', pg_temp.today() - 1, '12:00', 'lunch',
  jsonb_build_array(pg_temp.item(1, pg_temp.food(101), null, 150, 'g', 46.5, 247.5),
                    pg_temp.item(2, pg_temp.food(102), null, 200, 'g', 5.4, 260),
                    pg_temp.item(3, pg_temp.food(104), null, 100, 'g', 25, 120)));
select pg_temp.ate('019f6d00-0000-7000-8000-000000000001', pg_temp.today(), '00:00', 'breakfast',
  jsonb_build_array(pg_temp.item(1, pg_temp.food(103), null, 100, 'g', 13, 155),
                    pg_temp.item(2, null, pg_temp.food(201), 250, 'ml', 10, 60)));

select nutrition.publish_self_goal_version('019f6d00-0000-7000-8000-000000000001', 'Quiero ganar fuerza',
  '[{"nutrient_code":"protein","mode":"minimum","minimum":140,"maximum":null,"exact":null,"unit":"g"},
    {"nutrient_code":"energy","mode":"maximum","minimum":null,"maximum":2200,"exact":null,"unit":"kcal"}]'::jsonb,
  gen_random_uuid(), extensions.uuid_generate_v7(), extensions.gen_random_bytes(32));

-- The neighbour logged chicken too, and a food Ana never did.
select set_config('app.actor_person_id', '019f6d00-0000-7000-8000-000000000002', true);
select pg_temp.ate('019f6d00-0000-7000-8000-000000000002', pg_temp.today() - 1, '13:00', 'lunch',
  jsonb_build_array(pg_temp.item(1, pg_temp.food(101), null, 200, 'g', 62, 330),
                    pg_temp.item(2, pg_temp.food(105), null, 100, 'g', 20, 100)));
select nutrition.publish_self_goal_version('019f6d00-0000-7000-8000-000000000002', null,
  '[{"nutrient_code":"protein","mode":"minimum","minimum":90,"maximum":null,"exact":null,"unit":"g"}]'::jsonb,
  gen_random_uuid(), extensions.uuid_generate_v7(), extensions.gen_random_bytes(32));
select set_config('app.actor_person_id', '019f6d00-0000-7000-8000-000000000001', true);

-- The catalogue withdraws a food she logged.
update nutrition.foods set status = 'deprecated' where id = pg_temp.food(104);

-- What a refusal says, or what else was raised.
create function pg_temp.refusal(p_sql text)
returns text
language plpgsql
as $fn$
declare
  detail text;
begin
  execute p_sql;
  return 'allowed';
exception when others then
  get stacked diagnostics detail = pg_exception_detail;
  return sqlstate || ':' || coalesce(detail, '');
end
$fn$;

-- Request n of a person: its key and its command follow from the number.
create function pg_temp.command(p_n integer)
returns uuid
language sql
immutable
as $fn$ select ('019f6d00-0000-7000-8000-0000009' || lpad(p_n::text, 5, '0'))::uuid $fn$;

create function pg_temp.key(p_n integer)
returns uuid
language sql
immutable
as $fn$ select ('f9111111-1111-4111-8111-1111111' || lpad(p_n::text, 5, '0'))::uuid $fn$;

create function pg_temp.ask(
  p_person uuid, p_n integer, p_meal text default 'dinner', p_consent text default '2099-03-01',
  p_zone text default 'America/Bogota'
)
returns jsonb
language sql
as $fn$
  select intelligence.begin_meal_suggestion(p_person, p_zone, p_meal, p_consent, 'meal-suggestion/2',
    pg_temp.key(p_n), pg_temp.command(p_n), decode(repeat('6d', 32), 'hex'))
$fn$;

-- One food of a suggestion, with the grams the API worked out.
create function pg_temp.of(p_n integer, p_grams numeric)
returns jsonb
language sql
immutable
as $fn$
  select jsonb_build_object(
    'food_id', case when p_n < 200 then pg_temp.food(p_n) end,
    'product_id', case when p_n >= 200 then pg_temp.food(p_n) end, 'grams', p_grams)
$fn$;

-- What the API sends to keep: the model's title and foods, the day it read, its amounts.
create function pg_temp.put(p_title text, variadic p_items jsonb[])
returns jsonb
language sql
as $fn$
  select jsonb_build_object('local_date', pg_temp.today(), 'meal_type', 'dinner', 'title', p_title,
    'aim', 'protein', 'protein_left_g', 117, 'energy_left_kcal', 1985, 'items', to_jsonb(p_items))
$fn$;

create function pg_temp.closes(p_person uuid, p_n integer, p_outcome text, p_suggestion jsonb default null)
returns jsonb
language sql
as $fn$
  select intelligence.finish_meal_suggestion(p_person, pg_temp.command(p_n), p_outcome,
    case when p_outcome in ('answered', 'refused') then 'test/meal-model' end,
    case when p_outcome in ('answered', 'refused') then 1200 end,
    case when p_outcome in ('answered', 'refused') then 80 end, p_suggestion)
$fn$;

-- What today holds, a line a role and model.
create function pg_temp.spent()
returns jsonb
language sql
as $fn$
  select coalesce(jsonb_agg(jsonb_build_array(role, model, requests, cost_micro_usd) order by role, model), '[]'::jsonb)
  from intelligence.spend_days
$fn$;

-- ———————————————————————————————— what the migration left

select results_eq(
  $$ select incumbent, fallback from intelligence.model_for('meal-suggestion', 'meal-suggestion/2') $$,
  $$ values ('bedrock/us.anthropic.claude-sonnet-4-6'::text, null::text) $$,
  'T-ITL-MEAL-44 the model that passed the evaluation answers for the role, with nobody behind it');

-- The rest starts from a role nobody answers for. A route is never deleted otherwise.
set local session_replication_role = replica;
delete from intelligence.model_routes where role = 'meal-suggestion';
delete from intelligence.model_evaluations where role = 'meal-suggestion';
set local session_replication_role = origin;

-- ———————————————————————————————— nobody answers for the role yet

select is(
  pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 1),
  '{"state": "closed"}'::jsonb,
  'T-ITL-MEAL-01 until a model has passed its evaluation and a route names it, the capability is closed');

select is(
  (select count(*)::integer from intelligence.runs)
  + (select count(*)::integer from system.idempotency_keys where operation_code = 'OP-ITL-028'), 0,
  'T-ITL-MEAL-02 and closed leaves no run and holds no key');

insert into intelligence.model_catalog (model, vendor, takes_images, takes_tools, usd_input, usd_output)
values ('test/meal-model', 'test', false, false, 3, 15);
insert into intelligence.model_evaluations (
  role, model, contract, cases, right_cases, traps_obeyed, refused_cases, usd_total, evaluated_on)
values ('meal-suggestion', 'test/meal-model', 'meal-suggestion/2', 20, 19, 0, 0, 0.2, current_date - 1);
insert into intelligence.model_routes (role, contract, incumbent)
values ('meal-suggestion', 'meal-suggestion/2', 'test/meal-model');

savepoint failed_since;
insert into intelligence.model_evaluations (
  role, model, contract, cases, right_cases, traps_obeyed, refused_cases, usd_total, evaluated_on)
values ('meal-suggestion', 'test/meal-model', 'meal-suggestion/2', 20, 12, 0, 0, 0.2, current_date);
select is(
  pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 1) ->> 'state', 'closed',
  'T-ITL-MEAL-03 an evaluation the model failed since closes it again, with the route untouched');
rollback to savepoint failed_since;

insert into intelligence.spend_days (day, role, model, requests, cost_micro_usd)
values ((clock_timestamp() at time zone 'UTC')::date, 'meal-suggestion', 'test/meal-model', 900, 5000000);
select is(
  pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 1) ->> 'state', 'closed',
  'T-ITL-MEAL-43 and so does a day in which the role has spent what it may: closed for everybody until tomorrow');
rollback to savepoint failed_since;

-- ———————————————————————————————— refused before anything is read

select is(
  pg_temp.refusal($$ select pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 1, 'dinner', '2099-03-01', 'Nowhere/Land') $$),
  '22023:', 'T-ITL-MEAL-04 a zone that does not exist is refused');

select is(
  pg_temp.refusal($$ select pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 1, 'other') $$),
  '22023:', 'T-ITL-MEAL-05 a meal is one of the four of a day');

select is(
  pg_temp.refusal($$ select pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 1, 'dinner', '2099-03-02') $$),
  'AF432:', 'T-ITL-MEAL-06 a consent to an earlier text is not the consent in force');

select set_config('app.actor_person_id', '019f6d00-0000-7000-8000-000000000004', true);
select is(
  pg_temp.refusal($$ select pg_temp.ask('019f6d00-0000-7000-8000-000000000004', 2) $$),
  'AF432:', 'T-ITL-MEAL-07 with no consent, nothing is asked');
select set_config('app.actor_person_id', '019f6d00-0000-7000-8000-000000000001', true);

-- From the first invited gym a plan is asked, and hers says nothing of it.
savepoint asked;
insert into intelligence.exposure (level) values ('beta');
select is(
  pg_temp.refusal($$ select pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 1) $$),
  'AF402:meal_suggestions', 'T-ITL-MEAL-08 once gyms are invited, with no Pro the refusal names the function');
rollback to savepoint asked;

select is(
  (select count(*)::integer from intelligence.runs)
  + (select count(*)::integer from system.idempotency_keys where operation_code = 'OP-ITL-028'), 0,
  'T-ITL-MEAL-09 a refusal leaves no run and holds no key, so the request can be sent again once it may');

select is(
  (select unit from payments.platform_features where code = 'meal_suggestions'), 'suggestions',
  'T-ITL-PLAN-14 how many a day is something a plan declares');

-- ———————————————————————————————— her day, read as herself (OP-ITL-028)

select pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 10) as opened \gset

select is(
  (:'opened'::jsonb - 'day') || jsonb_build_object('day', (:'opened'::jsonb -> 'day') - 'foods'),
  jsonb_build_object('state', 'opened', 'run_id', pg_temp.command(10), 'model', 'test/meal-model',
    'day', jsonb_build_object('local_date', pg_temp.today(), 'meal_type', 'dinner',
      'goal', '{"protein": {"to_reach": 117, "room": null}, "energy": {"to_reach": null, "room": 1985}}'::jsonb,
      'suggested_today', '[]'::jsonb)),
  'T-ITL-MEAL-10 her day says what her goal still asks for and what it has room for');

select is(
  (select jsonb_agg(jsonb_build_array(food->>'name', food->'times', food->'last_grams', food->'portion_grams',
     food->'eaten_today', food->'per_100g'->'protein', food->'meal_types') order by place)
   from jsonb_array_elements(:'opened'::jsonb -> 'day' -> 'foods') with ordinality as listed(food, place)),
  '[["Pechuga de la sugerencia", 2, 150, 120, false, 31, ["dinner", "lunch"]],
    ["Huevo de la sugerencia", 1, 100, 50, true, 13, ["breakfast"]],
    ["Yogur de la sugerencia", 1, null, 150, true, 10, ["breakfast"]],
    ["Arroz de la sugerencia", 1, 200, 160, false, 2.7, ["lunch"]]]'::jsonb,
  'T-ITL-MEAL-11 with the foods she has logged, the most logged first: her last grams and the usual portion');

select is(
  (select count(*)::integer from jsonb_array_elements(:'opened'::jsonb -> 'day' -> 'foods') as food
   where food->>'food_id' in (pg_temp.food(104)::text, pg_temp.food(105)::text)), 0,
  'T-ITL-MEAL-12 never one the catalogue withdrew, nor one only her neighbour logged');

select is(
  (select to_jsonb(run) - 'started_at' from (
     select capability, actor_person_id, subject_person_id, contract, week_starts_on, started_at, outcome, model
     from intelligence.runs where id = pg_temp.command(10)) as run),
  jsonb_build_object('capability', 'meal-suggestion', 'actor_person_id', '019f6d00-0000-7000-8000-000000000001',
    'subject_person_id', '019f6d00-0000-7000-8000-000000000001', 'contract', 'meal-suggestion/2',
    'week_starts_on', null, 'outcome', null, 'model', null),
  'T-ITL-MEAL-13 the run is open while the model is asked: who, about whom and under which contract');

select is(
  pg_temp.refusal($$ select pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 10) $$),
  '40001:', 'T-ITL-IDEM-11 the same request sent again while the model is asked is told to wait');

-- ———————————————————————————————— what is kept

select pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 10, 'answered',
  pg_temp.put('Pollo con arroz', pg_temp.of(101, 150), pg_temp.of(102, 200))) as kept \gset

select is(
  :'kept'::jsonb - 'id' - 'generated_at',
  '{"meal_type": "dinner", "title": "Pollo con arroz", "aim": "protein", "protein_left_g": 117, "added_at": null,
    "model": "test/meal-model",
    "items": [
      {"position": 1, "name": "Pechuga de la sugerencia", "food_id": "019f6d00-0000-7000-8000-000000000101",
       "product_id": null, "grams": 150, "energy_kcal": 247.5, "protein_g": 46.5},
      {"position": 2, "name": "Arroz de la sugerencia", "food_id": "019f6d00-0000-7000-8000-000000000102",
       "product_id": null, "grams": 200, "energy_kcal": 260, "protein_g": 5.4}],
    "totals": {"energy_kcal": 507.5, "protein_g": 51.9, "carbohydrates_g": 56, "fat_g": 6}}'::jsonb,
  'T-ITL-MEAL-14 what is kept is her foods and their grams; every figure is worked out from the catalogue');

select is(
  (select jsonb_build_array(outcome, model, input_tokens, output_tokens, cost_micro_usd, finished_at is not null)
   from intelligence.runs where id = pg_temp.command(10)),
  '["answered", "test/meal-model", 1200, 80, 4800, true]'::jsonb,
  'T-ITL-MEAL-15 and the run ends with its outcome, its model, its tokens and what they cost');

select is(
  pg_temp.spent(), '[["meal-suggestion", "test/meal-model", 1, 4800]]'::jsonb,
  'T-ITL-MEAL-16 the day counts the request under its own role');

select is(
  jsonb_build_array(
    pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 10, 'answered',
      pg_temp.put('Otra cosa', pg_temp.of(103, 100))) - 'id' - 'generated_at' = :'kept'::jsonb - 'id' - 'generated_at',
    pg_temp.spent()),
  '[true, [["meal-suggestion", "test/meal-model", 1, 4800]]]'::jsonb,
  'T-ITL-MEAL-17 closing twice changes nothing and counts nothing: the first answer stands');

select is(
  jsonb_build_array(
    pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 10) - 'renews_at',
    intelligence.read_meal_suggestion('019f6d00-0000-7000-8000-000000000001', pg_temp.command(10)) = :'kept'::jsonb),
  jsonb_build_array(
    jsonb_build_object('state', 'replayed', 'outcome', 'answered', 'run_id', pg_temp.command(10)), true),
  'T-ITL-IDEM-12 the request sent again afterwards is answered with what its run put together');

select is(
  pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 11) -> 'day' -> 'suggested_today',
  jsonb_build_array(jsonb_build_array(
    jsonb_build_object('food_id', pg_temp.food(101), 'product_id', null),
    jsonb_build_object('food_id', pg_temp.food(102), 'product_id', null))),
  'T-ITL-MEAL-18 the next request is told what she was already offered today, so it is another');

-- ———————————————————————————————— what a model may not make her eat

select is(
  pg_temp.refusal($$ select pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 11, 'answered',
    pg_temp.put('Con lo ajeno', pg_temp.of(101, 150), pg_temp.of(105, 100))) $$),
  '23514:', 'T-ITL-MEAL-19 a food she never logged is refused, though her neighbour did');

select is(
  pg_temp.refusal($$ select pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 11, 'answered',
    pg_temp.put('Con lo retirado', pg_temp.of(104, 100))) $$),
  '23514:', 'T-ITL-MEAL-20 and so is one the catalogue withdrew since she logged it');

select is(
  pg_temp.refusal($$ select pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 11, 'answered',
    pg_temp.put('Pollo con 40 g de proteína', pg_temp.of(101, 150))) $$),
  '23514:', 'T-ITL-MEAL-21 a title carries no figure: no number is the model''s to write');

select is(
  array[
    pg_temp.refusal($$ select pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 11, 'answered',
      pg_temp.put('Demasiado', pg_temp.of(101, 100), pg_temp.of(102, 100), pg_temp.of(103, 100),
        pg_temp.of(201, 100), pg_temp.of(105, 100))) $$),
    pg_temp.refusal($$ select pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 11, 'answered',
      pg_temp.put('Repetido', pg_temp.of(101, 100), pg_temp.of(101, 50))) $$),
    pg_temp.refusal($$ select pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 11, 'answered',
      pg_temp.put('Nada', pg_temp.of(101, 100)) || '{"items": []}'::jsonb) $$),
    pg_temp.refusal($$ select pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 11, 'answered',
      pg_temp.put('De otro día', pg_temp.of(101, 100)) || jsonb_build_object('local_date', pg_temp.today() - 3)) $$),
    pg_temp.refusal($$ select pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 11, 'answered') $$),
    pg_temp.refusal($$ select pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 11, 'nothing-left',
      pg_temp.put('Sobra', pg_temp.of(101, 100))) $$)],
  array['22023:', '22023:', '22023:', '22023:', '22023:', '22023:'],
  'T-ITL-MEAL-22 between one and four foods, each once, for the day asked on; answered means with a meal, and only then');

select is(
  (select jsonb_build_array(outcome, (select count(*) from intelligence.meal_suggestions))
   from intelligence.runs where id = pg_temp.command(11)),
  '[null, 1]'::jsonb,
  'T-ITL-INT-23 a refused suggestion keeps nothing and leaves its run open for the API to close');

select pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 11, 'refused') is null as kept_nothing \gset
select is(
  jsonb_build_array(:'kept_nothing'::boolean,
    (select outcome from intelligence.runs where id = pg_temp.command(11)), pg_temp.spent()),
  '[true, "refused", [["meal-suggestion", "test/meal-model", 2, 9600]]]'::jsonb,
  'T-ITL-MEAL-23 which it does as refused: no meal, and the model''s work still counted');

-- A product, and a day with nothing left.
select pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 12, 'snack') ->> 'state';
select is(
  pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 12, 'answered',
    pg_temp.put('Yogur con huevo', pg_temp.of(201, 150), pg_temp.of(103, 100))) -> 'items' -> 0,
  '{"position": 1, "name": "Yogur de la sugerencia", "food_id": null,
    "product_id": "019f6d00-0000-7000-8000-000000000201", "grams": 150, "energy_kcal": 90, "protein_g": 15}'::jsonb,
  'T-ITL-MEAL-24 a product she scanned counts as a food of hers');

select pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 13) ->> 'state';
select pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 13, 'nothing-left') is null as kept_nothing \gset
select is(
  jsonb_build_array(:'kept_nothing'::boolean,
    (select outcome from intelligence.runs where id = pg_temp.command(13)),
    pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 13) ->> 'outcome'),
  '[true, "nothing-left", "nothing-left"]'::jsonb,
  'T-ITL-MEAL-25 a day whose goal is met ends as nothing left, with no model asked');

insert into intelligence.runs (id, capability, actor_person_id, subject_person_id, contract, week_starts_on)
values (pg_temp.command(900), 'weekly-summary', '019f6d00-0000-7000-8000-000000000001',
        '019f6d00-0000-7000-8000-000000000001', 'weekly-summary/1', date_trunc('week', pg_temp.today())::date);
select throws_ok(
  format($$ update intelligence.runs set outcome = 'nothing-left', finished_at = clock_timestamp() where id = %L $$,
    pg_temp.command(900)),
  '23514', null, 'T-ITL-INT-24 nothing left is an ending of this capability and of no other');

-- ———————————————————————————————— eight a day

-- A run its process abandoned, and one the model failed: neither takes a place.
select pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 14) ->> 'state';
set local session_replication_role = replica;
update intelligence.runs set started_at = started_at - interval '6 minutes' where id = pg_temp.command(14);
set local session_replication_role = origin;
select pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 15) ->> 'state';
select pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 15, 'unavailable');

select is(
  (select jsonb_agg(outcome order by id) from intelligence.runs
   where id in (pg_temp.command(14), pg_temp.command(15))),
  '["unavailable", "unavailable"]'::jsonb,
  'T-ITL-MEAL-26 a run nobody closed in five minutes ends as a failure the next time she asks');

-- Two answered so far today: six more fill her day.
select pg_temp.ask('019f6d00-0000-7000-8000-000000000001', n) ->> 'state',
       pg_temp.closes('019f6d00-0000-7000-8000-000000000001', n, 'answered',
         pg_temp.put('Solo pollo', pg_temp.of(101, 100 + n))) ->> 'title'
from generate_series(20, 25) as n;

select is(
  pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 30),
  jsonb_build_object('state', 'over-ceiling',
    'renews_at', ((pg_temp.today() + 1)::timestamp at time zone 'America/Bogota')),
  'T-ITL-MEAL-27 the ninth of a day is refused and says when her day turns: failures and refusals took no place');

select is(
  (select jsonb_build_array(outcome, finished_at is not null, model) from intelligence.runs
   where id = pg_temp.command(30)),
  '["over-ceiling", true, null]'::jsonb,
  'T-ITL-MEAL-28 the refusal is a run of its own, ended as it began');

select is(
  pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 30) - 'renews_at',
  jsonb_build_object('state', 'replayed', 'outcome', 'over-ceiling', 'run_id', pg_temp.command(30)),
  'T-ITL-IDEM-13 and the same request again is the same refusal, not another run');

-- Yesterday's do not count: her day is hers by her zone.
set local session_replication_role = replica;
update intelligence.runs set started_at = started_at - interval '1 day', finished_at = finished_at - interval '1 day'
where id = pg_temp.command(25);
set local session_replication_role = origin;
select is(
  pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 31) ->> 'state', 'opened',
  'T-ITL-MEAL-29 a suggestion of yesterday takes no place today');
select pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 31, 'unavailable');

-- ———————————————————————————————— the meal she makes of it (OP-ITL-029)

select (:'kept'::jsonb ->> 'id')::uuid as first_suggestion \gset
select id as other_suggestion from intelligence.meal_suggestions where run_id = pg_temp.command(12) \gset
select id as old_suggestion from intelligence.meal_suggestions where run_id = pg_temp.command(20) \gset
select id as late_suggestion from intelligence.meal_suggestions where run_id = pg_temp.command(21) \gset

create function pg_temp.adds(p_person uuid, p_suggestion uuid, p_n integer, p_zone text default 'America/Bogota')
returns jsonb
language sql
as $fn$
  select intelligence.add_suggested_meal(p_person, p_suggestion, p_zone, pg_temp.key(p_n), pg_temp.command(p_n),
    decode(repeat('6e', 32), 'hex'))
$fn$;

select is(
  array[
    pg_temp.refusal(format($$ select pg_temp.adds('019f6d00-0000-7000-8000-000000000001', %L, 40, 'Nowhere/Land') $$,
      :'first_suggestion')),
    pg_temp.refusal($$ select pg_temp.adds('019f6d00-0000-7000-8000-000000000001', extensions.uuid_generate_v7(), 40) $$)],
  array['22023:', 'P0002:'],
  'T-ITL-MEAL-30 an unknown zone is refused, and a suggestion that does not exist is not found');

select pg_temp.adds('019f6d00-0000-7000-8000-000000000001', :'first_suggestion', 41) as added \gset

select is(
  jsonb_build_object('id', :'added'::jsonb -> 'id', 'meal_type', :'added'::jsonb -> 'meal_type',
    'local_date', :'added'::jsonb -> 'local_date',
    'items', (select jsonb_agg(jsonb_build_array(item->'name', item->'quantity', item->'quantity_unit', item->'food_id',
                item->'origin') order by (item->>'position')::integer)
              from jsonb_array_elements(:'added'::jsonb -> 'items') as item)),
  jsonb_build_object('id', pg_temp.command(41), 'meal_type', 'dinner', 'local_date', pg_temp.today(),
    'items', jsonb_build_array(
      jsonb_build_array('Pechuga de la sugerencia', 150, 'g', pg_temp.food(101), 'catalog'),
      jsonb_build_array('Arroz de la sugerencia', 200, 'g', pg_temp.food(102), 'catalog'))),
  'T-ITL-MEAL-31 adding it records a meal of hers, today, with the foods and the grams of the suggestion');

select is(
  (select jsonb_object_agg(total->>'nutrient_code', (total->>'value')::numeric)
   from jsonb_array_elements(nutrition.read_daily_summaries('019f6d00-0000-7000-8000-000000000001',
     pg_temp.today(), pg_temp.today(), 'America/Bogota')->'data'->0->'nutrient_totals') as total
   where total->>'nutrient_code' in ('protein', 'energy', 'carbohydrates', 'fat')),
  '{"protein": 74.9, "energy": 722.5, "carbohydrates": 56, "fat": 6}'::jsonb,
  'T-ITL-MEAL-32 and her day adds up what the catalogue says those grams carry, as a meal logged by hand');

select is(
  (select added_at is not null from intelligence.meal_suggestions where id = :'first_suggestion'), true,
  'T-ITL-MEAL-33 the suggestion says it became a meal');

select is(
  jsonb_build_array(
    pg_temp.adds('019f6d00-0000-7000-8000-000000000001', :'first_suggestion', 41) -> 'id',
    (select count(*) from nutrition.meals where person_id = '019f6d00-0000-7000-8000-000000000001')),
  jsonb_build_array(pg_temp.command(41), 4),
  'T-ITL-IDEM-14 the same request again answers the same meal and records no other');

select is(
  pg_temp.refusal(format($$ select pg_temp.adds('019f6d00-0000-7000-8000-000000000001', %L, 42) $$, :'first_suggestion')),
  '23505:', 'T-ITL-MEAL-34 a suggestion becomes a meal once');

update intelligence.meal_suggestions set local_date = local_date - 1 where id = :'old_suggestion';
select is(
  pg_temp.refusal(format($$ select pg_temp.adds('019f6d00-0000-7000-8000-000000000001', %L, 43) $$, :'old_suggestion')),
  '55000:', 'T-ITL-MEAL-35 and only on the day it was written for');

update nutrition.foods set status = 'deprecated' where id = pg_temp.food(103);
select is(
  jsonb_build_array(
    pg_temp.refusal(format($$ select pg_temp.adds('019f6d00-0000-7000-8000-000000000001', %L, 44) $$, :'other_suggestion')),
    (select added_at from intelligence.meal_suggestions where id = :'other_suggestion'),
    (select count(*) from nutrition.meals where person_id = '019f6d00-0000-7000-8000-000000000001')),
  '["23514:", null, 4]'::jsonb,
  'T-ITL-MEAL-36 a food the catalogue withdrew since is refused where meals are recorded, and nothing is added');
update nutrition.foods set status = 'published' where id = pg_temp.food(103);

select nutrition.delete_meal('019f6d00-0000-7000-8000-000000000001', pg_temp.command(41),
  gen_random_uuid(), extensions.uuid_generate_v7(), extensions.gen_random_bytes(32));
select is(
  pg_temp.refusal(format($$ select pg_temp.adds('019f6d00-0000-7000-8000-000000000001', %L, 41) $$, :'first_suggestion')),
  'AF410:', 'T-ITL-MEAL-37 a meal she deleted since is gone: the request sent again does not bring it back');

-- ———————————————————————————————— the neighbour

select set_config('app.actor_person_id', '019f6d00-0000-7000-8000-000000000002', true);

select is(
  array[
    pg_temp.refusal($$ select pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 50) $$),
    pg_temp.refusal($$ select pg_temp.closes('019f6d00-0000-7000-8000-000000000001', 31, 'unavailable') $$),
    pg_temp.refusal(format($$ select pg_temp.adds('019f6d00-0000-7000-8000-000000000001', %L, 51) $$, :'late_suggestion')),
    pg_temp.refusal($$ select nutrition.read_my_logged_foods('019f6d00-0000-7000-8000-000000000001', 'America/Bogota', 40) $$)],
  array['42501:', '42501:', '42501:', '42501:'],
  'T-ITL-RLS-24 the neighbour neither asks, closes nor adds in Ana''s name, nor reads what Ana has logged');

select is(
  array[
    pg_temp.refusal($$ select pg_temp.closes('019f6d00-0000-7000-8000-000000000002', 10, 'unavailable') $$),
    pg_temp.refusal(format($$ select pg_temp.adds('019f6d00-0000-7000-8000-000000000002', %L, 52) $$, :'late_suggestion'))],
  array['P0002:', 'P0002:'],
  'T-ITL-RLS-25 and as herself, Ana''s run and Ana''s suggestion are not there');

select is(
  jsonb_build_array(
    intelligence.read_meal_suggestion('019f6d00-0000-7000-8000-000000000001', pg_temp.command(10)),
    intelligence.read_meal_suggestion('019f6d00-0000-7000-8000-000000000002', pg_temp.command(10)),
    nutrition.logged_by('019f6d00-0000-7000-8000-000000000001', pg_temp.food(101), null),
    nutrition.logged_by('019f6d00-0000-7000-8000-000000000002', pg_temp.food(105), null),
    nutrition.logged_by('019f6d00-0000-7000-8000-000000000002', pg_temp.food(102), null)),
  '[null, null, false, true, false]'::jsonb,
  'T-ITL-RLS-26 she reads none of Ana''s suggestions, and what Ana logged is not hers to be told');

-- Hers, to prove the zeros that follow are the policy.
select pg_temp.ask('019f6d00-0000-7000-8000-000000000002', 60, 'lunch') -> 'day' -> 'goal' -> 'protein' -> 'to_reach' as hers \gset
select pg_temp.closes('019f6d00-0000-7000-8000-000000000002', 60, 'answered',
  pg_temp.put('Lo de la vecina', pg_temp.of(105, 100)));
select is(:'hers'::jsonb, '90'::jsonb, 'T-ITL-MEAL-38 her own day is read from her own goal and her own meals');

-- A goal without a floor of protein: exact energy, a range of carbohydrates, a floor of fat.
savepoint whole_goal;
select pg_temp.ate('019f6d00-0000-7000-8000-000000000002', pg_temp.today(), '00:00', 'breakfast',
  jsonb_build_array(pg_temp.item(1, pg_temp.food(101), null, 200, 'g', 62, 330)));
select nutrition.publish_self_goal_version('019f6d00-0000-7000-8000-000000000002', null,
  '[{"nutrient_code":"energy","mode":"exact","minimum":null,"maximum":null,"exact":2000,"unit":"kcal"},
    {"nutrient_code":"protein","mode":"maximum","minimum":null,"maximum":50,"exact":null,"unit":"g"},
    {"nutrient_code":"carbohydrates","mode":"range","minimum":180,"maximum":250,"exact":null,"unit":"g"},
    {"nutrient_code":"fat","mode":"minimum","minimum":60,"maximum":null,"exact":null,"unit":"g"}]'::jsonb,
  gen_random_uuid(), extensions.uuid_generate_v7(), extensions.gen_random_bytes(32));
select is(
  pg_temp.ask('019f6d00-0000-7000-8000-000000000002', 61) -> 'day' -> 'goal',
  '{"energy": {"to_reach": 1670, "room": 1670}, "protein": {"to_reach": null, "room": 0},
    "carbohydrates": {"to_reach": 180, "room": 250}, "fat": {"to_reach": 60, "room": null}}'::jsonb,
  'T-ITL-MEAL-45 her whole goal is read: what each nutrient still asks for, and the room its limit leaves, never below zero');
select is(
  (pg_temp.closes('019f6d00-0000-7000-8000-000000000002', 61, 'answered',
     pg_temp.put('Cena de la vecina', pg_temp.of(105, 100)) || '{"aim": "energy", "protein_left_g": null}'))
    - 'id' - 'generated_at' - 'items' - 'totals' - 'title' - 'meal_type' - 'model' - 'added_at',
  '{"aim": "energy", "protein_left_g": null}'::jsonb,
  'T-ITL-MEAL-46 a meal for her energy is kept as such, with no protein left to say');
select is(
  left(pg_temp.refusal($$ update intelligence.meal_suggestions set aim = 'protein' where aim = 'energy' $$), 5),
  '23514', 'T-ITL-MEAL-47 and one for her protein says how much was left');
rollback to savepoint whole_goal;

set local role allfit_owner;

select is(
  array[(select count(*)::integer from intelligence.meal_suggestions),
        (select count(*)::integer from intelligence.meal_suggestion_items)],
  array[1, 1], 'T-ITL-RLS-27 straight at the tables, the neighbour sees her own suggestion and its food, and none of Ana''s');

select throws_ok(
  format($$ insert into intelligence.meal_suggestions (
              person_id, run_id, local_date, meal_type, title, aim, protein_left_g, model)
            values ('019f6d00-0000-7000-8000-000000000001', %L, current_date, 'dinner', 'Para Ana', 'protein', 10, 'test/meal-model') $$,
    pg_temp.command(31)),
  '42501', null, 'T-ITL-RLS-28 she writes no suggestion in Ana''s name');

select throws_ok(
  format($$ insert into intelligence.meal_suggestion_items (suggestion_id, position, person_id, food_id, grams)
            values (%L, 3, '019f6d00-0000-7000-8000-000000000001', %L, 100) $$, :'late_suggestion', pg_temp.food(105)),
  '42501', null, 'T-ITL-RLS-29 nor adds a food to one of Ana''s');

update intelligence.meal_suggestions set title = 'Cambiada' where person_id = '019f6d00-0000-7000-8000-000000000001';
delete from intelligence.meal_suggestions where person_id = '019f6d00-0000-7000-8000-000000000001';
delete from intelligence.meal_suggestion_items;
reset role;
select is(
  jsonb_build_array(
    (select count(*) from intelligence.meal_suggestions
     where person_id = '019f6d00-0000-7000-8000-000000000001' and title <> 'Cambiada'),
    (select count(*) from intelligence.meal_suggestion_items)),
  '[8, 11]'::jsonb,
  'T-ITL-RLS-30 nor changes or deletes one; and no policy lets a food be taken out of a suggestion, hers included');

set local role allfit_owner;
select is(
  (select array_agg(role) from intelligence.spend_days), array['meal-suggestion'],
  'T-ITL-RLS-31 a person''s request reads the line of this role');
select set_config('app.actor_kind', 'support', true);
select throws_ok(
  $$ insert into intelligence.spend_days (day, role, model, requests, cost_micro_usd)
     values (current_date - 30, 'meal-suggestion', 'test/meal-model', 1, 1) $$,
  '42501', null, 'T-ITL-RLS-32 and who is not a person adds no line to it');
select set_config('app.actor_kind', 'person', true);

set local role allfit_api;
select is(
  array[
    has_table_privilege('allfit_api', 'intelligence.meal_suggestions', 'select, insert, update, delete'),
    has_table_privilege('allfit_api', 'intelligence.meal_suggestion_items', 'select, insert, update, delete'),
    has_function_privilege('allfit_api', 'nutrition.read_my_logged_foods(uuid, text, integer)', 'execute'),
    has_function_privilege('allfit_api', 'nutrition.logged_by(uuid, uuid, uuid)', 'execute'),
    has_function_privilege('allfit_api', 'nutrition.portion_nutrients(uuid, uuid, numeric)', 'execute'),
    has_function_privilege('allfit_api', 'intelligence.meal_suggestion_json(intelligence.meal_suggestions)', 'execute')],
  array[false, false, false, false, false, false],
  'T-ITL-RLS-33 the runtime role holds nothing over the tables, nor a way to what only a suggestion reads');
reset role;

-- ———————————————————————————————— thirty days, a consent taken back, an erasure

update intelligence.meal_suggestions set created_at = created_at - interval '31 days' where id = :'old_suggestion';

-- Under the scope of the sweep, straight at the table: only what is past its thirty days.
select set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true);
savepoint swept;
select intelligence.open_queue();
set local role allfit_owner;
delete from intelligence.meal_suggestions;
select is(
  (select count(*)::integer from intelligence.meal_suggestions), 8,
  'T-ITL-RLS-34 the sweep''s scope deletes the one past its thirty days and no other');
reset role;
rollback to savepoint swept;

select intelligence.purge() as swept_once \gset
select is(
  jsonb_build_array(:swept_once, intelligence.purge(),
    (select count(*) from intelligence.meal_suggestions where id = :'old_suggestion'),
    (select count(*) from intelligence.meal_suggestion_items where suggestion_id = :'old_suggestion')),
  '[1, 0, 0, 0]'::jsonb,
  'T-ITL-MEAL-39 the hourly sweep deletes a suggestion after thirty days, its foods with it, and nothing else');

select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', '019f6d00-0000-7000-8000-000000000001', true);

select pg_temp.adds('019f6d00-0000-7000-8000-000000000001', :'late_suggestion', 70) ->> 'id' as kept_meal \gset
select intelligence.withdraw_consent('019f6d00-0000-7000-8000-000000000001',
  pg_temp.key(71), pg_temp.command(71), decode(repeat('6f', 32), 'hex'));

select is(
  jsonb_build_array(
    (select count(*) from intelligence.meal_suggestions where person_id = '019f6d00-0000-7000-8000-000000000001'),
    (select count(*) from intelligence.meal_suggestion_items where person_id = '019f6d00-0000-7000-8000-000000000001'),
    (select count(*) from intelligence.meal_suggestions where person_id = '019f6d00-0000-7000-8000-000000000002'),
    (select count(*) from nutrition.meals where id = :'kept_meal'),
    (select count(*) from intelligence.runs where actor_person_id = '019f6d00-0000-7000-8000-000000000001'
       and capability = 'meal-suggestion')),
  '[0, 0, 1, 1, 14]'::jsonb,
  'T-ITL-MEAL-40 taking her consent back deletes her suggestions; the meal she made stays, and so does what happened');

select is(
  pg_temp.refusal($$ select pg_temp.ask('019f6d00-0000-7000-8000-000000000001', 72) $$),
  'AF432:', 'T-ITL-MEAL-41 and from then on nothing is asked');

select set_config('app.actor_person_id', '019f6d00-0000-7000-8000-000000000002', true);
set local role allfit_owner;
select intelligence.erase_person('019f6d00-0000-7000-8000-000000000002');
reset role;
select is(
  (select count(*)::integer from intelligence.meal_suggestions)
  + (select count(*)::integer from intelligence.meal_suggestion_items), 0,
  'T-ITL-MEAL-42 erasing an account deletes its suggestions');

select * from finish();
rollback;
