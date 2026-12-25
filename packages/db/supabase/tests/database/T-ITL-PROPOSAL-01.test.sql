-- A proposal waits for a person, who reads it and may say no (ADR-057, decision 10;
-- HU-STUDIO-093, HU-STUDIO-094, HU-SP-130; OP-ITL-007, 008, 011 and 012).
--
-- Ana trains at a gym where Camilo coaches her; Dora coaches there too and does not attend
-- her, and Elsa covers for Camilo. Bea trains alone. The service, played by hand, leaves
-- one proposal for Camilo to adjust Ana's press, an observation for him to send her, one
-- for Bea over her own routine, and one in shadow that nobody is to see.
begin;

select plan(70);
grant usage on schema extensions to allfit_assistant;

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019f7100-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;
-- The Monday of the week that closed `back` weeks ago.
create function pg_temp.monday(back integer) returns date language sql stable as $$
  select (date_trunc('week', now() at time zone 'UTC'))::date - 7 * back $$;

set local session_replication_role = replica;
insert into identity.people (id, given_name, family_name, status) values
  (pg_temp.id('001', 1), 'Anacleta', 'Alumna', 'active'), (pg_temp.id('001', 2), 'Bea', 'Sola', 'active'),
  (pg_temp.id('001', 11), 'Camilo', 'Coach', 'active'), (pg_temp.id('001', 12), 'Dora', 'Otra', 'active'),
  (pg_temp.id('001', 13), 'Elsa', 'Suplente', 'active');
insert into organizations.organizations (id, type_code, display_name, responsible_party) values
  (pg_temp.id('002', 1), 'gym', 'Gimnasio de la propuesta',
    '{"party_kind":"legal_entity","party_name":"Gimnasio de la propuesta SAS","purpose":"studio_operations"}'),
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
  (pg_temp.id('006', 1), 'test_strength', 'Press de la propuesta', 'press de la propuesta', 'global', null, 'published'),
  (pg_temp.id('006', 2), 'test_strength', 'Remo de la propuesta', 'remo de la propuesta', 'global', null, 'published');
insert into catalog.units (id, code, dimension, is_canonical, to_canonical_factor)
values (pg_temp.id('006', 9), 'kg', 'mass', true, 1) on conflict (code) do nothing;

-- One routine with the press and the row, four sets of eight at 80 kg, in a programme of twelve
-- weeks. Both are Bea's: only a plan of her own takes a change of hers.
insert into planning.session_templates (id, content_scope, owner_person_id, author_person_id, discipline_code, status)
values (pg_temp.id('007', 1), 'person', pg_temp.id('001', 2), pg_temp.id('001', 2), 'test_strength', 'published');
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
insert into planning.programs (id, content_scope, owner_person_id, author_person_id, status)
values (pg_temp.id('008', 1), 'person', pg_temp.id('001', 2), pg_temp.id('001', 2), 'published');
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

insert into intelligence.consent_versions (version) values ('2099-06-02');
insert into intelligence.consents (person_id, text_version)
select pg_temp.id('001', n), '2099-06-02' from generate_series(1, 2) as n;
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
from (values (1, 1, false), (2, 2, false), (3, 1, false), (4, 1, true)) as said(signal, who, shadow);

insert into privacy.scope_definitions (id, scope_code, version_number, status, published_at)
values (pg_temp.id('012', 1), 'relationship_training', 91, 'published', clock_timestamp());
insert into privacy.scope_resource_rules (scope_definition_id, resource, field, data_classification_code, max_action)
values (pg_temp.id('012', 1), 'identity.fitness_profile_claims', 'value_text', 'training', 'read');
insert into privacy.consent_events (id, person_id, relationship_id, organization_id, invitation_scope_option_id, scope_definition_id, scope_code,
  decision, presented_snapshot)
values (pg_temp.id('012', 3), pg_temp.id('001', 1), pg_temp.id('004', 1), pg_temp.id('002', 1), pg_temp.id('012', 4), pg_temp.id('012', 1),
  'relationship_training', 'accepted', '{"title": "Shared"}');
