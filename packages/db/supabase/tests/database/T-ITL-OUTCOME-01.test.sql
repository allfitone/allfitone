-- A confirmed change is explained to her and measured three weeks later (ADR-057, decisions 4, 8
-- and 10; HU-SP-131, HU-SP-130 criterion 9; OP-ITL-024).
--
-- Ana trains at a gym, where Camilo is her coach: he confirmed changes over four movements and
-- an observation, and other proposals about her ended otherwise. Bea trains alone and confirmed
-- two over her own routine. Dora is somebody else. The rows are planted as the doors leave them.
begin;

select plan(32);

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019f7e00-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;
-- Noon, `days` ago: far from midnight, so a day is the same day in every assertion.
create function pg_temp.ago(days integer) returns timestamptz language sql stable as $$
  select (date_trunc('day', now() at time zone 'UTC') + interval '12 hours' - make_interval(days => days)) at time zone 'UTC' $$;

insert into identity.people (id, given_name, family_name, status) values
  (pg_temp.id('001', 1), 'Ana', 'Alumna', 'active'), (pg_temp.id('001', 2), 'Bea', 'Sola', 'active'),
  (pg_temp.id('001', 3), 'Dora', 'Otra', 'active'), (pg_temp.id('001', 11), 'Camilo', 'Coach', 'active');
insert into organizations.organizations (id, type_code, display_name, responsible_party) values
  (pg_temp.id('002', 1), 'gym', 'Gimnasio del resultado',
   '{"party_kind":"legal_entity","party_name":"Gimnasio del resultado SAS","purpose":"studio_operations"}');
insert into organizations.organization_memberships (id, organization_id, person_id, status)
values (pg_temp.id('003', 11), pg_temp.id('002', 1), pg_temp.id('001', 11), 'active');
insert into organizations.membership_roles (membership_id, role_code) values (pg_temp.id('003', 11), 'coach');
insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
values (pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), 'active', clock_timestamp() - interval '200 days');
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status)
values (pg_temp.id('005', 11), pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), pg_temp.id('003', 11), 'holder', 'active');

set local session_replication_role = replica;
insert into privacy.data_grants (id, person_id, relationship_id, organization_id, scope_definition_id, scope_code,
  consent_event_id, access_level, purpose)
values (pg_temp.id('00a', 1), pg_temp.id('001', 1), pg_temp.id('004', 1), pg_temp.id('002', 1), extensions.uuid_generate_v7(),
  'relationship_training', extensions.uuid_generate_v7(), 'read', 'Follow the training');
insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, status)
select pg_temp.id('006', n), 'strength', 'Movimiento ' || n, 'movimiento ' || n, 'global', 'published' from generate_series(1, 6) as n;
insert into planning.program_assignments (id, person_id, program_version_id, origin_relationship_id, lifecycle, starts_on, timezone, display_order)
values (pg_temp.id('007', 1), pg_temp.id('001', 1), pg_temp.id('007', 99), pg_temp.id('004', 1), 'active', current_date - 60, 'UTC', 1),
       (pg_temp.id('007', 2), pg_temp.id('001', 2), pg_temp.id('007', 99), null, 'personal', current_date - 60, 'UTC', 1),
       (pg_temp.id('007', 3), pg_temp.id('001', 3), pg_temp.id('007', 99), null, 'personal', current_date - 60, 'UTC', 1);

-- A finished session with one set of a movement; `n` names it.
create function pg_temp.lifted(n integer, who integer, movement integer, days_ago integer, load numeric, reps integer,
  kind text default 'normal', annulled boolean default false)
