-- What the assistant reads to write about a signal (ADR-057, decisions 1 and 7).
--
-- Ana trains at a gym where Camilo coaches her; Dora works there and does not attend her.
-- Bea trains alone. Both are stuck on the same press. Everything they did is in weeks that
-- already closed, so the day the suite runs does not matter.
begin;

select plan(57);
grant usage on schema extensions to allfit_assistant;

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019f7000-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;
-- The Monday of the week that closed `back` weeks ago.
create function pg_temp.monday(back integer) returns date language sql stable as $$
  select (date_trunc('week', now() at time zone 'UTC'))::date - 7 * back $$;

set local session_replication_role = replica;
insert into identity.people (id, given_name, family_name, status) values
  (pg_temp.id('001', 1), 'Anacleta', 'Alumna', 'active'), (pg_temp.id('001', 2), 'Bea', 'Sola', 'active'),
  (pg_temp.id('001', 11), 'Camilo', 'Coach', 'active'), (pg_temp.id('001', 12), 'Dora', 'Otra', 'active');
insert into organizations.organizations (id, type_code, display_name, responsible_party)
values (pg_temp.id('002', 1), 'gym', 'Gimnasio del contexto',
  '{"party_kind":"legal_entity","party_name":"Gimnasio del contexto SAS","purpose":"studio_operations"}');
insert into organizations.organization_memberships (id, organization_id, person_id, status) values
  (pg_temp.id('003', 11), pg_temp.id('002', 1), pg_temp.id('001', 11), 'active'),
  (pg_temp.id('003', 12), pg_temp.id('002', 1), pg_temp.id('001', 12), 'active');
insert into organizations.membership_roles (membership_id, role_code)
values (pg_temp.id('003', 11), 'coach'), (pg_temp.id('003', 12), 'coach');
insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
values (pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), 'active', clock_timestamp() - interval '200 days');
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status)
values (pg_temp.id('005', 11), pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), pg_temp.id('003', 11), 'holder', 'active');

insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, owner_person_id, status) values
  (pg_temp.id('006', 1), 'test_strength', 'Press del contexto', 'press del contexto', 'global', null, 'published'),
  (pg_temp.id('006', 2), 'test_strength', 'El press de mi primo', 'el press de mi primo', 'person', pg_temp.id('001', 1), 'published');
-- A clean database has no muscles; one with the catalogue loaded keeps its own.
insert into catalog.muscles (code, name, region, status)
values ('chest', 'Pecho', 'upper', 'published'), ('triceps', 'Tríceps', 'upper', 'published')
on conflict (code) do nothing;
insert into catalog.movement_muscles (movement_id, muscle_id, is_primary)
select pg_temp.id('006', 1), id, code = 'chest' from catalog.muscles where code in ('chest', 'triceps');

-- One routine with the press, four sets of eight at 80 kg, in a programme of twelve weeks. Both
-- belong to whoever trains alone: only a plan of her own takes a change of hers.
insert into planning.session_templates (id, content_scope, owner_person_id, author_person_id, discipline_code, status)
values (pg_temp.id('007', 1), 'person', pg_temp.id('001', 2), pg_temp.id('001', 2), 'test_strength', 'published');
insert into planning.session_template_versions (id, template_id, version_number, discipline_code, activity_type_id, title, content_hash)
values (pg_temp.id('007', 2), pg_temp.id('007', 1), 1, 'test_strength', '019c0000-0000-7000-8000-000000000011', 'Fuerza', decode(repeat('a1', 32), 'hex'));
insert into planning.planned_steps (id, template_version_id, position, movement_id) values
  (pg_temp.id('007', 3), pg_temp.id('007', 2), 1, pg_temp.id('006', 1)),
  (pg_temp.id('007', 4), pg_temp.id('007', 2), 2, pg_temp.id('006', 2));
insert into planning.strength_targets (planned_step_id, target_sets, target_reps, target_load_value, target_load_unit_code)
values (pg_temp.id('007', 3), 4, 8, 80, 'kg');
insert into planning.planned_sets (planned_step_id, set_order, kind, target_reps, target_load_value, target_load_unit_code)
select pg_temp.id('007', 3), n, case when n = 1 then 'warmup' else 'normal' end::planning.set_kind,
       case when n = 1 then 12 else 8 end, case when n = 1 then 40 else 80 end, 'kg' from generate_series(1, 5) as n;
