-- Each one chooses how much the assistant tells them, and what it keeps quiet about
-- (ADR-057, decision 4; HU-SP-132, HU-STUDIO-091; OP-ITL-013, 014, 015, 018 and 020).
--
-- Ana trains at a gym, where Camilo is her coach, Dora another coach, Olga the owner and Rita
-- an admin. Bea trains alone and Pablo owns another gym. The assistant is in shadow, where a
-- plan is not asked, so the gate answers by what each one chose and by nothing else.
begin;

select plan(62);
grant usage on schema extensions to allfit_assistant;

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019f7c00-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;
create function pg_temp.noon() returns timestamptz language sql stable as $$
  select (date_trunc('month', now() at time zone 'UTC') + interval '19 days 12 hours') at time zone 'UTC' $$;

insert into identity.people (id, given_name, family_name, status) values
  (pg_temp.id('001', 1), 'Ana', 'Alumna', 'active'), (pg_temp.id('001', 2), 'Bea', 'Sola', 'active'),
  (pg_temp.id('001', 11), 'Camilo', 'Coach', 'active'), (pg_temp.id('001', 12), 'Dora', 'Colega', 'active'),
  (pg_temp.id('001', 13), 'Olga', 'Dueña', 'active'), (pg_temp.id('001', 14), 'Rita', 'Admin', 'active'),
  (pg_temp.id('001', 15), 'Pablo', 'Vecino', 'active');
insert into organizations.organizations (id, type_code, display_name, responsible_party) values
  (pg_temp.id('002', 1), 'gym', 'Gimnasio de los ajustes',
   '{"party_kind":"legal_entity","party_name":"Gimnasio de los ajustes SAS","purpose":"studio_operations"}'),
  (pg_temp.id('002', 2), 'gym', 'Gimnasio de al lado',
   '{"party_kind":"legal_entity","party_name":"Gimnasio de al lado SAS","purpose":"studio_operations"}');
insert into organizations.organization_memberships (id, organization_id, person_id, status) values
  (pg_temp.id('003', 11), pg_temp.id('002', 1), pg_temp.id('001', 11), 'active'),
  (pg_temp.id('003', 12), pg_temp.id('002', 1), pg_temp.id('001', 12), 'active'),
  (pg_temp.id('003', 13), pg_temp.id('002', 1), pg_temp.id('001', 13), 'active'),
  (pg_temp.id('003', 14), pg_temp.id('002', 1), pg_temp.id('001', 14), 'active'),
  (pg_temp.id('003', 15), pg_temp.id('002', 2), pg_temp.id('001', 15), 'active');
insert into organizations.membership_roles (membership_id, role_code) values
  (pg_temp.id('003', 11), 'coach'), (pg_temp.id('003', 12), 'coach'), (pg_temp.id('003', 13), 'owner'),
  (pg_temp.id('003', 14), 'admin'), (pg_temp.id('003', 15), 'owner');
insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
values (pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), 'active', clock_timestamp() - interval '200 days');
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status)
values (pg_temp.id('005', 11), pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), pg_temp.id('003', 11), 'holder', 'active');
insert into intelligence.exposure (level) values ('shadow');
insert into intelligence.consent_versions (version) values ('2099-11-01');
insert into intelligence.consents (person_id, text_version) values (pg_temp.id('001', 2), '2099-11-01');

-- What surrounds the gate, without the ceremony each of these has in its own tests.
set local session_replication_role = replica;
insert into privacy.data_grants (person_id, relationship_id, organization_id, scope_definition_id, scope_code,
  consent_event_id, access_level, purpose)
values (pg_temp.id('001', 1), pg_temp.id('004', 1), pg_temp.id('002', 1), extensions.uuid_generate_v7(), 'relationship_training',
  extensions.uuid_generate_v7(), 'read', 'Follow the training');
insert into planning.program_assignments (id, person_id, program_version_id, origin_relationship_id, lifecycle, starts_on, timezone, display_order)
values (pg_temp.id('007', 1), pg_temp.id('001', 1), pg_temp.id('007', 99), pg_temp.id('004', 1), 'active', current_date, 'UTC', 1),
       (pg_temp.id('007', 2), pg_temp.id('001', 2), pg_temp.id('007', 99), null, 'personal', current_date, 'UTC', 2);
insert into planning.assignment_management_periods (assignment_id, person_id, relationship_id)
values (pg_temp.id('007', 1), pg_temp.id('001', 1), pg_temp.id('004', 1));
insert into execution.executed_sessions (
  id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous, context_relationship_id, context_organization_id,
  started_at, ended_at, timezone, execution_status, validation_status, requested_level, achieved_level, capture_source)
