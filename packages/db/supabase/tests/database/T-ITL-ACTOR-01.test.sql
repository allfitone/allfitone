-- The assistant is an actor of its own, and it can only read (ADR-057, decision 1; TECH-412).
--
-- Ana trains in Gym A and on her own. She shares what she does with the gym and what she
-- did before, and hides one session from it. Camilo is her coach; Fabio works in the same
-- gym and does not attend her. The assistant reads the history of one movement for Camilo,
-- for Fabio and for Ana herself, and each gets what they could open themselves.
--
--   · The role reaches no table and no domain command: only the reads made for it.
--   · A read asks five things: an open run, the consent, what is shared, the limits, and
--     its line in her access log.
--   · What a person writes in the access log goes on as it was.
--
-- Written before the migration, and seen to fail.
begin;

select plan(41);

insert into identity.people (id, given_name, family_name, contact_email, status)
values
  ('019f5800-0000-7000-8000-000000000001', 'Ana', 'Client', 'ana@example.test', 'active'),
  ('019f5800-0000-7000-8000-000000000002', 'Bruno', 'Client', 'bruno@example.test', 'active'),
  ('019f5800-0000-7000-8000-000000000011', 'Olivia', 'Owner', null, 'active'),
  ('019f5800-0000-7000-8000-000000000012', 'Camilo', 'Coach', null, 'active'),
  ('019f5800-0000-7000-8000-000000000015', 'Fabio', 'Unassigned', null, 'active');

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values ('019f5800-0000-7000-8000-000000000101', 'gym', 'Gym A',
  '{"party_kind":"legal_entity","party_name":"Gym A SAS","purpose":"studio_operations"}');

insert into organizations.organization_memberships (id, organization_id, person_id, status)
values
  ('019f5800-0000-7000-8000-000000000211', '019f5800-0000-7000-8000-000000000101', '019f5800-0000-7000-8000-000000000011', 'active'),
  ('019f5800-0000-7000-8000-000000000212', '019f5800-0000-7000-8000-000000000101', '019f5800-0000-7000-8000-000000000012', 'active'),
  ('019f5800-0000-7000-8000-000000000215', '019f5800-0000-7000-8000-000000000101', '019f5800-0000-7000-8000-000000000015', 'active');
insert into organizations.membership_roles (membership_id, role_code)
values
  ('019f5800-0000-7000-8000-000000000211', 'owner'),
  ('019f5800-0000-7000-8000-000000000212', 'coach'),
  ('019f5800-0000-7000-8000-000000000215', 'coach');

insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
values
  ('019f5800-0000-7000-8000-000000000701', '019f5800-0000-7000-8000-000000000001', '019f5800-0000-7000-8000-000000000101', 'active', clock_timestamp() - interval '30 days');
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status
) values
  ('019f5800-0000-7000-8000-000000000801', '019f5800-0000-7000-8000-000000000701', '019f5800-0000-7000-8000-000000000001',
   '019f5800-0000-7000-8000-000000000101', '019f5800-0000-7000-8000-000000000212', 'holder', 'active');

insert into privacy.scope_definitions (id, scope_code, version_number, status, published_at)
values
  ('019f5800-0000-7000-8000-000000000301', 'relationship_training', 4, 'published', clock_timestamp()),
  ('019f5800-0000-7000-8000-000000000302', 'prior_training_history', 2, 'published', clock_timestamp());

insert into identity.invitations (
  id, organization_id, issued_by_membership_id, channel, contact,
  token_hash, token_key_version, proposal_hash, responsible_party, status, expires_at
) values (
  '019f5800-0000-7000-8000-000000000401', '019f5800-0000-7000-8000-000000000101',
  '019f5800-0000-7000-8000-000000000211', 'email', 'ana@example.test',
  extensions.digest('actor-token', 'sha256'), 1, extensions.digest('actor-proposal', 'sha256'),
  '{"party_kind":"legal_entity","party_name":"Gym A SAS","purpose":"studio_operations"}',
  'completed', clock_timestamp() + interval '7 days'
);
insert into identity.invitation_intents (id, invitation_id, kind, status, proposed_role_code)
values ('019f5800-0000-7000-8000-000000000501', '019f5800-0000-7000-8000-000000000401',
  'service_relationship', 'pending', null);