returns void language sql as $$
  insert into execution.executed_sessions (
    id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous, context_relationship_id, context_organization_id,
    started_at, ended_at, timezone, execution_status, validation_status, requested_level, achieved_level, capture_source, annulled_at, annulment_reason)
  values (pg_temp.id('031', n), pg_temp.id('001', who), '019c0000-0000-7000-8000-000000000011', '019c0000-0000-7000-8000-000000000031', 1,
    true, null, null, pg_temp.ago(days_ago), pg_temp.ago(days_ago) + interval '1 hour', 'UTC', 'completed',
    (case when annulled then 'annulled' else 'valid' end)::execution.validation_status, 'detailed', 'detailed', 'manual', case when annulled then pg_temp.ago(days_ago) end, case when annulled then 'Logged twice' end);
  insert into execution.strength_sets (executed_session_id, movement_id, set_order, achieved_reps, load_value, load_unit_code, rpe, kind)
  values (pg_temp.id('031', n), pg_temp.id('006', movement), 1, reps, load, 'kg', 8, kind::planning.set_kind);
$$;
-- A proposal as it was left: `n` names it and its run. `to_value` null is an observation; `entered` is what was confirmed.
create function pg_temp.proposed(n integer, who integer, coach boolean, movement integer, status text, settled_days_ago integer,
  to_value numeric default 75, entered numeric default 75, reason text default null)
returns void language sql as $$
  insert into intelligence.runs (id, capability, subject_person_id, contract)
  values (pg_temp.id('008', n), 'signal-response', pg_temp.id('001', who), 'signal-response/1');
  insert into intelligence.proposals (id, run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind, movement_id,
    change, assignment_id, status, language, message, for_person, figures, created_at, settled_at, reason)
  values (pg_temp.id('00b', n), pg_temp.id('008', n), pg_temp.id('001', who),
    case when coach then pg_temp.id('004', 1) end, case when coach then pg_temp.id('003', 11) end,
    case when to_value is null then 'missed-sessions' else 'stalled-progress' end, case when to_value is not null then pg_temp.id('006', movement) end,
    case when to_value is null then 'observation' when coach then 'prescription' else 'routine' end,
    case when to_value is not null then pg_temp.id('007', who) end, status, 'es',
    'Lleva {q1} semanas en {q2}. Propongo {q3}; su mejor marca fue {q4}.',
    case when coach then 'Llevas {q1} semanas en {q2}. Bajemos a {q3}.' end,
    '{"q1": {"kind": "count", "value": 3, "of": "weeks"}, "q2": {"kind": "load", "value": 80, "unit": "kg"},
      "q3": {"kind": "load", "value": 75, "unit": "kg"}, "q4": {"kind": "load", "value": 85, "unit": "kg"}}',
    pg_temp.ago(coalesce(settled_days_ago, 0) + 1), case when settled_days_ago is not null then pg_temp.ago(settled_days_ago) end, reason);
  insert into intelligence.proposal_changes (proposal_id, subject_person_id, kind, planned_step_id, from_value, to_value, unit, confirmed_value)
  select pg_temp.id('00b', n), pg_temp.id('001', who), 'target_load', pg_temp.id('00c', n), 80, to_value, 'kg',
         case when status = 'confirmed' then entered end
  where to_value is not null;
$$;

-- 1: Ana's first movement, confirmed thirty days ago as written. A week of 80 x 7 before; 80 x 9 since, and more only after the three weeks.
select pg_temp.proposed(1, 1, true, 1, 'confirmed', 30),
       pg_temp.lifted(101, 1, 1, 40, 80, 8), pg_temp.lifted(102, 1, 1, 33, 80, 7),
       pg_temp.lifted(103, 1, 1, 25, 75, 8), pg_temp.lifted(104, 1, 1, 18, 80, 9), pg_temp.lifted(105, 1, 1, 6, 90, 8);
-- 2 and 3: Bea, over her own routine. One is due and she lifted the same; the other was confirmed twenty days ago.
select pg_temp.proposed(2, 2, false, 2, 'confirmed', 22), pg_temp.lifted(201, 2, 2, 24, 60, 8), pg_temp.lifted(202, 2, 2, 15, 60, 8),
       pg_temp.proposed(3, 2, false, 3, 'confirmed', 20), pg_temp.lifted(301, 2, 3, 22, 60, 8), pg_temp.lifted(302, 2, 3, 10, 70, 8);
