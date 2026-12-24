-- What the gate lets through becomes a run, and a run always ends (ADR-057, decisions 5 and 12).
--
-- Ana trains at a gym where Camilo coaches her and Bea trains alone. Both are stuck on the
-- same press, and Ana missed her sessions too. The service is played by hand: it takes up a
-- run, records its steps and says how it ended.
begin;

select plan(64);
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

-- One routine with the press, four sets of eight at 80 kg, in a programme of twelve weeks.
insert into planning.session_templates (id, content_scope, owner_person_id, author_person_id, discipline_code, status)
values (pg_temp.id('007', 1), 'person', pg_temp.id('001', 12), pg_temp.id('001', 12), 'test_strength', 'published');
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
values (pg_temp.id('008', 1), 'person', pg_temp.id('001', 12), pg_temp.id('001', 12), 'published');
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


insert into intelligence.consent_versions (version) values ('2099-05-02');
insert into intelligence.consents (person_id, text_version)
select pg_temp.id('001', n), '2099-05-02' from generate_series(1, 2) as n;
insert into intelligence.exposure (level) values ('shadow');
insert into intelligence.signals (id, subject_person_id, kind, subject_kind, subject_id, rule_version, evidence) values
  (pg_temp.id('011', 1), pg_temp.id('001', 1), 'stalled-progress', 'movement', pg_temp.id('006', 1), 1, '{}'),
  (pg_temp.id('011', 2), pg_temp.id('001', 2), 'stalled-progress', 'movement', pg_temp.id('006', 1), 1, '{}'),
  (pg_temp.id('011', 3), pg_temp.id('001', 1), 'missed-sessions', 'training', null, 1, '{}');
create function pg_temp.allows(signal integer, who integer, attended boolean, answer text, back integer) returns void language sql as $$
  insert into intelligence.gate_decisions (signal_id, subject_person_id, relationship_id, recipient_membership_id, answer, reason, is_shadow, allowed_at)
  values (pg_temp.id('011', signal), pg_temp.id('001', who), case when attended then pg_temp.id('004', 1) end,
    case when attended then pg_temp.id('003', 11) end, answer, case answer when 'suppress' then 'told_today' else 'allowed' end, true,
    case when answer <> 'suppress' then clock_timestamp() - make_interval(mins => back) end) $$;
select pg_temp.allows(1, 1, true, 'proposal', 9), pg_temp.allows(1, 1, false, 'suppress', 0),
       pg_temp.allows(2, 2, false, 'proposal', 8);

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

-- As the service asks: its role, its kind and the run it holds, kept in `held`.
create temp table held (n integer primary key, run_id uuid, lease_id uuid, attempt integer, asked_for text, model text, without_model text);
create function pg_temp.assistant(run uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true),
          set_config('app.actor_run_id', coalesce(run::text, ''), true),
          set_config('app.request_id', gen_random_uuid()::text, true), set_config('role', 'allfit_assistant', true);
end $$;
create function pg_temp.takes(n integer, contract text default 'signal-response/1') returns text language plpgsql as $$
declare begun record;
begin
  perform pg_temp.assistant(null);
  select * into begun from intelligence.begin_run(contract);
  perform set_config('role', 'postgres', true);
  if begun.run_id is null then return 'nothing'; end if;
  insert into held values (n, begun.run_id, begun.lease_id, begun.attempt, begun.asked_for, begun.model, begun.without_model);
  return concat_ws(' ', begun.asked_for, begun.attempt, coalesce(begun.model, begun.without_model));
end $$;
create function pg_temp.steps(n integer, kind text, outcome text, model text, usage jsonb, content jsonb) returns text language plpgsql as $$
declare mine record;
begin
  select * into mine from held where held.n = steps.n;
  perform pg_temp.assistant(mine.run_id);
  perform intelligence.record_step(mine.run_id, mine.lease_id, kind, outcome, 900, model, usage, content);
  perform set_config('role', 'postgres', true);
  return 'kept';
exception when others then perform set_config('role', 'postgres', true); return sqlstate;
end $$;
create function pg_temp.ends(n integer, outcome text, reason text, written jsonb) returns text language plpgsql as $$
declare mine record; answer text;
begin
  select * into mine from held where held.n = ends.n;
  perform pg_temp.assistant(mine.run_id);
  answer := intelligence.finish_run(mine.run_id, mine.lease_id, outcome, reason, written);
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then perform set_config('role', 'postgres', true); return sqlstate;
end $$;
create function pg_temp.told(n integer) returns jsonb language plpgsql as $$
declare mine record; answer jsonb;
begin
  select * into mine from held where held.n = told.n;
  perform pg_temp.assistant(mine.run_id);
  answer := intelligence.read_told(mine.run_id);
  perform set_config('role', 'postgres', true);
  return answer;