select extensions.uuid_generate_v7(), pg_temp.id('001', who.n), '019c0000-0000-7000-8000-000000000011',
  '019c0000-0000-7000-8000-000000000031', 1, who.alone, case when not who.alone then pg_temp.id('004', 1) end,
  case when not who.alone then pg_temp.id('002', 1) end, pg_temp.noon() - interval '8 days', pg_temp.noon() - interval '8 days' + interval '1 hour',
  'UTC', 'completed', 'valid', 'detailed', 'detailed', 'manual'
from (values (1, false), (2, true)) as who(n, alone);
-- Something that waits for Bea, to see that turning the assistant off leaves it waiting.
insert into intelligence.runs (id, capability, subject_person_id, contract)
values (pg_temp.id('008', 1), 'signal-response', pg_temp.id('001', 2), 'signal-response/1');
insert into intelligence.proposals (id, run_id, subject_person_id, signal_kind, change, assignment_id, status, language, message, figures)
values (pg_temp.id('008', 2), pg_temp.id('008', 1), pg_temp.id('001', 2), 'stalled-progress', 'routine', pg_temp.id('007', 2), 'pending',
  'es', 'Llevas tres semanas con la misma carga.', '{}');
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
-- One call as a person: the answer with each mute as its kind, or how it was refused.
create function pg_temp.asked(who integer, statement text) returns jsonb language plpgsql as $$
declare answer jsonb; said text;
begin
  perform pg_temp.act(pg_temp.id('001', who));
  execute statement into answer;
  perform set_config('role', 'postgres', true);
  if answer ? 'mutes' then
    answer := answer || jsonb_build_object('mutes', (
      select coalesce(jsonb_agg(mute ->> 'signal_kind'), '[]'::jsonb) from jsonb_array_elements(answer -> 'mutes') as mute));
  end if;
  return answer;
exception when others then
  get stacked diagnostics said = pg_exception_detail;
  perform set_config('role', 'postgres', true);
  return jsonb_strip_nulls(jsonb_build_object('error', sqlstate, 'detail', nullif(said, '')));
end $$;
create function pg_temp.receipt(key integer, body integer) returns text language sql as $$
  select format('%L, gen_random_uuid(), decode(repeat(%L, 32), ''hex'')', pg_temp.id('0f3', key), lpad(body::text, 2, '0')) $$;
create function pg_temp.outcome(n integer) returns text language sql as $$
  select concat(receipt.http_status, ' ', receipt.outcome_code) from system.idempotency_keys as receipt
  where receipt.key = pg_temp.id('0f3', n) $$;

-- In Space: `whose` is the person named, and `who` the one asking.
create function pg_temp.my_level(who integer, whose integer default null) returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.read_my_level(%L)', pg_temp.id('001', coalesce(whose, who)))) $$;
create function pg_temp.sets_level(who integer, level text, key integer, body integer default 1, whose integer default null)
returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.set_my_level(%L, %L, %s)',
    pg_temp.id('001', coalesce(whose, who)), level, pg_temp.receipt(key, body))) $$;
create function pg_temp.my_mutes(who integer, whose integer default null) returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.list_my_mutes(%L)', pg_temp.id('001', coalesce(whose, who)))) $$;
create function pg_temp.mutes(who integer, kind text, muted boolean, key integer, body integer default 1, whose integer default null)
returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.set_my_mute(%L, %L, %L, %s)',
    pg_temp.id('001', coalesce(whose, who)), kind, muted, pg_temp.receipt(key, body))) $$;

-- In Studio, at the gym unless another is named.
create function pg_temp.their_level(who integer, gym integer default 1) returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.read_professional_level(%L, %L)', pg_temp.id('001', who), pg_temp.id('002', gym))) $$;
create function pg_temp.sets_their_level(who integer, level text, key integer, body integer default 1, gym integer default 1)
returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.set_professional_level(%L, %L, %L, %s)',
    pg_temp.id('001', who), pg_temp.id('002', gym), level, pg_temp.receipt(key, body))) $$;
create function pg_temp.most(who integer, gym integer default 1) returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.read_organization_level(%L, %L)', pg_temp.id('001', who), pg_temp.id('002', gym))) $$;
create function pg_temp.sets_most(who integer, level text, key integer, body integer default 1, gym integer default 1)
returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.set_organization_level(%L, %L, %L, %s)',
    pg_temp.id('001', who), pg_temp.id('002', gym), level, pg_temp.receipt(key, body))) $$;
create function pg_temp.client_mutes(who integer, client integer) returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.list_client_mutes(%L, %L, %L)',
    pg_temp.id('001', who), pg_temp.id('002', 1), pg_temp.id('001', client))) $$;
