-- The professional a proposal was written for confirms it (ADR-057, decision 10;
-- HU-STUDIO-093, HU-STUDIO-094; OP-ITL-009).
--
-- Ana trains at a gym where Camilo coaches her; Dora coaches there too and does not attend
-- her, and Elsa covers for Camilo. The service, played by hand, leaves Camilo three
-- proposals about Ana: lower the load and the sets of her press, an observation to send
-- her because she stopped coming, and more repetitions of the same press. Her press is
-- drawn as a warm-up and four working sets, so «three sets» has to leave four in the plan.
begin;

select plan(67);
grant usage on schema extensions to allfit_assistant;

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019f7a00-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;
-- The Monday of the week that closed `back` weeks ago.
create function pg_temp.monday(back integer) returns date language sql stable as $$
  select (date_trunc('week', now() at time zone 'UTC'))::date - 7 * back $$;

set local session_replication_role = replica;
insert into identity.people (id, given_name, family_name, status) values
  (pg_temp.id('001', 1), 'Anacleta', 'Alumna', 'active'), (pg_temp.id('001', 2), 'Bea', 'Sola', 'active'),
  (pg_temp.id('001', 11), 'Camilo', 'Coach', 'active'), (pg_temp.id('001', 12), 'Dora', 'Otra', 'active'),
  (pg_temp.id('001', 13), 'Elsa', 'Suplente', 'active');
insert into organizations.organizations (id, type_code, display_name, responsible_party) values
  (pg_temp.id('002', 1), 'gym', 'Gimnasio de la confirmación',
    '{"party_kind":"legal_entity","party_name":"Gimnasio de la confirmación SAS","purpose":"studio_operations"}'),
  (pg_temp.id('002', 2), 'gym', 'El otro gimnasio',
    '{"party_kind":"legal_entity","party_name":"El otro gimnasio SAS","purpose":"studio_operations"}');
insert into organizations.organization_memberships (id, organization_id, person_id, status) values
  (pg_temp.id('003', 11), pg_temp.id('002', 1), pg_temp.id('001', 11), 'active'),
  (pg_temp.id('003', 12), pg_temp.id('002', 1), pg_temp.id('001', 12), 'active'),
  (pg_temp.id('003', 13), pg_temp.id('002', 1), pg_temp.id('001', 13), 'active');
insert into organizations.membership_roles (membership_id, role_code)
values (pg_temp.id('003', 11), 'coach'), (pg_temp.id('003', 12), 'coach'), (pg_temp.id('003', 13), 'coach');
insert into relationships.service_relationships (id, person_id, organization_id, status, started_at) values
  (pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), 'active', clock_timestamp() - interval '200 days'),
  (pg_temp.id('004', 3), pg_temp.id('001', 1), pg_temp.id('002', 2), 'active', clock_timestamp() - interval '90 days');
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status)
values (pg_temp.id('005', 11), pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), pg_temp.id('003', 11), 'holder', 'active');

insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, owner_person_id, status) values
  (pg_temp.id('006', 1), 'test_strength', 'Press de la confirmación', 'press de la confirmación', 'global', null, 'published'),
  (pg_temp.id('006', 2), 'test_strength', 'Remo de la confirmación', 'remo de la confirmación', 'global', null, 'published');
insert into catalog.units (id, code, dimension, is_canonical, to_canonical_factor)
values (pg_temp.id('006', 9), 'kg', 'mass', true, 1) on conflict (code) do nothing;

-- One routine of the gym with the press and the row, four sets of eight at 80 kg, in a programme of twelve weeks.
insert into planning.session_templates (id, content_scope, owner_organization_id, author_person_id, discipline_code, status)
values (pg_temp.id('007', 1), 'organization', pg_temp.id('002', 1), pg_temp.id('001', 11), 'test_strength', 'published');
insert into planning.session_template_versions (id, template_id, version_number, discipline_code, activity_type_id, title, content_hash)
values (pg_temp.id('007', 2), pg_temp.id('007', 1), 1, 'test_strength', '019c0000-0000-7000-8000-000000000011', 'Fuerza', decode(repeat('b1', 32), 'hex'));
insert into planning.planned_steps (id, template_version_id, position, movement_id) values
  (pg_temp.id('007', 3), pg_temp.id('007', 2), 1, pg_temp.id('006', 1)),
  (pg_temp.id('007', 4), pg_temp.id('007', 2), 2, pg_temp.id('006', 2));
insert into planning.strength_targets (planned_step_id, target_sets, target_reps, target_load_value, target_load_unit_code)
values (pg_temp.id('007', 3), 4, 8, 80, 'kg'), (pg_temp.id('007', 4), 3, 10, 50, 'kg');
insert into planning.planned_sets (planned_step_id, set_order, kind, target_reps, target_load_value, target_load_unit_code)
select pg_temp.id('007', 3), n, case when n = 1 then 'warmup' else 'normal' end::planning.set_kind,
       case when n = 1 then 12 else 8 end, case when n = 1 then 40 else 80 end, 'kg' from generate_series(1, 5) as n;
insert into planning.programs (id, content_scope, owner_organization_id, author_person_id, status)
values (pg_temp.id('008', 1), 'organization', pg_temp.id('002', 1), pg_temp.id('001', 11), 'published');
insert into planning.program_versions (id, program_id, version_number, title, content_hash, status, repeats_forever)
values (pg_temp.id('008', 2), pg_temp.id('008', 1), 1, 'Doce semanas', decode(repeat('b2', 32), 'hex'), 'published', false);
insert into planning.program_version_sessions (program_version_id, template_version_id, position, week, day)
select pg_temp.id('008', 2), pg_temp.id('007', 2), n, n, 1 from generate_series(1, 12) as n;
insert into planning.program_assignments (id, person_id, program_version_id, origin_relationship_id, lifecycle, starts_on, timezone, display_order) values
  (pg_temp.id('009', 1), pg_temp.id('001', 1), pg_temp.id('008', 2), pg_temp.id('004', 1), 'active', pg_temp.monday(9), 'UTC', 1),
  (pg_temp.id('009', 2), pg_temp.id('001', 2), pg_temp.id('008', 2), null, 'personal', pg_temp.monday(9), 'UTC', 1);