insert into privacy.data_grants (id, person_id, relationship_id, organization_id, scope_definition_id, scope_code, consent_event_id, access_level, purpose)
values (pg_temp.id('012', 2), pg_temp.id('001', 1), pg_temp.id('004', 1), pg_temp.id('002', 1), pg_temp.id('012', 1), 'relationship_training',
  pg_temp.id('012', 3), 'read', 'Follow the training');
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
create function pg_temp.lists(coach integer, client integer, asks_as integer default null) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform pg_temp.act(pg_temp.id('001', coalesce(asks_as, coach)));
  answer := intelligence.list_client_proposals(pg_temp.id('001', coach), pg_temp.id('002', 1), pg_temp.id('001', client));
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then perform set_config('role', 'postgres', true); return jsonb_build_object('error', sqlstate);
end $$;
create function pg_temp.mine(who integer, asks_as integer default null) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform pg_temp.act(pg_temp.id('001', coalesce(asks_as, who)));
  answer := intelligence.list_my_proposals(pg_temp.id('001', who));
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then perform set_config('role', 'postgres', true); return jsonb_build_object('error', sqlstate);
end $$;
create function pg_temp.card(listed jsonb, n integer) returns jsonb language sql as $$
  select card from jsonb_array_elements(listed -> 'proposals') as card
  where (card ->> 'id')::uuid = (select id from pg_temp.proposal(n)) $$;
create function pg_temp.dismisses(coach integer, client integer, n integer, reason text, key integer, body integer default 1)
returns jsonb language plpgsql as $$
declare answer jsonb; target uuid := (select id from pg_temp.proposal(n));
begin
  perform pg_temp.act(pg_temp.id('001', coach));
  answer := intelligence.dismiss_client_proposal(pg_temp.id('001', coach), pg_temp.id('002', 1), pg_temp.id('001', client),
    target, reason, pg_temp.id('0f1', key), gen_random_uuid(), decode(repeat(lpad(body::text, 2, '0'), 32), 'hex'));
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then perform set_config('role', 'postgres', true); return jsonb_build_object('error', sqlstate);
end $$;
create function pg_temp.declines(who integer, n integer, reason text, key integer) returns jsonb language plpgsql as $$
declare answer jsonb; target uuid := (select id from pg_temp.proposal(n));
begin
  perform pg_temp.act(pg_temp.id('001', who));
  answer := intelligence.dismiss_my_proposal(pg_temp.id('001', who), target, reason,
    pg_temp.id('0f2', key), gen_random_uuid(), decode(repeat('02', 32), 'hex'));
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
\set down '[{"kind": "target_load", "to": 75}]'

-- ---------------------------------------------------------------------------
-- Written, and waiting
-- ---------------------------------------------------------------------------

select is(array[pg_temp.writes(1, :'down', 'Bajamos un poco esta semana.'), pg_temp.writes(2, :'down', null),
    pg_temp.writes(3, '[]', 'Te espero esta semana.'), pg_temp.writes(4, :'down', 'Bajamos un poco.')],
  array['proposal', 'proposal', 'proposal', 'proposal'], 'T-ITL-PROPOSAL-01 four are written');
select is((select array_agg(concat_ws(' ', proposal.status, proposal.change, (proposal.settled_at is null)::text) order by held.n)
           from held cross join lateral pg_temp.proposal(held.n) as proposal),
  array['pending prescription true', 'pending routine true', 'pending observation true', 'shadow prescription true'],
  'T-ITL-PROPOSAL-02 three wait for somebody and one is in shadow');

-- Elsa covers for Camilo from here on.
set local session_replication_role = replica;
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status, accepted_by_person_at, ends_on, covers_membership_id)
values (pg_temp.id('005', 13), pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), pg_temp.id('003', 13), 'substitute', 'active',
  clock_timestamp(), current_date + 20, pg_temp.id('003', 11));
set local session_replication_role = origin;

-- ---------------------------------------------------------------------------
-- OP-ITL-007: the professional it was written for
-- ---------------------------------------------------------------------------

create temp table seen as select pg_temp.lists(11, 1) as listed, current_setting('app.request_id') as request;
select is((select listed ->> 'outcome' from seen) || ' ' || (select jsonb_array_length(listed -> 'proposals') from seen), 'found 2',
  'T-ITL-PROPOSAL-RLS-01 Camilo reads what waits about Ana, and not what was written in shadow');
select is((select array_agg(card ->> 'change' order by place) from seen, jsonb_array_elements(listed -> 'proposals') with ordinality as cards(card, place)),
  array['observation', 'prescription'], 'T-ITL-PROPOSAL-03 the newest first');