insert into planning.programs (id, content_scope, owner_person_id, author_person_id, status)
values (pg_temp.id('008', 1), 'person', pg_temp.id('001', 2), pg_temp.id('001', 2), 'published');
insert into planning.program_versions (id, program_id, version_number, title, content_hash, status, repeats_forever)
values (pg_temp.id('008', 2), pg_temp.id('008', 1), 1, 'Doce semanas', decode(repeat('a2', 32), 'hex'), 'published', false);
insert into planning.program_version_sessions (program_version_id, template_version_id, position, week, day)
select pg_temp.id('008', 2), pg_temp.id('007', 2), n, n, 1 from generate_series(1, 12) as n;
insert into planning.program_assignments (id, person_id, program_version_id, origin_relationship_id, lifecycle, starts_on, timezone, display_order) values
  (pg_temp.id('009', 1), pg_temp.id('001', 1), pg_temp.id('008', 2), pg_temp.id('004', 1), 'active', pg_temp.monday(9), 'UTC', 1),
  (pg_temp.id('009', 2), pg_temp.id('001', 2), pg_temp.id('008', 2), null, 'personal', pg_temp.monday(9), 'UTC', 1);
insert into planning.assignment_management_periods (assignment_id, person_id, relationship_id)
values (pg_temp.id('009', 1), pg_temp.id('001', 1), pg_temp.id('004', 1));

-- Four closed weeks, one session planned in each. The third was not done.
insert into planning.planned_sessions (id, assignment_id, person_id, template_version_id, scheduled_at, timezone, week_starts_on, program_day)
select pg_temp.id('02' || who::text, back), pg_temp.id('009', who), pg_temp.id('001', who), pg_temp.id('007', 2),
       pg_temp.monday(back)::timestamp at time zone 'UTC' + interval '7 hours', 'UTC', pg_temp.monday(back), 1
from generate_series(1, 4) as back, generate_series(1, 2) as who;
create function pg_temp.trained(who integer, back integer, load numeric, reps integer, managed boolean, movement integer default 1)
returns uuid language plpgsql as $$
declare
  made uuid := extensions.uuid_generate_v7();
  at timestamptz := pg_temp.monday(back)::timestamp at time zone 'UTC' + interval '7 hours';
begin
  set local session_replication_role = replica;
  insert into execution.executed_sessions (
    id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous, context_relationship_id, context_organization_id,
    started_at, ended_at, timezone, execution_status, validation_status, requested_level, achieved_level, capture_source)
  values (made, pg_temp.id('001', who), '019c0000-0000-7000-8000-000000000011', '019c0000-0000-7000-8000-000000000031', 1,
    not managed, case when managed then pg_temp.id('004', 1) end, case when managed then pg_temp.id('002', 1) end,
    at, at + interval '1 hour', 'UTC', 'completed', 'valid', 'detailed', 'detailed', 'manual');
  insert into execution.strength_sets (executed_session_id, movement_id, set_order, achieved_reps, load_value, load_unit_code, rpe, kind) values
    (made, pg_temp.id('006', movement), 1, 5, 200, 'kg', null, 'warmup'),
    (made, pg_temp.id('006', movement), 2, reps, load, 'kg', 8, 'normal'),
    (made, pg_temp.id('006', movement), 3, reps - 1, load, 'kg', 9, 'normal');
  insert into execution.planned_session_executions (planned_session_id, executed_session_id, person_id, attempt_number, is_primary)
  values (pg_temp.id('02' || who::text, back), made, pg_temp.id('001', who), 1, true);
  set local session_replication_role = origin;
  return made;
end $$;
select pg_temp.trained(who, back, 80, 8 - (back = 1)::integer, who = 1)
from (values (1), (2), (4)) as weeks(back), (values (1), (2)) as people(who);
set local session_replication_role = replica;

insert into identity.fitness_profile_claims (id, person_id, attribute_code, value_text, provenance, captured_by_kind) values
  (extensions.uuid_generate_v7(), pg_temp.id('001', 1), 'training_experience', 'some_practice', 'person_declared', 'person'),
  (extensions.uuid_generate_v7(), pg_temp.id('001', 1), 'focus_areas', 'chest', 'person_declared', 'person'),
  (extensions.uuid_generate_v7(), pg_temp.id('001', 1), 'focus_areas', 'arms', 'person_declared', 'person');
insert into identity.health_context_claims (id, person_id, context_type, description, body_area, provenance, valid_from, valid_to) values
  (extensions.uuid_generate_v7(), pg_temp.id('001', 1), 'pain', 'Me duele desde la caída en moto', 'shoulder', 'person_declared', now() - interval '9 days', null),
  (extensions.uuid_generate_v7(), pg_temp.id('001', 1), 'pain', 'Ya pasó', 'knee', 'person_declared', now() - interval '90 days', now() - interval '60 days');