end $$;
-- The service died: its lease ran out.
create function pg_temp.dies(n integer) returns void language sql as $$
  update intelligence.runs set lease_until = clock_timestamp() - interval '1 second' where id = (select run_id from held where held.n = dies.n) $$;
create function pg_temp.run_of(n integer) returns intelligence.runs language sql as $$
  select run from intelligence.runs as run where run.id = (select run_id from held where held.n = run_of.n) $$;
create function pg_temp.draft(changes jsonb, for_person text default 'Bajamos un poco esta semana.') returns jsonb language sql as $$
  select jsonb_build_object('language', 'es', 'message', '{person} lleva {q1} semanas igual en {m1}. Propongo {q2}.',
    'for_person', for_person, 'figures', '{"q1": {"kind": "count", "value": 3}, "q2": {"kind": "load", "value": 75}}'::jsonb, 'changes', changes) $$;
\set down '[{"kind": "target_load", "to": 75}]'
\set sonnet 'bedrock/us.anthropic.claude-sonnet-4-6'

-- ---------------------------------------------------------------------------
-- Taking it up
-- ---------------------------------------------------------------------------

savepoint off;
insert into intelligence.exposure (level, set_at) values ('off', clock_timestamp());
select is(pg_temp.takes(90), 'nothing', 'T-ITL-RUN-01 switched off, nothing is taken up');
rollback to savepoint off;

select is(pg_temp.takes(1), 'proposal 1 ' || :'sonnet', 'T-ITL-RUN-02 the oldest thing allowed is taken up, with the model of the route');
select is((select jsonb_build_array(run.relationship_id, run.recipient_membership_id, run.signal_id, run.is_shadow) from pg_temp.run_of(1) as run),
  jsonb_build_array(pg_temp.id('004', 1), pg_temp.id('003', 11), pg_temp.id('011', 1), true), 'T-ITL-RUN-03 for the recipient of the decision, in shadow like it');
select is(pg_temp.takes(2), 'proposal 1 ' || :'sonnet', 'T-ITL-RUN-04 the next one is Bea''s');
select is(pg_temp.takes(91), 'nothing', 'T-ITL-RUN-05 what is held is not taken again, and what was silenced never is');

savepoint without;
update held set lease_id = gen_random_uuid() where n = 1;
select is(array[pg_temp.steps(1, 'context', 'read', null, '{}', '{}'), pg_temp.ends(1, 'fallback', 'no-model', pg_temp.draft('[]'))],
  array['55P03', '55P03'], 'T-ITL-RUN-06 only whoever holds the lease goes on');
rollback to savepoint without;
savepoint brake;
insert into intelligence.exposure (level, set_at) values ('off', clock_timestamp());
select is(pg_temp.steps(1, 'context', 'read', null, '{}', '{}'), '55P03', 'T-ITL-RUN-07 switching it off stops an open run at its next step');
rollback to savepoint brake;

-- ---------------------------------------------------------------------------
-- What it did and what it cost
-- ---------------------------------------------------------------------------

select is(pg_temp.steps(1, 'context', 'read', null, '{}', '{"signal": "stalled-progress"}'), 'kept', 'T-ITL-RUN-08 it keeps what it wrote from');
select is(pg_temp.steps(1, 'request', 'refused', :'sonnet', '{"input": 100, "output": 10, "cache_read": 1000, "cache_write": 1000}', '{"problems": ["medical"]}'),
  'kept', 'T-ITL-RUN-09 and each request');
select is((select array_agg(cost_micro_usd order by position) from intelligence.run_steps where run_id = (select run_id from held where n = 1)),
  array[0, 100 * 3 + 10 * 15 + 300 + 3750]::bigint[], 'T-ITL-RUN-10 with its price, worked out from the catalogue');
select is(pg_temp.steps(1, 'request', 'final', 'bedrock/unknown', '{}', null), '23503', 'T-ITL-RUN-11 a model nobody catalogued has none');

