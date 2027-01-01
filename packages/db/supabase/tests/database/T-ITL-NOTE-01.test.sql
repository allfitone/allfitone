-- What the assistant already said is read and answered (ADR-057, decisions 8 and 12; HU-SP-129,
-- HU-SP-133, HU-STUDIO-089; OP-ITL-013, 016, 017, 019 and 023).
--
-- Bea trains alone: she has notes, and proposals over her own routine. Ana trains at a gym, where
-- Camilo is her coach, Dora another coach and Olga the owner: Camilo has notices about her, and
-- she has one note of her own. The rows are planted as the service leaves them.
begin;

select plan(48);
grant usage on schema extensions to allfit_assistant;

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019f7d00-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;
create function pg_temp.n(id text) returns integer language sql immutable as $$ select right(id, 9)::integer $$;
create function pg_temp.noon() returns timestamptz language sql stable as $$
  select (date_trunc('month', now() at time zone 'UTC') + interval '19 days 12 hours') at time zone 'UTC' $$;

insert into identity.people (id, given_name, family_name, status) values
  (pg_temp.id('001', 1), 'Ana', 'Alumna', 'active'), (pg_temp.id('001', 2), 'Bea', 'Sola', 'active'),
  (pg_temp.id('001', 11), 'Camilo', 'Coach', 'active'), (pg_temp.id('001', 12), 'Dora', 'Colega', 'active'),
  (pg_temp.id('001', 13), 'Olga', 'Dueña', 'active');
insert into organizations.organizations (id, type_code, display_name, responsible_party) values
  (pg_temp.id('002', 1), 'gym', 'Gimnasio de las notas',
   '{"party_kind":"legal_entity","party_name":"Gimnasio de las notas SAS","purpose":"studio_operations"}');
insert into organizations.organization_memberships (id, organization_id, person_id, status) values
  (pg_temp.id('003', 11), pg_temp.id('002', 1), pg_temp.id('001', 11), 'active'),
  (pg_temp.id('003', 12), pg_temp.id('002', 1), pg_temp.id('001', 12), 'active'),
  (pg_temp.id('003', 13), pg_temp.id('002', 1), pg_temp.id('001', 13), 'active');
insert into organizations.membership_roles (membership_id, role_code) values
  (pg_temp.id('003', 11), 'coach'), (pg_temp.id('003', 12), 'coach'), (pg_temp.id('003', 13), 'owner');
insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
values (pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), 'active', clock_timestamp() - interval '200 days');
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status)
values (pg_temp.id('005', 11), pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), pg_temp.id('003', 11), 'holder', 'active');
insert into intelligence.exposure (level) values ('shadow');
insert into intelligence.consent_versions (version) values ('2099-11-01');
insert into intelligence.consents (person_id, text_version) values
  (pg_temp.id('001', 1), '2099-11-01'), (pg_temp.id('001', 2), '2099-11-01');

-- What surrounds them, without the ceremony each of these has in its own tests.
set local session_replication_role = replica;
insert into privacy.data_grants (id, person_id, relationship_id, organization_id, scope_definition_id, scope_code,
  consent_event_id, access_level, purpose)
values (pg_temp.id('00a', 1), pg_temp.id('001', 1), pg_temp.id('004', 1), pg_temp.id('002', 1), extensions.uuid_generate_v7(),
  'relationship_training', extensions.uuid_generate_v7(), 'read', 'Follow the training');
insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, status)
values (pg_temp.id('006', 1), 'strength', 'Press de banca', 'press de banca', 'global', 'published');
insert into planning.program_assignments (id, person_id, program_version_id, origin_relationship_id, lifecycle, starts_on, timezone, display_order)
values (pg_temp.id('007', 2), pg_temp.id('001', 2), pg_temp.id('007', 99), null, 'personal', current_date, 'UTC', 2);
insert into execution.executed_sessions (
  id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous, context_relationship_id, context_organization_id,
  started_at, ended_at, timezone, execution_status, validation_status, requested_level, achieved_level, capture_source)
values (extensions.uuid_generate_v7(), pg_temp.id('001', 2), '019c0000-0000-7000-8000-000000000011',
  '019c0000-0000-7000-8000-000000000031', 1, true, null, null, pg_temp.noon() - interval '8 days',
  pg_temp.noon() - interval '8 days' + interval '1 hour', 'UTC', 'completed', 'valid', 'detailed', 'detailed', 'manual');

-- A run that ended and what it left. `n` names the run and its note alike.
create function pg_temp.left_behind(n integer, subject integer, kind text, coach integer default null, shadow boolean default false,
  movement boolean default false)
returns void language sql as $$
  insert into intelligence.runs (id, capability, subject_person_id, contract, relationship_id, recipient_membership_id, asked_for,
    is_shadow, started_at, finished_at, outcome, outcome_reason)
  values (pg_temp.id('008', n), 'signal-response', pg_temp.id('001', subject), 'signal-response/1',
    case when coach is not null then pg_temp.id('004', 1) end, case when coach is not null then pg_temp.id('003', coach) end,
    'notice', shadow, now() - interval '40 days' + n * interval '1 day', now() - interval '40 days' + n * interval '1 day',
    'fallback', 'no-model');
  insert into intelligence.notices (id, run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind, movement_id,
    written_by, language, message, figures, is_shadow, created_at)
  values (pg_temp.id('009', n), pg_temp.id('008', n), pg_temp.id('001', subject),
    case when coach is not null then pg_temp.id('004', 1) end, case when coach is not null then pg_temp.id('003', coach) end,
    kind, case when movement then pg_temp.id('006', 1) end, 'rule', 'es', 'Llevas {q1} semanas cumpliendo tu plan.',
    '{"q1": {"kind": "count", "value": 4, "of": "weeks"}}', shadow, now() - interval '40 days' + n * interval '1 day');