create function pg_temp.mutes_client(who integer, client integer, kind text, muted boolean, key integer, body integer default 1)
returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.set_client_mute(%L, %L, %L, %L, %L, %s)',
    pg_temp.id('001', who), pg_temp.id('002', 1), pg_temp.id('001', client), kind, muted, pg_temp.receipt(key, body))) $$;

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
-- A statement over the tables as the owner of the functions, whom the row policies bind.
create function pg_temp.as_owner(who integer, statement text) returns text language plpgsql as $$
declare touched bigint;
begin
  perform pg_temp.act(pg_temp.id('001', who));
  perform set_config('role', 'allfit_owner', true);
  execute statement;
  get diagnostics touched = row_count;
  perform set_config('role', 'postgres', true);
  return touched::text;
exception when others then
  perform set_config('role', 'postgres', true);
  return sqlstate;
end $$;

-- ---------------------------------------------------------------------------
-- Who may
-- ---------------------------------------------------------------------------

create function pg_temp.doors() returns setof regprocedure language sql as $$
  select door::regprocedure from unnest(array[
    'intelligence.read_my_level(uuid)', 'intelligence.set_my_level(uuid, text, uuid, uuid, bytea)',
    'intelligence.list_my_mutes(uuid)', 'intelligence.set_my_mute(uuid, text, boolean, uuid, uuid, bytea)',
    'intelligence.read_professional_level(uuid, uuid)', 'intelligence.set_professional_level(uuid, uuid, text, uuid, uuid, bytea)',
    'intelligence.read_organization_level(uuid, uuid)', 'intelligence.set_organization_level(uuid, uuid, text, uuid, uuid, bytea)',
    'intelligence.list_client_mutes(uuid, uuid, uuid)',
    'intelligence.set_client_mute(uuid, uuid, uuid, text, boolean, uuid, uuid, bytea)']) as door $$;
select is(
  array[has_any_column_privilege('allfit_api', 'intelligence.settings', 'select, insert, update, references'),
        has_any_column_privilege('allfit_api', 'intelligence.mutes', 'select, insert, update, references'),
        (select bool_and(has_function_privilege('allfit_api', door, 'execute')) from pg_temp.doors() as door),
        (select bool_or(has_function_privilege('allfit_assistant', door, 'execute')
                        or has_function_privilege('public', door, 'execute')) from pg_temp.doors() as door)],
  array[false, false, true, false],
  'T-ITL-SETTINGS-RLS-01 the API asks through ten doors and touches no table, and the service chooses nothing for anybody');
select is(
  (select bool_or(has_function_privilege('allfit_api', routine.oid, 'execute'))
   from pg_proc as routine
   where routine.pronamespace = 'intelligence'::regnamespace
     and routine.prosrc ~ 'intelligence\.(settings|mutes)'
     and routine.oid not in (select door::oid from pg_temp.doors() as door)
     -- Her notes tell her of her own mutes through two doors more; T-ITL-NOTE-RLS-06, -13 and -15 prove whose.
     and routine.oid not in ('intelligence.react_to_my_note(uuid, uuid, text, uuid, uuid, bytea)'::regprocedure,
                             'intelligence.read_my_memory(uuid)'::regprocedure,
                             -- Hers alone too: T-ITL-TIP-18 and -19.
                             'intelligence.read_session_tips(uuid, uuid, text)'::regprocedure)),
  false, 'T-ITL-SETTINGS-RLS-02 no other door of the API reads a level or a mute, so her professional learns none of hers');

-- ---------------------------------------------------------------------------
-- Her level in Space (OP-ITL-020)
-- ---------------------------------------------------------------------------

select is(pg_temp.my_level(2), '{"level": "proposes"}'::jsonb, 'T-ITL-SETTINGS-01 who never chose is told and proposed to');
select is(array[pg_temp.gated(2, 'missed-sessions'), pg_temp.gated(2, 'performance-drop')],
  array['{"to her": "notice, allowed"}'::jsonb, '{"to her": "proposal, allowed"}'],
  'T-ITL-SETTINGS-02 and so the gate answers her');
select is(array[pg_temp.my_level(12, 2), pg_temp.sets_level(12, 'off', 1, 1, 2), pg_temp.my_mutes(12, 2),
                pg_temp.mutes(12, 'progress', true, 2, 1, 2)],
  array['{"error": "42501"}'::jsonb, '{"error": "42501"}', '{"error": "42501"}', '{"error": "42501"}'],
  'T-ITL-SETTINGS-RLS-03 Dora neither reads nor chooses for Bea');