select is((select pg_temp.card(listed, 1) - 'id' - 'created_at' - 'expires_at' - 'sessions' from seen), jsonb_build_object(
    'status', 'pending', 'settled_at', null, 'reason', null, 'signal_kind', 'stalled-progress', 'change', 'prescription',
    'movement', jsonb_build_object('id', pg_temp.id('006', 1), 'name', 'Press de la propuesta'), 'language', 'es',
    'message', '{person} lleva {q1} semanas igual. Propongo {q2}.', 'for_person', 'Bajamos un poco esta semana.',
    'figures', '{"q1": {"kind": "count", "value": 3, "of": "weeks"}, "q2": {"kind": "load", "value": 75, "unit": "kg"}}'::jsonb,
    'changes', '[{"kind": "target_load", "from": 80.000, "to": 75.000, "unit": "kg", "confirmed": null}]'::jsonb, 'outcome', null),
  'T-ITL-PROPOSAL-04 with what changes, from which value to which, and why');
select is((select (pg_temp.card(listed, 1) ->> 'expires_at')::timestamptz - (pg_temp.card(listed, 1) ->> 'created_at')::timestamptz from seen),
  interval '14 days', 'T-ITL-PROPOSAL-05 and until when it waits');
select is((select pg_temp.card(listed, 1) -> 'sessions' from seen), (
    select jsonb_agg(jsonb_build_object('id', pg_temp.id('031', back), 'trained_on', pg_temp.monday(back), 'sets', 2,
      'best_load_kg', 80.00, 'best_reps', 8 - (back = 1)::integer) order by back)
    from (values (1), (2)) as weeks(back)),
  'T-ITL-PROPOSAL-06 over the sessions of that movement it rests on, the newest first, and not one of her own she does not share');
select is((select pg_temp.card(listed, 3) - 'id' - 'created_at' - 'expires_at' - 'message' - 'figures' - 'language' from seen), jsonb_build_object(
    'status', 'pending', 'settled_at', null, 'reason', null, 'signal_kind', 'missed-sessions', 'change', 'observation',
    'movement', null, 'for_person', 'Te espero esta semana.', 'changes', '[]'::jsonb, 'outcome', null, 'sessions', '[]'::jsonb),
  'T-ITL-PROPOSAL-07 an observation changes no plan and rests on no session');
select results_eq(
  format($sql$ select relationship_id, data_grant_id, scope_code, result, resource from privacy.access_events where request_id = %L $sql$,
    (select request from seen)),
  $$ values (pg_temp.id('004', 1), pg_temp.id('012', 2), 'relationship_training', 'allowed', 'intelligence.proposals') $$,
  'T-ITL-PROPOSAL-08 and the read stays on her access log');

select is(pg_temp.lists(12, 1) ->> 'error', 'P0002', 'T-ITL-PROPOSAL-RLS-02 Dora, who does not attend her, finds no such client');
select is(pg_temp.lists(13, 1) -> 'proposals', '[]'::jsonb, 'T-ITL-PROPOSAL-RLS-03 Elsa attends her and reads none: they were written for Camilo');
select is(pg_temp.lists(11, 2) ->> 'error', 'P0002', 'T-ITL-PROPOSAL-RLS-04 Camilo reads none of somebody who is not his client');
select is(pg_temp.lists(11, 1, 12) ->> 'error', '42501', 'T-ITL-PROPOSAL-RLS-05 nobody asks in the name of another');
select is(pg_temp.sqlstate($$ select set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', pg_temp.id('001', 11)::text, true),
    set_config('app.request_id', '', true);
  select intelligence.list_client_proposals(pg_temp.id('001', 11), pg_temp.id('002', 1), pg_temp.id('001', 1)) $$), '22023',
  'T-ITL-PROPOSAL-09 a read that could not be logged does not happen');

savepoint unshared;
set local session_replication_role = replica;
update privacy.data_grants set status = 'revoked', revoked_at = clock_timestamp() where id = pg_temp.id('012', 2);
set local session_replication_role = origin;
create temp table refused as select pg_temp.lists(11, 1) as listed, current_setting('app.request_id') as request;
select is((select listed from refused), '{"outcome": "scope_required", "required_scope": {"code": "relationship_training", "level": "read"}}'::jsonb,
  'T-ITL-PROPOSAL-RLS-06 when she no longer shares her training he reads none, only the category it lacks');
select results_eq(
  format($sql$ select result, resource from privacy.access_events where request_id = %L $sql$, (select request from refused)),
  $$ values ('denied', 'intelligence.proposals') $$, 'T-ITL-PROPOSAL-10 and the attempt stays on her log as refused');