insert into identity.person_preferences (person_id, mass_unit, locale) values (pg_temp.id('001', 11), 'lb', 'en');

insert into nutrition.goal_sets (id, person_id) values (pg_temp.id('013', 1), pg_temp.id('001', 1));
insert into nutrition.goal_versions (id, goal_set_id, person_id, version_number, origin, status, author_person_id, activated_at)
values (pg_temp.id('013', 2), pg_temp.id('013', 1), pg_temp.id('001', 1), 1, 'self', 'active', pg_temp.id('001', 1), now() - interval '90 days');
insert into nutrition.goal_targets (goal_version_id, nutrient_definition_id, mode, minimum_value, unit_code)
select pg_temp.id('013', 2), id, 'minimum', 140, 'g' from nutrition.nutrient_definitions where code = 'protein';
insert into nutrition.meals (id, person_id, occurred_at, timezone, local_date, meal_type)
select pg_temp.id('014', back), pg_temp.id('001', 1), now() - make_interval(days => back), 'UTC', (now() at time zone 'UTC')::date - back, 'lunch'
from generate_series(1, 2) as back;
insert into nutrition.meal_items (id, meal_id, person_id, position, name)
select pg_temp.id('015', back), pg_temp.id('014', back), pg_temp.id('001', 1), 1, 'El guiso de mi tía' from generate_series(1, 2) as back;
insert into nutrition.meal_nutrient_values (meal_item_id, meal_id, person_id, nutrient_definition_id, value_numeric, unit_code)
select pg_temp.id('015', back), pg_temp.id('014', back), pg_temp.id('001', 1), id, case back when 1 then 90 else 150 end, 'g'
from nutrition.nutrient_definitions, generate_series(1, 2) as back where code = 'protein';

insert into intelligence.consent_versions (version) values ('2099-05-01');
insert into intelligence.consents (person_id, text_version)
select pg_temp.id('001', n), '2099-05-01' from generate_series(1, 2) as n;

insert into intelligence.signals (id, subject_person_id, kind, subject_kind, subject_id, rule_version, evidence) values
  (pg_temp.id('011', 1), pg_temp.id('001', 1), 'stalled-progress', 'movement', pg_temp.id('006', 1), 1, '{"to_beat_kg": 101}'),
  (pg_temp.id('011', 2), pg_temp.id('001', 2), 'stalled-progress', 'movement', pg_temp.id('006', 1), 1, '{}'),
  (pg_temp.id('011', 3), pg_temp.id('001', 1), 'nutrition-gap', 'nutrition', null, 1, '{}'),
  (pg_temp.id('011', 4), pg_temp.id('001', 1), 'progress', 'movement', pg_temp.id('006', 2), 1, '{}'),
  (pg_temp.id('011', 5), pg_temp.id('001', 1), 'plan-ending', 'assignment', pg_temp.id('009', 1), 1, '{}');
create function pg_temp.runs(n integer, who integer, signal integer, membership integer default null) returns void language sql as $$
  insert into intelligence.runs (id, capability, subject_person_id, contract, relationship_id, recipient_membership_id, signal_id)
  values (pg_temp.id('012', n), 'signal-response', pg_temp.id('001', who), 'signal-response/1',
    case when membership is not null then pg_temp.id('004', 1) end, pg_temp.id('003', membership), pg_temp.id('011', signal)) $$;
select pg_temp.runs(1, 1, 1, 11), pg_temp.runs(2, 1, 1), pg_temp.runs(3, 2, 2), pg_temp.runs(4, 1, 1, 12),
       pg_temp.runs(5, 1, 3, 11), pg_temp.runs(6, 1, 4), pg_temp.runs(7, 1, 5, 11);

create function pg_temp.share(scope text) returns void language plpgsql as $$
declare
  definition uuid := extensions.uuid_generate_v7();
begin
  set local session_replication_role = replica;
  insert into privacy.scope_definitions (id, scope_code, version_number, status, published_at)
  values (definition, scope, 90, 'published', clock_timestamp());
  insert into privacy.scope_resource_rules (scope_definition_id, resource, field, data_classification_code, max_action)
  select definition, said.resource, said.field, 'training', 'read' from (values
    ('relationship_training', 'identity.fitness_profile_claims', 'value_text'),
    ('health_context', 'identity.health_context_claims', 'context_type'),
    ('health_context', 'identity.health_context_claims', 'body_area')) as said(code, resource, field)
  where said.code = scope;
  insert into privacy.data_grants (person_id, relationship_id, organization_id, scope_definition_id, scope_code, consent_event_id, access_level, purpose)
  values (pg_temp.id('001', 1), pg_temp.id('004', 1), pg_temp.id('002', 1), definition, scope,
    extensions.uuid_generate_v7(), 'read', 'Follow the training');
  set local session_replication_role = origin;