insert into planning.assignment_management_periods (assignment_id, person_id, relationship_id)
values (pg_temp.id('009', 1), pg_temp.id('001', 1), pg_temp.id('004', 1));

insert into planning.planned_sessions (id, assignment_id, person_id, template_version_id, scheduled_at, timezone, week_starts_on, program_day)
select pg_temp.id('02' || who::text, back), pg_temp.id('009', who), pg_temp.id('001', who), pg_temp.id('007', 2),
       pg_temp.monday(back)::timestamp at time zone 'UTC' + interval '7 hours', 'UTC', pg_temp.monday(back), 1
from generate_series(1, 4) as back, generate_series(1, 2) as who;
-- A finished session of the plan, with one movement; `n` names it.
create function pg_temp.trained(n integer, who integer, back integer, reps integer, managed boolean, movement integer, hour integer default 7)
returns void language plpgsql as $$
declare
  at timestamptz := pg_temp.monday(back)::timestamp at time zone 'UTC' + make_interval(hours => hour);
begin
  insert into execution.executed_sessions (
    id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous, context_relationship_id, context_organization_id,
    started_at, ended_at, timezone, execution_status, validation_status, requested_level, achieved_level, capture_source)
  values (pg_temp.id('03' || who::text, n), pg_temp.id('001', who), '019c0000-0000-7000-8000-000000000011', '019c0000-0000-7000-8000-000000000031', 1,
    not managed, case when managed then pg_temp.id('004', 1) end, case when managed then pg_temp.id('002', 1) end,
    at, at + interval '1 hour', 'UTC', 'completed', 'valid', 'detailed', 'detailed', 'manual');
  insert into execution.strength_sets (executed_session_id, movement_id, set_order, achieved_reps, load_value, load_unit_code, rpe, kind) values
    (pg_temp.id('03' || who::text, n), pg_temp.id('006', movement), 1, 5, 200, 'kg', null, 'warmup'),
    (pg_temp.id('03' || who::text, n), pg_temp.id('006', movement), 2, reps, 80, 'kg', 8, 'normal'),
    (pg_temp.id('03' || who::text, n), pg_temp.id('006', movement), 3, reps - 1, 80, 'kg', 9, 'normal');
end $$;
-- Three weeks of the press each, the oldest of Ana's on her own, and a day of rows that no proposal is about.
select pg_temp.trained(back, who, back, 8 - (back = 1)::integer, who = 1 and back <> 4, 1)
from (values (1), (2), (4)) as weeks(back), (values (1), (2)) as people(who);
select pg_temp.trained(9, 1, 2, 10, true, 2, 18);
insert into execution.planned_session_executions (planned_session_id, executed_session_id, person_id, attempt_number, is_primary)
select pg_temp.id('02' || who::text, back), pg_temp.id('03' || who::text, back), pg_temp.id('001', who), 1, true
from (values (1), (2), (4)) as weeks(back), (values (1), (2)) as people(who);

insert into intelligence.consent_versions (version) values ('2099-06-03');
insert into intelligence.consents (person_id, text_version)
select pg_temp.id('001', n), '2099-06-03' from generate_series(1, 2) as n;
insert into intelligence.exposure (level) values ('on');
insert into intelligence.signals (id, subject_person_id, kind, subject_kind, subject_id, rule_version, evidence) values
  (pg_temp.id('011', 1), pg_temp.id('001', 1), 'stalled-progress', 'movement', pg_temp.id('006', 1), 1, '{}'),
  (pg_temp.id('011', 2), pg_temp.id('001', 2), 'stalled-progress', 'movement', pg_temp.id('006', 1), 1, '{}'),
  (pg_temp.id('011', 3), pg_temp.id('001', 1), 'missed-sessions', 'training', null, 1, '{}'),
  (pg_temp.id('011', 4), pg_temp.id('001', 1), 'performance-drop', 'movement', pg_temp.id('006', 1), 1, '{}');
insert into intelligence.gate_decisions (signal_id, subject_person_id, relationship_id, recipient_membership_id, answer, reason, is_shadow, allowed_at)
select pg_temp.id('011', said.signal), pg_temp.id('001', said.who), case when said.who = 1 then pg_temp.id('004', 1) end,
       case when said.who = 1 then pg_temp.id('003', 11) end, 'proposal', 'allowed', said.shadow,
       clock_timestamp() - make_interval(mins => 10 - said.signal)
from (values (1, 1, false), (3, 1, false), (4, 1, false)) as said(signal, who, shadow);

insert into privacy.scope_definitions (id, scope_code, version_number, status, published_at)
values (pg_temp.id('012', 1), 'relationship_training', 92, 'published', clock_timestamp());
insert into privacy.scope_resource_rules (scope_definition_id, resource, field, data_classification_code, max_action)
values (pg_temp.id('012', 1), 'identity.fitness_profile_claims', 'value_text', 'training', 'read'),
       (pg_temp.id('012', 1), 'planning.program_assignments', '*', 'training', 'contribute'),
       (pg_temp.id('012', 1), 'execution.professional_observations', '*', 'training', 'contribute');
