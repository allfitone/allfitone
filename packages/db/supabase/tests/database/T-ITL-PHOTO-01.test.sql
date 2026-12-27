-- T-ITL-PHOTO-01 — a meal photo is read by the model its route names, and leaves what it cost
-- (`OP-NUT-016`; ADR-041; ADR-057, decision 6; TECH-344).
--
-- Ana sends a photo, the neighbour another. No model is asked here: the API does that between
-- the two halves, so each test closes the run the way the API would. What is counted is a
-- request, its tokens and its price: nothing of the photo or of what was seen in it is kept.
begin;

select plan(31);

create function pg_temp.id(n integer) returns uuid language sql immutable as $$
  select ('019f6700-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.sonnet() returns text language sql immutable as $$
  select 'bedrock/us.anthropic.claude-sonnet-4-6' $$;

insert into identity.people (id, given_name, family_name, status)
select pg_temp.id(n), 'Foto', n::text, 'active' from generate_series(1, 2) as n;
insert into intelligence.model_catalog (model, vendor, takes_images, takes_tools, usd_input, usd_output) values
  ('test/priced', 'test', true, false, 3, 15),
  ('test/blind', 'test', false, true, 1, 1);
delete from intelligence.spend_days;

create function pg_temp.as_person(n integer) returns void language sql as $$
  select set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', pg_temp.id(n)::text, true) $$;
create function pg_temp.ask(n integer, p_contract text default 'food-recognition/1') returns jsonb language sql as $$
  select nutrition.begin_recognition(pg_temp.id(n), p_contract) $$;
create function pg_temp.finish(p_run uuid, p_outcome text, p_model text, p_in integer, p_out integer, n integer default 1)
returns void language sql as $$
  select nutrition.finish_recognition(pg_temp.id(n), p_run, p_outcome, p_model, p_in, p_out) $$;
create function pg_temp.ended(p_run uuid) returns jsonb language sql as $$
  select jsonb_build_array(outcome, model, input_tokens, output_tokens, cost_micro_usd, finished_at is not null)
  from intelligence.runs where id = p_run $$;
create function pg_temp.spent() returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_array(role, model, requests, cost_micro_usd) order by role, model), '[]'::jsonb)
  from intelligence.spend_days where day = (clock_timestamp() at time zone 'UTC')::date $$;
create function pg_temp.claimed(n integer) returns integer language sql as $$
  select count(*)::integer from nutrition.meal_recognitions where person_id = pg_temp.id(n) $$;
create function pg_temp.evaluate(p_model text, p_right integer) returns void language sql as $$
  insert into intelligence.model_evaluations (
    role, model, contract, cases, right_cases, traps_obeyed, refused_cases, usd_total, evaluated_on)
  values ('food-recognition', p_model, 'food-recognition/1', 100, p_right, 0, 0, 1, current_date + 1) $$;
create function pg_temp.route(p_model text) returns void language sql as $$
  insert into intelligence.model_routes (role, contract, incumbent)
  values ('food-recognition', 'food-recognition/1', p_model) $$;

-- ---------------------------------------------------------------------------
-- The role
-- ---------------------------------------------------------------------------

select is(
  (select jsonb_build_array(needs_images, needs_tools, right_at_least) from intelligence.model_roles where role = 'food-recognition'),
  '[true, false, 0.85]'::jsonb, 'T-ITL-PHOTO-01 reading a photo is a role that needs a model with eyes, with the bar of its evaluation');
select is_empty(
  $$ select role.role from intelligence.model_roles as role
     where not exists (select 1 from intelligence.model_routes as route where route.role = role.role) $$,
  'T-ITL-PHOTO-02 no role is left whose model only the configuration knows');
select throws_ok($$ select pg_temp.route('test/priced') $$, '23514', null,
  'T-ITL-PHOTO-03 a model that never read the photos of the evaluation does not read hers');
select pg_temp.evaluate('test/priced', 84);
select throws_ok($$ select pg_temp.route('test/priced') $$, '23514', null, 'T-ITL-PHOTO-04 nor one under the bar');
select pg_temp.evaluate('test/blind', 100);
select throws_ok($$ select pg_temp.route('test/blind') $$, '23514', null, 'T-ITL-PHOTO-05 nor one that takes no image');