insert into privacy.invitation_scope_options (
  id, invitation_intent_id, scope_definition_id, scope_code,
  offered_access_level, purpose, presented_snapshot, decision, decided_at
) values
  ('019f5800-0000-7000-8000-000000000601', '019f5800-0000-7000-8000-000000000501',
   '019f5800-0000-7000-8000-000000000301', 'relationship_training', 'read',
   'Follow the training', '{"title":"Training"}'::jsonb, 'accepted', clock_timestamp()),
  ('019f5800-0000-7000-8000-000000000602', '019f5800-0000-7000-8000-000000000501',
   '019f5800-0000-7000-8000-000000000302', 'prior_training_history', 'read',
   'Know the history', '{"title":"History"}'::jsonb, 'accepted', clock_timestamp());

create function pg_temp.share(relationship uuid, grant_id uuid, scope text, level privacy.access_level)
returns void language plpgsql as $$
declare
  subject record;
  option record;
begin
  select person_id, organization_id into subject
  from relationships.service_relationships where id = relationship;
  select id, scope_definition_id into option
  from privacy.invitation_scope_options where scope_code = scope;
  insert into privacy.consent_events (
    id, person_id, relationship_id, organization_id, invitation_scope_option_id,
    scope_definition_id, scope_code, decision, presented_snapshot
  ) values (
    grant_id, subject.person_id, relationship, subject.organization_id, option.id,
    option.scope_definition_id, scope, 'accepted', '{"title":"Shared"}'::jsonb
  );
  insert into privacy.data_grants (
    id, person_id, relationship_id, organization_id, scope_definition_id, scope_code,
    consent_event_id, access_level, purpose
  ) values (
    grant_id, subject.person_id, relationship, subject.organization_id,
    option.scope_definition_id, scope, grant_id, level, 'Follow the training'
  );
end
$$;

select pg_temp.share('019f5800-0000-7000-8000-000000000701', '019f5800-0000-7000-8000-000000000a01', 'relationship_training', 'read');
select pg_temp.share('019f5800-0000-7000-8000-000000000701', '019f5800-0000-7000-8000-000000000a02', 'prior_training_history', 'read');

insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, status)
values ('019f5800-0000-7000-8000-0000000000a1', 'test_strength', 'Press', 'press', 'global', 'published'),
       ('019f5800-0000-7000-8000-0000000000b1', 'test_strength', 'Remo', 'remo', 'global', 'published');

create function pg_temp.trained(id uuid, person uuid, days integer, context uuid, load numeric)
returns void language sql as $$
  insert into execution.executed_sessions (
    id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous,
    context_relationship_id, context_organization_id, started_at, ended_at, timezone,
    execution_status, validation_status, requested_level, achieved_level, capture_source
  ) values (
    id, person, '019c0000-0000-7000-8000-000000000011', '019c0000-0000-7000-8000-000000000031', 1,
    context is null, context, case when context is null then null else '019f5800-0000-7000-8000-000000000101'::uuid end,
    clock_timestamp() - make_interval(days => days), clock_timestamp() - make_interval(days => days) + interval '1 hour',
    'America/Bogota', 'completed', 'valid', 'detailed', 'detailed', 'manual'
  );
  insert into execution.strength_sets (executed_session_id, movement_id, set_order, achieved_reps, load_value, load_unit_code, rpe, kind)
  values (id, '019f5800-0000-7000-8000-0000000000a1', 1, 10, 20, 'kg', null, 'warmup'),
         (id, '019f5800-0000-7000-8000-0000000000a1', 2, 5, load, 'kg', 8, 'normal'),
         (id, '019f5800-0000-7000-8000-0000000000a1', 3, 5, load - 10, 'kg', 7, 'normal'),
         (id, '019f5800-0000-7000-8000-0000000000b1', 4, 5, 300, 'kg', null, 'normal');
$$;