insert into privacy.consent_events (id, person_id, relationship_id, organization_id, invitation_scope_option_id, scope_definition_id, scope_code,
  decision, presented_snapshot)
values (pg_temp.id('012', 3), pg_temp.id('001', 1), pg_temp.id('004', 1), pg_temp.id('002', 1), pg_temp.id('012', 4), pg_temp.id('012', 1),
  'relationship_training', 'accepted', '{"title": "Shared"}');
insert into privacy.data_grants (id, person_id, relationship_id, organization_id, scope_definition_id, scope_code, consent_event_id, access_level, purpose)
values (pg_temp.id('012', 2), pg_temp.id('001', 1), pg_temp.id('004', 1), pg_temp.id('002', 1), pg_temp.id('012', 1), 'relationship_training',
  pg_temp.id('012', 3), 'contribute', 'Plan the training');
set local session_replication_role = origin;

-- As the service asks: its role, its kind and the run it holds, kept in `held`.
create temp table held (n integer primary key, run_id uuid, lease_id uuid);
create function pg_temp.assistant(run uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true),
          set_config('app.actor_run_id', coalesce(run::text, ''), true),
          set_config('app.request_id', gen_random_uuid()::text, true), set_config('role', 'allfit_assistant', true);
end $$;
-- It takes up the next run and ends it with what it wrote.
create function pg_temp.writes(n integer, changes jsonb, for_person text) returns text language plpgsql as $$
declare begun record; answer text;
begin
  perform pg_temp.assistant(null);
  select * into begun from intelligence.begin_run('signal-response/1');
  perform pg_temp.assistant(begun.run_id);
  perform intelligence.record_step(begun.run_id, begun.lease_id, 'request', 'final', 900, begun.model, '{"input": 100, "output": 10}', null);
  answer := intelligence.finish_run(begun.run_id, begun.lease_id, 'answered', null, jsonb_build_object(
    'language', 'es', 'message', '{person} lleva {q1} semanas igual. Propongo {q2}.', 'for_person', for_person,
    'figures', '{"q1": {"kind": "count", "value": 3, "of": "weeks"}, "q2": {"kind": "load", "value": 75, "unit": "kg"}}'::jsonb,
    'changes', changes));
  perform set_config('role', 'postgres', true);
  insert into held values (n, begun.run_id, begun.lease_id);
  return answer;
end $$;
create function pg_temp.proposal(n integer) returns intelligence.proposals language sql as $$
  select proposal from intelligence.proposals as proposal where proposal.run_id = (select run_id from held where held.n = proposal.n) $$;
create function pg_temp.said(n integer) returns text language sql as $$
  select concat_ws(' ', proposal.status, proposal.reason) from pg_temp.proposal(n) as proposal where proposal.id is not null $$;

-- As the API asks for a person: who she is, a request, and its role.
create function pg_temp.act(person uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', person::text, true),
          set_config('app.actor_run_id', '', true), set_config('app.actor_org_id', '', true),
          set_config('app.actor_membership_id', '', true), set_config('app.purpose', '', true),
          set_config('app.contract_scope_purpose', '', true), set_config('app.contract_scope_id', '', true),
          set_config('app.contract_scope_token', '', true),
          set_config('app.request_id', gen_random_uuid()::text, true), set_config('role', 'allfit_api', true);
end $$;
create function pg_temp.lists(coach integer, client integer) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform pg_temp.act(pg_temp.id('001', coach));
  answer := intelligence.list_client_proposals(pg_temp.id('001', coach), pg_temp.id('002', 1), pg_temp.id('001', client));
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then perform set_config('role', 'postgres', true); return jsonb_build_object('error', sqlstate);
end $$;
create function pg_temp.card(listed jsonb, n integer) returns jsonb language sql as $$
  select card from jsonb_array_elements(listed -> 'proposals') as card
  where (card ->> 'id')::uuid = (select id from pg_temp.proposal(n)) $$;
-- A confirmation as the API sends it. A failure answers its code and its detail, and leaves nothing behind.
create function pg_temp.confirms(coach integer, n integer, changes jsonb, observation text, key integer,
  body integer default 1, organization integer default 1, asks_as integer default null)
returns jsonb language plpgsql as $$
declare answer jsonb; said text; target uuid := (select id from pg_temp.proposal(n));
begin
  perform pg_temp.act(pg_temp.id('001', coalesce(asks_as, coach)));
  answer := intelligence.confirm_client_proposal(pg_temp.id('001', coach), pg_temp.id('002', organization), pg_temp.id('001', 1),
    target, changes, observation, pg_temp.id('0f3', key), gen_random_uuid(), decode(repeat(lpad(body::text, 2, '0'), 32), 'hex'));
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then
  get stacked diagnostics said = pg_exception_detail;
  perform set_config('role', 'postgres', true);
  return jsonb_strip_nulls(jsonb_build_object('error', sqlstate, 'detail', nullif(said, '')));
end $$;
create function pg_temp.dismisses(coach integer, n integer, key integer) returns jsonb language plpgsql as $$
declare answer jsonb; target uuid := (select id from pg_temp.proposal(n));
begin
  perform pg_temp.act(pg_temp.id('001', coach));
  answer := intelligence.dismiss_client_proposal(pg_temp.id('001', coach), pg_temp.id('002', 1), pg_temp.id('001', 1),
    target, 'not_now', pg_temp.id('0f1', key), gen_random_uuid(), decode(repeat('01', 32), 'hex'));
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then perform set_config('role', 'postgres', true); return jsonb_build_object('error', sqlstate);
end $$;
create function pg_temp.sqlstate(statement text) returns text language plpgsql as $$
begin
  execute statement;
  return 'no error';
exception when others then return sqlstate;
end $$;
-- What her plan asks at the press today, and how many sets it draws. Read as Ana, whose plan it is.
create function pg_temp.press() returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform pg_temp.act(pg_temp.id('001', 1));
  perform set_config('role', 'postgres', true);
  select to_jsonb(asked) - 'drawn' || jsonb_build_object('drawn', jsonb_array_length(asked.drawn),
           'warm_ups', (select count(*) from jsonb_array_elements(asked.drawn) as one where one ->> 'kind' = 'warmup'))
    into answer
  from intelligence.step_prescription(pg_temp.id('009', 1), pg_temp.id('007', 3)) as asked;
  return answer;
end $$;
-- The adjustments of her plan: kind, value, unit, who wrote each and which proposal it came from.
create function pg_temp.adjustments() returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', revision.override_kind,
      'value', coalesce(revision.value_numeric, revision.value_integer), 'unit', revision.unit_code,
      'author', revision.created_by_assignment_id,
      'proposal', (select held.n from held cross join lateral pg_temp.proposal(held.n) as proposal where proposal.id = revision.proposal_id))
    order by revision.override_kind), '[]'::jsonb)
  from planning.prescription_revisions as revision where revision.person_id = pg_temp.id('001', 1) $$;