end $$;
select pg_temp.share('relationship_training');
set local session_replication_role = origin;

-- As the service asks: its role, its kind and the run it declares.
create function pg_temp.asks(n integer, what text) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true),
          set_config('app.actor_run_id', pg_temp.id('012', n)::text, true),
          set_config('app.request_id', gen_random_uuid()::text, true), set_config('role', 'allfit_assistant', true);
  execute format('select intelligence.%s', replace(what, '$', quote_literal(pg_temp.id('012', n)) || '::uuid')) into answer;
  perform set_config('role', 'postgres', true);
  return answer;
end $$;
create function pg_temp.reads(n integer) returns jsonb language sql as $$ select pg_temp.asks(n, 'read_signal($)') $$;

-- ---------------------------------------------------------------------------
-- For her professional
-- ---------------------------------------------------------------------------

select pg_temp.reads(1) as coach \gset
select is(:'coach'::jsonb ->> 'outcome', 'found', 'T-ITL-CONTEXT-01 her coach''s run reads the context of the signal');
select is(jsonb_build_array(:'coach'::jsonb -> 'recipient', :'coach'::jsonb -> 'accompanied', :'coach'::jsonb #> '{signal,kind}'),
  '["professional", true, "stalled-progress"]', 'T-ITL-CONTEXT-02 it says for whom and about what');
select is(:'coach'::jsonb -> 'movement', '{"name": "Press del contexto", "muscles": ["chest", "triceps"]}',
  'T-ITL-CONTEXT-03 the movement travels by its name in the catalogue, with what it works');
select is((:'coach'::jsonb -> 'step') - 'planned_step_id' - 'assignment_id',
  '{"sets": 4, "reps": 8, "load_value": 80, "load_unit": "kg", "changed_days_ago": null}',
  'T-ITL-CONTEXT-04 and its step says the working sets, the warm-up left out');
select is(:'coach'::jsonb -> 'weeks', jsonb_build_array(
    jsonb_build_object('week', pg_temp.monday(4), 'planned', 1, 'done', 1), jsonb_build_object('week', pg_temp.monday(3), 'planned', 1, 'done', 0),
    jsonb_build_object('week', pg_temp.monday(2), 'planned', 1, 'done', 1), jsonb_build_object('week', pg_temp.monday(1), 'planned', 1, 'done', 1)),
  'T-ITL-CONTEXT-05 four closed weeks, planned and done');
select is((select jsonb_agg(jsonb_build_array(best -> 'load_kg', best -> 'reps', best -> 'rpe')) from jsonb_array_elements(:'coach'::jsonb -> 'weekly_top_sets') as best),
  '[[80, 8, 8], [80, 8, 8], [80, 7, 8]]', 'T-ITL-CONTEXT-06 the best set of each week she trained it');
select is(:'coach'::jsonb -> 'program', '{"weeks_done": 9, "sessions_left": 3}', 'T-ITL-CONTEXT-07 where she is in her programme');

select is(:'coach'::jsonb -> 'longest_break_days', to_jsonb(greatest(14, floor(extract(epoch from now() - (pg_temp.monday(1)::timestamp at time zone 'UTC' + interval '7 hours')) / 86400)::integer)),
  'T-ITL-CONTEXT-08 and the longest she went without training');
select is(jsonb_build_array(:'coach'::jsonb -> 'language', :'coach'::jsonb -> 'mass_unit'), '["en", "lb"]',
  'T-ITL-CONTEXT-09 in the language and the unit of whoever reads it');
select is(:'coach'::jsonb -> 'profile', '{"focus_areas": ["arms", "chest"], "training_experience": ["some_practice"]}',
  'T-ITL-CONTEXT-10 what she declared, because she shares it');
select ok(not :'coach'::jsonb ? 'discomforts', 'T-ITL-CONTEXT-11 and no discomfort, because she does not');
select is(
  (select array_agg(resource || ':' || coalesce(scope_code, '-') || ':' || result order by resource, result) from privacy.access_events where actor_run_id = pg_temp.id('012', 1)),
  array['execution.executed_sessions:relationship_training:allowed', 'identity.fitness_profile_claims:relationship_training:allowed', 'identity.health_context_claims:-:denied'],
  'T-ITL-CONTEXT-12 each category is in her log, the refused one too');

savepoint sharing;
select pg_temp.share('health_context');
select is(pg_temp.reads(1) -> 'discomforts', '[{"area": "shoulder", "type": "pain"}]',
  'T-ITL-CONTEXT-13 once shared, the kind and the area of the one in force');
select ok(pg_temp.reads(1)::text !~* 'moto|anacleta|alumna|camilo|gimnasio', 'T-ITL-CONTEXT-14 never what she wrote, nor who anybody is');
set local session_replication_role = replica;
delete from privacy.scope_resource_rules where resource = 'identity.health_context_claims' and field = 'body_area';
set local session_replication_role = origin;
select ok(not pg_temp.reads(1) ? 'discomforts', 'T-ITL-CONTEXT-38 and nothing when the permission leaves the area out');
rollback to savepoint sharing;

savepoint revising;
set local session_replication_role = replica;
insert into planning.prescription_revisions (assignment_id, person_id, planned_step_id, override_kind, value_numeric, unit_code, created_by_assignment_id)
values (pg_temp.id('009', 1), pg_temp.id('001', 1), pg_temp.id('007', 3), 'target_load', 75, 'kg', pg_temp.id('005', 11));
set local session_replication_role = origin;
select is(jsonb_build_array(pg_temp.reads(1) #> '{step,load_value}', pg_temp.reads(1) #> '{step,changed_days_ago}'), '[75, 0]',
  'T-ITL-CONTEXT-15 an adjustment by hand is what the step says, and when');
rollback to savepoint revising;

savepoint pyramid;
set local session_replication_role = replica;
update planning.planned_sets set target_load_value = 85 where planned_step_id = pg_temp.id('007', 3) and set_order = 5;
set local session_replication_role = origin;
select is(pg_temp.reads(1) -> 'step', 'null', 'T-ITL-CONTEXT-16 a step whose sets differ offers nothing to change');
rollback to savepoint pyramid;

select is(pg_temp.reads(4), '{"outcome": "not_available"}', 'T-ITL-CONTEXT-17 whoever does not attend her gets nothing');
select is(pg_temp.asks(4, 'read_adherence($, 4)'), '{"outcome": "not_available"}', 'T-ITL-CONTEXT-18 nor her weeks');

-- She trained once on her own, and that is not shared.
savepoint hiding;
select pg_temp.trained(1, 3, 60, 5, false);
select is(pg_temp.reads(1), '{"outcome": "not_available"}', 'T-ITL-CONTEXT-19 a figure with a session they do not see behind is not told');
select is(pg_temp.asks(1, 'read_adherence($, 4)'), '{"outcome": "not_available"}', 'T-ITL-CONTEXT-20 by any of the reads');
select is(pg_temp.reads(2) ->> 'outcome', 'found', 'T-ITL-CONTEXT-21 and she still gets hers');
select pg_temp.share('prior_training_history');
select is(pg_temp.reads(1) ->> 'outcome', 'found', 'T-ITL-CONTEXT-22 with that permission, they do too');
rollback to savepoint hiding;

-- ---------------------------------------------------------------------------
-- Her meals
-- ---------------------------------------------------------------------------

savepoint eating;
select is(pg_temp.reads(5), '{"outcome": "not_available"}', 'T-ITL-CONTEXT-23 her meals are not in the permission of her training');
select pg_temp.share('nutrition_intake');
select is(pg_temp.reads(5), '{"outcome": "not_available"}', 'T-ITL-CONTEXT-24 nor is her goal in the permission of her meals');
select is(pg_temp.asks(5, 'read_nutrition_days($, 14)'), '{"outcome": "not_available"}', 'T-ITL-CONTEXT-25 not for the model either');
select pg_temp.share('nutrition_guidance');
select is((select jsonb_agg(eaten - 'day') from jsonb_array_elements(pg_temp.reads(5) -> 'nutrition_days') as eaten),
  '[{"nutrient": "protein", "unit": "g", "total": 90, "goal_least": 140, "goal_most": null, "away": true},
    {"nutrient": "protein", "unit": "g", "total": 150, "goal_least": 140, "goal_most": null, "away": false}]',
  'T-ITL-CONTEXT-26 with both, each day against her goal');
select is(jsonb_array_length(pg_temp.asks(5, 'read_nutrition_days($, 1)') -> 'days'), 1, 'T-ITL-CONTEXT-27 as many days as it asks');
rollback to savepoint eating;

-- ---------------------------------------------------------------------------
-- For herself
-- ---------------------------------------------------------------------------

select pg_temp.reads(2) as hers \gset
select is(jsonb_build_array(:'hers'::jsonb -> 'recipient', :'hers'::jsonb -> 'accompanied', :'hers'::jsonb -> 'step', :'hers'::jsonb -> 'discomforts',
    :'hers'::jsonb -> 'language', :'hers'::jsonb -> 'mass_unit'),
  '["self", true, null, [{"area": "shoulder", "type": "pain"}], "es", "kg"]',
  'T-ITL-CONTEXT-28 to her it says all that is hers; the step of her coach is not hers to change');
select pg_temp.reads(3) as alone \gset
select is(jsonb_build_array(:'alone'::jsonb -> 'accompanied', :'alone'::jsonb #> '{step,load_value}', :'alone'::jsonb -> 'discomforts'),
  '[false, 80, []]', 'T-ITL-CONTEXT-29 who trains alone changes her own');
select is(pg_temp.reads(6) -> 'movement', 'null', 'T-ITL-CONTEXT-30 a movement somebody wrote has no name to travel');
select is(pg_temp.reads(7) #> '{program,sessions_left}', '3', 'T-ITL-CONTEXT-31 a plan that ends says what is left of it');

select is((select jsonb_agg(jsonb_build_array(seen -> 'best_load_kg', seen -> 'best_reps')) from jsonb_array_elements(pg_temp.asks(1, 'read_movement_history($, 12)') -> 'sessions') as seen),
  '[[80, 7], [80, 8], [80, 8]]', 'T-ITL-CONTEXT-39 the history is of the movement of its signal, newest first');
select is(pg_temp.asks(5, 'read_movement_history($, 12)'), '{"outcome": "not_available"}', 'T-ITL-CONTEXT-40 a signal about no movement has none');
select ok(not has_function_privilege('allfit_assistant', 'intelligence.read_exercise_history(uuid, uuid, integer)', 'execute'),
  'T-ITL-CONTEXT-41 and no run asks for another movement');

-- ---------------------------------------------------------------------------
-- What it already proposed and told about the same thing (TECH-461)
-- ---------------------------------------------------------------------------

-- `coach` is the membership it was written for; none is herself. It was decided `days` ago.
create function pg_temp.proposed(n integer, who integer, coach integer, ended text, days integer, why text default null,
  movement integer default 1, entered numeric default null, went text default null, went_figures jsonb default null)
returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  insert into intelligence.runs (id, capability, subject_person_id, contract)
  values (pg_temp.id('016', n), 'signal-response', pg_temp.id('001', who), 'signal-response/1');
  insert into intelligence.proposals (id, run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind,
    movement_id, change, assignment_id, status, language, message, for_person, figures, created_at, settled_at, reason,
    outcome, outcome_measured_at, outcome_figures)
  values (pg_temp.id('017', n), pg_temp.id('016', n), pg_temp.id('001', who),
    case when coach is not null then pg_temp.id('004', 1) end, pg_temp.id('003', coach),
    case when movement is null then 'missed-sessions' else 'performance-drop' end, pg_temp.id('006', movement),
    case when movement is null then 'observation' when coach is not null then 'prescription' else 'routine' end,
    case when movement is not null then pg_temp.id('009', who) end, ended, 'es', 'Unas palabras.',
    case when coach is not null then 'Otras palabras.' end, '{}', now() - make_interval(days => coalesce(days, 0) + 1),
    case when days is not null then now() - make_interval(days => days) end, why,
    went, case when went is not null then now() end, went_figures);
  insert into intelligence.proposal_changes (proposal_id, subject_person_id, kind, planned_step_id, from_value, to_value, unit, confirmed_value)
  select pg_temp.id('017', n), pg_temp.id('001', who), 'target_load', pg_temp.id('007', 3), 80, 75, 'kg',
         case when ended = 'confirmed' then coalesce(entered, 75) end
  where movement is not null;
  set local session_replication_role = origin;
end $$;
create function pg_temp.noted(n integer, who integer, coach integer, days integer, reaction text default null,
  movement integer default 1, shadow boolean default false, kind text default 'stalled-progress')
returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  insert into intelligence.runs (id, capability, subject_person_id, contract)
  values (pg_temp.id('016', n), 'signal-response', pg_temp.id('001', who), 'signal-response/1');
  insert into intelligence.notices (run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind,
    movement_id, written_by, language, message, figures, is_shadow, created_at, reaction, reacted_at)
  values (pg_temp.id('016', n), pg_temp.id('001', who), case when coach is not null then pg_temp.id('004', 1) end,
    pg_temp.id('003', coach), kind, pg_temp.id('006', movement), 'rule', 'es', 'Un aviso.', '{}', shadow,
    now() - make_interval(days => days), reaction, case when reaction is not null then now() end);
  set local session_replication_role = origin;
end $$;

select is(jsonb_build_array(pg_temp.reads(1) -> 'earlier_proposals', pg_temp.reads(1) -> 'already_told'), '[[], []]',
  'T-ITL-CONTEXT-42 with nothing said before, both lists are empty and not absent');

savepoint remembering;
select pg_temp.proposed(1, 1, 11, 'dismissed', 6, 'disagree');
select is(pg_temp.reads(1) -> 'earlier_proposals',
  '[{"ended": "dismissed", "reason": "disagree", "by_professional": true, "days_ago": 6, "outcome": null,
     "changes": [{"kind": "target_load", "from": 80, "to": 75, "entered": null, "unit": "kg"}]}]',
  'T-ITL-CONTEXT-43 her coach''s run knows what he turned down, why and when, though another signal asked');
select is(pg_temp.reads(2) -> 'earlier_proposals', '[]', 'T-ITL-CONTEXT-44 and hers does not: what he turned down is his');
select ok(pg_temp.reads(1)::text !~* 'palabras', 'T-ITL-CONTEXT-45 the words of a proposal stay where they were');

select pg_temp.proposed(2, 1, 11, 'confirmed', 40, null, 1, 77.5, 'flat', jsonb_build_object(
  'before', jsonb_build_object('e1rm_kg', 101.33, 'load_kg', 80, 'reps', 8, 'session_id',
    (select min(id::text) from execution.executed_sessions where person_id = pg_temp.id('001', 1))),
  'after', jsonb_build_object('e1rm_kg', 98.67, 'load_kg', 80, 'reps', 7, 'session_id',
    (select max(id::text) from execution.executed_sessions where person_id = pg_temp.id('001', 1)))));
select is(pg_temp.reads(1) -> 'earlier_proposals' -> 1,
  '{"ended": "confirmed", "reason": null, "by_professional": true, "days_ago": 40,
    "changes": [{"kind": "target_load", "from": 80, "to": 75, "entered": 77.5, "unit": "kg"}],
    "outcome": {"result": "flat", "before": {"load_kg": 80, "reps": 8}, "after": {"load_kg": 80, "reps": 7}}}',
  'T-ITL-CONTEXT-46 newest first, with what entered the plan and how it went');