$$;
select pg_temp.left_behind(1, 2, 'progress'), pg_temp.left_behind(2, 2, 'progress'), pg_temp.left_behind(3, 2, 'progress'),
       pg_temp.left_behind(4, 2, 'plan-ending'), pg_temp.left_behind(5, 2, 'progress'),
       pg_temp.left_behind(6, 2, 'performance-drop', movement => true), pg_temp.left_behind(7, 2, 'progress'),
       pg_temp.left_behind(8, 2, 'progress'), pg_temp.left_behind(9, 2, 'progress'),
       pg_temp.left_behind(19, 2, 'progress', shadow => true),
       pg_temp.left_behind(20, 1, 'progress'),
       pg_temp.left_behind(31, 1, 'missed-sessions', 11), pg_temp.left_behind(32, 1, 'performance-drop', 11, movement => true),
       pg_temp.left_behind(33, 1, 'missed-sessions', 11, shadow => true), pg_temp.left_behind(34, 1, 'missed-sessions', 12);
-- What two of those runs read to write.
insert into intelligence.run_steps (run_id, position, subject_person_id, attempt, kind, outcome, duration_ms, content)
values (pg_temp.id('008', 4), 1, pg_temp.id('001', 2), 1, 'context', 'read', 12, '{"weeks": 4}'),
       (pg_temp.id('008', 5), 1, pg_temp.id('001', 2), 1, 'context', 'read', 12, '{"weeks": 5}');

-- Proposals over Bea's own routine: one she applied, one she declined, one that waits. And one Camilo confirmed for Ana.
insert into intelligence.runs (id, capability, subject_person_id, contract) select pg_temp.id('008', n), 'signal-response',
  pg_temp.id('001', case n when 59 then 1 else 2 end), 'signal-response/1' from unnest(array[51, 52, 53, 59]) as n;
insert into intelligence.proposals (id, run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind, movement_id,
  change, assignment_id, status, language, message, for_person, figures, created_at, settled_at, reason)
values
  (pg_temp.id('00b', 1), pg_temp.id('008', 51), pg_temp.id('001', 2), null, null, 'stalled-progress', pg_temp.id('006', 1), 'routine',
   pg_temp.id('007', 2), 'confirmed', 'es', 'Llevas {q1} semanas igual.', null, '{"q1": {"kind": "count", "value": 3, "of": "weeks"}}',
   now() - interval '9 days', now() - interval '8 days', null),
  (pg_temp.id('00b', 2), pg_temp.id('008', 52), pg_temp.id('001', 2), null, null, 'stalled-progress', pg_temp.id('006', 1), 'routine',
   pg_temp.id('007', 2), 'dismissed', 'es', 'Llevas {q1} semanas igual.', null, '{"q1": {"kind": "count", "value": 3, "of": "weeks"}}',
   now() - interval '6 days', now() - interval '5 days', 'not_now'),
  (pg_temp.id('00b', 3), pg_temp.id('008', 53), pg_temp.id('001', 2), null, null, 'stalled-progress', pg_temp.id('006', 1), 'routine',
   pg_temp.id('007', 2), 'pending', 'es', 'Llevas {q1} semanas igual.', null, '{"q1": {"kind": "count", "value": 3, "of": "weeks"}}',
   now() - interval '1 day', null, null),
  (pg_temp.id('00b', 9), pg_temp.id('008', 59), pg_temp.id('001', 1), pg_temp.id('004', 1), pg_temp.id('003', 11), 'missed-sessions', null,
   'observation', null, 'confirmed', 'es', 'Faltó {q1} veces.', 'Te vi faltar dos veces.', '{"q1": {"kind": "count", "value": 2, "of": "sessions"}}',
   now() - interval '4 days', now() - interval '3 days', null);
insert into intelligence.proposal_changes (proposal_id, subject_person_id, kind, planned_step_id, from_value, to_value, unit, confirmed_value)
select pg_temp.id('00b', n), pg_temp.id('001', 2), 'target_load', pg_temp.id('00c', n), 80, 75, 'kg', case n when 1 then 75 end
from unnest(array[1, 2, 3]) as n;

-- What Bea declared, as the context takes it, beside what it does not take.
insert into identity.fitness_profile_claims (id, person_id, attribute_code, value_text, provenance, captured_by_kind, valid_from, valid_to)
values (pg_temp.id('00d', 1), pg_temp.id('001', 2), 'primary_training_goal', 'strength', 'person_declared', 'person', now() - interval '30 days', null),
       (pg_temp.id('00d', 2), pg_temp.id('001', 2), 'training_experience', 'beginner', 'person_declared', 'person', now() - interval '90 days', now() - interval '30 days'),
       (pg_temp.id('00d', 3), pg_temp.id('001', 2), 'training_place', 'gym', 'professional_observation', 'professional', now() - interval '30 days', null);
insert into identity.health_context_claims (id, person_id, context_type, description, body_area, provenance, valid_from, valid_to)
values (pg_temp.id('00e', 1), pg_temp.id('001', 2), 'pain', 'Me duele al bajar escaleras', 'knee', 'person_declared', now() - interval '20 days', null),
       (pg_temp.id('00e', 2), pg_temp.id('001', 2), 'recovery', 'Ya pasó', 'shoulder', 'person_declared', now() - interval '90 days', now() - interval '60 days');