create function pg_temp.events(kind text) returns bigint language sql as $$
  select count(*) from system.outbox_events as event
  where event.event_type = kind and event.payload ->> 'person_id' = pg_temp.id('001', 1)::text $$;
\set down '[{"kind": "target_load", "to": 75}, {"kind": "target_sets", "to": 3}]'
\set more '[{"kind": "target_reps", "to": 10}]'

select is(array[pg_temp.writes(1, :'down', 'Bajamos un poco esta semana.'), pg_temp.writes(2, '[]', 'Te espero esta semana.'),
    pg_temp.writes(3, :'more', 'Subimos las repeticiones.')],
  array['proposal', 'proposal', 'proposal'], 'T-ITL-CONFIRM-01 three are written for Camilo');
select is((select array_agg(concat_ws(' ', proposal.status, proposal.change) order by held.n)
           from held cross join lateral pg_temp.proposal(held.n) as proposal),
  array['pending prescription', 'pending observation', 'pending prescription'], 'T-ITL-CONFIRM-02 and the three wait');
select is(pg_temp.press(), '{"sets": 4, "reps": 8, "load_value": 80, "load_unit": "kg", "drawn": 5, "warm_ups": 1}'::jsonb,
  'T-ITL-CONFIRM-03 her press asks four working sets of eight at 80 kg, after a warm-up');

-- Elsa covers for Camilo from here on.
set local session_replication_role = replica;
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status, accepted_by_person_at, ends_on, covers_membership_id)
values (pg_temp.id('005', 13), pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), pg_temp.id('003', 13), 'substitute', 'active',
  clock_timestamp(), current_date + 20, pg_temp.id('003', 11));
set local session_replication_role = origin;

-- ---------------------------------------------------------------------------
-- Who may not
-- ---------------------------------------------------------------------------

select is(pg_temp.confirms(12, 1, null, null, 1) ->> 'error', 'P0002',
  'T-ITL-CONFIRM-RLS-01 a coach of the gym who does not attend her confirms nothing');
select is(pg_temp.confirms(13, 1, null, null, 2) ->> 'error', 'P0002',
  'T-ITL-CONFIRM-RLS-02 nor does who covers for him: it was not written for her');
select is(pg_temp.confirms(11, 1, null, null, 3, 1, 2) ->> 'error', '42501',
  'T-ITL-CONFIRM-RLS-03 nor Camilo from a gym he does not belong to');
select is(pg_temp.confirms(11, 1, null, null, 4, 1, 1, 1) ->> 'error', '42501',
  'T-ITL-CONFIRM-RLS-04 nor Ana in his name');
select format($$ select intelligence.confirm_client_proposal(%L, %L, %L, %L, null, null, %L, %L, decode(repeat('01', 32), 'hex')) $$,
  pg_temp.id('001', 11), pg_temp.id('002', 1), pg_temp.id('001', 1), (select id from pg_temp.proposal(1)),
  pg_temp.id('0f3', 5), gen_random_uuid()) as as_the_service \gset
select pg_temp.assistant(null);
select throws_ok(:'as_the_service', '42501', null, 'T-ITL-CONFIRM-RLS-05 nor the service that wrote it');
set local role postgres;

savepoint reading_only;
set local session_replication_role = replica;
update privacy.data_grants set access_level = 'read' where id = pg_temp.id('012', 2);
set local session_replication_role = origin;
select is(pg_temp.confirms(11, 1, null, null, 6), '{"error": "AF430", "detail": "relationship_training:contribute"}'::jsonb,
  'T-ITL-CONFIRM-RLS-06 while she shares her training only to be read, an adjustment is not confirmed, and it says what is missing');
select is(pg_temp.confirms(11, 2, null, null, 7), '{"error": "AF430", "detail": "relationship_training:contribute"}'::jsonb,
  'T-ITL-CONFIRM-RLS-07 and neither is an observation');
rollback to savepoint reading_only;

savepoint no_capability;
update organizations.membership_roles set role_code = 'staff' where membership_id = pg_temp.id('003', 11);
select is(array[pg_temp.confirms(11, 1, null, null, 8) ->> 'error', pg_temp.confirms(11, 2, null, null, 9) ->> 'error'],
  array['42501', '42501'], 'T-ITL-CONFIRM-RLS-08 without the capability an adjustment or an observation by hand takes, neither is confirmed');
rollback to savepoint no_capability;