select is((select jsonb_agg(one -> 'ended') from jsonb_array_elements(pg_temp.reads(2) -> 'earlier_proposals') as one), '["confirmed"]',
  'T-ITL-CONTEXT-47 a change her coach confirmed is in her memory too');

savepoint hidden_since;
select pg_temp.share('prior_training_history');
set local session_replication_role = replica;
insert into privacy.session_visibility_denials (id, person_id, executed_session_id, relationship_id, status, denied_at)
select pg_temp.id('018', 1), pg_temp.id('001', 1), min(id::text)::uuid, pg_temp.id('004', 1), 'active', now()
from execution.executed_sessions where person_id = pg_temp.id('001', 1);
-- The signal can be told again, so that only what the memory shows is at stake.
update intelligence.signals set evidence = '{}' where id = pg_temp.id('011', 1);
set local session_replication_role = origin;
select is(intelligence.earlier_proposals(pg_temp.id('001', 1), pg_temp.id('004', 1), pg_temp.id('003', 11), known, now()) -> 1 -> 'outcome',
  '{"result": "flat", "before": null, "after": null}', 'T-ITL-CONTEXT-48 a session she hid since leaves the word and takes its figures')
from intelligence.signals as known where known.id = pg_temp.id('011', 1);
rollback to savepoint hidden_since;