select is(pg_temp.dismisses(11, 1, 1, 'not_now', 90) ->> 'error', 'AF430', 'T-ITL-PROPOSAL-RLS-07 nor does he answer one');
rollback to savepoint unshared;

select is((select count(*)::integer from unnest(array['intelligence.proposals', 'intelligence.proposal_changes']) as name
           where has_table_privilege('allfit_api', name, 'select') or has_table_privilege('allfit_api', name, 'update')), 0,
  'T-ITL-PROPOSAL-RLS-08 the API reads and writes no proposal by itself');
select is((select count(*)::integer from unnest(array['list_client_proposals(uuid,uuid,uuid)', 'list_my_proposals(uuid)',
    'dismiss_client_proposal(uuid,uuid,uuid,uuid,text,uuid,uuid,bytea)', 'dismiss_my_proposal(uuid,uuid,text,uuid,uuid,bytea)',
    'dismiss_proposal(uuid,uuid,uuid,uuid,text)', 'end_waiting_proposals(uuid,text,uuid,uuid)']) as routine
  where has_function_privilege('allfit_assistant', 'intelligence.' || routine, 'execute')), 0,
  'T-ITL-PROPOSAL-RLS-09 the assistant reads no card and decides nothing');
select is((select count(*)::integer from unnest(array['dismiss_proposal(uuid,uuid,uuid,uuid,text)', 'end_waiting_proposals(uuid,text,uuid,uuid)',
    'settled_proposal(uuid,uuid,uuid,uuid)', 'proposal_sessions(uuid,uuid,timestamptz)']) as routine
  where has_function_privilege('allfit_api', 'intelligence.' || routine, 'execute')), 0,
  'T-ITL-PROPOSAL-RLS-10 and the API ends none without saying who asks');

-- ---------------------------------------------------------------------------
-- OP-ITL-011: whoever trains alone
-- ---------------------------------------------------------------------------

select is((select pg_temp.card(pg_temp.mine(2), 2) - 'id' - 'created_at' - 'expires_at' - 'message' - 'figures' - 'language' - 'movement'),
  jsonb_build_object('status', 'pending', 'settled_at', null, 'reason', null, 'signal_kind', 'stalled-progress', 'change', 'routine',
    'for_person', null, 'changes', '[{"kind": "target_load", "from": 80.000, "to": 75.000, "unit": "kg", "confirmed": null}]'::jsonb,
    'outcome', null, 'sessions', (select jsonb_agg(jsonb_build_object('id', pg_temp.id('032', back), 'trained_on', pg_temp.monday(back), 'sets', 2,
      'best_load_kg', 80.00, 'best_reps', 8 - (back = 1)::integer) order by back) from (values (1), (2), (4)) as weeks(back))),
  'T-ITL-PROPOSAL-RLS-11 Bea reads hers, over her own routine and her own sessions');
select is(pg_temp.mine(1) -> 'proposals', '[]'::jsonb, 'T-ITL-PROPOSAL-RLS-12 Ana reads none: what waits for her professional is his until he decides');
select is(pg_temp.mine(1, 2) ->> 'error', '42501', 'T-ITL-PROPOSAL-RLS-13 and Bea does not ask for Ana''s');

-- ---------------------------------------------------------------------------
-- OP-ITL-008 and OP-ITL-012: saying no
-- ---------------------------------------------------------------------------

select is(array[pg_temp.dismisses(11, 1, 3, 'because', 1) ->> 'error', pg_temp.dismisses(11, 1, 3, null, 1) ->> 'error',
    pg_temp.declines(2, 2, 'because', 1) ->> 'error'],
  array['22023', '22023', '22023'], 'T-ITL-PROPOSAL-11 a dismissal gives one reason of the list');
select is(array[pg_temp.dismisses(12, 1, 3, 'not_now', 2) ->> 'error', pg_temp.dismisses(13, 1, 3, 'not_now', 3) ->> 'error',
    pg_temp.dismisses(11, 2, 2, 'not_now', 4) ->> 'error', pg_temp.dismisses(11, 1, 2, 'not_now', 5) ->> 'error',
    pg_temp.dismisses(11, 1, 4, 'not_now', 6) ->> 'error'],
  array['P0002', 'P0002', 'P0002', 'P0002', 'P0002'],
  'T-ITL-PROPOSAL-RLS-14 nobody dismisses one written for another, nor one of another person, nor one in shadow');