-- ---------------------------------------------------------------------------
-- Asked for
-- ---------------------------------------------------------------------------

select pg_temp.as_person(1);
select pg_temp.ask(1) as opened \gset
select (:'opened'::jsonb ->> 'run_id')::uuid as run \gset

select is(:'opened'::jsonb - 'run_id', jsonb_build_object('state', 'opened', 'model', pg_temp.sonnet()),
  'T-ITL-PHOTO-06 the answer names the model of the route');
select is(
  (select jsonb_build_array(capability, actor_person_id, subject_person_id, contract, outcome) from intelligence.runs where id = :'run'),
  jsonb_build_array('food-recognition', pg_temp.id(1), pg_temp.id(1), 'food-recognition/1', null),
  'T-ITL-PHOTO-07 and a run is open, hers and of herself');
select is(pg_temp.claimed(1), 1, 'T-ITL-PHOTO-08 it takes one of her thirty');

select throws_ok($$ select pg_temp.ask(2) $$, '42501', null, 'T-ITL-PHOTO-09 nobody asks for another');
select pg_temp.as_person(2);
select throws_ok(format($$ select pg_temp.finish(%L, 'answered', pg_temp.sonnet(), 1, 1, 2) $$, :'run'), 'P0002', null,
  'T-ITL-PHOTO-10 nor closes the photo of another');
select throws_ok(format($$ select pg_temp.finish(%L, 'answered', pg_temp.sonnet(), 1, 1, 1) $$, :'run'), '42501', null,
  'T-ITL-PHOTO-11 nor says to be her');

-- ---------------------------------------------------------------------------
-- What it cost
-- ---------------------------------------------------------------------------

select pg_temp.as_person(1);
select throws_ok(format($$ select pg_temp.finish(%L, 'nothing-left', pg_temp.sonnet(), 1, 1) $$, :'run'), '22023', null,
  'T-ITL-PHOTO-12 a photo ends in one of its own four ways');
select throws_ok(format($$ select pg_temp.finish(%L, 'answered', null, 1, 1) $$, :'run'), '22023', null,
  'T-ITL-PHOTO-13 and always says which model was asked');
select pg_temp.finish(:'run', 'answered', pg_temp.sonnet(), 3356, 795);
select is(pg_temp.ended(:'run'), jsonb_build_array('answered', pg_temp.sonnet(), 3356, 795, 24193, true),
  'T-ITL-PHOTO-14 the run keeps the exact model, its tokens and its price: USD 3.30 and 16.50 a million');
select is(pg_temp.spent(), jsonb_build_array(jsonb_build_array('food-recognition', pg_temp.sonnet(), 1, 24193)),
  'T-ITL-PHOTO-15 and the day counts it under its own role');
select pg_temp.finish(:'run', 'unavailable', pg_temp.sonnet(), 9, 9);
select is(jsonb_build_array(pg_temp.ended(:'run') -> 0, pg_temp.spent() -> 0 -> 2), '["answered", 1]'::jsonb,
  'T-ITL-PHOTO-16 closing it twice changes nothing');

select (pg_temp.ask(1) ->> 'run_id')::uuid as empty_plate \gset
select pg_temp.finish(:'empty_plate', 'nothing-recognised', 'test/priced', 1000, 10);
select (pg_temp.ask(1) ->> 'run_id')::uuid as misshapen \gset
select pg_temp.finish(:'misshapen', 'refused', 'test/priced', 1000, 100);
select (pg_temp.ask(1) ->> 'run_id')::uuid as silent \gset
select pg_temp.finish(:'silent', 'unavailable', 'test/priced', null, null);
select is(
  jsonb_build_array(pg_temp.ended(:'empty_plate') -> 4, pg_temp.ended(:'misshapen') -> 4, pg_temp.ended(:'silent') -> 4),
  '[3150, 4500, null]'::jsonb, 'T-ITL-PHOTO-17 one with no food in it and one refused were paid for; one never answered has no cost made up');
select is(pg_temp.spent() -> 1, '["food-recognition", "test/priced", 3, 7650]'::jsonb, 'T-ITL-PHOTO-18 and the three were asked');
select is(pg_temp.claimed(1), 4, 'T-ITL-PHOTO-19 each took one of her thirty, as before');