-- E1 inside the relationship; E2 on her own; E3 on her own and hidden from the gym; E4
-- annulled; E5 older than the window she is asked about. E9 is Bruno's.
select pg_temp.trained('019f5800-0000-7000-8000-000000000e01', '019f5800-0000-7000-8000-000000000001', 2, '019f5800-0000-7000-8000-000000000701', 60);
select pg_temp.trained('019f5800-0000-7000-8000-000000000e02', '019f5800-0000-7000-8000-000000000001', 3, null, 70);
select pg_temp.trained('019f5800-0000-7000-8000-000000000e03', '019f5800-0000-7000-8000-000000000001', 4, null, 90);
select pg_temp.trained('019f5800-0000-7000-8000-000000000e04', '019f5800-0000-7000-8000-000000000001', 5, '019f5800-0000-7000-8000-000000000701', 200);
select pg_temp.trained('019f5800-0000-7000-8000-000000000e05', '019f5800-0000-7000-8000-000000000001', 40, null, 50);
select pg_temp.trained('019f5800-0000-7000-8000-000000000e09', '019f5800-0000-7000-8000-000000000002', 2, null, 111);
update execution.executed_sessions
set validation_status = 'annulled', annulled_at = clock_timestamp(), annulment_reason = 'duplicate'
where id = '019f5800-0000-7000-8000-000000000e04';
insert into privacy.session_visibility_denials (id, person_id, executed_session_id, relationship_id, status, denied_at)
values ('019f5800-0000-7000-8000-000000000d03', '019f5800-0000-7000-8000-000000000001',
  '019f5800-0000-7000-8000-000000000e03', '019f5800-0000-7000-8000-000000000701', 'active', clock_timestamp());

insert into intelligence.consent_versions (version) values ('2099-04-01');
insert into intelligence.consents (person_id, text_version)
values ('019f5800-0000-7000-8000-000000000001', '2099-04-01');

-- C1 for Camilo, C2 for Fabio, C3 for Ana herself, C4 for Camilo and over; C5 is about
-- Bruno, who never consented.
insert into intelligence.runs (id, capability, subject_person_id, contract, relationship_id, recipient_membership_id)
values
  ('019f5800-0000-7000-8000-000000000c01', 'signal-response', '019f5800-0000-7000-8000-000000000001', 'signal-response/1',
   '019f5800-0000-7000-8000-000000000701', '019f5800-0000-7000-8000-000000000212'),
  ('019f5800-0000-7000-8000-000000000c02', 'signal-response', '019f5800-0000-7000-8000-000000000001', 'signal-response/1',
   '019f5800-0000-7000-8000-000000000701', '019f5800-0000-7000-8000-000000000215'),
  ('019f5800-0000-7000-8000-000000000c03', 'signal-response', '019f5800-0000-7000-8000-000000000001', 'signal-response/1', null, null),
  ('019f5800-0000-7000-8000-000000000c04', 'signal-response', '019f5800-0000-7000-8000-000000000001', 'signal-response/1',
   '019f5800-0000-7000-8000-000000000701', '019f5800-0000-7000-8000-000000000212'),
  ('019f5800-0000-7000-8000-000000000c05', 'signal-response', '019f5800-0000-7000-8000-000000000002', 'signal-response/1', null, null);
update intelligence.runs set finished_at = clock_timestamp(), outcome = 'unavailable'
where id = '019f5800-0000-7000-8000-000000000c04';

create function pg_temp.act(person uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'person', true);
  perform set_config('app.actor_person_id', person::text, true);
  perform set_config('app.actor_org_id', '', true);
  perform set_config('app.actor_membership_id', '', true);
  perform set_config('app.purpose', '', true);
  perform set_config('app.contract_scope_purpose', '', true);
  perform set_config('app.contract_scope_id', '', true);
  perform set_config('app.contract_scope_token', '', true);
  perform set_config('app.request_id', gen_random_uuid()::text, true);
end
$$;

-- What the service declares at the start of each transaction.
create function pg_temp.assist(run uuid) returns void language plpgsql as $$
begin
  perform pg_temp.act(null);
  perform set_config('app.actor_kind', 'assistant', true);
  perform set_config('app.actor_person_id', '', true);
  perform set_config('app.actor_run_id', coalesce(run::text, ''), true);
end
$$;

create function pg_temp.history(run uuid, weeks integer default 4)
returns jsonb language sql as $$
  select intelligence.read_exercise_history(run, '019f5800-0000-7000-8000-0000000000a1', weeks)
$$;

create function pg_temp.loads(document jsonb) returns numeric[] language sql as $$
  select coalesce(array_agg((seen->>'best_load_kg')::numeric order by (seen->>'best_load_kg')::numeric), '{}')
  from jsonb_array_elements(document->'sessions') as seen
$$;

create function pg_temp.lines(run uuid) returns text[] language sql as $$
  select coalesce(array_agg(coalesce(scope_code, '-') || ':' || result || ':' || purpose order by scope_code), '{}')
  from privacy.access_events where actor_run_id = run