-- What Camilo asked not to be told about Ana is his, not hers.
insert into intelligence.mutes (membership_id, subject_person_id, signal_kind) values (pg_temp.id('003', 11), pg_temp.id('001', 1), 'progress');
set local session_replication_role = origin;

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
-- One call as a person: the answer, or how it was refused.
create function pg_temp.asked(who integer, statement text) returns jsonb language plpgsql as $$
declare answer jsonb; said text;
begin
  perform pg_temp.act(pg_temp.id('001', who));
  execute statement into answer;
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then
  get stacked diagnostics said = pg_exception_detail;
  perform set_config('role', 'postgres', true);
  return jsonb_strip_nulls(jsonb_build_object('error', sqlstate, 'detail', nullif(said, '')));
end $$;
create function pg_temp.receipt(key integer, body integer) returns text language sql as $$
  select format('%L, gen_random_uuid(), decode(repeat(%L, 32), ''hex'')', pg_temp.id('0f3', key), lpad(body::text, 2, '0')) $$;
create function pg_temp.outcome(n integer) returns text language sql as $$
  select concat(receipt.http_status, ' ', receipt.outcome_code, ' ', receipt.surface) from system.idempotency_keys as receipt
  where receipt.key = pg_temp.id('0f3', n) $$;
-- What a table holds now: a subquery beside a call would read it as it was before the call.
create function pg_temp.holds(statement text) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  execute 'select to_jsonb((' || statement || '))' into answer;
  return answer;
end $$;
-- Cards as `n kind state`, in the order they came.
create function pg_temp.brief(cards jsonb, state text) returns jsonb language sql as $$
  select coalesce(jsonb_agg(concat_ws(' ', pg_temp.n(card ->> 'id'), card ->> 'signal_kind',
    case state when 'seen_at' then case when card ->> 'seen_at' is null then '-' else 'seen' end
               when 'status' then concat_ws(' ', card ->> 'status', case when card ->> 'message' is null then 'emptied' end)
               else coalesce(card ->> state, '-') end) order by place), '[]'::jsonb)
  from jsonb_array_elements(cards) with ordinality as listed(card, place) $$;

-- In Space: `whose` is the person named, and `who` the one asking.
create function pg_temp.my_notes(who integer, lim integer default 20, before integer default null, whose integer default null)
returns jsonb language sql as $$
  select case when answer ? 'error' then answer else jsonb_build_object('notes', pg_temp.brief(answer -> 'notes', 'reaction'),
    'next', pg_temp.n(answer ->> 'next_before')) end
  from pg_temp.asked(who, format('select intelligence.list_my_notes(%L, %L, %L)', pg_temp.id('001', coalesce(whose, who)),
    case when before is not null then pg_temp.id('009', before) end, lim)) as answer $$;
create function pg_temp.reacts(who integer, note integer, reaction text, key integer, body integer default 1, whose integer default null)
returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.react_to_my_note(%L, %L, %L, %s)',
    pg_temp.id('001', coalesce(whose, who)), pg_temp.id('009', note), reaction, pg_temp.receipt(key, body))) - 'id' - 'reacted_at' $$;
create function pg_temp.deletes(who integer, note integer, key integer, body integer default 1, whose integer default null)
returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.delete_my_note(%L, %L, %s)',
    pg_temp.id('001', coalesce(whose, who)), pg_temp.id('009', note), pg_temp.receipt(key, body))) $$;
create function pg_temp.memory(who integer, whose integer default null) returns jsonb language sql as $$
  select case when answer ? 'error' then answer else jsonb_build_object(
    'declared', (select coalesce(jsonb_agg(concat(said ->> 'attribute_code', '=', said ->> 'value')), '[]') from jsonb_array_elements(answer -> 'declared') as said),
    'limitations', (select coalesce(jsonb_agg(concat_ws(' ', held ->> 'type', held ->> 'area')), '[]') from jsonb_array_elements(answer -> 'limitations') as held),
    'mutes', (select coalesce(jsonb_agg(mute ->> 'signal_kind'), '[]') from jsonb_array_elements(answer -> 'mutes') as mute),
    'notes', pg_temp.brief(answer -> 'notes', 'reaction'), 'proposals', pg_temp.brief(answer -> 'proposals', 'status')) end
  from pg_temp.asked(who, format('select intelligence.read_my_memory(%L)', pg_temp.id('001', coalesce(whose, who)))) as answer $$;
create function pg_temp.forgets(who integer, proposal integer, key integer, body integer default 1, whose integer default null)
returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.forget_my_proposal(%L, %L, %s)',
    pg_temp.id('001', coalesce(whose, who)), pg_temp.id('00b', proposal), pg_temp.receipt(key, body))) $$;
create function pg_temp.my_mutes(who integer) returns jsonb language sql as $$
  select (select coalesce(jsonb_agg(mute ->> 'signal_kind'), '[]') from jsonb_array_elements(answer -> 'mutes') as mute)
  from pg_temp.asked(who, format('select intelligence.list_my_mutes(%L)', pg_temp.id('001', who))) as answer $$;

-- In Studio, at the gym.
create function pg_temp.notices(who integer, client integer) returns jsonb language sql as $$
  select case when answer ? 'notices' then jsonb_build_object('outcome', answer -> 'outcome', 'notices', pg_temp.brief(answer -> 'notices', 'seen_at'))
              else answer end
  from pg_temp.asked(who, format('select intelligence.list_client_notices(%L, %L, %L)',
    pg_temp.id('001', who), pg_temp.id('002', 1), pg_temp.id('001', client))) as answer $$;
create function pg_temp.sees(who integer, client integer, notice integer, key integer, body integer default 1) returns jsonb language sql as $$
  select case when answer ? 'error' then answer else jsonb_build_object('seen', answer ->> 'seen_at' is not null, 'replayed', answer -> 'replayed') end
  from pg_temp.asked(who, format('select intelligence.acknowledge_client_notice(%L, %L, %L, %L, %s)',
    pg_temp.id('001', who), pg_temp.id('002', 1), pg_temp.id('001', client), pg_temp.id('009', notice), pg_temp.receipt(key, body))) as answer $$;