select pg_temp.proposed(3, 1, 11, 'pending', null), pg_temp.proposed(4, 1, 11, 'shadow', null),
       pg_temp.proposed(5, 1, 11, 'superseded', 3, 'plan_changed'), pg_temp.proposed(6, 1, 11, 'cancelled', 3, 'assignment_ended'),
       pg_temp.proposed(7, 1, 11, 'dismissed', 2, 'not_now', 2), pg_temp.proposed(8, 1, 11, 'dismissed', 2, 'not_now', null),
       pg_temp.proposed(9, 1, 12, 'dismissed', 2, 'disagree'), pg_temp.proposed(10, 2, null, 'dismissed', 2, 'disagree'),
       pg_temp.proposed(11, 1, 11, 'dismissed', 200, 'disagree');
select is((select jsonb_agg(one -> 'days_ago') from jsonb_array_elements(pg_temp.reads(1) -> 'earlier_proposals') as one), '[6, 40]',
  'T-ITL-CONTEXT-49 only what he decided, about this movement, in the last six months');
select is((select jsonb_agg(one -> 'reason') from jsonb_array_elements(pg_temp.reads(3) -> 'earlier_proposals') as one), '["disagree"]',
  'T-ITL-CONTEXT-50 who trains alone has her own, and nobody else''s');