$$;

-- ---------------------------------------------------------------------------
-- The role
-- ---------------------------------------------------------------------------

select is(
  (select array[rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolinherit] from pg_roles where rolname = 'allfit_assistant'),
  array[false, false, false, false, false],
  'T-ITL-ACTOR-01 the role exists and holds no attribute that lifts it over a policy');

select is(
  (select count(*)::integer from pg_auth_members as held
   join pg_roles as member on member.oid = held.member where member.rolname = 'allfit_assistant'),
  0, 'T-ITL-ACTOR-02 it is a member of no other role');

select is(
  (select count(*)::integer from pg_class as relation
   join pg_namespace as space on space.oid = relation.relnamespace
   where relation.relkind in ('r', 'p', 'v', 'm', 'f')
     and space.nspname not in ('pg_catalog', 'information_schema', 'extensions', 'public')
     and space.nspname not like 'pg\_%'
     and not exists (select 1 from pg_depend as part where part.objid = relation.oid and part.deptype = 'e')
     and has_schema_privilege('allfit_assistant', space.oid, 'usage')
     and (has_any_column_privilege('allfit_assistant', relation.oid, 'select, insert, update, references')
          or has_table_privilege('allfit_assistant', relation.oid, 'delete, truncate, trigger'))),
  0, 'T-ITL-ACTOR-03 it holds nothing over any table or view');

select is(
  (select array_agg(space.nspname || '.' || routine.proname order by space.nspname, routine.proname) from pg_proc as routine
   join pg_namespace as space on space.oid = routine.pronamespace
   where space.nspname not in ('pg_catalog', 'information_schema', 'extensions', 'public')
     and space.nspname not like 'pg\_%'
     and not exists (select 1 from pg_depend as part where part.objid = routine.oid and part.deptype = 'e')
     and has_schema_privilege('allfit_assistant', space.oid, 'usage')
     and has_function_privilege('allfit_assistant', routine.oid, 'execute')),
  array['intelligence.begin_run', 'intelligence.claim_subject', 'intelligence.evaluate_claim', 'intelligence.exposure_level',
        'intelligence.finish_run', 'intelligence.inbox_health', 'intelligence.measure_outcomes', 'intelligence.model_for', 'intelligence.model_health',
        'intelligence.purge', 'intelligence.read_adherence', 'intelligence.read_movement_history',
        'intelligence.read_nutrition_days', 'intelligence.read_signal', 'intelligence.read_told', 'intelligence.record_step', 'intelligence.release_claim', 'intelligence.settle_claim',
        'intelligence.sweep_next', 'intelligence.take_census'],
  'T-ITL-ACTOR-04 and of every function of the platform it can execute only its reads, its inbox, its clock and its runs');

-- Only for this transaction: pgTAP lives there, and the read of any movement stands for all
-- of them, which the service calls through `read_movement_history`.
grant usage on schema extensions to allfit_assistant;
grant execute on function intelligence.read_exercise_history(uuid, uuid, integer) to allfit_assistant;
set local role allfit_assistant;
select pg_temp.assist('019f5800-0000-7000-8000-000000000c01');
select throws_ok($$ select count(*) from execution.executed_sessions $$, '42501', null,
  'T-ITL-ACTOR-05 it does not read the sessions');
select throws_ok($$ select count(*) from intelligence.runs $$, '42501', null,
  'T-ITL-ACTOR-06 nor its own runs');
select throws_ok(
  $$ select * from execution.finalize_execution('019f5800-0000-7000-8000-000000000001', '019f5800-0000-7000-8000-000000000e01',
       clock_timestamp(), gen_random_uuid(), gen_random_uuid(), decode(repeat('01', 32), 'hex')) $$,
  '42501', null, 'T-ITL-ACTOR-07 it does not execute a command of a person');
select throws_ok(
  $$ select * from execution.list_authorized_executions('019f5800-0000-7000-8000-000000000012', '019f5800-0000-7000-8000-000000000101',
       '019f5800-0000-7000-8000-000000000001', 10, null, null) $$,
  '42501', null, 'T-ITL-ACTOR-08 nor a read of a professional');
reset role;