savepoint unseen;
set local session_replication_role = replica;
update intelligence.proposals set status = 'shadow' where id = (select id from pg_temp.proposal(1));
set local session_replication_role = origin;
select is(pg_temp.confirms(11, 1, null, null, 10) ->> 'error', 'P0002', 'T-ITL-CONFIRM-RLS-09 one written in shadow is not there to confirm');
rollback to savepoint unseen;

select is((select array_agg(pg_temp.said(n) order by n) from generate_series(1, 3) as n), array['pending', 'pending', 'pending'],
  'T-ITL-CONFIRM-04 and after all of that the three still wait');
select is(pg_temp.adjustments(), '[]'::jsonb, 'T-ITL-CONFIRM-05 with nothing written in her plan');

-- ---------------------------------------------------------------------------
-- What a confirmation may bring
-- ---------------------------------------------------------------------------

select is((select array_agg(pg_temp.confirms(11, 1, given.changes, null, 20 + given.n) order by given.n) from (values
    (1, '{"kind": "target_load", "value": 70}'::jsonb), (2, '[{"kind": "target_reps", "value": 10}]'),
    (3, '[{"kind": "target_load", "value": 0}]'), (4, '[{"kind": "target_sets", "value": 2.5}]'),
    (5, '[{"kind": "target_load", "value": 70}, {"kind": "target_load", "value": 72}]'),
    (6, '[{"kind": "target_load", "value": 70, "unit": "lb"}]'), (7, '[{"kind": "target_load", "value": "70"}]'),
    (8, '[3]'), (9, '[{"kind": "target_load", "value": 70.1234}]')) as given(n, changes)),
  array_fill('{"error": "22023", "detail": "[\"changes\"]"}'::jsonb, array[9]), 'T-ITL-CONFIRM-06 he adjusts the values it brings, and nothing else passes');
select is(pg_temp.confirms(11, 1, null, 'Te escribo yo.', 30), '{"error": "22023", "detail": "[\"observation\"]"}'::jsonb,
  'T-ITL-CONFIRM-07 an adjustment takes no text');
select is(pg_temp.confirms(11, 2, '[]', null, 31), '{"error": "22023", "detail": "[\"changes\"]"}'::jsonb,
  'T-ITL-CONFIRM-08 and an observation takes no values');
select is(pg_temp.confirms(11, 2, null, repeat('a', 2001), 32) ->> 'error', '22023', 'T-ITL-CONFIRM-09 nor a text longer than an observation may be');

-- ---------------------------------------------------------------------------
-- All of its changes, or none
-- ---------------------------------------------------------------------------

savepoint half_way;
create function pg_temp.refuse_sets() returns trigger language plpgsql as $$
begin
  if new.override_kind = 'target_sets' then raise exception 'made to fail' using errcode = 'XX001'; end if;
  return new;
end $$;
create trigger trg_made_to_fail before insert on planning.prescription_revisions
  for each row execute function pg_temp.refuse_sets();
select is(pg_temp.confirms(11, 1, null, null, 40) ->> 'error', 'XX001', 'T-ITL-CONFIRM-INT-01 its second change is made to fail');
select is(array[pg_temp.said(1), pg_temp.adjustments()::text,
    (select string_agg(coalesce(confirmed_value::text, '-'), ' ') from intelligence.proposal_changes where proposal_id = (select id from pg_temp.proposal(1)))],
  array['pending', '[]', '- -'], 'T-ITL-CONFIRM-INT-02 and the first did not enter either: it still waits, with nothing confirmed');
rollback to savepoint half_way;

-- ---------------------------------------------------------------------------
-- The plan moved since it was written
-- ---------------------------------------------------------------------------

savepoint moved;
-- Written where no rule saw it, as a change the eager endings do not know about would be.
set local session_replication_role = replica;
insert into planning.prescription_revisions (id, assignment_id, person_id, planned_step_id, override_kind, value_integer, created_by_assignment_id)
values (pg_temp.id('013', 1), pg_temp.id('009', 1), pg_temp.id('001', 1), pg_temp.id('007', 3), 'target_sets', 4, pg_temp.id('005', 11));
set local session_replication_role = origin;
select is(pg_temp.press() ->> 'sets', '3', 'T-ITL-CONFIRM-10 her press asks three working sets now, and the proposal was written over four');
create temp table late as select pg_temp.confirms(11, 1, null, null, 50) as answer;
select is((select answer - 'id' - 'created_at' - 'expires_at' - 'settled_at' from late),
  '{"status": "superseded", "reason": "plan_changed", "replayed": false}'::jsonb,
  'T-ITL-CONFIRM-INT-03 confirming it finds the plan changed and ends it as superseded');
select is(array[pg_temp.said(1), jsonb_array_length(pg_temp.adjustments())::text], array['superseded plan_changed', '1'],
  'T-ITL-CONFIRM-INT-04 and it overwrote nothing');
select is((select array[key.http_status::text, key.outcome_code] from system.idempotency_keys as key where key.key = pg_temp.id('0f3', 50)),
  array['409', 'proposal-superseded'], 'T-ITL-CONFIRM-11 the command is kept as a conflict');
select is(pg_temp.confirms(11, 1, null, null, 50) - 'id' - 'created_at' - 'expires_at' - 'settled_at',
  '{"status": "superseded", "reason": "plan_changed", "replayed": true}'::jsonb,
  'T-ITL-CONFIRM-IDEM-01 and sent again it answers the same');
select is(pg_temp.confirms(11, 1, null, null, 51), '{"error": "55000", "detail": "superseded"}'::jsonb,
  'T-ITL-CONFIRM-12 with another key, it no longer waits');
drop table late;
rollback to savepoint moved;