create function pg_temp.audited(result text) returns bigint language sql as $$
  select count(*) from privacy.access_events as event
  where event.subject_person_id = pg_temp.id('001', 1) and event.resource = 'intelligence.notices' and event.result = audited.result $$;

-- What the gate answers today about one signal of a kind: `to her`, and to whoever attends her.
create function pg_temp.gated(n integer, kind text) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  delete from intelligence.signals where subject_person_id = pg_temp.id('001', n);
  insert into intelligence.signals (subject_person_id, kind, subject_kind, subject_id, rule_version, evidence)
  values (pg_temp.id('001', n), kind, case kind when 'performance-drop' then 'movement' else 'training' end,
    case kind when 'performance-drop' then pg_temp.id('007', 50) end, 1, '{}');
  perform set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true);
  perform set_config('role', 'allfit_owner', true);
  perform intelligence.decide_signals(pg_temp.id('001', n), pg_temp.noon());
  perform set_config('role', 'postgres', true);
  select coalesce(jsonb_object_agg('to ' || coalesce(person.given_name, 'her'), decision.answer || ', ' || decision.reason), '{}')
    into answer
  from intelligence.gate_decisions as decision
  join intelligence.signals as signal on signal.id = decision.signal_id and signal.closed_at is null
  left join organizations.organization_memberships as membership on membership.id = decision.recipient_membership_id
  left join identity.people as person on person.id = membership.person_id
  where decision.subject_person_id = pg_temp.id('001', n);
  return answer;
end $$;

-- What a run being written for Bea would be shown of what she was told and what was proposed.
-- Run 70 is about her press, 71 about the sessions she missed and 72 about the weeks she kept.
create function pg_temp.shown(run integer default 70) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true),
          set_config('app.actor_run_id', pg_temp.id('008', run)::text, true),
          set_config('app.request_id', gen_random_uuid()::text, true), set_config('role', 'allfit_assistant', true);
  answer := intelligence.read_signal(pg_temp.id('008', run));
  perform set_config('role', 'postgres', true);
  return jsonb_build_object(
    'told', (select coalesce(jsonb_agg(told -> 'days_ago'), '[]') from jsonb_array_elements(answer -> 'already_told') as told),
    'proposed', (select coalesce(jsonb_agg(proposal ->> 'ended' order by proposal ->> 'ended'), '[]') from jsonb_array_elements(answer -> 'earlier_proposals') as proposal));
end $$;

-- ---------------------------------------------------------------------------
-- Who may
-- ---------------------------------------------------------------------------

create function pg_temp.doors() returns setof regprocedure language sql as $$
  select door::regprocedure from unnest(array[
    'intelligence.list_my_notes(uuid, uuid, integer)', 'intelligence.react_to_my_note(uuid, uuid, text, uuid, uuid, bytea)',
    'intelligence.delete_my_note(uuid, uuid, uuid, uuid, bytea)', 'intelligence.read_my_memory(uuid)',
    'intelligence.forget_my_proposal(uuid, uuid, uuid, uuid, bytea)', 'intelligence.list_client_notices(uuid, uuid, uuid)',
    'intelligence.acknowledge_client_notice(uuid, uuid, uuid, uuid, uuid, uuid, bytea)']) as door $$;
select is(
  array[has_any_column_privilege('allfit_api', 'intelligence.notices', 'select, insert, update, references'),
        has_table_privilege('allfit_api', 'intelligence.notices', 'delete'),
        (select bool_and(has_function_privilege('allfit_api', door, 'execute')) from pg_temp.doors() as door),
        (select bool_or(has_function_privilege('allfit_assistant', door, 'execute')
                        or has_function_privilege('public', door, 'execute')) from pg_temp.doors() as door)],
  array[false, false, true, false],
  'T-ITL-NOTE-RLS-01 the API asks through seven doors and touches no table, and the service answers nothing for anybody');
select is(
  (select bool_or(has_function_privilege('allfit_api', routine.oid, 'execute'))
   from pg_proc as routine
   where routine.pronamespace = 'intelligence'::regnamespace
     and routine.prosrc ~ 'intelligence\.notices'
     and routine.oid not in (select door::oid from pg_temp.doors() as door)),
  false, 'T-ITL-NOTE-RLS-02 no other door of the API reads what was said');

-- ---------------------------------------------------------------------------
-- Her notes in Space (OP-ITL-016)
-- ---------------------------------------------------------------------------

select is(pg_temp.my_notes(2), jsonb_build_object('next', null, 'notes', jsonb_build_array(
    '9 progress -', '8 progress -', '7 progress -', '6 performance-drop -', '5 progress -', '4 plan-ending -', '3 progress -',
    '2 progress -', '1 progress -')),
  'T-ITL-NOTE-01 Bea reads her notes, the newest first, and never one written in shadow');