select is(array[pg_temp.declines(1, 1, 'not_now', 2) ->> 'error', pg_temp.declines(2, 1, 'not_now', 3) ->> 'error'],
  array['P0002', 'P0002'], 'T-ITL-PROPOSAL-RLS-15 nor does a person the one that waits for a professional');
select is((select array_agg(pg_temp.said(n) order by n) from generate_series(1, 4) as n), array['pending', 'pending', 'pending', 'shadow'],
  'T-ITL-PROPOSAL-12 and all of them wait as they did');

savepoint dismissed;
create temp table answered as select pg_temp.dismisses(11, 1, 3, 'already_handled', 7) as answer;
select is((select answer - 'id' - 'created_at' - 'expires_at' - 'settled_at' from answered),
  '{"status": "dismissed", "reason": "already_handled", "replayed": false}'::jsonb,
  'T-ITL-PROPOSAL-13 Camilo dismisses the observation, and the answer says how it ended and none of its words');
select is(pg_temp.said(3), 'dismissed already_handled', 'T-ITL-PROPOSAL-14 it stops waiting');
select is(pg_temp.dismisses(11, 1, 3, 'already_handled', 7), (select answer || '{"replayed": true}' from answered),
  'T-ITL-PROPOSAL-IDEM-01 dismissing again with the same key answers the same, and says it was already answered');
select is(pg_temp.dismisses(11, 1, 3, 'already_handled', 7, 2) ->> 'error', '23505', 'T-ITL-PROPOSAL-IDEM-02 the same key for another request is refused');
select is(pg_temp.dismisses(11, 1, 3, 'not_now', 8) ->> 'error', '55000', 'T-ITL-PROPOSAL-15 one that already ended is not dismissed again');
select is((select (answer ->> 'settled_at')::timestamptz from answered), (select settled_at from pg_temp.proposal(3)),
  'T-ITL-PROPOSAL-IDEM-03 and it ended once');
select is(pg_temp.card(pg_temp.lists(11, 1), 3) ->> 'reason', 'already_handled', 'T-ITL-PROPOSAL-16 he still reads it, with why');
select is(pg_temp.mine(1) -> 'proposals', '[]'::jsonb, 'T-ITL-PROPOSAL-17 and Ana is told nothing of what he dismissed');

create temp table declined as select pg_temp.declines(2, 2, 'not_now', 9) as answer;
select is((select answer ->> 'status' from declined) || ' ' || pg_temp.said(2), 'dismissed dismissed not_now', 'T-ITL-PROPOSAL-18 Bea says not now to hers');
select is(pg_temp.declines(2, 2, 'not_now', 9), (select answer || '{"replayed": true}' from declined),
  'T-ITL-PROPOSAL-IDEM-04 and saying it again with the same key answers the same');

-- What it is does not move after it ended.
select is(array[
    pg_temp.sqlstate($$ update intelligence.proposals set status = 'pending', settled_at = null, reason = null where id = (select id from pg_temp.proposal(3)) $$),
    pg_temp.sqlstate($$ update intelligence.proposals set status = 'cancelled', reason = 'relationship_ended' where id = (select id from pg_temp.proposal(3)) $$),
    pg_temp.sqlstate($$ update intelligence.proposals set reason = 'other' where id = (select id from pg_temp.proposal(3)) $$)],
  array['55000', '55000', '55000'], 'T-ITL-PROPOSAL-INT-01 a proposal ends once, and how it ended is not rewritten');
rollback to savepoint dismissed;

select is(array[
    pg_temp.sqlstate($$ update intelligence.proposals set message = 'Otra cosa.' where id = (select id from pg_temp.proposal(1)) $$),
    pg_temp.sqlstate($$ update intelligence.proposals set figures = '{}' where id = (select id from pg_temp.proposal(1)) $$),
    pg_temp.sqlstate($$ update intelligence.proposals set recipient_membership_id = pg_temp.id('003', 13) where id = (select id from pg_temp.proposal(1)) $$),
    pg_temp.sqlstate($$ update intelligence.proposals set created_at = created_at - interval '1 day' where id = (select id from pg_temp.proposal(1)) $$)],
  array['55000', '55000', '55000', '55000'], 'T-ITL-PROPOSAL-INT-02 what it says, who it is for and when it was written are never rewritten');