-- The identity alone opens nothing either: the commands ask for a person.
set local role allfit_api;
select throws_ok(
  $$ select * from execution.finalize_execution('019f5800-0000-7000-8000-000000000001', '019f5800-0000-7000-8000-000000000e01',
       clock_timestamp(), gen_random_uuid(), gen_random_uuid(), decode(repeat('01', 32), 'hex')) $$,
  '42501', null, 'T-ITL-ACTOR-09 a command refuses the assistant whatever role runs it');
select throws_ok($$ select pg_temp.history('019f5800-0000-7000-8000-000000000c01') $$, '42501', null,
  'T-ITL-ACTOR-10 and the role of the API cannot read as the assistant');
reset role;

-- ---------------------------------------------------------------------------
-- For her professional
-- ---------------------------------------------------------------------------

set local role allfit_assistant;
select pg_temp.assist('019f5800-0000-7000-8000-000000000c01');
select pg_temp.history('019f5800-0000-7000-8000-000000000c01') as for_coach \gset
reset role;

select is(pg_temp.loads(:'for_coach'::jsonb), array[60, 70]::numeric[],
  'T-ITL-ACTOR-11 for her coach it reads what she shares: neither the hidden, the annulled nor the old');

select pg_temp.act('019f5800-0000-7000-8000-000000000012');
set local role allfit_api;
select array_agg(id order by id) as coach_sees from execution.list_authorized_executions(
  '019f5800-0000-7000-8000-000000000012', '019f5800-0000-7000-8000-000000000101',
  '019f5800-0000-7000-8000-000000000001', 50, null, null)
where started_at > clock_timestamp() - interval '28 days' \gset
reset role;
select is(
  (select array_agg((seen->>'session_id')::uuid order by seen->>'session_id')
   from jsonb_array_elements(:'for_coach'::jsonb->'sessions') as seen),
  :'coach_sees'::uuid[],
  'T-ITL-ACTOR-12 session by session, exactly what the coach opens in Studio');

select is(
  (select seen - 'session_id' - 'trained_on' from jsonb_array_elements(:'for_coach'::jsonb->'sessions') as seen
   where seen->>'session_id' = '019f5800-0000-7000-8000-000000000e01'),
  '{"sets": 2, "best_load_kg": 60, "best_reps": 5, "top_rpe": 8}'::jsonb,
  'T-ITL-ACTOR-13 worked-out figures of that movement, the warm-up left out');

select is(
  pg_temp.lines('019f5800-0000-7000-8000-000000000c01'),
  array['prior_training_history:allowed:assistant_for_professional', 'relationship_training:allowed:assistant_for_professional'],
  'T-ITL-ACTOR-14 the read is written down under each category it used');

-- She stops sharing what she did on her own.
savepoint sharing;
update privacy.data_grants set status = 'revoked', revoked_at = clock_timestamp()
where id = '019f5800-0000-7000-8000-000000000a02';
set local role allfit_assistant;
select pg_temp.assist('019f5800-0000-7000-8000-000000000c01');
select is(pg_temp.loads(pg_temp.history('019f5800-0000-7000-8000-000000000c01')), array[60]::numeric[],
  'T-ITL-ACTOR-15 without that permission, only what was done inside the relationship');
reset role;
update privacy.data_grants set status = 'revoked', revoked_at = clock_timestamp()
where id = '019f5800-0000-7000-8000-000000000a01';
set local role allfit_assistant;
select pg_temp.assist('019f5800-0000-7000-8000-000000000c01');
select is(pg_temp.history('019f5800-0000-7000-8000-000000000c01'), '{"outcome": "not_available"}'::jsonb,
  'T-ITL-ACTOR-16 and with nothing shared, «not available»');
reset role;
select ok(
  '-:denied:assistant_for_professional' = any (pg_temp.lines('019f5800-0000-7000-8000-000000000c01')),
  'T-ITL-ACTOR-17 which is written down as refused');
rollback to savepoint sharing;

set local role allfit_assistant;
select pg_temp.assist('019f5800-0000-7000-8000-000000000c02');
select is(pg_temp.history('019f5800-0000-7000-8000-000000000c02'), '{"outcome": "not_available"}'::jsonb,
  'T-ITL-ACTOR-18 for somebody of the same gym who does not attend her, nothing');
reset role;
select is(pg_temp.lines('019f5800-0000-7000-8000-000000000c02'), array['-:denied:assistant_for_professional'],
  'T-ITL-ACTOR-19 and the attempt stays in her log');