select is(array[pg_temp.sets_level(2, 'loud', 3), pg_temp.sets_level(2, null, 4), pg_temp.sets_level(2, '', 5)],
  array['{"error": "22023", "detail": "[\"level\"]"}'::jsonb, '{"error": "22023", "detail": "[\"level\"]"}',
        '{"error": "22023", "detail": "[\"level\"]"}'],
  'T-ITL-SETTINGS-03 a level is one of three');
select is(pg_temp.sets_level(2, 'flags', 10), '{"level": "flags", "replayed": false}'::jsonb,
  'T-ITL-SETTINGS-04 Bea asks to be told and not proposed to');
select is(pg_temp.gated(2, 'performance-drop'), '{"to her": "notice, level_flags"}'::jsonb,
  'T-ITL-SETTINGS-INT-01 what would have been a proposal reaches her as a notice');
select is(pg_temp.sets_level(2, 'flags', 10), '{"level": "flags", "replayed": true}'::jsonb,
  'T-ITL-SETTINGS-IDEM-01 the same command again answers the same');
select is(pg_temp.sets_level(2, 'off', 10, 2) ->> 'error', '23505',
  'T-ITL-SETTINGS-IDEM-02 and its key for another level is refused');
select is(array[pg_temp.sets_level(2, 'flags', 11) ->> 'level', pg_temp.outcome(10), pg_temp.outcome(11),
                (select count(*)::text from intelligence.settings where person_id = pg_temp.id('001', 2))],
  array['flags', '200 assistant-level-kept', '200 assistant-level-unchanged', '1'],
  'T-ITL-SETTINGS-05 choosing what she already has changes nothing, and she has one row');
select is(pg_temp.sets_level(2, 'off', 12), '{"level": "off", "replayed": false}'::jsonb, 'T-ITL-SETTINGS-06 Bea turns it off');
select is(array[pg_temp.gated(2, 'missed-sessions'), pg_temp.gated(2, 'performance-drop')],
  array['{"to her": "suppress, level_off"}'::jsonb, '{"to her": "suppress, level_off"}'],
  'T-ITL-SETTINGS-INT-02 and the gate tells her nothing');
select is(array[(select count(*) from intelligence.consents where person_id = pg_temp.id('001', 2) and ended_at is null),
                (select count(*) from intelligence.proposals where id = pg_temp.id('008', 2) and status = 'pending')],
  array[1::bigint, 1::bigint],
  'T-ITL-SETTINGS-INT-03 turning it off withdraws nothing and deletes nothing: her consent stands and what waited still waits');
select is(array[pg_temp.my_level(1), pg_temp.gated(1, 'missed-sessions') -> 'to her'],
  array['{"level": "proposes"}'::jsonb, '"notice, allowed"'],
  'T-ITL-SETTINGS-RLS-04 Ana chose nothing by it and is told as before');
select is(array[pg_temp.sets_level(2, 'proposes', 13) ->> 'level', pg_temp.gated(2, 'performance-drop') ->> 'to her'],
  array['proposes', 'proposal, allowed'], 'T-ITL-SETTINGS-07 Bea turns it on again and is proposed to');

-- ---------------------------------------------------------------------------
-- What she mutes in Space (OP-ITL-018)
-- ---------------------------------------------------------------------------

select is(array[pg_temp.mutes(2, 'gossip', true, 20), pg_temp.mutes(2, null, true, 21), pg_temp.mutes(2, 'progress', null, 22)],
  array['{"error": "22023", "detail": "[\"signal_kind\"]"}'::jsonb, '{"error": "22023", "detail": "[\"signal_kind\"]"}',
        '{"error": "22023", "detail": "[\"muted\"]"}'],
  'T-ITL-SETTINGS-08 a mute names one of the six kinds, and says whether it is set or lifted');
select is(array[pg_temp.my_mutes(2), pg_temp.mutes(2, 'missed-sessions', true, 23)],
  array['{"mutes": []}'::jsonb, '{"mutes": ["missed-sessions"], "replayed": false}'],
  'T-ITL-SETTINGS-09 Bea had muted nothing, and says «do not tell me about this»');
select is(array[pg_temp.gated(2, 'missed-sessions'), pg_temp.gated(2, 'performance-drop')],
  array['{"to her": "suppress, muted"}'::jsonb, '{"to her": "proposal, allowed"}'],
  'T-ITL-SETTINGS-INT-04 that kind goes quiet and the others do not');
select is(pg_temp.gated(1, 'missed-sessions') ->> 'to her', 'notice, allowed',
  'T-ITL-SETTINGS-RLS-05 and it goes quiet for nobody else');