select is(array[
    pg_temp.sqlstate($$ update intelligence.proposals set status = 'pending' where id = (select id from pg_temp.proposal(4)) $$),
    pg_temp.sqlstate($$ update intelligence.proposals set status = 'confirmed', settled_at = clock_timestamp() where id = (select id from pg_temp.proposal(4)) $$)],
  array['55000', '55000'], 'T-ITL-PROPOSAL-INT-03 one in shadow never comes to wait for anybody');
select is(array[
    pg_temp.sqlstate($$ update intelligence.proposals set status = 'dismissed', settled_at = clock_timestamp() where id = (select id from pg_temp.proposal(1)) $$),
    pg_temp.sqlstate($$ update intelligence.proposals set status = 'dismissed', reason = 'plan_changed', settled_at = clock_timestamp() where id = (select id from pg_temp.proposal(1)) $$),
    pg_temp.sqlstate($$ update intelligence.proposals set status = 'expired' where id = (select id from pg_temp.proposal(1)) $$),
    pg_temp.sqlstate($$ update intelligence.proposals set message = null, figures = null where id = (select id from pg_temp.proposal(1)) $$)],
  array['23514', '23514', '23514', '23514'], 'T-ITL-PROPOSAL-INT-04 it ends with its own reason and its date, and it is not emptied while it waits');

-- ---------------------------------------------------------------------------
-- Fourteen days
-- ---------------------------------------------------------------------------

savepoint late;
set local session_replication_role = replica;
update intelligence.proposals set created_at = created_at - interval '15 days' where id = (select id from pg_temp.proposal(1));
set local session_replication_role = origin;
select is((select card ->> 'status' from pg_temp.card(pg_temp.lists(11, 1), 1) as card) || ' ' || pg_temp.said(1), 'expired pending',
  'T-ITL-PROPOSAL-19 past fourteen days it reads as expired before any sweep');
select is(pg_temp.dismisses(11, 1, 1, 'not_now', 10) ->> 'error', '55000', 'T-ITL-PROPOSAL-20 and it is too late to answer it');
select pg_temp.assistant(null);
select is(intelligence.purge(), 1, 'T-ITL-PROPOSAL-21 the hourly sweep writes it down');
set local role postgres;
select is((select concat_ws(' ', status, (settled_at = created_at + interval '14 days')::text) from pg_temp.proposal(1)), 'expired true',
  'T-ITL-PROPOSAL-22 as expired when its term ran out');
select is((select array_agg(pg_temp.said(n) order by n) from generate_series(2, 4) as n), array['pending', 'pending', 'shadow'],
  'T-ITL-PROPOSAL-23 and nothing else moved');
set local session_replication_role = replica;
update intelligence.proposals set settled_at = clock_timestamp() - interval '13 months', created_at = clock_timestamp() - interval '14 months'
where id = (select id from pg_temp.proposal(1));
update intelligence.proposals set status = 'confirmed', settled_at = clock_timestamp() - interval '13 months', created_at = clock_timestamp() - interval '14 months'
where id = (select id from pg_temp.proposal(3));
set local session_replication_role = origin;
select pg_temp.assistant(null);
select is(intelligence.purge(), 1, 'T-ITL-PROPOSAL-24 one that ended without changing a plan goes after twelve months');
set local role postgres;
select is((select array_agg(proposal.status order by held.n) from held cross join lateral pg_temp.proposal(held.n) as proposal where proposal.id is not null),
  array['pending', 'confirmed', 'shadow'], 'T-ITL-PROPOSAL-25 and one that was confirmed stays');
rollback to savepoint late;

-- ---------------------------------------------------------------------------
-- What ends it without anybody answering
-- ---------------------------------------------------------------------------

savepoint closed;
update relationships.service_relationships set status = 'terminated', ended_at = clock_timestamp(), ended_reason = 'person_request', ended_by_kind = 'person'
where id = pg_temp.id('004', 1);
select is((select array_agg(pg_temp.said(n) order by n) from generate_series(1, 4) as n),
  array['cancelled relationship_ended', 'pending', 'cancelled relationship_ended', 'shadow'],
  'T-ITL-PROPOSAL-INT-05 the relationship ends and what waited inside it is cancelled');
rollback to savepoint closed;

savepoint unsharing;
select set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', pg_temp.id('001', 1)::text, true);
update privacy.data_grants set status = 'revoked', revoked_at = clock_timestamp() where id = pg_temp.id('012', 2);
select is((select array_agg(pg_temp.said(n) order by n) from generate_series(1, 4) as n),
  array['cancelled sharing_revoked', 'pending', 'cancelled sharing_revoked', 'shadow'],
  'T-ITL-PROPOSAL-INT-06 she stops sharing her training and what waited is cancelled');