select is(
  (pg_temp.asked(2, format('select intelligence.list_my_notes(%L, %L, 1)', pg_temp.id('001', 2), pg_temp.id('009', 7))) #> '{notes,0}')
    - 'created_at',
  jsonb_build_object('id', pg_temp.id('009', 6), 'signal_kind', 'performance-drop',
    'movement', jsonb_build_object('id', pg_temp.id('006', 1), 'name', 'Press de banca'), 'language', 'es',
    'message', 'Llevas {q1} semanas cumpliendo tu plan.', 'figures', '{"q1": {"kind": "count", "value": 4, "of": "weeks"}}'::jsonb,
    'reaction', null),
  'T-ITL-NOTE-02 a note says its kind, its movement, its words and the figures they cite, and nothing of who wrote it');
select is(array[pg_temp.my_notes(2, 2), pg_temp.my_notes(2, 2, 8), pg_temp.my_notes(2, 20, 3)],
  array['{"next": 8, "notes": ["9 progress -", "8 progress -"]}'::jsonb, '{"next": 6, "notes": ["7 progress -", "6 performance-drop -"]}',
        '{"next": null, "notes": ["2 progress -", "1 progress -"]}'],
  'T-ITL-NOTE-03 they come in pages, each from where the last one ended');
select is(array[pg_temp.my_notes(2, 0), pg_temp.my_notes(2, 51)], array['{"error": "22023"}'::jsonb, '{"error": "22023"}'],
  'T-ITL-NOTE-04 a page has from one to fifty');
select is(pg_temp.my_notes(1), '{"next": null, "notes": ["20 progress -"]}'::jsonb,
  'T-ITL-NOTE-RLS-03 Ana reads the note written to her, and none of what Camilo or Dora were told about her');
select is(array[pg_temp.my_notes(12, 20, null, 2), pg_temp.reacts(12, 9, 'useful', 1, 1, 2), pg_temp.deletes(12, 9, 2, 1, 2),
                pg_temp.memory(12, 2), pg_temp.forgets(12, 2, 3, 1, 2)],
  array['{"error": "42501"}'::jsonb, '{"error": "42501"}', '{"error": "42501"}', '{"error": "42501"}', '{"error": "42501"}'],
  'T-ITL-NOTE-RLS-04 Dora neither reads nor answers nor forgets for Bea');

-- ---------------------------------------------------------------------------
-- «Me sirve», «no me sirve» (OP-ITL-017)
-- ---------------------------------------------------------------------------

select is(array[pg_temp.reacts(2, 6, 'useful', 10), pg_temp.my_notes(2, 1, 7) -> 'notes', to_jsonb(pg_temp.outcome(10))],
  array['{"reaction": "useful", "muted": false, "replayed": false}'::jsonb, '["6 performance-drop useful"]',
        '"200 assistant-note-answered space"'],
  'T-ITL-NOTE-05 Bea says a note served her');
select is(array[pg_temp.reacts(2, 6, 'useful', 10), pg_temp.reacts(2, 6, 'not_useful', 10, 2), pg_temp.reacts(2, 5, 'useful', 10, 3)],
  array['{"reaction": "useful", "muted": false, "replayed": true}'::jsonb, '{"error": "23505"}', '{"error": "23505"}'],
  'T-ITL-NOTE-IDEM-01 her answer is given once, and its key serves no other answer and no other note');
select is(array[pg_temp.reacts(2, 6, 'not_useful', 11), pg_temp.reacts(2, 6, 'not_useful', 12), to_jsonb(pg_temp.outcome(12)),
                pg_temp.holds(format('select reacted_at > created_at from intelligence.notices where id = %L', pg_temp.id('009', 6)))],
  array['{"reaction": "not_useful", "muted": false, "replayed": false}'::jsonb, '{"reaction": "not_useful", "muted": false, "replayed": false}',
        '"200 assistant-note-unchanged space"', 'true'],
  'T-ITL-NOTE-06 she changes her mind, and saying the same again changes nothing');
select is(array[pg_temp.reacts(2, 9, 'meh', 13), pg_temp.reacts(2, 9, null, 14), pg_temp.reacts(2, 999, 'useful', 15),
                pg_temp.reacts(2, 19, 'useful', 16), pg_temp.reacts(2, 20, 'useful', 17), pg_temp.reacts(1, 31, 'useful', 18)],
  array['{"error": "22023", "detail": "[\"reaction\"]"}'::jsonb, '{"error": "22023", "detail": "[\"reaction\"]"}', '{"error": "P0002"}',
        '{"error": "P0002"}', '{"error": "P0002"}', '{"error": "P0002"}'],
  'T-ITL-NOTE-RLS-05 an answer is one of two, and only to a note of her own: not one in shadow, somebody else''s, or what her coach was told');
select is((select count(*) from intelligence.notices where reaction is not null), 1::bigint,
  'T-ITL-NOTE-INT-01 and none of those left an answer anywhere');

-- Three in a row of one kind turn that kind off (TECH-350, criterion 6).
select is(array[pg_temp.reacts(2, 1, 'not_useful', 20), pg_temp.reacts(2, 2, 'not_useful', 21), pg_temp.reacts(2, 2, 'not_useful', 22),
                pg_temp.my_mutes(2), pg_temp.gated(2, 'progress')],
  array['{"reaction": "not_useful", "muted": false, "replayed": false}'::jsonb, '{"reaction": "not_useful", "muted": false, "replayed": false}',
        '{"reaction": "not_useful", "muted": false, "replayed": false}', '[]', '{"to her": "notice, allowed"}'],
  'T-ITL-NOTE-07 two of a kind turn nothing off: not with a third of another kind before them, nor saying one of them twice');
select is(array[pg_temp.reacts(2, 3, 'not_useful', 23), pg_temp.my_mutes(2), pg_temp.gated(2, 'progress'), pg_temp.gated(2, 'plan-ending')],
  array['{"reaction": "not_useful", "muted": true, "replayed": false}'::jsonb, '["progress"]', '{"to her": "suppress, muted"}',
        '{"to her": "notice, allowed"}'],
  'T-ITL-NOTE-INT-02 the third in a row turns that kind off for her, and only that kind');
select is(pg_temp.reacts(2, 3, 'not_useful', 23), '{"reaction": "not_useful", "muted": true, "replayed": true}'::jsonb,
  'T-ITL-NOTE-IDEM-02 sent again it says the same');
select is(array[
    pg_temp.asked(2, format('select intelligence.set_my_mute(%L, %L, false, %s)', pg_temp.id('001', 2), 'progress', pg_temp.receipt(24, 1))) -> 'mutes',
    pg_temp.reacts(2, 5, 'not_useful', 25), pg_temp.my_mutes(2)],
  array['[]'::jsonb, '{"reaction": "not_useful", "muted": false, "replayed": false}', '[]'],
  'T-ITL-NOTE-INT-03 she turns it back on, and the three that turned it off are not counted again');
select is(array[pg_temp.reacts(2, 7, 'not_useful', 26), pg_temp.reacts(2, 8, 'useful', 27), pg_temp.reacts(2, 9, 'not_useful', 28),
                pg_temp.my_mutes(2)],
  array['{"reaction": "not_useful", "muted": false, "replayed": false}'::jsonb, '{"reaction": "useful", "muted": false, "replayed": false}',
        '{"reaction": "not_useful", "muted": false, "replayed": false}', '[]'],
  'T-ITL-NOTE-INT-04 a note that served her in between starts the count over');
select is(array[pg_temp.reacts(2, 8, 'not_useful', 29), pg_temp.my_mutes(2)],
  array['{"reaction": "not_useful", "muted": true, "replayed": false}'::jsonb, '["progress"]'],
  'T-ITL-NOTE-INT-05 and three new ones in a row turn it off again');
select is(array[pg_temp.reacts(2, 8, 'useful', 30), pg_temp.my_mutes(2)],
  array['{"reaction": "useful", "muted": true, "replayed": false}'::jsonb, '["progress"]'],
  'T-ITL-NOTE-08 changing her mind afterwards does not turn it back on: that is hers to do');
select is(array[pg_temp.notices(11, 1) -> 'notices', pg_temp.memory(1) -> 'mutes'],
  array['["32 performance-drop -", "31 missed-sessions -"]'::jsonb, '[]'],
  'T-ITL-NOTE-RLS-06 nothing of what Bea answered reaches a professional, and Camilo''s mute about Ana is not in what Ana reads');

-- ---------------------------------------------------------------------------
-- Deleting a note (OP-ITL-016)
-- ---------------------------------------------------------------------------

-- Three runs that are being written for Bea, to see what each would be shown.
set local session_replication_role = replica;
insert into intelligence.signals (id, subject_person_id, kind, subject_kind, subject_id, rule_version, evidence)
values (pg_temp.id('00f', 1), pg_temp.id('001', 2), 'stalled-progress', 'movement', pg_temp.id('006', 1), 1, '{}'),
       (pg_temp.id('00f', 2), pg_temp.id('001', 2), 'missed-sessions', 'training', null, 1, '{}'),
       (pg_temp.id('00f', 3), pg_temp.id('001', 2), 'progress', 'training', null, 1, '{}');
insert into intelligence.runs (id, capability, subject_person_id, contract, signal_id, asked_for, is_shadow)
values (pg_temp.id('008', 70), 'signal-response', pg_temp.id('001', 2), 'signal-response/1', pg_temp.id('00f', 1), 'proposal', false),
       (pg_temp.id('008', 71), 'signal-response', pg_temp.id('001', 2), 'signal-response/1', pg_temp.id('00f', 2), 'proposal', false),
       (pg_temp.id('008', 72), 'signal-response', pg_temp.id('001', 2), 'signal-response/1', pg_temp.id('00f', 3), 'proposal', false);
set local session_replication_role = origin;
select is(array[pg_temp.shown(), pg_temp.shown(72)],
  array['{"told": [], "proposed": ["confirmed", "dismissed"]}'::jsonb, '{"told": [31, 32, 33], "proposed": []}'],
  'T-ITL-NOTE-09 a run written for Bea is shown what she was told and what was proposed');
select is(array[pg_temp.deletes(2, 4, 40), to_jsonb(pg_temp.outcome(40)), pg_temp.my_notes(2, 2, 5) -> 'notes',
                pg_temp.holds(format('select count(*) from intelligence.runs where id = %L', pg_temp.id('008', 4))),
                pg_temp.holds(format('select array_agg(step.content is null order by step.run_id) from intelligence.run_steps as step
                                      where step.run_id in (%L, %L)', pg_temp.id('008', 4), pg_temp.id('008', 5)))],
  array['{"replayed": false}'::jsonb, '"204 assistant-note-deleted space"', '["3 progress not_useful", "2 progress not_useful"]', '1',
        '[true, false]'],
  'T-ITL-NOTE-10 Bea deletes a note: it is gone with what was read to write it, and the figures of its run stay');
select is(array[pg_temp.deletes(2, 4, 40), pg_temp.deletes(2, 5, 40, 2), pg_temp.deletes(2, 4, 41)],
  array['{"replayed": true}'::jsonb, '{"error": "23505"}', '{"error": "P0002"}'],
  'T-ITL-NOTE-IDEM-03 deleting is answered once, its key serves no other note, and what is gone is not there');
select is(array[pg_temp.deletes(2, 19, 42), pg_temp.deletes(2, 20, 43), pg_temp.deletes(1, 31, 44), pg_temp.deletes(2, 999, 45),
                pg_temp.holds('select count(*) from intelligence.notices')],
  array['{"error": "P0002"}'::jsonb, '{"error": "P0002"}', '{"error": "P0002"}', '{"error": "P0002"}', '14'],
  'T-ITL-NOTE-RLS-07 she deletes only a note of her own: not one in shadow, somebody else''s, or what her coach was told about her');
select is(array[pg_temp.deletes(2, 9, 46), pg_temp.deletes(2, 8, 47), pg_temp.deletes(2, 7, 48), pg_temp.deletes(2, 6, 49), pg_temp.shown(72) -> 'told'],
  array['{"replayed": false}'::jsonb, '{"replayed": false}', '{"replayed": false}', '{"replayed": false}', '[35, 37, 38]'],
  'T-ITL-NOTE-INT-06 what she deleted is not shown to the next run');

-- ---------------------------------------------------------------------------
-- What a coach was told about a client (OP-ITL-023, OP-ITL-013)
-- ---------------------------------------------------------------------------

select is(array[pg_temp.notices(11, 1), to_jsonb(pg_temp.audited('allowed')), to_jsonb(pg_temp.audited('denied'))],
  array['{"outcome": "found", "notices": ["32 performance-drop -", "31 missed-sessions -"]}'::jsonb, '2', '0'],
  'T-ITL-NOTE-11 Camilo reads what he was told about Ana, the newest first, and each reading is in her access log');
select is(
  (pg_temp.asked(11, format('select intelligence.list_client_notices(%L, %L, %L)', pg_temp.id('001', 11), pg_temp.id('002', 1),
    pg_temp.id('001', 1))) #> '{notices,0}') - 'created_at',
  jsonb_build_object('id', pg_temp.id('009', 32), 'signal_kind', 'performance-drop',
    'movement', jsonb_build_object('id', pg_temp.id('006', 1), 'name', 'Press de banca'), 'language', 'es',
    'message', 'Llevas {q1} semanas cumpliendo tu plan.', 'figures', '{"q1": {"kind": "count", "value": 4, "of": "weeks"}}'::jsonb,
    'seen_at', null),
  'T-ITL-NOTE-12 a notice says the same as a note, and whether he saw it instead of an answer');
select is(array[pg_temp.notices(12, 1), pg_temp.notices(13, 1), pg_temp.notices(11, 2), pg_temp.sees(12, 1, 34, 50), pg_temp.sees(13, 1, 31, 51)],
  array['{"error": "P0002"}'::jsonb, '{"error": "P0002"}', '{"error": "P0002"}', '{"error": "P0002"}', '{"error": "P0002"}'],
  'T-ITL-NOTE-RLS-08 who does not attend her reads nothing and marks nothing: not another coach, not the owner, and nobody about Bea');
select is(array[pg_temp.sees(11, 1, 31, 52), to_jsonb(pg_temp.outcome(52)), pg_temp.notices(11, 1) -> 'notices'],
  array['{"seen": true, "replayed": false}'::jsonb, '"200 assistant-notice-seen studio"', '["32 performance-drop -", "31 missed-sessions seen"]'],
  'T-ITL-NOTE-13 Camilo marks a notice as seen');
select is(array[pg_temp.sees(11, 1, 31, 52), pg_temp.sees(11, 1, 32, 52, 2), pg_temp.sees(11, 1, 31, 53), to_jsonb(pg_temp.outcome(53)),
                pg_temp.holds('select count(*) from intelligence.notices where seen_at is not null')],
  array['{"seen": true, "replayed": true}'::jsonb, '{"error": "23505"}', '{"seen": true, "replayed": false}',
        '"200 assistant-notice-unchanged studio"', '1'],
  'T-ITL-NOTE-IDEM-04 marking is answered once, its key serves no other notice, and seen stays as it was first seen');
select is(array[pg_temp.sees(11, 1, 34, 54), pg_temp.sees(11, 1, 33, 55), pg_temp.sees(11, 1, 20, 56), pg_temp.sees(11, 1, 9, 57),
                pg_temp.sees(11, 1, 999, 58)],
  array['{"error": "P0002"}'::jsonb, '{"error": "P0002"}', '{"error": "P0002"}', '{"error": "P0002"}', '{"error": "P0002"}'],
  'T-ITL-NOTE-RLS-09 he marks only what he was told: not another coach''s, one in shadow, her own note, or one about somebody else');
select is(array[pg_temp.my_notes(1), pg_temp.memory(1) -> 'notes'],
  array['{"next": null, "notes": ["20 progress -"]}'::jsonb, '["20 progress -"]'],
  'T-ITL-NOTE-RLS-10 and Ana learns nothing of it');

-- She stops sharing her training, and what he was told about it is closed to him.
set local session_replication_role = replica;
delete from privacy.data_grants where id = pg_temp.id('00a', 1);
set local session_replication_role = origin;
select is(array[pg_temp.notices(11, 1), to_jsonb(pg_temp.audited('denied'))],
  array['{"outcome": "scope_required", "required_scope": {"code": "relationship_training", "level": "read"}}'::jsonb, '1'],
  'T-ITL-NOTE-RLS-11 without her training shared he reads none of it, and that too is in her access log');
select is(pg_temp.sees(11, 1, 32, 59), '{"error": "AF430", "detail": "relationship_training:read"}'::jsonb,
  'T-ITL-NOTE-RLS-12 nor does he mark one as seen');

-- ---------------------------------------------------------------------------
-- What the assistant knows about her (OP-ITL-019)
-- ---------------------------------------------------------------------------

select is(pg_temp.memory(2), jsonb_build_object(
    'declared', '["primary_training_goal=strength"]'::jsonb, 'limitations', '["pain knee"]'::jsonb, 'mutes', '["progress"]'::jsonb,
    'notes', '["5 progress not_useful", "3 progress not_useful", "2 progress not_useful", "1 progress not_useful"]'::jsonb,
    'proposals', '["3 stalled-progress pending", "2 stalled-progress dismissed", "1 stalled-progress confirmed"]'::jsonb),
  'T-ITL-NOTE-14 Bea reads in one place what she declared and still holds, what she muted, her notes and her proposals');
select is(
  (select array[(select jsonb_agg(key order by key) from jsonb_object_keys(answer #> '{declared,0}') as key),
                (select jsonb_agg(key order by key) from jsonb_object_keys(answer #> '{limitations,0}') as key),
                answer #> '{limitations,0,id}']
   from pg_temp.asked(2, format('select intelligence.read_my_memory(%L)', pg_temp.id('001', 2))) as answer),
  array['["attribute_code", "declared_at", "value"]'::jsonb, '["area", "id", "since", "type"]', to_jsonb(pg_temp.id('00e', 1))],
  'T-ITL-NOTE-15 each with its date, and of a limitation its kind and its area: never the words she wrote');
select is(pg_temp.memory(1), jsonb_build_object('declared', '[]'::jsonb, 'limitations', '[]'::jsonb, 'mutes', '[]'::jsonb,
    'notes', '["20 progress -"]'::jsonb, 'proposals', '[]'::jsonb),
  'T-ITL-NOTE-RLS-13 Ana reads none of what belongs to her coach: his mute about her, what he was told, or what he decided');
select is(pg_temp.reacts(1, 20, 'not_useful', 67), '{"reaction": "not_useful", "muted": false, "replayed": false}'::jsonb,
  'T-ITL-NOTE-RLS-15 and when she answers a note of the kind he muted, she is told of her own mute, which she has not');

select is(array[pg_temp.forgets(2, 2, 60), to_jsonb(pg_temp.outcome(60)),
                pg_temp.holds(format('select count(*) from intelligence.proposals where id = %L', pg_temp.id('00b', 2))),
                pg_temp.holds(format('select count(*) from intelligence.proposal_changes where proposal_id = %L', pg_temp.id('00b', 2)))],
  array['{"replayed": false}'::jsonb, '"204 assistant-proposal-forgotten space"', '0', '0'],
  'T-ITL-NOTE-16 Bea forgets a proposal she declined, and it is gone');
select is(array[pg_temp.forgets(2, 1, 61),
                pg_temp.holds(format('select array[proposal.status, proposal.message, proposal.figures::text, proposal.movement_id::text,
                                             (proposal.settled_at is not null)::text]
                                      from intelligence.proposals as proposal where proposal.id = %L', pg_temp.id('00b', 1))),
                pg_temp.holds(format('select count(*) from intelligence.proposal_changes where proposal_id = %L', pg_temp.id('00b', 1)))],
  array['{"replayed": false}'::jsonb, '["confirmed", null, null, null, "true"]', '0'],
  'T-ITL-NOTE-17 one she applied keeps its row, which her routine points to, and none of what it said or changed');
select is(array[pg_temp.forgets(2, 1, 61), pg_temp.forgets(2, 3, 61, 2), pg_temp.forgets(2, 2, 60), pg_temp.forgets(2, 1, 62)],
  array['{"replayed": true}'::jsonb, '{"error": "23505"}', '{"replayed": true}', '{"replayed": false}'],
  'T-ITL-NOTE-IDEM-05 forgetting is answered once, its key serves no other proposal, and forgetting what is already empty changes nothing');
select is(array[pg_temp.forgets(2, 3, 63), pg_temp.forgets(1, 9, 64), pg_temp.forgets(2, 9, 65), pg_temp.forgets(2, 999, 66),
                pg_temp.holds('select count(*) from intelligence.proposals where message is not null')],
  array['{"error": "55000", "detail": "pending"}'::jsonb, '{"error": "P0002"}', '{"error": "P0002"}', '{"error": "P0002"}', '2'],
  'T-ITL-NOTE-RLS-14 one that waits is decided first, and what was written for her coach is not hers to forget');
select is(array[pg_temp.memory(2) -> 'proposals', pg_temp.shown() -> 'proposed', pg_temp.shown(71) -> 'proposed'],
  array['["3 stalled-progress pending", "1 stalled-progress confirmed emptied"]'::jsonb, '[]', '[]'],
  'T-ITL-NOTE-INT-07 she still sees that she applied a change, and no run is shown what she forgot: not one about her press, nor one about no movement');

-- What no door would write is refused by the table too.
create function pg_temp.refused(change text, note integer) returns text language plpgsql as $$
begin
  execute format('update intelligence.notices set %s where id = %L', change, pg_temp.id('009', note));
  return 'written';
exception when others then return sqlstate;
end $$;
select is(array[pg_temp.refused('seen_at = now()', 5), pg_temp.refused($$reaction = 'useful', reacted_at = now()$$, 31),
                pg_temp.refused($$reaction = 'meh'$$, 5), pg_temp.refused('reacted_at = null', 5),
                pg_temp.refused($$reaction = 'useful', reaction_counted_at = now()$$, 5)],
  array['23514', '23514', '23514', '23514', '23514'],
  'T-ITL-NOTE-INT-10 the table keeps an answer on her notes and seen on a professional''s notices, and an answer whole');

-- ---------------------------------------------------------------------------
-- What stays and what goes (decision 12)
-- ---------------------------------------------------------------------------

select set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', pg_temp.id('001', 2)::text, true),
       set_config('app.request_id', gen_random_uuid()::text, true);
select lives_ok(format($$ select intelligence.withdraw_consent(%L, %L, gen_random_uuid(), decode(repeat('a1', 32), 'hex')) $$,
  pg_temp.id('001', 2), pg_temp.id('0f3', 80)), 'T-ITL-NOTE-18 Bea takes back her consent');
select is(pg_temp.memory(2), jsonb_build_object(
    'declared', '["primary_training_goal=strength"]'::jsonb, 'limitations', '["pain knee"]'::jsonb, 'mutes', '["progress"]'::jsonb,
    'notes', '[]'::jsonb, 'proposals', '["3 stalled-progress cancelled emptied", "1 stalled-progress confirmed emptied"]'::jsonb),
  'T-ITL-NOTE-INT-08 her notes and her answers go, what she declared and what she muted are hers and stay');
select is((select count(*) from intelligence.notices where subject_person_id = pg_temp.id('001', 1)), 5::bigint,
  'T-ITL-NOTE-INT-09 and nothing of Ana was touched');

select * from finish();
rollback;