select pg_temp.act(pg_temp.id('001', 2));
select is((select jsonb_typeof(mute -> 'muted_at') || ' ' || (mute - 'muted_at' - 'signal_kind')::text
           from jsonb_array_elements(intelligence.list_my_mutes(pg_temp.id('001', 2)) -> 'mutes') as mute),
  'string {}', 'T-ITL-SETTINGS-10 each one says its kind and since when, and nothing else');
select set_config('role', 'postgres', true);
select is(pg_temp.mutes(2, 'missed-sessions', true, 23), '{"mutes": ["missed-sessions"], "replayed": true}'::jsonb,
  'T-ITL-SETTINGS-IDEM-03 the same command again answers the same');
select is(pg_temp.mutes(2, 'missed-sessions', false, 23, 2) ->> 'error', '23505',
  'T-ITL-SETTINGS-IDEM-04 and its key for the opposite is refused');
select is(array[pg_temp.mutes(2, 'missed-sessions', true, 24) -> 'mutes', to_jsonb(pg_temp.outcome(23)), to_jsonb(pg_temp.outcome(24)),
                to_jsonb((select count(*) from intelligence.mutes where subject_person_id = pg_temp.id('001', 2)))],
  array['["missed-sessions"]'::jsonb, '"200 assistant-signal-muted"', '"200 assistant-mute-unchanged"', '1'],
  'T-ITL-SETTINGS-11 muting what is muted changes nothing, and it is one row');
select is(pg_temp.mutes(2, 'nutrition-gap', true, 25) -> 'mutes', '["missed-sessions", "nutrition-gap"]'::jsonb,
  'T-ITL-SETTINGS-12 she sees everything she muted, oldest first');
select is(array[pg_temp.mutes(2, 'missed-sessions', false, 26), to_jsonb(pg_temp.outcome(26))],
  array['{"mutes": ["nutrition-gap"], "replayed": false}'::jsonb, '"200 assistant-signal-unmuted"'],
  'T-ITL-SETTINGS-13 Bea lifts it');
select is(pg_temp.gated(2, 'missed-sessions') ->> 'to her', 'notice, allowed', 'T-ITL-SETTINGS-INT-05 and she is told again');
select is(array[pg_temp.mutes(2, 'missed-sessions', false, 27) -> 'mutes', to_jsonb(pg_temp.outcome(27))],
  array['["nutrition-gap"]'::jsonb, '"200 assistant-mute-unchanged"'],
  'T-ITL-SETTINGS-14 lifting what is not muted changes nothing');
select is(array[pg_temp.sets_level(2, 'off', 28), pg_temp.my_mutes(2)],
  array['{"level": "off", "replayed": false}'::jsonb, '{"mutes": ["nutrition-gap"]}'],
  'T-ITL-SETTINGS-15 her level and her mutes do not undo each other');

-- ---------------------------------------------------------------------------
-- A professional's level in Studio (OP-ITL-014)
-- ---------------------------------------------------------------------------

select is(pg_temp.their_level(11), '{"level": "proposes", "maximum_level": "proposes", "effective_level": "proposes"}'::jsonb,
  'T-ITL-SETTINGS-16 a coach who never chose is told and proposed to, up to what the gym allows');
select is(pg_temp.gated(1, 'missed-sessions'), '{"to her": "notice, allowed", "to Camilo": "proposal, allowed"}'::jsonb,
  'T-ITL-SETTINGS-17 and so the gate answers him about Ana');
select is(array[pg_temp.their_level(15), pg_temp.sets_their_level(15, 'off', 30), pg_temp.their_level(2),
                pg_temp.sets_their_level(2, 'off', 31), pg_temp.their_level(11, 2)],
  array['{"error": "42501"}'::jsonb, '{"error": "42501"}', '{"error": "42501"}', '{"error": "42501"}', '{"error": "42501"}'],
  'T-ITL-SETTINGS-RLS-06 who is not of a gym has no level in it: not Pablo, not Bea, nor Camilo next door');
savepoint gone;
set local session_replication_role = replica;
update organizations.organization_memberships set status = 'terminated', ended_at = clock_timestamp() where id = pg_temp.id('003', 12);
set local session_replication_role = origin;
select is(array[pg_temp.their_level(12), pg_temp.sets_their_level(12, 'off', 37)],
  array['{"error": "42501"}'::jsonb, '{"error": "42501"}'], 'T-ITL-SETTINGS-RLS-13 nor has Dora, once she left the gym');
update organizations.organizations set status = 'suspended', suspended_at = clock_timestamp() where id = pg_temp.id('002', 1);
select is(array[pg_temp.their_level(11), pg_temp.sets_their_level(11, 'off', 38), pg_temp.most(13), pg_temp.sets_most(13, 'off', 39)],
  array['{"error": "42501"}'::jsonb, '{"error": "42501"}', '{"error": "42501"}', '{"error": "42501"}'],
  'T-ITL-SETTINGS-RLS-14 and a gym that is not open has no level to read or set, nor a maximum');