-- 4: Ana's third movement, which Camilo adjusted before confirming. She lifted less since; what does not count would say otherwise.
select pg_temp.proposed(4, 1, true, 3, 'confirmed', 25, 75, 77.5),
       pg_temp.lifted(401, 1, 3, 29, 100, 5), pg_temp.lifted(402, 1, 3, 19, 90, 5),
       pg_temp.lifted(403, 1, 3, 18, 200, 5, 'warmup'), pg_temp.lifted(404, 1, 3, 17, 150, 5, annulled => true),
       pg_temp.lifted(405, 1, 3, 16, 140, 5), pg_temp.lifted(406, 1, 3, 15, 130, 20);
insert into privacy.session_visibility_denials (id, person_id, executed_session_id, relationship_id, status, denied_at)
values (pg_temp.id('00d', 1), pg_temp.id('001', 1), pg_temp.id('031', 405), pg_temp.id('004', 1), 'active', pg_temp.ago(16));
-- 5: Ana's fourth movement, which she has not trained since.
select pg_temp.proposed(5, 1, true, 4, 'confirmed', 24), pg_temp.lifted(501, 1, 4, 28, 50, 10);
-- 6: an observation Camilo confirmed with his own words.
select pg_temp.proposed(6, 1, true, null, 'confirmed', 23, null);
insert into execution.professional_observations (id, person_id, executed_session_id, relationship_id, organization_id, author_assignment_id,
  author_membership_id, data_classification_code, provenance, content, revision_number, created_at, proposal_id)
values (pg_temp.id('00e', 6), pg_temp.id('001', 1), pg_temp.id('031', 102), pg_temp.id('004', 1), pg_temp.id('002', 1), pg_temp.id('005', 11),
  pg_temp.id('003', 11), 'training', 'professional_observation', 'Te vi faltar dos veces: hablemos el lunes.', 1, pg_temp.ago(23),
  pg_temp.id('00b', 6));
-- 7 to 10: what never reached her: one that waits, one he dismissed, one in shadow and one the plan left behind.
select pg_temp.proposed(7, 1, true, 5, 'pending', null), pg_temp.proposed(8, 1, true, 5, 'dismissed', 26, reason => 'disagree'),
       pg_temp.proposed(9, 1, true, 5, 'shadow', null), pg_temp.proposed(10, 1, true, 5, 'superseded', 27, reason => 'plan_changed'),
       pg_temp.lifted(701, 1, 5, 35, 40, 8), pg_temp.lifted(702, 1, 5, 10, 60, 8);
-- 11: Dora's, alone. 12: one of Ana's that was emptied when she withdrew her consent and gave it again.
select pg_temp.proposed(11, 3, false, 6, 'confirmed', 26), pg_temp.proposed(12, 1, true, 6, 'confirmed', 28),
       pg_temp.lifted(1201, 1, 6, 31, 40, 8), pg_temp.lifted(1202, 1, 6, 20, 50, 8);
update intelligence.proposals set message = null, for_person = null, figures = null, movement_id = null where id = pg_temp.id('00b', 12);
set local session_replication_role = origin;