select is(pg_temp.takes(92), 'nothing', 'T-ITL-RUN-12 while its lease lasts nobody else takes it');
select pg_temp.dies(1);
select is(pg_temp.takes(3), 'proposal 2 ' || :'sonnet', 'T-ITL-RUN-13 when the service dies another copy takes the same run');
select is((select run_id from held where n = 3), (select run_id from held where n = 1), 'T-ITL-RUN-14 and no second one is made');
select is(pg_temp.ends(1, 'answered', null, pg_temp.draft(:'down')), '55P03', 'T-ITL-RUN-15 the one that came back late writes nothing');

-- ---------------------------------------------------------------------------
-- A proposal
-- ---------------------------------------------------------------------------

select is(array[
    pg_temp.ends(3, 'answered', null, pg_temp.draft('[{"kind": "target_load", "to": 85}]')),
    pg_temp.ends(3, 'answered', null, pg_temp.draft('[{"kind": "target_sets", "to": 5}]')),
    pg_temp.ends(3, 'answered', null, pg_temp.draft('[{"kind": "target_rpe", "to": 5}]')),
    pg_temp.ends(3, 'answered', null, pg_temp.draft('[{"kind": "target_load", "to": 75}, {"kind": "target_load", "to": 70}]'))],
  array['23514', '23514', '23502', '23505'], 'T-ITL-RUN-16 no load or set goes up, no other kind exists and none comes twice');
select is(pg_temp.ends(3, 'fallback', 'answer-refused', pg_temp.draft(:'down')), '22023', 'T-ITL-RUN-17 a rule chooses no change');
select is(pg_temp.ends(3, 'answered', null, pg_temp.draft(:'down') || '{"figures": {}}'), '22023', 'T-ITL-RUN-18 no figure is cited without bringing it');
select is(pg_temp.ends(3, 'answered', null, pg_temp.draft(:'down', null)), '23514', 'T-ITL-RUN-19 a change for a professional says why to her');

savepoint moved;
set local session_replication_role = replica;
update planning.planned_sets set target_load_value = 85 where planned_step_id = pg_temp.id('007', 3) and set_order = 5;
set local session_replication_role = origin;
select is(pg_temp.ends(3, 'answered', null, pg_temp.draft(:'down')), 'cancelled', 'T-ITL-RUN-20 a step that is no longer one number proposes nothing');
rollback to savepoint moved;

select is(pg_temp.ends(3, 'answered', null, pg_temp.draft(:'down')), 'proposal', 'T-ITL-RUN-21 a draft with a change leaves a proposal');
select is((select jsonb_build_array(proposal.status, proposal.change, proposal.assignment_id, proposal.movement_id) from intelligence.proposals as proposal),
  jsonb_build_array('shadow', 'prescription', pg_temp.id('009', 1), pg_temp.id('006', 1)), 'T-ITL-RUN-22 in shadow, over the plan of her coach');
select is((select jsonb_agg(jsonb_build_array(kind, planned_step_id, from_value::real, to_value::real, unit)) from intelligence.proposal_changes),
  jsonb_build_array(jsonb_build_array('target_load', pg_temp.id('007', 3), 80, 75, 'kg')), 'T-ITL-RUN-23 from what the plan asks, read there and not said by the service');
select is((select jsonb_build_array(run.outcome, run.model, run.input_tokens, run.output_tokens, run.cost_micro_usd, run.lease_id) from pg_temp.run_of(3) as run),
  jsonb_build_array('answered', :'sonnet', 2100, 10, 4500, null), 'T-ITL-RUN-24 the run ends with what it spent since the first try');
select is(pg_temp.ends(3, 'answered', null, pg_temp.draft(:'down')), '42501', 'T-ITL-RUN-25 once');
select is((select delivered_at from intelligence.signals where id = pg_temp.id('011', 1)), null,
  'T-ITL-RUN-26 the signal waits while she has no room today');
select is((select jsonb_agg(jsonb_build_array(requests, cost_micro_usd)) from intelligence.spend_days where role = 'signal-response'), '[[1, 4500]]',
  'T-ITL-RUN-27 and the day adds it up');

-- ---------------------------------------------------------------------------
-- A notice
-- ---------------------------------------------------------------------------

select is(pg_temp.ends(2, 'answered', null, pg_temp.draft('[]', null)), '23514', 'T-ITL-RUN-28 answered needs a model that did');
select pg_temp.steps(2, 'request', 'final', :'sonnet', '{"input": 100, "output": 10}', null);
select is(pg_temp.ends(2, 'answered', null, pg_temp.draft('[]', null)), 'notice', 'T-ITL-RUN-29 with no change to make, what was a proposal is told');
select is((select jsonb_build_array(written_by, is_shadow, recipient_membership_id) from intelligence.notices), '["model", true, null]', 'T-ITL-RUN-30 to her, in shadow');
select is((select answer || ' ' || reason from intelligence.gate_decisions where subject_person_id = pg_temp.id('001', 2)), 'notice nothing_to_change',
  'T-ITL-RUN-31 and takes the place of a notice in her month');