rollback to savepoint gone;
select is(array[pg_temp.sets_their_level(11, 'loud', 32), pg_temp.sets_their_level(11, null, 33)],
  array['{"error": "22023", "detail": "[\"level\"]"}'::jsonb, '{"error": "22023", "detail": "[\"level\"]"}'],
  'T-ITL-SETTINGS-18 theirs is one of the same three');
select is(pg_temp.sets_their_level(11, 'flags', 34),
  '{"level": "flags", "maximum_level": "proposes", "effective_level": "flags", "replayed": false}'::jsonb,
  'T-ITL-SETTINGS-19 Camilo asks to be told and not proposed to');
select is(array[pg_temp.gated(1, 'missed-sessions'), pg_temp.their_level(12)],
  array['{"to her": "notice, allowed", "to Camilo": "notice, level_flags"}'::jsonb,
        '{"level": "proposes", "maximum_level": "proposes", "effective_level": "proposes"}'],
  'T-ITL-SETTINGS-INT-06 what would have been a proposal reaches him as a notice, and Dora chose nothing by it');
select is(array[pg_temp.sets_their_level(11, 'flags', 34) -> 'replayed', pg_temp.sets_their_level(11, 'off', 34, 2) -> 'error',
                to_jsonb(pg_temp.outcome(34)), pg_temp.sets_their_level(11, 'flags', 35) -> 'replayed', to_jsonb(pg_temp.outcome(35)),
                to_jsonb((select count(*) from intelligence.settings where membership_id = pg_temp.id('003', 11)))],
  array['true'::jsonb, '"23505"', '"200 assistant-level-kept"', 'false', '"200 assistant-level-unchanged"', '1'],
  'T-ITL-SETTINGS-IDEM-05 his command answers once, its key serves no other level, and he has one row');
select is(array[pg_temp.sets_their_level(11, 'off', 36) ->> 'effective_level', pg_temp.gated(1, 'missed-sessions')::text],
  array['off', '{"to her": "notice, allowed", "to Camilo": "suppress, level_off"}'],
  'T-ITL-SETTINGS-20 Camilo turns his off, and Ana is still told');

-- ---------------------------------------------------------------------------
-- The maximum of a gym (OP-ITL-015)
-- ---------------------------------------------------------------------------

select is(pg_temp.most(13), '{"level": "proposes"}'::jsonb, 'T-ITL-SETTINGS-21 a gym that never chose allows everything');
select is(array[pg_temp.most(11), pg_temp.sets_most(11, 'off', 40), pg_temp.most(14), pg_temp.sets_most(14, 'off', 41),
                pg_temp.most(15), pg_temp.sets_most(15, 'off', 42), pg_temp.most(13, 2), pg_temp.sets_most(13, 'off', 43, 1, 2)],
  array['{"error": "42501"}'::jsonb, '{"error": "42501"}', '{"error": "42501"}', '{"error": "42501"}',
        '{"error": "42501"}', '{"error": "42501"}', '{"error": "42501"}', '{"error": "42501"}'],
  'T-ITL-SETTINGS-RLS-07 only its owner reads and sets it: not a coach, not an admin, not the owner next door');
select is(array[pg_temp.sets_most(13, 'loud', 44), pg_temp.sets_most(13, null, 45)],
  array['{"error": "22023", "detail": "[\"level\"]"}'::jsonb, '{"error": "22023", "detail": "[\"level\"]"}'],
  'T-ITL-SETTINGS-22 the maximum is one of the same three');
select is(array[pg_temp.as_owner(11, 'select 1 from intelligence.settings where organization_id is not null'),
                pg_temp.as_owner(13, format('insert into intelligence.settings (organization_id, level) values (%L, %L)', pg_temp.id('002', 2), 'off')),
                pg_temp.as_owner(14, format('insert into intelligence.settings (organization_id, level) values (%L, %L)', pg_temp.id('002', 1), 'off'))],
  array['0', '42501', '42501'],
  'T-ITL-SETTINGS-RLS-08 the policies let no row of a maximum be written by who may not set it');
select is(pg_temp.sets_most(13, 'flags', 46), '{"level": "flags", "replayed": false}'::jsonb,
  'T-ITL-SETTINGS-23 Olga lets the assistant tell her team and propose nothing');