savepoint overdue;
set local session_replication_role = replica;
update intelligence.proposals set created_at = clock_timestamp() - interval '15 days' where id = (select id from pg_temp.proposal(1));
set local session_replication_role = origin;
select is(pg_temp.confirms(11, 1, null, null, 52), '{"error": "55000", "detail": "expired"}'::jsonb,
  'T-ITL-CONFIRM-13 fourteen days later it is not confirmed either');
rollback to savepoint overdue;

-- ---------------------------------------------------------------------------
-- He adjusts it before he confirms
-- ---------------------------------------------------------------------------

savepoint his_values;
select is(pg_temp.confirms(11, 1, '[{"kind": "target_load", "value": 72.5}]', null, 60) ->> 'status', 'confirmed',
  'T-ITL-CONFIRM-14 Camilo confirms it with a load of his own');
select is(pg_temp.press(), '{"sets": 3, "reps": 8, "load_value": 72.5, "load_unit": "kg", "drawn": 4, "warm_ups": 1}'::jsonb,
  'T-ITL-CONFIRM-15 her press asks his load, and the sets as proposed');
select is((select jsonb_agg(jsonb_build_object('kind', kind, 'to', to_value, 'confirmed', confirmed_value) order by kind)
           from intelligence.proposal_changes where proposal_id = (select id from pg_temp.proposal(1))),
  '[{"kind": "target_load", "to": 75.000, "confirmed": 72.500}, {"kind": "target_sets", "to": 3.000, "confirmed": 3.000}]'::jsonb,
  'T-ITL-CONFIRM-16 what was proposed and what he confirmed are both kept');
rollback to savepoint his_values;

savepoint more_reps;
select is(pg_temp.confirms(11, 3, null, null, 61) ->> 'status', 'confirmed', 'T-ITL-CONFIRM-17 the one that asks for more repetitions is confirmed too');
select is(pg_temp.press(), '{"sets": 4, "reps": 10, "load_value": 80, "load_unit": "kg", "drawn": 5, "warm_ups": 1}'::jsonb,
  'T-ITL-CONFIRM-18 and only her repetitions move');
select is(pg_temp.said(1), 'superseded plan_changed', 'T-ITL-CONFIRM-19 while the other one written over that step is superseded');
rollback to savepoint more_reps;

select is((select array_agg(intelligence.sets_to_keep(asked.drawn, n) order by n) || array_agg(intelligence.sets_to_keep(null, n) order by n)
           from intelligence.step_prescription(pg_temp.id('009', 1), pg_temp.id('007', 3)) as asked, generate_series(1, 6) as n),
  array[2, 3, 4, 5, 6, 7, 1, 2, 3, 4, 5, 6],
  'T-ITL-CONFIRM-20 a step that draws a warm-up keeps one set more than it works, and one that draws none keeps as many');

-- ---------------------------------------------------------------------------
-- OP-ITL-009: an adjustment
-- ---------------------------------------------------------------------------

create temp table yes as select pg_temp.confirms(11, 1, null, null, 70) as answer;
select is((select answer - 'id' - 'created_at' - 'expires_at' - 'settled_at' from yes),
  '{"status": "confirmed", "reason": null, "replayed": false}'::jsonb, 'T-ITL-CONFIRM-21 Camilo confirms it as it was written');
select is(pg_temp.adjustments(), jsonb_build_array(
    jsonb_build_object('kind', 'target_load', 'value', 75, 'unit', 'kg', 'author', pg_temp.id('005', 11), 'proposal', 1),
    jsonb_build_object('kind', 'target_sets', 'value', 4, 'unit', null, 'author', pg_temp.id('005', 11), 'proposal', 1)),
  'T-ITL-CONFIRM-22 each change is an adjustment of his in her plan, and says which proposal it came from');
select is(pg_temp.press(), '{"sets": 3, "reps": 8, "load_value": 75, "load_unit": "kg", "drawn": 4, "warm_ups": 1}'::jsonb,
  'T-ITL-CONFIRM-INT-05 her press asks three working sets at 75 kg, and keeps its warm-up');
select is(pg_temp.events('planning.prescription_revised.v1'), 2::bigint, 'T-ITL-CONFIRM-23 said as two adjustments by hand would be');
select is((select array_agg(pg_temp.said(n) order by n) from generate_series(1, 3) as n),
  array['confirmed', 'pending', 'superseded plan_changed'],
  'T-ITL-CONFIRM-INT-06 the other one written over that step is superseded, and not the one that was confirmed');
select is((select pg_temp.card(pg_temp.lists(11, 1), 1) -> 'changes'),
  '[{"kind": "target_load", "from": 80.000, "to": 75.000, "unit": "kg", "confirmed": 75.000},
    {"kind": "target_sets", "from": 4.000, "to": 3.000, "unit": null, "confirmed": 3.000}]'::jsonb,
  'T-ITL-CONFIRM-24 the card says what entered next to what was proposed');
select is(pg_temp.confirms(11, 1, null, null, 70) - 'id' - 'created_at' - 'expires_at' - 'settled_at',
  '{"status": "confirmed", "reason": null, "replayed": true}'::jsonb, 'T-ITL-CONFIRM-IDEM-02 confirming again with the same key answers the same');
select is(pg_temp.confirms(11, 1, '[{"kind": "target_load", "value": 60}]', null, 70, 2) ->> 'error', '23505',
  'T-ITL-CONFIRM-IDEM-03 the same key for another request is refused');
select is(array[jsonb_array_length(pg_temp.adjustments())::text, pg_temp.events('planning.prescription_revised.v1')::text], array['2', '2'],
  'T-ITL-CONFIRM-IDEM-04 and the change was made once');