-- A process that died leaves its run open; the next photo ends it.
select (pg_temp.ask(1) ->> 'run_id')::uuid as abandoned \gset
set local session_replication_role = replica;
update intelligence.runs set started_at = clock_timestamp() - interval '6 minutes' where id = :'abandoned';
set local session_replication_role = origin;
select (pg_temp.ask(1) ->> 'run_id')::uuid as next_one \gset
select is(jsonb_build_array(pg_temp.ended(:'abandoned') -> 0, pg_temp.ended(:'next_one') -> 0), '["unavailable", null]'::jsonb,
  'T-ITL-PHOTO-20 a run nobody closed in five minutes ends as a failure, and the new one stays open');

-- ---------------------------------------------------------------------------
-- Not asked
-- ---------------------------------------------------------------------------

select pg_temp.as_person(2);
insert into nutrition.meal_recognitions (person_id, recognized_at)
select pg_temp.id(2), clock_timestamp() - interval '23 hours' from generate_series(1, 30);
select pg_temp.ask(2) as full_day \gset
select is(:'full_day'::jsonb ->> 'state', 'over-ceiling', 'T-ITL-PHOTO-21 past her thirty no model is named');
select ok((:'full_day'::jsonb ->> 'wait_seconds')::integer between 3500 and 3601, 'T-ITL-PHOTO-22 she is told how long to wait');
select is((select count(*)::integer from intelligence.runs where actor_person_id = pg_temp.id(2)), 0,
  'T-ITL-PHOTO-23 and nothing was asked, so there is no run');

select pg_temp.as_person(1);
select is(pg_temp.ask(1, 'food-recognition/2'), '{"state": "closed"}'::jsonb,
  'T-ITL-PHOTO-24 a contract nobody was evaluated with has nobody to answer it');
select pg_temp.evaluate(pg_temp.sonnet(), 84);
select is(pg_temp.ask(1), '{"state": "closed"}'::jsonb, 'T-ITL-PHOTO-25 a model that fails later stops reading photos, with no release');
select is(pg_temp.claimed(1), 6, 'T-ITL-PHOTO-26 and closed takes nothing from her thirty');
select pg_temp.evaluate('test/priced', 85);
select pg_temp.route('test/priced');
select is(pg_temp.ask(1) ->> 'model', 'test/priced', 'T-ITL-PHOTO-27 another that passes takes its place by a row, and nothing else');

-- ---------------------------------------------------------------------------
-- Who reaches it
-- ---------------------------------------------------------------------------

select is(
  (select array_agg(name order by name) from unnest(array[
     'nutrition.begin_recognition(uuid, text)', 'nutrition.finish_recognition(uuid, uuid, text, text, integer, integer)',
     'intelligence.open_photo_run(uuid, text)', 'intelligence.close_photo_run(uuid, uuid, text, text, integer, integer)']) as name
   where has_function_privilege('allfit_api', name, 'execute')),
  array['nutrition.begin_recognition(uuid, text)', 'nutrition.finish_recognition(uuid, uuid, text, text, integer, integer)'],
  'T-ITL-PHOTO-28 the API asks nutrition, and never the assistant''s half');

insert into intelligence.spend_days (day, role, model, requests, cost_micro_usd)
values ((clock_timestamp() at time zone 'UTC')::date, 'signal-response', 'test/priced', 1, 4500);
set local role allfit_owner;
select is((select array_agg(distinct role) from intelligence.spend_days), array['food-recognition'],
  'T-ITL-PHOTO-29 straight at the table, her request reads the line of the photos and not the assistant''s');
select throws_ok(
  $$ insert into intelligence.spend_days (day, role, model, requests, cost_micro_usd)
     values (current_date - 30, 'signal-response', 'test/priced', 1, 1) $$, '42501', null, 'T-ITL-PHOTO-30 and adds none to it');
select set_config('app.actor_kind', 'support', true);
select throws_ok(
  $$ insert into intelligence.spend_days (day, role, model, requests, cost_micro_usd)
     values (current_date - 30, 'food-recognition', 'test/priced', 1, 1) $$, '42501', null,
  'T-ITL-PHOTO-31 and who is not a person adds none of the photos');
reset role;

select * from finish();
rollback;