create function pg_temp.act(person uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', person::text, true),
          set_config('app.actor_run_id', '', true), set_config('app.actor_org_id', '', true),
          set_config('app.actor_membership_id', '', true), set_config('app.purpose', '', true),
          set_config('app.contract_scope_purpose', '', true), set_config('app.contract_scope_id', '', true),
          set_config('app.contract_scope_token', '', true),
          set_config('app.request_id', gen_random_uuid()::text, true), set_config('role', 'allfit_api', true);
end $$;
-- The clock of the service asks, or somebody else does with its function.
create function pg_temp.measures(as_role text default 'allfit_assistant', kind text default 'assistant') returns text language plpgsql as $$
declare answer integer;
begin
  perform set_config('app.actor_kind', kind, true), set_config('app.actor_person_id', '', true),
          set_config('app.actor_run_id', '', true), set_config('app.contract_scope_purpose', '', true),
          set_config('app.contract_scope_id', '', true), set_config('app.contract_scope_token', '', true),
          set_config('app.request_id', gen_random_uuid()::text, true), set_config('role', as_role, true);
  answer := intelligence.measure_outcomes();
  perform set_config('role', 'postgres', true);
  return answer::text;
exception when others then
  perform set_config('role', 'postgres', true);
  return sqlstate;
end $$;
-- What she reads of what her professional confirmed. A failure answers its code.
create function pg_temp.reads(who integer, asks_as integer default null) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform pg_temp.act(pg_temp.id('001', coalesce(asks_as, who)));
  answer := intelligence.list_my_confirmed_changes(pg_temp.id('001', who)) -> 'changes';
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then
  perform set_config('role', 'postgres', true);
  return to_jsonb(sqlstate);
end $$;
create function pg_temp.change(n integer) returns jsonb language sql as $$
  select item from jsonb_array_elements(pg_temp.reads(1)) as item where (item ->> 'id')::uuid = pg_temp.id('00b', n) $$;
create function pg_temp.went(n integer) returns text language sql as $$
  select coalesce(proposal.outcome, 'not measured') from intelligence.proposals as proposal where proposal.id = pg_temp.id('00b', n) $$;
create function pg_temp.sqlstate(statement text) returns text language plpgsql as $$
begin
  execute statement;
  return 'no error';
exception when others then return sqlstate;
end $$;

-- ---------------------------------------------------------------------------
-- What she reads once it is confirmed
-- ---------------------------------------------------------------------------

select is((select array_agg(right(item ->> 'id', 2)::integer) from jsonb_array_elements(pg_temp.reads(1)) as item), array[6, 5, 4, 1],
  'T-ITL-OUTCOME-01 Ana reads what Camilo confirmed, the latest first: nothing that waits, was dismissed, was in shadow, was left behind or was emptied');
select is(pg_temp.change(1) - 'confirmed_at',
  jsonb_build_object('id', pg_temp.id('00b', 1), 'relationship_id', pg_temp.id('004', 1), 'signal_kind', 'stalled-progress',
    'change', 'prescription', 'movement', jsonb_build_object('id', pg_temp.id('006', 1), 'name', 'Movimiento 1'), 'assignment_id', pg_temp.id('007', 1),
    'changes', jsonb_build_array(jsonb_build_object('kind', 'target_load', 'planned_step_id', pg_temp.id('00c', 1), 'from', 80, 'to', 75, 'unit', 'kg')),
    'explanation', jsonb_build_object('language', 'es', 'message', 'Llevas {q1} semanas en {q2}. Bajemos a {q3}.', 'figures',
      '{"q1": {"kind": "count", "value": 3, "of": "weeks"}, "q2": {"kind": "load", "value": 80, "unit": "kg"}, "q3": {"kind": "load", "value": 75, "unit": "kg"}}'::jsonb),
    'observation', null, 'outcome', null),
  'T-ITL-OUTCOME-02 a change confirmed as written brings what was written for her, with the figures her text cites and no other');
select is(jsonb_build_array(pg_temp.change(4) -> 'explanation', pg_temp.change(4) #> '{changes,0,to}'), '[null, 77.5]',
  'T-ITL-OUTCOME-03 one he adjusted says what entered, and no text that speaks of other numbers');
select is(jsonb_build_array(pg_temp.change(6) -> 'changes', pg_temp.change(6) -> 'explanation', pg_temp.change(6) -> 'movement',
    pg_temp.change(6) #> '{observation,content}', pg_temp.change(6) #> '{observation,execution_id}'),
  jsonb_build_array('[]'::jsonb, null, null, 'Te vi faltar dos veces: hablemos el lunes.', pg_temp.id('031', 102)),
  'T-ITL-OUTCOME-04 an observation he confirmed is read as he wrote it, on its session');
select is(array[pg_temp.reads(2), pg_temp.reads(3)], array['[]'::jsonb, '[]'::jsonb],
  'T-ITL-OUTCOME-05 whoever trains alone has none here: hers are on her own proposals');
select is(pg_temp.reads(1, 2), '"42501"', 'T-ITL-OUTCOME-RLS-01 nobody reads those of another person');
select is(array[has_function_privilege('allfit_api', 'intelligence.list_my_confirmed_changes(uuid)', 'execute'),
                has_function_privilege('allfit_assistant', 'intelligence.list_my_confirmed_changes(uuid)', 'execute'),
                has_function_privilege('allfit_assistant', 'intelligence.measure_outcomes()', 'execute'),
                has_function_privilege('allfit_api', 'intelligence.measure_outcomes()', 'execute'),
                has_function_privilege('allfit_api', 'intelligence.outcome_of(uuid, uuid, uuid, timestamptz, integer, numeric)', 'execute'),
                has_table_privilege('allfit_api', 'intelligence.outcome_rules', 'select'),
                has_table_privilege('allfit_assistant', 'intelligence.outcome_rules', 'select')],
  array[true, false, true, false, false, false, false],
  'T-ITL-OUTCOME-RLS-02 the API reads, the service measures, and neither holds the other''s function nor the rule');

-- ---------------------------------------------------------------------------
-- Three weeks later
-- ---------------------------------------------------------------------------

select is(array[pg_temp.measures('allfit_api'), pg_temp.measures('allfit_assistant', 'person'), pg_temp.went(1)],
  array['42501', '42501', 'not measured'], 'T-ITL-OUTCOME-RLS-03 only the service measures, as itself');
select is(pg_temp.measures(), '5', 'T-ITL-OUTCOME-06 the clock measures what was confirmed three weeks ago or more');
select is((select jsonb_build_array(outcome, outcome_figures) from intelligence.proposals where id = pg_temp.id('00b', 1)),
  jsonb_build_array('improved', jsonb_build_object(
    'before', jsonb_build_object('e1rm_kg', 98.67, 'load_kg', 80, 'reps', 7, 'trained_on', (pg_temp.ago(33) at time zone 'UTC')::date,
      'session_id', pg_temp.id('031', 102)),
    'after', jsonb_build_object('e1rm_kg', 104, 'load_kg', 80, 'reps', 9, 'trained_on', (pg_temp.ago(18) at time zone 'UTC')::date,
      'session_id', pg_temp.id('031', 104)))),
  'T-ITL-OUTCOME-07 her best set since against the last week before: what she lifted after the three weeks does not count');
select is(pg_temp.went(2), 'flat', 'T-ITL-OUTCOME-08 the same set is flat');
select is(array[pg_temp.went(4), (select outcome_figures #>> '{after,load_kg}' from intelligence.proposals where id = pg_temp.id('00b', 4))],
  array['declined', '90.00'],
  'T-ITL-OUTCOME-09 less is declined: a warm-up, an annulled session, twenty repetitions and a session she hid from that gym count for nothing');
select is(array[pg_temp.went(5), (select outcome_figures is null from intelligence.proposals where id = pg_temp.id('00b', 5))::text],
  array['unknown', 'true'], 'T-ITL-OUTCOME-10 a movement she has not trained since is unknown, with no figures');
select is(pg_temp.went(11), 'unknown', 'T-ITL-OUTCOME-11 and so is one with nothing on either side');
select is(array[pg_temp.went(3), pg_temp.went(6), pg_temp.went(7), pg_temp.went(8), pg_temp.went(9), pg_temp.went(10), pg_temp.went(12)],
  array['not measured', 'not measured', 'not measured', 'not measured', 'not measured', 'not measured', 'not measured'],
  'T-ITL-OUTCOME-12 nothing else is measured: one of twenty days, an observation, what was never confirmed and one that was emptied');

select pg_temp.lifted(190, 1, 1, 20, 120, 10);
select outcome_measured_at as first_time from intelligence.proposals where id = pg_temp.id('00b', 1) \gset
select is(array[pg_temp.measures(), pg_temp.went(1),
                (select (outcome_measured_at = :'first_time')::text from intelligence.proposals where id = pg_temp.id('00b', 1))],
  array['0', 'improved', 'true'], 'T-ITL-OUTCOME-13 it is measured once: a set written down later changes nothing');
select is(array[
    pg_temp.sqlstate(format('update intelligence.proposals set outcome = %L where id = %L', 'declined', pg_temp.id('00b', 1))),
    pg_temp.sqlstate(format('update intelligence.proposals set outcome_figures = %L where id = %L', '{"before": {}}', pg_temp.id('00b', 1))),
    pg_temp.sqlstate(format('update intelligence.proposals set outcome = %L, outcome_measured_at = now() where id = %L', 'flat', pg_temp.id('00b', 7))),
    pg_temp.sqlstate(format('update intelligence.proposals set outcome = %L, outcome_measured_at = now() where id = %L', 'better', pg_temp.id('00b', 3)))],
  array['55000', '55000', '23514', '23514'],
  'T-ITL-OUTCOME-14 an outcome is not rewritten, and only a confirmed proposal takes one of the four');

-- ---------------------------------------------------------------------------
-- Where it is read
-- ---------------------------------------------------------------------------

select is((pg_temp.change(1) -> 'outcome') - 'measured_at', jsonb_build_object('result', 'improved',
    'before', jsonb_build_object('e1rm_kg', 98.67, 'load_kg', 80, 'reps', 7, 'trained_on', (pg_temp.ago(33) at time zone 'UTC')::date),
    'after', jsonb_build_object('e1rm_kg', 104, 'load_kg', 80, 'reps', 9, 'trained_on', (pg_temp.ago(18) at time zone 'UTC')::date)),
  'T-ITL-OUTCOME-15 Ana reads how it went beside the change');
select is(jsonb_build_array(pg_temp.change(5) #> '{outcome,result}', pg_temp.change(5) #> '{outcome,before}', pg_temp.change(6) -> 'outcome'),
  '["unknown", null, null]', 'T-ITL-OUTCOME-16 an unknown outcome brings no figures, and an observation has none');
create function pg_temp.card(n integer) returns jsonb language sql as $$
  select intelligence.proposal_card(proposal) from intelligence.proposals as proposal where proposal.id = pg_temp.id('00b', n) $$;
select is(jsonb_build_array(pg_temp.card(2) #> '{outcome,result}', pg_temp.card(2) #> '{outcome,after,reps}', pg_temp.card(3) -> 'outcome',
    pg_temp.card(7) -> 'outcome'), '["flat", 8, null, null]',
  'T-ITL-OUTCOME-17 the card of a proposal says how it went to whoever decided it, once it is known');
create function pg_temp.hers(n integer) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform pg_temp.act(pg_temp.id('001', 2));
  answer := intelligence.list_my_proposals(pg_temp.id('001', 2));
  perform set_config('role', 'postgres', true);
  return (select card from jsonb_array_elements(answer -> 'proposals') as card where (card ->> 'id')::uuid = pg_temp.id('00b', n));
end $$;
select is(pg_temp.hers(2) #>> '{outcome,result}', 'flat', 'T-ITL-OUTCOME-18 Bea reads hers on her own proposals');

-- What Camilo reads of one proposal about Ana, through his own list.
create function pg_temp.his(n integer) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform pg_temp.act(pg_temp.id('001', 11));
  perform set_config('app.actor_org_id', pg_temp.id('002', 1)::text, true),
          set_config('app.actor_membership_id', pg_temp.id('003', 11)::text, true);
  answer := intelligence.list_client_proposals(pg_temp.id('001', 11), pg_temp.id('002', 1), pg_temp.id('001', 1));
  perform set_config('role', 'postgres', true);
  return (select card -> 'outcome' from jsonb_array_elements(answer -> 'proposals') as card
          where (card ->> 'id')::uuid = pg_temp.id('00b', n));
end $$;
select is(jsonb_build_array(pg_temp.his(1) -> 'result', pg_temp.his(1) #> '{after,reps}', pg_temp.his(1) #> '{after,session_id}',
    pg_temp.his(4) -> 'result', pg_temp.his(7)),
  '["improved", 9, null, "declined", null]',
  'T-ITL-OUTCOME-25 Camilo reads how each went on the proposals about her, and nothing on one that waits');

savepoint hidden_later;
set local session_replication_role = replica;
insert into privacy.session_visibility_denials (id, person_id, executed_session_id, relationship_id, status, denied_at)
values (pg_temp.id('00d', 2), pg_temp.id('001', 1), pg_temp.id('031', 104), pg_temp.id('004', 1), 'active', now());
set local session_replication_role = origin;
select is(jsonb_build_array(pg_temp.his(1) -> 'result', pg_temp.his(1) -> 'before', pg_temp.his(1) -> 'after'), '["improved", null, null]',
  'T-ITL-OUTCOME-RLS-05 a session she hid from the gym afterwards takes its figures from what Camilo reads');
select is(jsonb_build_array(pg_temp.change(1) #> '{outcome,result}', pg_temp.change(1) #> '{outcome,after,reps}'), '["improved", 9]',
  'T-ITL-OUTCOME-RLS-06 and not from what she reads, which is hers');
rollback to savepoint hidden_later;

savepoint annulled_later;
set local session_replication_role = replica;
update execution.executed_sessions set validation_status = 'annulled', annulled_at = now(), annulment_reason = 'Logged twice'
where id = pg_temp.id('031', 102);
set local session_replication_role = origin;
select is(jsonb_build_array(pg_temp.his(1) -> 'result', pg_temp.his(1) -> 'before', pg_temp.change(1) #> '{outcome,result}',
    pg_temp.change(1) #> '{outcome,after}'), '["improved", null, "improved", null]',
  'T-ITL-OUTCOME-26 a session annulled afterwards takes the figures from both, and the word stays');
rollback to savepoint annulled_later;

-- ---------------------------------------------------------------------------
-- Emptying, and the rule
-- ---------------------------------------------------------------------------

update intelligence.proposals set message = null, for_person = null, figures = null, movement_id = null where id = pg_temp.id('00b', 1);
select is((select array[outcome, (outcome_figures is null)::text] from intelligence.proposals where id = pg_temp.id('00b', 1)),
  array['improved', 'true'], 'T-ITL-OUTCOME-19 emptying a proposal keeps how it went and takes its figures');
select is((select array_agg(right(item ->> 'id', 2)::integer) from jsonb_array_elements(pg_temp.reads(1)) as item), array[6, 5, 4],
  'T-ITL-OUTCOME-20 and she no longer reads it among the changes');

savepoint another_rule;
insert into intelligence.outcome_rules (version, weeks, tolerance) values (2, 2, 0.5);
select is(array[pg_temp.measures(), pg_temp.went(3)], array['1', 'flat'],
  'T-ITL-OUTCOME-21 the newest rule counts: after two weeks, and a rise under its tolerance is flat');
rollback to savepoint another_rule;
select is(pg_temp.sqlstate('insert into intelligence.outcome_rules (version, weeks, tolerance) values (3, 0, 0.02)'), '23514',
  'T-ITL-OUTCOME-22 a rule of no weeks is refused');
select is((select array[relrowsecurity, relforcerowsecurity] from pg_class where oid = 'intelligence.outcome_rules'::regclass),
  array[true, true], 'T-ITL-OUTCOME-RLS-04 the rule is kept under forced row security');
select is((select count(*) from pg_indexes where schemaname = 'intelligence' and indexname = 'idx_proposals_unmeasured'), 1::bigint,
  'T-ITL-OUTCOME-23 what waits to be measured is found by an index');
select is((select array[outcome, outcome_figures::text] from intelligence.proposals where id = pg_temp.id('00b', 12)), array[null, null]::text[],
  'T-ITL-OUTCOME-24 one emptied before it was measured stays as it was');

select * from finish();
rollback;