select is(array[pg_temp.as_owner(11, 'select 1 from intelligence.settings where organization_id is not null'),
                pg_temp.as_owner(15, 'select 1 from intelligence.settings where organization_id is not null'),
                pg_temp.as_owner(2, 'select 1 from intelligence.settings where organization_id is not null'),
                pg_temp.as_owner(11, 'update intelligence.settings set level = ''proposes'' where organization_id is not null'),
                pg_temp.as_owner(14, 'delete from intelligence.settings where organization_id is not null'),
                pg_temp.as_owner(13, 'update intelligence.settings set level = ''flags'' where organization_id is not null')],
  array['1', '0', '0', '0', '0', '1'],
  'T-ITL-SETTINGS-RLS-09 whoever is of the gym reads its maximum, nobody else does, and only its owner changes it');
select is(array[pg_temp.sets_most(13, 'flags', 46) -> 'replayed', pg_temp.sets_most(13, 'off', 46, 2) -> 'error',
                to_jsonb(pg_temp.outcome(46)), pg_temp.sets_most(13, 'flags', 47) -> 'replayed', to_jsonb(pg_temp.outcome(47)),
                to_jsonb((select count(*) from intelligence.settings where organization_id = pg_temp.id('002', 1)))],
  array['true'::jsonb, '"23505"', '"200 assistant-maximum-kept"', 'false', '"200 assistant-maximum-unchanged"', '1'],
  'T-ITL-SETTINGS-IDEM-06 her command answers once, its key serves no other level, and the gym has one row');
select is(pg_temp.their_level(12), '{"level": "proposes", "maximum_level": "flags", "effective_level": "flags"}'::jsonb,
  'T-ITL-SETTINGS-24 Dora keeps what she chose and gets what the gym allows');
select is(array[pg_temp.sets_their_level(11, 'proposes', 48), pg_temp.sets_their_level(11, 'flags', 49) -> 'effective_level'],
  array['{"error": "55000", "detail": "above_maximum"}'::jsonb, '"flags"'],
  'T-ITL-SETTINGS-25 Camilo goes down from the maximum of his gym and never above it');
select is(array[pg_temp.sets_most(13, 'off', 50) ->> 'level', pg_temp.gated(1, 'missed-sessions')::text,
                pg_temp.their_level(11)::text],
  array['off', '{"to her": "notice, allowed", "to Camilo": "suppress, level_off"}',
        '{"level": "flags", "maximum_level": "off", "effective_level": "off"}'],
  'T-ITL-SETTINGS-INT-07 a gym switches it off for its whole team, and not for who trains there');
select is(array[pg_temp.sets_most(13, 'proposes', 51) ->> 'level', pg_temp.their_level(11) ->> 'effective_level',
                pg_temp.sets_their_level(11, 'proposes', 52) ->> 'effective_level',
                pg_temp.gated(1, 'missed-sessions') ->> 'to Camilo'],
  array['proposes', 'flags', 'proposes', 'proposal, allowed'],
  'T-ITL-SETTINGS-26 raised again, each one is back at what they had chosen and may go up');

-- ---------------------------------------------------------------------------
-- What a professional mutes about one client (OP-ITL-013)
-- ---------------------------------------------------------------------------

select is(array[pg_temp.mutes_client(11, 1, 'gossip', true, 60), pg_temp.mutes_client(11, 1, 'progress', null, 61)],
  array['{"error": "22023", "detail": "[\"signal_kind\"]"}'::jsonb, '{"error": "22023", "detail": "[\"muted\"]"}'],
  'T-ITL-SETTINGS-27 his mute names one of the six kinds too, and says whether it is set or lifted');
select is(array[pg_temp.client_mutes(11, 1), pg_temp.mutes_client(11, 1, 'missed-sessions', true, 62)],
  array['{"mutes": []}'::jsonb, '{"mutes": ["missed-sessions"], "replayed": false}'],
  'T-ITL-SETTINGS-28 Camilo had muted nothing about Ana, and says «do not tell me about this» of her');
select is(array[pg_temp.gated(1, 'missed-sessions'), pg_temp.gated(1, 'performance-drop')],
  array['{"to her": "notice, allowed", "to Camilo": "suppress, muted"}'::jsonb,
        '{"to her": "suppress, not_for_them", "to Camilo": "proposal, allowed"}'],
  'T-ITL-SETTINGS-INT-08 that kind about her goes quiet for him, she is still told, and the other kinds reach him');
select is(array[pg_temp.client_mutes(12, 1), pg_temp.mutes_client(12, 1, 'progress', true, 63), pg_temp.client_mutes(13, 1),
                pg_temp.client_mutes(11, 2), pg_temp.mutes_client(11, 2, 'progress', true, 64),
                pg_temp.client_mutes(15, 1), pg_temp.mutes_client(15, 1, 'progress', true, 65)],
  array['{"error": "P0002"}'::jsonb, '{"error": "P0002"}', '{"error": "P0002"}', '{"error": "P0002"}', '{"error": "P0002"}',
        '{"error": "42501"}', '{"error": "42501"}'],
  'T-ITL-SETTINGS-RLS-10 only who attends her may: not a colleague, not the owner, not for who is not a client, not from next door');