savepoint attending;
update relationships.relationship_professional_assignments
set status = 'ended', valid_to = clock_timestamp()
where id = '019f5800-0000-7000-8000-000000000801';
set local role allfit_assistant;
select pg_temp.assist('019f5800-0000-7000-8000-000000000c01');
select is(pg_temp.history('019f5800-0000-7000-8000-000000000c01'), '{"outcome": "not_available"}'::jsonb,
  'T-ITL-ACTOR-20 a coach who stops attending her stops receiving, with the run still open');
reset role;
rollback to savepoint attending;

-- ---------------------------------------------------------------------------
-- For herself
-- ---------------------------------------------------------------------------

set local role allfit_assistant;
select pg_temp.assist('019f5800-0000-7000-8000-000000000c03');
select is(pg_temp.loads(pg_temp.history('019f5800-0000-7000-8000-000000000c03')), array[60, 70, 90]::numeric[],
  'T-ITL-ACTOR-21 for herself it reads all of hers, the one hidden from the gym too, and none of Bruno''s');
select is(pg_temp.loads(pg_temp.history('019f5800-0000-7000-8000-000000000c03', 12)), array[50, 60, 70, 90]::numeric[],
  'T-ITL-ACTOR-22 and as far back as it is asked');
reset role;
select is(pg_temp.lines('019f5800-0000-7000-8000-000000000c03'),
  array['-:allowed:assistant_for_person', '-:allowed:assistant_for_person'],
  'T-ITL-ACTOR-23 each read has its line, under no permission because none was needed');

-- ---------------------------------------------------------------------------
-- What closes it
-- ---------------------------------------------------------------------------

set local role allfit_assistant;
select pg_temp.assist('019f5800-0000-7000-8000-000000000c04');
select throws_ok($$ select pg_temp.history('019f5800-0000-7000-8000-000000000c04') $$, '42501', null,
  'T-ITL-ACTOR-24 a run that is over reads nothing');
select pg_temp.assist('019f5800-0000-7000-8000-000000000c05');
select throws_ok($$ select pg_temp.history('019f5800-0000-7000-8000-000000000c05') $$, '42501', null,
  'T-ITL-ACTOR-25 nor does one about a person who has not consented');
select pg_temp.assist('019f5800-0000-7000-8000-000000000c03');
select throws_ok($$ select pg_temp.history('019f5800-0000-7000-8000-000000000c01') $$, '42501', null,
  'T-ITL-ACTOR-26 a transaction reads for the run it declared and no other');
select pg_temp.assist(null);
select throws_ok($$ select pg_temp.history(null) $$, '42501', null,
  'T-ITL-ACTOR-27 with no run there is no read');
select pg_temp.assist('019f5800-0000-7000-8000-000000000c01');
select set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', '019f5800-0000-7000-8000-000000000001', true);
select throws_ok($$ select pg_temp.history('019f5800-0000-7000-8000-000000000c01') $$, '42501', null,
  'T-ITL-ACTOR-28 saying it is a person does not open it');
select pg_temp.assist('019f5800-0000-7000-8000-000000000c01');
select throws_ok($$ select pg_temp.history('019f5800-0000-7000-8000-000000000c01', 0) $$, '22023', null,
  'T-ITL-ACTOR-29 it reads one week at least');
select throws_ok($$ select pg_temp.history('019f5800-0000-7000-8000-000000000c01', 13) $$, '22023', null,
  'T-ITL-ACTOR-30 and twelve at most');
select set_config('app.request_id', '', true);
select throws_ok($$ select pg_temp.history('019f5800-0000-7000-8000-000000000c01') $$, '22023', null,
  'T-ITL-ACTOR-31 a read that cannot be written down does not happen');
reset role;

savepoint consenting;
update intelligence.consents set ended_at = clock_timestamp(), end_reason = 'withdrawn'
where person_id = '019f5800-0000-7000-8000-000000000001';
set local role allfit_assistant;
select pg_temp.assist('019f5800-0000-7000-8000-000000000c01');
select throws_ok($$ select pg_temp.history('019f5800-0000-7000-8000-000000000c01') $$, '42501', null,
  'T-ITL-ACTOR-32 withdrawing the consent closes the runs that were open');
reset role;
rollback to savepoint consenting;