select isnt((select delivered_at from intelligence.signals where id = pg_temp.id('011', 2)), null, 'T-ITL-RUN-32 told to everybody it was for, the signal rests');

-- An observation, and what was said before.
select pg_temp.allows(3, 1, true, 'proposal', 1);
select is(pg_temp.takes(4), 'proposal 1 ' || :'sonnet', 'T-ITL-RUN-33 the missed sessions are next');
select is(pg_temp.told(4), jsonb_build_object('outcome', 'found', 'told', '[]'::jsonb, 'proposed', '[]'::jsonb),
  'T-ITL-RUN-34 what was proposed for a movement is not about these sessions');
savepoint observation;
select is(pg_temp.ends(4, 'answered', null, pg_temp.draft(:'down')), '22023', 'T-ITL-RUN-35 which change no load');
select pg_temp.steps(4, 'request', 'final', :'sonnet', '{}', null);
select is(pg_temp.ends(4, 'answered', null, pg_temp.draft('[]', 'Te espero esta semana.')), 'proposal', 'T-ITL-RUN-36 but leave an observation ready to send');
select is((select jsonb_build_array(change, assignment_id, for_person) from intelligence.proposals where signal_kind = 'missed-sessions'),
  '["observation", null, "Te espero esta semana."]', 'T-ITL-RUN-37 over no plan');
rollback to savepoint observation;
select is(pg_temp.ends(4, 'fallback', 'model-unavailable', pg_temp.draft('[]')), 'notice', 'T-ITL-RUN-38 without a model, the notice of a rule');
select is((select written_by from intelligence.notices where signal_kind = 'missed-sessions'), 'rule', 'T-ITL-RUN-39 which says who wrote it');

-- ---------------------------------------------------------------------------
-- Without a model, and without an end
-- ---------------------------------------------------------------------------

insert into intelligence.signals (id, subject_person_id, kind, subject_kind, subject_id, rule_version, evidence)
values (pg_temp.id('011', 4), pg_temp.id('001', 1), 'performance-drop', 'movement', pg_temp.id('006', 1), 1, '{}');
select pg_temp.allows(4, 1, true, 'proposal', 1);

savepoint spent;
select is(pg_temp.takes(93, 'signal-response/99'), 'proposal 1 no-model', 'T-ITL-RUN-40 wording nobody evaluated asks no model');
rollback to savepoint spent;
update intelligence.model_roles set usd_a_day = 0.0045 where role = 'signal-response';
select is(pg_temp.takes(94), 'proposal 1 day-ceiling', 'T-ITL-RUN-41 nor does a day that spent its ceiling');
rollback to savepoint spent;

select is(pg_temp.takes(5), 'proposal 1 ' || :'sonnet', 'T-ITL-RUN-42 her press fell too');
select is(pg_temp.told(5), jsonb_build_object('outcome', 'found',
    'told', jsonb_build_array(jsonb_build_object('kind', 'missed-sessions', 'day', (now() at time zone 'UTC')::date)),
    'proposed', jsonb_build_array(jsonb_build_object('kind', 'stalled-progress', 'status', 'shadow', 'day', (now() at time zone 'UTC')::date,
      'changes', '[{"kind": "target_load", "from": 80.000, "to": 75.000, "unit": "kg"}]'::jsonb))),
  'T-ITL-RUN-43 it knows what this recipient was told and what was proposed for the movement');

savepoint leaving;
set local session_replication_role = replica;
update relationships.relationship_professional_assignments set membership_id = pg_temp.id('003', 12) where id = pg_temp.id('005', 11);
set local session_replication_role = origin;
select is(pg_temp.ends(5, 'fallback', 'model-unavailable', pg_temp.draft('[]')), 'cancelled', 'T-ITL-RUN-44 whoever stopped attending her is told nothing, whoever attends her now');
rollback to savepoint leaving;
savepoint closing;
update intelligence.signals set closed_at = clock_timestamp() where id = pg_temp.id('011', 4);
select pg_temp.dies(5);
select is(pg_temp.takes(95), 'nothing', 'T-ITL-RUN-45 what is no longer so is not told');
select is((select outcome || ' ' || outcome_reason from pg_temp.run_of(5)), 'cancelled no-longer-allowed', 'T-ITL-RUN-46 and its run ends');
rollback to savepoint closing;