savepoint covered;
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status, covers_membership_id, accepted_by_person_at, ends_on)
values (pg_temp.id('005', 12), pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), pg_temp.id('003', 12), 'substitute',
  'active', pg_temp.id('003', 11), clock_timestamp(), current_date + 7);
select is(array[pg_temp.client_mutes(12, 1), pg_temp.mutes_client(12, 1, 'missed-sessions', false, 66) -> 'mutes',
                to_jsonb((select count(*) from intelligence.mutes where membership_id = pg_temp.id('003', 11)))],
  array['{"mutes": []}'::jsonb, '[]', '1'],
  'T-ITL-SETTINGS-RLS-11 Dora, covering for him, neither sees nor lifts what Camilo muted');
rollback to savepoint covered;
select is(array[pg_temp.my_mutes(1), pg_temp.mutes(1, 'missed-sessions', true, 67) -> 'mutes',
                pg_temp.mutes(1, 'missed-sessions', false, 68) -> 'mutes', pg_temp.client_mutes(11, 1) -> 'mutes'],
  array['{"mutes": []}'::jsonb, '["missed-sessions"]', '[]', '["missed-sessions"]'],
  'T-ITL-SETTINGS-RLS-12 Ana does not see what he muted about her, and muting and lifting hers leaves his as it was');
select is(array[pg_temp.mutes_client(11, 1, 'missed-sessions', true, 62) -> 'replayed',
                pg_temp.mutes_client(11, 1, 'missed-sessions', false, 62, 2) -> 'error', to_jsonb(pg_temp.outcome(62)),
                pg_temp.mutes_client(11, 1, 'missed-sessions', true, 69) -> 'replayed', to_jsonb(pg_temp.outcome(69)),
                to_jsonb((select count(*) from intelligence.mutes where membership_id = pg_temp.id('003', 11)))],
  array['true'::jsonb, '"23505"', '"200 assistant-signal-muted"', 'false', '"200 assistant-mute-unchanged"', '1'],
  'T-ITL-SETTINGS-IDEM-07 his command answers once, its key serves no other, and it is one row');
select is(array[pg_temp.mutes_client(11, 1, 'missed-sessions', false, 70), to_jsonb(pg_temp.outcome(70)),
                pg_temp.gated(1, 'missed-sessions') -> 'to Camilo', pg_temp.mutes_client(11, 1, 'missed-sessions', false, 71) -> 'mutes',
                to_jsonb(pg_temp.outcome(71))],
  array['{"mutes": [], "replayed": false}'::jsonb, '"200 assistant-signal-unmuted"', '"proposal, allowed"', '[]',
        '"200 assistant-mute-unchanged"'],
  'T-ITL-SETTINGS-29 Camilo lifts it and is told again, and lifting what is not muted changes nothing');

-- ---------------------------------------------------------------------------
-- What stays and what goes (decision 12)
-- ---------------------------------------------------------------------------

select set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', pg_temp.id('001', 2)::text, true),
       set_config('app.request_id', gen_random_uuid()::text, true);
select lives_ok(format($$ select intelligence.withdraw_consent(%L, %L, gen_random_uuid(), decode(repeat('a1', 32), 'hex')) $$,
  pg_temp.id('001', 2), pg_temp.id('0f3', 80)), 'T-ITL-SETTINGS-30 Bea takes back her consent');
select is(array[pg_temp.my_level(2), pg_temp.my_mutes(2)], array['{"level": "off"}'::jsonb, '{"mutes": ["nutrition-gap"]}'],
  'T-ITL-SETTINGS-INT-09 her level and her mutes are her preferences and stay');
select set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', pg_temp.id('001', 2)::text, true),
       set_config('app.request_id', gen_random_uuid()::text, true);
select lives_ok(format($$ select * from identity.erase_my_account(%L, %L, gen_random_uuid(), decode(repeat('a2', 32), 'hex')) $$,
  pg_temp.id('001', 2), pg_temp.id('0f3', 81)), 'T-ITL-SETTINGS-31 Bea erases her account');
select is(array[(select count(*) from intelligence.settings where person_id = pg_temp.id('001', 2)),
                (select count(*) from intelligence.mutes where subject_person_id = pg_temp.id('001', 2))],
  array[0::bigint, 0::bigint], 'T-ITL-SETTINGS-INT-10 and none of it is left');

select * from finish();
rollback;