-- Behind the reads: the rule Studio uses answers the assistant «read», and never more.
select pg_temp.assist('019f5800-0000-7000-8000-000000000c01');
set local role allfit_owner;
select is(
  array[access_control.can_access('019f5800-0000-7000-8000-000000000701', 'relationship_training', 'read'),
        access_control.can_access('019f5800-0000-7000-8000-000000000701', 'relationship_training', 'contribute'),
        access_control.can_access('019f5800-0000-7000-8000-000000000701', 'health_context', 'read')],
  array[true, false, false],
  'T-ITL-ACTOR-33 it may read what is shared, change nothing, and read nothing else');
select is(
  (select count(*)::integer from execution.executed_sessions), 0,
  'T-ITL-ACTOR-34 for a professional no session is seen outside the screening');
reset role;

-- ---------------------------------------------------------------------------
-- Her access log
-- ---------------------------------------------------------------------------

select pg_temp.act('019f5800-0000-7000-8000-000000000001');
set local role allfit_api;
select results_eq(
  $$ select distinct actor_kind, actor_display_name, organization_display_name, scope_code, scope_version, purpose, result
     from privacy.list_my_access_events('019f5800-0000-7000-8000-000000000001', null, 50, null, null)
     where actor_kind = 'assistant' order by scope_code nulls last, result, purpose $$,
  $$ values
     ('assistant', null::text, 'Gym A', 'prior_training_history', 2, 'assistant_for_professional', 'allowed'),
     ('assistant', null, 'Gym A', 'relationship_training', 4, 'assistant_for_professional', 'allowed'),
     ('assistant', null, null, null, null, 'assistant_for_person', 'allowed'),
     ('assistant', null, 'Gym A', null, null, 'assistant_for_professional', 'denied') $$,
  'T-ITL-ACTOR-35 she sees each read of the assistant: for whom, under what category, and if it was refused');
select results_eq(
  $$ select distinct actor_kind, actor_display_name, purpose
     from privacy.list_my_access_events('019f5800-0000-7000-8000-000000000001', null, 50, null, null)
     where actor_kind <> 'assistant' $$,
  $$ values ('professional', 'Camilo Coach', null::text) $$,
  'T-ITL-ACTOR-36 and those of her coach as before, by name');
reset role;

select throws_ok(
  $$ insert into privacy.access_events (subject_person_id, resource, purpose, result, request_id, access_mode)
     values ('019f5800-0000-7000-8000-000000000001', 'execution.executed_sessions', 'nobody', 'allowed', gen_random_uuid(), 'live') $$,
  '23514', null, 'T-ITL-ACTOR-37 a line in the log has an author');
select throws_ok(
  $$ insert into privacy.access_events (actor_person_id, actor_run_id, subject_person_id, resource, purpose, result, request_id, access_mode)
     values ('019f5800-0000-7000-8000-000000000012', '019f5800-0000-7000-8000-000000000c01', '019f5800-0000-7000-8000-000000000001',
       'execution.executed_sessions', 'both', 'allowed', gen_random_uuid(), 'live') $$,
  '23514', null, 'T-ITL-ACTOR-38 and never two');

-- ---------------------------------------------------------------------------
-- A run says for whom it is
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ insert into intelligence.runs (id, capability, actor_person_id, subject_person_id, contract)
     values (gen_random_uuid(), 'signal-response', '019f5800-0000-7000-8000-000000000012', '019f5800-0000-7000-8000-000000000001', 'signal-response/1') $$,
  '23514', null, 'T-ITL-ACTOR-39 a run of the assistant has no person as its author');
select throws_ok(
  $$ insert into intelligence.runs (id, capability, subject_person_id, contract, relationship_id, recipient_membership_id)
     values (gen_random_uuid(), 'signal-response', '019f5800-0000-7000-8000-000000000002', 'signal-response/1',
       '019f5800-0000-7000-8000-000000000701', '019f5800-0000-7000-8000-000000000212') $$,
  '23503', null, 'T-ITL-ACTOR-40 nor a relationship that is not of the person it is about');
select throws_ok(
  $$ update intelligence.runs set recipient_membership_id = '019f5800-0000-7000-8000-000000000215', outcome = 'unavailable',
       finished_at = clock_timestamp() where id = '019f5800-0000-7000-8000-000000000c01' $$,
  '42501', null, 'T-ITL-ACTOR-41 and it does not change hands');

select * from finish();
rollback;