rollback to savepoint unsharing;

savepoint annulled;
update execution.executed_sessions set validation_status = 'annulled', annulled_at = clock_timestamp(), annulment_reason = 'duplicate'
where id = pg_temp.id('031', 9);
select is(pg_temp.said(1), 'pending', 'T-ITL-PROPOSAL-INT-07 annulling a session it does not rest on changes nothing');
update execution.executed_sessions set validation_status = 'annulled', annulled_at = clock_timestamp(), annulment_reason = 'duplicate'
where id = pg_temp.id('031', 2);
select is((select array_agg(pg_temp.said(n) order by n) from generate_series(1, 4) as n),
  array['cancelled session_annulled', 'pending', 'pending', 'shadow'],
  'T-ITL-PROPOSAL-INT-08 annulling one it rests on cancels it, and not the observation, which rests on none');
rollback to savepoint annulled;

savepoint hidden;
insert into privacy.session_visibility_denials (person_id, executed_session_id, relationship_id, status, denied_at)
values (pg_temp.id('001', 1), pg_temp.id('031', 4), pg_temp.id('004', 3), 'active', clock_timestamp());
select is(pg_temp.said(1), 'pending', 'T-ITL-PROPOSAL-INT-09 hiding a session from another gym changes nothing');
insert into privacy.session_visibility_denials (person_id, executed_session_id, relationship_id, status, denied_at)
values (pg_temp.id('001', 1), pg_temp.id('031', 4), pg_temp.id('004', 1), 'active', clock_timestamp());
select is((select array_agg(pg_temp.said(n) order by n) from generate_series(1, 4) as n),
  array['cancelled session_hidden', 'pending', 'pending', 'shadow'],
  'T-ITL-PROPOSAL-INT-10 hiding it from the gym of the proposal cancels it');
rollback to savepoint hidden;

savepoint ended;
update planning.program_assignments set lifecycle = 'ended' where id = pg_temp.id('009', 2);
select is((select array_agg(pg_temp.said(n) order by n) from generate_series(1, 4) as n),
  array['pending', 'cancelled assignment_ended', 'pending', 'shadow'], 'T-ITL-PROPOSAL-INT-11 her plan ends and what would change it is cancelled');
update planning.program_assignments set lifecycle = 'personal' where id = pg_temp.id('009', 1);
select is((select array_agg(pg_temp.said(n) order by n) from generate_series(1, 4) as n),
  array['cancelled assignment_ended', 'cancelled assignment_ended', 'pending', 'shadow'],
  'T-ITL-PROPOSAL-INT-12 a plan the gym lets go is no longer the coach''s to change');
rollback to savepoint ended;

savepoint attended;
set local session_replication_role = replica;
insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
values (pg_temp.id('004', 2), pg_temp.id('001', 2), pg_temp.id('002', 1), 'active', clock_timestamp());
set local session_replication_role = origin;
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status)
values (pg_temp.id('005', 12), pg_temp.id('004', 2), pg_temp.id('001', 2), pg_temp.id('002', 1), pg_temp.id('003', 12), 'holder', 'active');
select is((select array_agg(pg_temp.said(n) order by n) from generate_series(1, 4) as n),
  array['pending', 'cancelled professional_assigned', 'pending', 'shadow'],
  'T-ITL-PROPOSAL-INT-13 a professional starts attending Bea and what waited for her alone is cancelled');
rollback to savepoint attended;

savepoint adjusted;
insert into planning.prescription_revisions (id, assignment_id, person_id, planned_step_id, override_kind, value_integer, created_by_assignment_id)
values (pg_temp.id('013', 1), pg_temp.id('009', 1), pg_temp.id('001', 1), pg_temp.id('007', 4), 'target_reps', 12, pg_temp.id('005', 11));
select is(pg_temp.said(1), 'pending', 'T-ITL-PROPOSAL-INT-14 an adjustment at another step changes nothing');
insert into planning.prescription_revisions (id, assignment_id, person_id, planned_step_id, override_kind, value_integer, created_by_assignment_id)
values (pg_temp.id('013', 2), pg_temp.id('009', 1), pg_temp.id('001', 1), pg_temp.id('007', 3), 'target_reps', 10, pg_temp.id('005', 11));
select is((select array_agg(pg_temp.said(n) order by n) from generate_series(1, 4) as n),
  array['superseded plan_changed', 'pending', 'pending', 'shadow'],
  'T-ITL-PROPOSAL-INT-15 the coach adjusts that step by hand and the proposal is superseded, Bea''s over the same routine is not');