select pg_temp.proposed(n, 1, 11, 'expired', n) from generate_series(21, 26) as n;
select is((select jsonb_agg(one -> 'days_ago') from jsonb_array_elements(pg_temp.reads(1) -> 'earlier_proposals') as one), '[6, 21, 22, 23, 24]',
  'T-ITL-CONTEXT-51 five at most, the latest, and what nobody answered counts');

set local session_replication_role = replica;
update intelligence.proposals set message = null, for_person = null, figures = null, movement_id = null, outcome_figures = null
where subject_person_id = pg_temp.id('001', 1) and status not in ('pending', 'shadow');
set local session_replication_role = origin;
select is(pg_temp.reads(1) -> 'earlier_proposals', '[]', 'T-ITL-CONTEXT-52 what was emptied with her consent is not remembered');
rollback to savepoint remembering;

select pg_temp.noted(31, 1, 11, 20), pg_temp.noted(32, 1, null, 9, 'not_useful'), pg_temp.noted(33, 1, null, 30, 'useful'),
       pg_temp.noted(34, 1, null, 4, null, 2), pg_temp.noted(35, 1, null, 4, null, 1, true), pg_temp.noted(36, 2, null, 4),
       pg_temp.noted(37, 1, null, 4, null, 1, false, 'progress'), pg_temp.noted(38, 1, null, 200);