select is(pg_temp.confirms(11, 1, null, null, 71), '{"error": "55000", "detail": "confirmed"}'::jsonb,
  'T-ITL-CONFIRM-25 with another key it no longer waits');
select is(pg_temp.dismisses(11, 1, 72) ->> 'error', '55000', 'T-ITL-CONFIRM-26 and what was confirmed is not dismissed');

-- ---------------------------------------------------------------------------
-- OP-ITL-009: an observation
-- ---------------------------------------------------------------------------

savepoint never_here;
set local session_replication_role = replica;
update execution.executed_sessions set context_relationship_id = null, context_organization_id = null, is_autonomous = true
where person_id = pg_temp.id('001', 1);
set local session_replication_role = origin;
select is(pg_temp.confirms(11, 2, null, null, 80), '{"error": "55000", "detail": "no_session"}'::jsonb,
  'T-ITL-CONFIRM-27 with no session she finished at this gym, there is nowhere to write it');
select is(pg_temp.said(2), 'pending', 'T-ITL-CONFIRM-28 and it keeps waiting, to be dismissed');
rollback to savepoint never_here;

savepoint his_words;
select is(pg_temp.confirms(11, 2, null, '  Ana, te guardo el lunes.  ', 81) ->> 'status', 'confirmed', 'T-ITL-CONFIRM-29 Camilo confirms it with words of his own');
select is((select array[observation.content, proposal.for_person] from execution.professional_observations as observation
           join intelligence.proposals as proposal on proposal.id = observation.proposal_id where observation.person_id = pg_temp.id('001', 1)),
  array['Ana, te guardo el lunes.', 'Te espero esta semana.'], 'T-ITL-CONFIRM-30 she gets his, and what was proposed is kept');
rollback to savepoint his_words;

select is(pg_temp.confirms(11, 2, null, null, 82) - 'id' - 'created_at' - 'expires_at' - 'settled_at',
  '{"status": "confirmed", "reason": null, "replayed": false}'::jsonb, 'T-ITL-CONFIRM-31 Camilo confirms the observation as it was written');
select is((select jsonb_build_object('session', observation.executed_session_id, 'relationship', observation.relationship_id,
      'author', observation.author_assignment_id, 'membership', observation.author_membership_id, 'category', observation.data_classification_code,
      'provenance', observation.provenance, 'content', observation.content, 'revision', observation.revision_number,
      'proposal', observation.proposal_id = (select id from pg_temp.proposal(2)))
    from execution.professional_observations as observation where observation.person_id = pg_temp.id('001', 1)),
  jsonb_build_object('session', pg_temp.id('031', 1), 'relationship', pg_temp.id('004', 1), 'author', pg_temp.id('005', 11),
    'membership', pg_temp.id('003', 11), 'category', 'training', 'provenance', 'professional_observation',
    'content', 'Te espero esta semana.', 'revision', 1, 'proposal', true),
  'T-ITL-CONFIRM-32 it is an observation of his on the last session she finished there, and says which proposal it came from');
select is(pg_temp.events('execution.observation_created.v1'), 1::bigint, 'T-ITL-CONFIRM-33 said as one written by hand would be');
select is(pg_temp.confirms(11, 2, null, null, 82) ->> 'replayed', 'true', 'T-ITL-CONFIRM-IDEM-05 confirming it again with the same key answers the same');
select is((select count(*) from execution.professional_observations where person_id = pg_temp.id('001', 1)), 1::bigint,
  'T-ITL-CONFIRM-IDEM-06 and she got it once');

-- HU-STUDIO-058: it is an observation like any other of his.
savepoint corrected;
select id as confirmed_observation from execution.professional_observations
where proposal_id = (select id from pg_temp.proposal(2)) \gset
select pg_temp.act(pg_temp.id('001', 11));
select lives_ok(format($$ select * from execution.revise_observation(%L, %L, %L, 1, 'Te espero el lunes.', 'Más claro.',
  'f7a00000-0000-4000-8000-000000000005', 'f7a00000-0000-7000-8000-000000000005', decode(repeat('d5', 32), 'hex')) $$,
  pg_temp.id('001', 11), pg_temp.id('002', 1), :'confirmed_observation'), 'T-ITL-CONFIRM-41 Camilo corrects it later, as any observation of his');
set local role postgres;
select is((select array[observation.content, observation.revision_number::text, (observation.proposal_id is not null)::text]
           from execution.professional_observations as observation where observation.id = :'confirmed_observation'),
  array['Te espero el lunes.', '2', 'true'], 'T-ITL-CONFIRM-42 and it still says which proposal it came from');
rollback to savepoint corrected;

-- ---------------------------------------------------------------------------
-- What points to a proposal stays what it was
-- ---------------------------------------------------------------------------

select is(array[
    pg_temp.sqlstate(format('update planning.prescription_revisions set value_numeric = 60 where proposal_id = %L and override_kind = %L',
      (select id from pg_temp.proposal(1)), 'target_load')),
    pg_temp.sqlstate(format('update planning.prescription_revisions set proposal_id = %L where proposal_id = %L',
      (select id from pg_temp.proposal(3)), (select id from pg_temp.proposal(1)))),
    pg_temp.sqlstate(format('update planning.prescription_revisions set proposal_id = null, value_numeric = 60 where proposal_id = %L and override_kind = %L',
      (select id from pg_temp.proposal(1)), 'target_load')),
    pg_temp.sqlstate(format('update execution.professional_observations set proposal_id = %L where proposal_id = %L',
      (select id from pg_temp.proposal(3)), (select id from pg_temp.proposal(2)))),
    pg_temp.sqlstate(format('update execution.professional_observations set proposal_id = null, content = %L where proposal_id = %L',
      'Otra cosa.', (select id from pg_temp.proposal(2))))],
  array['23514', '23514', '23514', '23514', '23514'],
  'T-ITL-CONFIRM-INT-07 an adjustment and an observation are not rewritten, nor moved to another proposal');