rollback to savepoint adjusted;

savepoint gone;
update intelligence.signals set closed_at = clock_timestamp() where id = pg_temp.id('011', 1);
select is((select array_agg(pg_temp.said(n) order by n) from generate_series(1, 4) as n),
  array['superseded signal_closed', 'pending', 'pending', 'shadow'], 'T-ITL-PROPOSAL-INT-16 what the rules saw is no longer so, and it is superseded');
select is(pg_temp.dismisses(11, 1, 1, 'not_now', 11) ->> 'error', '55000', 'T-ITL-PROPOSAL-26 and there is nothing left to answer');
select is(pg_temp.card(pg_temp.lists(11, 1), 1) ->> 'reason', 'signal_closed', 'T-ITL-PROPOSAL-27 he is told why');
rollback to savepoint gone;

-- What already ended keeps how.
savepoint kept;
select is(pg_temp.dismisses(11, 1, 3, 'disagree', 12) ->> 'status', 'dismissed', 'T-ITL-PROPOSAL-28 one he dismissed');
update relationships.service_relationships set status = 'terminated', ended_at = clock_timestamp(), ended_reason = 'person_request', ended_by_kind = 'person'
where id = pg_temp.id('004', 1);
select is(pg_temp.said(3), 'dismissed disagree', 'T-ITL-PROPOSAL-INT-17 stays dismissed when the relationship ends');
rollback to savepoint kept;

-- ---------------------------------------------------------------------------
-- She withdraws the consent
-- ---------------------------------------------------------------------------

select is(pg_temp.dismisses(11, 1, 3, 'wrong_data', 13) ->> 'status', 'dismissed', 'T-ITL-PROPOSAL-29 with one dismissed and one waiting');
select set_config('role', 'postgres', true), set_config('app.actor_run_id', '', true), set_config('app.actor_kind', 'person', true),
       set_config('app.actor_person_id', pg_temp.id('001', 1)::text, true), set_config('app.request_id', gen_random_uuid()::text, true);
select lives_ok($$ select intelligence.withdraw_consent(pg_temp.id('001', 1), gen_random_uuid(), gen_random_uuid(), decode(repeat('c8', 32), 'hex')) $$,
  'T-ITL-PROPOSAL-30 Ana takes back her consent');
select is((select array_agg(pg_temp.said(n) order by n) from generate_series(1, 4) as n),
  array['cancelled consent_withdrawn', 'pending', 'dismissed wrong_data', null],
  'T-ITL-PROPOSAL-31 what waited is cancelled, what he dismissed stays as it ended, and what nobody saw goes');
select is((select count(*)::integer from intelligence.proposals as proposal
           where proposal.subject_person_id = pg_temp.id('001', 1)
             and num_nonnulls(proposal.message, proposal.for_person, proposal.figures, proposal.movement_id) > 0)
          + (select count(*)::integer from intelligence.proposal_changes where subject_person_id = pg_temp.id('001', 1)), 0,
  'T-ITL-PROPOSAL-32 and none of them keeps its words, its figures, its movement or its changes');
select is((select jsonb_agg(card - 'id' - 'created_at' - 'expires_at' - 'settled_at' order by card ->> 'status')
           from jsonb_array_elements(pg_temp.lists(11, 1) -> 'proposals') as card),
  '[{"status": "cancelled", "reason": "consent_withdrawn", "signal_kind": "stalled-progress", "change": "prescription", "movement": null,
     "language": "es", "message": null, "for_person": null, "figures": null, "changes": [], "outcome": null, "sessions": []},
    {"status": "dismissed", "reason": "wrong_data", "signal_kind": "missed-sessions", "change": "observation", "movement": null,
     "language": "es", "message": null, "for_person": null, "figures": null, "changes": [], "outcome": null, "sessions": []}]'::jsonb,
  'T-ITL-PROPOSAL-33 Camilo reads that they ended, and nothing of what they said');
select is(pg_temp.card(pg_temp.mine(2), 2) ->> 'message', '{person} lleva {q1} semanas igual. Propongo {q2}.', 'T-ITL-PROPOSAL-34 Bea keeps hers whole');

select * from finish();
rollback;