select is(pg_temp.reads(1) -> 'already_told', '[{"days_ago": 20, "reaction": null}]', 'T-ITL-CONTEXT-53 what it told her coach of this');
select is(pg_temp.reads(2) -> 'already_told', '[{"days_ago": 9, "reaction": "not_useful"}, {"days_ago": 30, "reaction": "useful"}]',
  'T-ITL-CONTEXT-54 what it told her of this same thing, and whether it served');
select ok(pg_temp.reads(2)::text !~* 'un aviso', 'T-ITL-CONTEXT-55 and never its words');
select is(pg_temp.reads(4), '{"outcome": "not_available"}', 'T-ITL-CONTEXT-56 whoever does not attend her gets no memory of her');
select ok(not has_function_privilege('allfit_assistant', 'intelligence.earlier_proposals(uuid, uuid, uuid, intelligence.signals, timestamptz)', 'execute')
      and not has_function_privilege('allfit_assistant', 'intelligence.already_told(uuid, uuid, uuid, intelligence.signals, timestamptz)', 'execute')
      and not has_function_privilege('allfit_api', 'intelligence.earlier_proposals(uuid, uuid, uuid, intelligence.signals, timestamptz)', 'execute'),
  'T-ITL-CONTEXT-57 nobody reads it but through a run');

-- ---------------------------------------------------------------------------
-- Its limits, and the run
-- ---------------------------------------------------------------------------

create function pg_temp.refused(what text) returns text language plpgsql as $$
begin
  perform pg_temp.asks(1, what);
  return 'answered';
exception when others then return sqlstate;
end $$;
select is(array[pg_temp.refused('read_adherence($, 9)'), pg_temp.refused('read_adherence($, 0)'),
    pg_temp.refused('read_nutrition_days($, 15)'), pg_temp.refused('read_nutrition_days($, null)')],
  array['22023', '22023', '22023', '22023'], 'T-ITL-CONTEXT-32 a read has a size');
select throws_ok($$ select pg_temp.runs(20, 1, 1, 11) $$, '23505', null, 'T-ITL-CONTEXT-33 one run per signal and recipient');
select throws_ok($$ select pg_temp.runs(20, 1, 1) $$, '23505', null, 'T-ITL-CONTEXT-34 and one for herself');

update intelligence.signals set closed_at = clock_timestamp() where id = pg_temp.id('011', 1);
select is(pg_temp.reads(1), '{"outcome": "over"}', 'T-ITL-CONTEXT-35 a signal that closed has nothing left to say');
delete from intelligence.signals where id = pg_temp.id('011', 1);
select is((select count(*)::integer from intelligence.runs where id in (pg_temp.id('012', 1), pg_temp.id('012', 2)) and signal_id is null), 2,
  'T-ITL-CONTEXT-36 and when it is deleted the run lets go of it and stays');
select throws_ok($$ update intelligence.runs set signal_id = pg_temp.id('011', 2) where id = pg_temp.id('012', 1) $$, '42501', null,
  'T-ITL-CONTEXT-37 without taking another');

select * from finish();
rollback;