savepoint withdrawn;
select set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', pg_temp.id('001', 1)::text, true),
       set_config('app.request_id', gen_random_uuid()::text, true);
select lives_ok(format($$ select intelligence.withdraw_consent(%L, 'f7a00000-0000-4000-8000-000000000001', 'f7a00000-0000-7000-8000-000000000001',
  decode(repeat('d1', 32), 'hex')) $$, pg_temp.id('001', 1)), 'T-ITL-CONFIRM-34 Ana takes back her consent');
select is((select array_agg(concat_ws(' ', proposal.status, (proposal.message is null)::text) order by held.n)
           from held cross join lateral pg_temp.proposal(held.n) as proposal where proposal.id is not null),
  array['confirmed true', 'confirmed true', 'superseded true'], 'T-ITL-CONFIRM-35 what was confirmed keeps its row and none of its words');
select is(array[(select count(*) from planning.prescription_revisions where proposal_id = (select id from pg_temp.proposal(1))),
                (select count(*) from execution.professional_observations where proposal_id = (select id from pg_temp.proposal(2)))],
  array[2::bigint, 1::bigint], 'T-ITL-CONFIRM-36 and her plan and her session still point to it');
rollback to savepoint withdrawn;

savepoint gone;
create temp table before_it as select pg_temp.adjustments() as adjustments,
  (select to_jsonb(observation) - 'proposal_id' from execution.professional_observations as observation where person_id = pg_temp.id('001', 1)) as observation;
delete from intelligence.proposals where subject_person_id = pg_temp.id('001', 1);
select is((select jsonb_agg(adjustment - 'proposal' order by adjustment ->> 'kind') from jsonb_array_elements(pg_temp.adjustments()) as adjustment),
  (select jsonb_agg(adjustment - 'proposal' order by adjustment ->> 'kind') from before_it, jsonb_array_elements(adjustments) as adjustment),
  'T-ITL-CONFIRM-INT-08 when a proposal is deleted her plan stays as it was');
select is(array[(select count(*) from planning.prescription_revisions where person_id = pg_temp.id('001', 1) and proposal_id is not null),
                (select count(*) from execution.professional_observations where person_id = pg_temp.id('001', 1) and proposal_id is not null)],
  array[0::bigint, 0::bigint], 'T-ITL-CONFIRM-INT-09 and only the pointer to it goes');
select is((select to_jsonb(observation) - 'proposal_id' from execution.professional_observations as observation where person_id = pg_temp.id('001', 1)),
  (select observation from before_it), 'T-ITL-CONFIRM-INT-10 as it does from her observation, which is not a revision of it');
drop table before_it;
rollback to savepoint gone;

-- ---------------------------------------------------------------------------
-- By hand, as before
-- ---------------------------------------------------------------------------

select pg_temp.act(pg_temp.id('001', 11));
create temp table by_hand as
select result from planning.revise_prescription(pg_temp.id('001', 11), pg_temp.id('002', 1), pg_temp.id('009', 1), pg_temp.id('007', 3),
  'target_reps', '10', null, 'f7a00000-0000-4000-8000-000000000002', 'f7a00000-0000-7000-8000-000000000002', decode(repeat('d2', 32), 'hex'));
set local role postgres;
select is((select result ->> 'kind' from by_hand) || ' ' || (select count(*) from planning.prescription_revisions
    where person_id = pg_temp.id('001', 1) and proposal_id is null and override_kind = 'target_reps'), 'target_reps 1',
  'T-ITL-CONFIRM-37 an adjustment by hand is written as it always was, and points to no proposal');
select pg_temp.act(pg_temp.id('001', 11));
create temp table noted as
select result from execution.record_observation(pg_temp.id('001', 11), pg_temp.id('002', 1), pg_temp.id('001', 1), pg_temp.id('031', 2),
  'training', 'professional_observation', '  Buen ritmo.  ', 'f7a00000-0000-4000-8000-000000000003', 'f7a00000-0000-7000-8000-000000000003',
  decode(repeat('d3', 32), 'hex'));
set local role postgres;
select is((select result ->> 'content' from noted) || ' ' || (select count(*) from execution.professional_observations
    where person_id = pg_temp.id('001', 1) and proposal_id is null), 'Buen ritmo. 1',
  'T-ITL-CONFIRM-38 and so is an observation by hand');

-- ---------------------------------------------------------------------------
-- Her account
-- ---------------------------------------------------------------------------

select set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', pg_temp.id('001', 1)::text, true),
       set_config('app.request_id', gen_random_uuid()::text, true);
select lives_ok(format($$ select * from identity.erase_my_account(%L, 'f7a00000-0000-4000-8000-000000000004', 'f7a00000-0000-7000-8000-000000000004',
  decode(repeat('d4', 32), 'hex')) $$, pg_temp.id('001', 1)), 'T-ITL-CONFIRM-39 Ana erases her account, with a confirmed adjustment and a confirmed observation');
select is(array[(select count(*) from intelligence.proposals where subject_person_id = pg_temp.id('001', 1)),
                (select count(*) from planning.prescription_revisions where person_id = pg_temp.id('001', 1)),
                (select count(*) from execution.professional_observations where person_id = pg_temp.id('001', 1))],
  array[0::bigint, 0::bigint, 0::bigint], 'T-ITL-CONFIRM-40 and none of it is left');

select * from finish();
rollback;