savepoint tries;
select pg_temp.dies(5);
select is(pg_temp.ends(5, 'fallback', 'model-unavailable', pg_temp.draft('[]')), '55P03', 'T-ITL-RUN-64 a lease that ran out ends nothing');
select is(pg_temp.takes(6), 'proposal 2 ' || :'sonnet', 'T-ITL-RUN-47 a second try');
select pg_temp.dies(5);
select is(pg_temp.takes(7), 'proposal 3 ' || :'sonnet', 'T-ITL-RUN-48 and a third ask a model');
select pg_temp.dies(5);
select is(pg_temp.takes(8), 'proposal 4 attempts', 'T-ITL-RUN-49 the fourth asks a rule');
select pg_temp.dies(5);
select is(pg_temp.takes(96), 'nothing', 'T-ITL-RUN-50 and there is no fifth');
select is((select outcome || ' ' || outcome_reason from pg_temp.run_of(5)), 'failed attempts', 'T-ITL-RUN-51 the run is broken and says so');
rollback to savepoint tries;

-- ---------------------------------------------------------------------------
-- What is kept
-- ---------------------------------------------------------------------------

select throws_ok($$ update intelligence.run_steps set cost_micro_usd = 0 $$, '42501', null, 'T-ITL-RUN-52 a step is not rewritten');
select throws_ok($$ update intelligence.runs set is_shadow = false where finished_at is null and asked_for is not null $$, '42501', null, 'T-ITL-RUN-53 nor is where a run was going');
select throws_ok($$ update intelligence.runs set lease_id = gen_random_uuid(), lease_until = clock_timestamp() where finished_at is not null and asked_for is not null $$,
  '42501', null, 'T-ITL-RUN-54 nor is one that ended taken up again');

savepoint aging;
set local session_replication_role = replica;
update intelligence.run_steps set finished_at = clock_timestamp() - interval '91 days' where content is not null and kind = 'context';
update intelligence.notices set created_at = clock_timestamp() - interval '13 months' where signal_kind = 'missed-sessions';
update intelligence.proposals set created_at = clock_timestamp() - interval '13 months';
set local session_replication_role = origin;
select pg_temp.assistant(null);
select is(intelligence.purge(), 3, 'T-ITL-RUN-55 the words of a step go after 90 days, a notice and a proposal in shadow after 12 months');
select is(intelligence.purge(), 0, 'T-ITL-RUN-56 and nothing else does');
set local role postgres;
rollback to savepoint aging;

select set_config('app.actor_run_id', '', true), set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', pg_temp.id('001', 1)::text, true),
       set_config('app.request_id', gen_random_uuid()::text, true);
select lives_ok($$ select intelligence.withdraw_consent(pg_temp.id('001', 1), gen_random_uuid(), gen_random_uuid(), decode(repeat('c9', 32), 'hex')) $$,
  'T-ITL-RUN-57 she takes back her consent');
select is((select outcome || ' ' || outcome_reason from pg_temp.run_of(5)), 'cancelled consent-withdrawn', 'T-ITL-RUN-58 what was being written stops');
select is((select count(*)::integer from intelligence.proposals) + (select count(*)::integer from intelligence.notices where subject_person_id = pg_temp.id('001', 1))
    + (select count(content)::integer from intelligence.run_steps where subject_person_id = pg_temp.id('001', 1)), 0, 'T-ITL-RUN-59 and what was written goes');
select is((select sum(cost_micro_usd)::integer from intelligence.run_steps where subject_person_id = pg_temp.id('001', 1)), 4500, 'T-ITL-RUN-60 the figures of what was spent stay');
select is(pg_temp.ends(5, 'fallback', 'model-unavailable', pg_temp.draft('[]')), '42501', 'T-ITL-RUN-61 and nothing is told after');
select is((select count(*)::integer from intelligence.notices), 1, 'T-ITL-RUN-62 Bea keeps hers');

select is((select count(*)::integer from unnest(array['begin_run(text)', 'finish_run(uuid,uuid,text,text,jsonb)', 'read_told(uuid)',
    'record_step(uuid,uuid,text,text,integer,text,jsonb,jsonb)']) as routine
  where has_function_privilege('allfit_api', 'intelligence.' || routine, 'execute')), 0, 'T-ITL-RUN-63 the API takes up no run');

select * from finish();
rollback;
