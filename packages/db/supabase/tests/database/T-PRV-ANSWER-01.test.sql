-- T-PRV-ANSWER-01 — she answers what a gym asks of her (TECH-452).
--
-- OP-PRV-028 and OP-PRV-029 from Space. What must hold:
--   · she lists what waits for her answer, with the wording she decides on and what she
--     shares today — never anybody else's;
--   · she answers each category on its own, and only she does;
--   · a yes to a higher level raises the grant she already has: the same grant, in force
--     since the day she first shared, now standing on her new answer;
--   · a yes to a category she did not share opens a grant; a no opens and closes nothing;
--   · declining a raise does not read as no longer sharing;
--   · every answer is kept against the option it answered, and a yes is final
--     (a no that becomes a yes is `T-PRV-ANSWER-33`);
--   · a lapsed request, or one of a relationship that ended, cannot be answered.
--
-- The scope versions are 901 and up so this runs beside scopes a local seed published.
-- Written before the migration and watched failing.

begin;

select plan(32);

insert into identity.people (id, given_name, family_name, status)
values
  ('019e5300-0000-7000-8000-000000000001', 'Ana', 'Alvarez', 'active'),
  ('019e5300-0000-7000-8000-000000000002', 'Bea', 'Beltrán', 'active'),
  ('019e5300-0000-7000-8000-000000000003', 'Dora', 'Díaz', 'active'),
  ('019e5300-0000-7000-8000-000000000004', 'Eva', 'Echeverri', 'active'),
  ('019e5300-0000-7000-8000-000000000005', 'Fany', 'Franco', 'active'),
  ('019e5300-0000-7000-8000-000000000011', 'Laura', 'Gómez', 'active');

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values ('019e5300-0000-7000-8000-000000000101', 'gym', 'Allfit Gym',
  '{"party_kind":"legal_entity","party_name":"Allfit Gym SAS","purpose":"studio_operations"}');

insert into organizations.organization_memberships (id, organization_id, person_id, status)
values ('019e5300-0000-7000-8000-000000000211', '019e5300-0000-7000-8000-000000000101',
        '019e5300-0000-7000-8000-000000000011', 'active');
-- Only a coach attends a client, so Laura owns the gym and coaches.
insert into organizations.membership_roles (membership_id, role_code)
values ('019e5300-0000-7000-8000-000000000211', 'owner'),
       ('019e5300-0000-7000-8000-000000000211', 'coach');

insert into privacy.scope_definitions (id, scope_code, version_number, status, published_at)
values ('019e5300-0000-7000-8000-000000000301', 'relationship_training', 901, 'draft', null),
       ('019e5300-0000-7000-8000-000000000302', 'body_progress', 901, 'published', clock_timestamp()),
       ('019e5300-0000-7000-8000-000000000303', 'nutrition_intake', 901, 'published', clock_timestamp()),
       ('019e5300-0000-7000-8000-000000000304', 'health_context', 901, 'published', clock_timestamp());

-- IX-06: only training admits `contribute`. A rule is written while its version is a draft.
insert into privacy.scope_resource_rules (
  scope_definition_id, resource, field, data_classification_code, max_action
) values ('019e5300-0000-7000-8000-000000000301', 'planning.program_assignments', '*', 'training', 'contribute');
update privacy.scope_definitions
   set status = 'published', published_at = clock_timestamp()
 where id = '019e5300-0000-7000-8000-000000000301';

create function pg_temp.act(person uuid, email text default '') returns void
language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'person', true);
  perform set_config('app.actor_person_id', person::text, true);
  perform set_config('app.actor_org_id', '', true);
  perform set_config('app.actor_membership_id', '', true);
  perform set_config('app.actor_verified_email', email, true);
  perform set_config('app.request_id', gen_random_uuid()::text, true);
end
$$;

-- The SQLSTATE and detail a statement fails with, so a refusal is asserted by its reason.
create function pg_temp.failure(statement text) returns text
language plpgsql as $$
declare
  state text;
  detail text;
begin
  execute statement;
  return 'no error';
exception when others then
  get stacked diagnostics state = returned_sqlstate, detail = pg_exception_detail;
  return state || ' ' || coalesce(detail, '');
end
$$;

-- Laura invites a person, who accepts sharing her training to be read; Laura attends her.
create function pg_temp.become_client(person uuid, email text, offer jsonb, answer jsonb)
returns uuid language plpgsql as $$
declare
  token bytea := extensions.digest('token-' || email, 'sha256');
  made uuid;
begin
  perform pg_temp.act('019e5300-0000-7000-8000-000000000011');
  perform identity.issue_client_invitation(
    '019e5300-0000-7000-8000-000000000011', '019e5300-0000-7000-8000-000000000101',
    'email', email, offer, token, 1::smallint, gen_random_uuid(), extensions.uuid_generate_v7(),
    extensions.digest('issue-' || email, 'sha256'));
  perform pg_temp.act(person, email);
  perform identity.decide_client_invitation(
    person, token,
    (select intent.id from identity.invitation_intents as intent
     join identity.invitations as invitation on invitation.id = intent.invitation_id
     where invitation.contact = email),
    'accepted', answer, gen_random_uuid(), gen_random_uuid(),
    extensions.digest('decide-' || email, 'sha256'));
  select id into made from relationships.service_relationships
  where person_id = person and organization_id = '019e5300-0000-7000-8000-000000000101';
  insert into relationships.relationship_professional_assignments (
    relationship_id, person_id, organization_id, membership_id, kind, status
  ) values (made, person, '019e5300-0000-7000-8000-000000000101',
            '019e5300-0000-7000-8000-000000000211', 'holder', 'active');
  return made;
end
$$;

-- Laura asks one relationship for some options, and the request's id comes back.
create function pg_temp.ask(relationship uuid, options jsonb) returns uuid
language plpgsql as $$
declare
  answer jsonb;
begin
  perform pg_temp.act('019e5300-0000-7000-8000-000000000011');
  select result into answer from privacy.request_scopes(
    '019e5300-0000-7000-8000-000000000011', '019e5300-0000-7000-8000-000000000101',
    relationship, options, gen_random_uuid(), gen_random_uuid(),
    extensions.digest(gen_random_uuid()::text, 'sha256'));
  return (answer ->> 'id')::uuid;
end
$$;

-- She answers a request; each call is a new command.
create function pg_temp.answer(person uuid, request uuid, decisions jsonb)
returns table (status text, granted text[]) language plpgsql as $$
begin
  perform pg_temp.act(person);
  return query
  select decided.status, decided.granted_scope_codes
  from privacy.decide_my_scope_request(
    person, request, decisions, gen_random_uuid(), gen_random_uuid(),
    extensions.digest(gen_random_uuid()::text, 'sha256')) as decided;
end
$$;

\set training_read '[{"scope_code":"relationship_training","access_level":"read","purpose":"Entrenar","presented_snapshot":{"display_name":"Entrenamiento"}}]'
\set training_yes '{"relationship_training":"accepted"}'

select pg_temp.become_client('019e5300-0000-7000-8000-000000000001', 'ana@example.test',
  '[{"scope_code":"relationship_training","access_level":"read","purpose":"Entrenar","presented_snapshot":{"display_name":"Entrenamiento"}},
    {"scope_code":"body_progress","access_level":"read","purpose":"Seguimiento","presented_snapshot":{"display_name":"Medidas"}}]'::jsonb,
  '{"relationship_training":"accepted","body_progress":"accepted"}'::jsonb) as ana \gset
select pg_temp.become_client('019e5300-0000-7000-8000-000000000002', 'bea@example.test',
  :'training_read'::jsonb, :'training_yes'::jsonb) as bea \gset
select pg_temp.become_client('019e5300-0000-7000-8000-000000000003', 'dora@example.test',
  :'training_read'::jsonb, :'training_yes'::jsonb) as dora \gset
select pg_temp.become_client('019e5300-0000-7000-8000-000000000004', 'eva@example.test',
  :'training_read'::jsonb, :'training_yes'::jsonb) as eva \gset
select pg_temp.become_client('019e5300-0000-7000-8000-000000000005', 'fany@example.test',
  :'training_read'::jsonb, :'training_yes'::jsonb) as fany \gset

select id as ana_training, granted_at as ana_granted_at, consent_event_id as ana_first_answer
from privacy.data_grants
where relationship_id = :'ana'::uuid and scope_code = 'relationship_training' \gset

select pg_temp.ask(:'ana',
  '[{"scope_code":"relationship_training","access_level":"contribute"},
    {"scope_code":"nutrition_intake","access_level":"read"},
    {"scope_code":"health_context","access_level":"read"}]') as ana_request \gset

-- ------------------------------------------------------------------ what waits for her

select pg_temp.act('019e5300-0000-7000-8000-000000000001');

select is(
  (select array[scope_request_id::text, relationship_id::text, organization_name,
                (expires_at > clock_timestamp())::text]
   from privacy.list_my_scope_requests('019e5300-0000-7000-8000-000000000001')),
  array[:'ana_request', :'ana', 'Allfit Gym', 'true'],
  'T-PRV-ANSWER-01 she sees the request that waits for her, and the gym that makes it');

select is(
  (select array_agg((option ->> 'scope_code') || ':' || (option ->> 'offered_access_level') || ':' ||
                    coalesce(option ->> 'shared_access_level', '-') order by option ->> 'scope_code')
   from privacy.list_my_scope_requests('019e5300-0000-7000-8000-000000000001') as request,
        jsonb_array_elements(request.options) as option),
  array['health_context:read:-', 'nutrition_intake:read:-', 'relationship_training:contribute:read'],
  'T-PRV-ANSWER-02 each category with the level asked and what she shares today');

select is(
  (select array[option ->> 'purpose', option -> 'presented_snapshot' ->> 'display_name',
                option -> 'presented_snapshot' ->> 'description']
   from privacy.list_my_scope_requests('019e5300-0000-7000-8000-000000000001') as request,
        jsonb_array_elements(request.options) as option
   where option ->> 'scope_code' = 'nutrition_intake'),
  (select array[presentation.default_purpose, presentation.display_name, presentation.description]
   from privacy.scope_presentations as presentation where presentation.scope_code = 'nutrition_intake'),
  'T-PRV-ANSWER-03 in the wording the request froze');

select pg_temp.act('019e5300-0000-7000-8000-000000000002');

select throws_ok(
  $$ select * from privacy.list_my_scope_requests('019e5300-0000-7000-8000-000000000001') $$,
  '42501', null,
  'T-PRV-ANSWER-04 nobody else lists hers');

select is(
  (select count(*)::integer from privacy.list_my_scope_requests('019e5300-0000-7000-8000-000000000002')),
  0,
  'T-PRV-ANSWER-05 and listing one''s own never returns hers');

select is(
  pg_temp.failure(format($q$select * from pg_temp.answer('019e5300-0000-7000-8000-000000000002', %L,
    '{"relationship_training":"accepted"}')$q$, :'ana_request')),
  'P0002 ',
  'T-PRV-ANSWER-06 nobody else answers hers, and is not told it exists');

-- ------------------------------------------------------------------ answering

select is(
  pg_temp.failure(format($q$select * from pg_temp.answer('019e5300-0000-7000-8000-000000000001', %L,
    '{"relationship_training":"accepted","body_progress":"accepted"}')$q$, :'ana_request')),
  '22023 ["scopes"]',
  'T-PRV-ANSWER-07 an answer names only what was asked');

select is(
  pg_temp.failure(format($q$select * from pg_temp.answer('019e5300-0000-7000-8000-000000000001', %L,
    '{"relationship_training":"maybe"}')$q$, :'ana_request')),
  '22023 ["scopes"]',
  'T-PRV-ANSWER-08 and each answer is a yes or a no');

select pg_temp.act('019e5300-0000-7000-8000-000000000001');
select is(
  (select array[status, array_to_string(granted_scope_codes, '+'), replayed::text]
   from privacy.decide_my_scope_request(
     '019e5300-0000-7000-8000-000000000001', :'ana_request'::uuid,
     '{"relationship_training":"accepted","nutrition_intake":"accepted","health_context":"rejected"}'::jsonb,
     '019e5300-0000-7000-8000-000000000f01', '019e5300-0000-7000-8000-000000000f02',
     extensions.digest('ana-answers', 'sha256'))),
  array['decided', 'nutrition_intake+relationship_training', 'false'],
  'T-PRV-ANSWER-09 she answers each category on its own');

select is(
  (select array[id::text, access_level::text, status::text, (granted_at = :'ana_granted_at'::timestamptz)::text]
   from privacy.data_grants
   where relationship_id = :'ana'::uuid and scope_code = 'relationship_training'),
  array[:'ana_training', 'contribute', 'active', 'true'],
  'T-PRV-ANSWER-10 her yes to a higher level raises the grant she had: the same one, since the same day');

select is(
  (select array[(consent.id <> :'ana_first_answer'::uuid)::text, consent.decision::text,
                (consent.scope_request_option_id is not null)::text,
                (consent.invitation_scope_option_id is null)::text]
   from privacy.data_grants as grant_row
   join privacy.consent_events as consent on consent.id = grant_row.consent_event_id
   where grant_row.id = :'ana_training'::uuid),
  array['true', 'accepted', 'true', 'true'],
  'T-PRV-ANSWER-11 and it now stands on the answer she just gave');

select is(
  (select array[grant_row.access_level::text, grant_row.status::text,
                (grant_row.purpose = presentation.default_purpose)::text]
   from privacy.data_grants as grant_row
   join privacy.scope_presentations as presentation on presentation.scope_code = grant_row.scope_code
   where grant_row.relationship_id = :'ana'::uuid and grant_row.scope_code = 'nutrition_intake'),
  array['read', 'active', 'true'],
  'T-PRV-ANSWER-12 her yes to a category she did not share opens a grant at the level asked');

select is(
  array[(select count(*)::integer from privacy.data_grants
         where relationship_id = :'ana'::uuid and scope_code = 'health_context'),
        (select count(*)::integer from privacy.consent_events
         where relationship_id = :'ana'::uuid and scope_code = 'health_context' and decision = 'rejected')],
  array[0, 1],
  'T-PRV-ANSWER-13 her no opens nothing, and is kept as her answer');

select is(
  (select array_agg(option.scope_code || ':' || option.decision::text order by option.scope_code)
   from privacy.scope_request_options as option
   join privacy.consent_events as consent on consent.scope_request_option_id = option.id
   where option.scope_request_id = :'ana_request'::uuid),
  array['health_context:rejected', 'nutrition_intake:accepted', 'relationship_training:accepted'],
  'T-PRV-ANSWER-14 every answer is kept against the option it answered');

select is(
  (select array_agg(scope_code || ':' || decision || ':' || coalesce(grant_status, '-') || ':' ||
                    coalesce(access_level, '-') order by scope_code)
   from privacy.list_my_consents('019e5300-0000-7000-8000-000000000001')),
  array['body_progress:accepted:active:read', 'health_context:rejected:-:-',
        'nutrition_intake:accepted:active:read', 'relationship_training:accepted:active:contribute'],
  'T-PRV-ANSWER-15 what she shares reads as she left it');

select is(
  (select array[status, replayed::text]
   from privacy.decide_my_scope_request(
     '019e5300-0000-7000-8000-000000000001', :'ana_request'::uuid,
     '{"relationship_training":"accepted","nutrition_intake":"accepted","health_context":"rejected"}'::jsonb,
     '019e5300-0000-7000-8000-000000000f01', '019e5300-0000-7000-8000-000000000f03',
     extensions.digest('ana-answers', 'sha256'))),
  array['decided', 'true'],
  'T-PRV-ANSWER-16 the same command twice answers once');

select is(
  (select count(*)::integer from privacy.consent_events
   where relationship_id = :'ana'::uuid and scope_request_option_id is not null),
  3,
  'T-PRV-ANSWER-17 and writes nothing twice');

select is(
  pg_temp.failure(format($q$select * from pg_temp.answer('019e5300-0000-7000-8000-000000000001', %L,
    '{"nutrition_intake":"rejected"}')$q$, :'ana_request')),
  '23514 ',
  'T-PRV-ANSWER-18 a yes is final');

select pg_temp.act('019e5300-0000-7000-8000-000000000001');
select is(
  (select array_agg(status) from privacy.list_my_scope_requests('019e5300-0000-7000-8000-000000000001')),
  array['decided'],
  'T-PRV-ANSWER-19 once answered it no longer waits: it reads as answered while her no may change');

select is(
  (select array[(event.payload -> 'accepted_scope_codes')::text, (event.payload -> 'rejected_scope_codes')::text,
                event.payload ->> 'relationship_id']
   from system.outbox_events as event
   where event.event_type = 'privacy.scope_request_decided.v1'
     and event.aggregate_id = :'ana_request'::uuid),
  array['["nutrition_intake", "relationship_training"]', '["health_context"]', :'ana'],
  'T-PRV-ANSWER-20 her answer is announced by its categories');

select is(
  (select count(*)::integer from planning.require_training_grant(:'ana'::uuid, 'contribute')),
  1,
  'T-PRV-ANSWER-21 the gym may now give her a program');

select pg_temp.act('019e5300-0000-7000-8000-000000000011');
select privacy.read_scope_requests(
  '019e5300-0000-7000-8000-000000000011', '019e5300-0000-7000-8000-000000000101', :'ana') as state \gset

select is(
  array[jsonb_typeof(:'state'::jsonb -> 'pending'), :'state'::jsonb -> 'last_answered' ->> 'status',
        (select string_agg((option ->> 'scope_code') || ':' || (option ->> 'decision'), ' ' order by option ->> 'scope_code')
         from jsonb_array_elements(:'state'::jsonb -> 'last_answered' -> 'options') as option)],
  array['null', 'decided',
        'health_context:rejected nutrition_intake:accepted relationship_training:accepted'],
  'T-PRV-ANSWER-22 and reads what she answered to each');

-- ------------------------------------------------------------------ a no changes nothing

select id as bea_training, consent_event_id as bea_first_answer from privacy.data_grants
where relationship_id = :'bea'::uuid and scope_code = 'relationship_training' \gset
select pg_temp.ask(:'bea', '[{"scope_code":"relationship_training","access_level":"contribute"}]') as bea_request \gset

select is(
  (select array[status, coalesce(array_to_string(granted, '+'), '')]
   from pg_temp.answer('019e5300-0000-7000-8000-000000000002', :'bea_request', '{"relationship_training":"rejected"}')),
  array['decided', ''],
  'T-PRV-ANSWER-23 she declines the higher level');

select is(
  (select array[id::text, access_level::text, status::text, consent_event_id::text]
   from privacy.data_grants
   where relationship_id = :'bea'::uuid and scope_code = 'relationship_training'),
  array[:'bea_training', 'read', 'active', :'bea_first_answer'],
  'T-PRV-ANSWER-24 and what she shares stays exactly as it was');

select pg_temp.act('019e5300-0000-7000-8000-000000000002');
select is(
  (select array_agg(scope_code || ':' || decision || ':' || coalesce(grant_status, '-') || ':' ||
                    coalesce(access_level, '-') order by scope_code)
   from privacy.list_my_consents('019e5300-0000-7000-8000-000000000002')),
  array['relationship_training:accepted:active:read'],
  'T-PRV-ANSWER-25 declining a raise does not read as no longer sharing');

select is(
  pg_temp.failure(format($q$select pg_temp.ask(%L,
    '[{"scope_code":"relationship_training","access_level":"contribute"}]')$q$, :'bea')),
  'AF429 relationship_training',
  'T-PRV-ANSWER-26 and the gym waits thirty days before asking her the same');

-- ------------------------------------------------------------------ what moved meanwhile

-- Dora takes her training back while a raise waits, then says yes to what she was shown.
select id as dora_training from privacy.data_grants
where relationship_id = :'dora'::uuid and scope_code = 'relationship_training' \gset
select pg_temp.ask(:'dora', '[{"scope_code":"relationship_training","access_level":"contribute"}]') as dora_request \gset
select pg_temp.act('019e5300-0000-7000-8000-000000000003');
select count(*) from privacy.revoke_my_grant(
  '019e5300-0000-7000-8000-000000000003', :'dora_training'::uuid,
  gen_random_uuid(), gen_random_uuid(), extensions.digest('dora-takes-it-back', 'sha256'));
select count(*) from pg_temp.answer('019e5300-0000-7000-8000-000000000003', :'dora_request',
  '{"relationship_training":"accepted"}');

select is(
  (select array_agg(status::text || ':' || access_level::text || ':' || (id = :'dora_training'::uuid)::text
                    order by created_at)
   from privacy.data_grants
   where relationship_id = :'dora'::uuid and scope_code = 'relationship_training'),
  array['revoked:read:true', 'active:contribute:false'],
  'T-PRV-ANSWER-27 a grant she took back stays closed: her yes opens a new one');

-- Eva never answers: eight days later the request lapsed.
select pg_temp.ask(:'eva', '[{"scope_code":"relationship_training","access_level":"contribute"}]') as eva_request \gset
update privacy.scope_requests
   set created_at = created_at - interval '8 days', expires_at = expires_at - interval '8 days'
 where id = :'eva_request'::uuid;

select pg_temp.act('019e5300-0000-7000-8000-000000000004');
select is(
  (select count(*)::integer from privacy.list_my_scope_requests('019e5300-0000-7000-8000-000000000004')),
  0,
  'T-PRV-ANSWER-28 a lapsed request no longer waits for her');

select is(
  pg_temp.failure(format($q$select * from pg_temp.answer('019e5300-0000-7000-8000-000000000004', %L,
    '{"relationship_training":"accepted"}')$q$, :'eva_request')),
  '23514 ',
  'T-PRV-ANSWER-29 and cannot be answered');

-- Fany leaves the gym with a request waiting.
select pg_temp.ask(:'fany', '[{"scope_code":"relationship_training","access_level":"contribute"}]') as fany_request \gset
update relationships.service_relationships
   set status = 'terminated', ended_at = clock_timestamp(), ended_reason = 'person_request', ended_by_kind = 'person'
 where id = :'fany'::uuid;

select pg_temp.act('019e5300-0000-7000-8000-000000000005');
select is(
  array[(select count(*)::integer from privacy.list_my_scope_requests('019e5300-0000-7000-8000-000000000005'))::text,
        pg_temp.failure(format($q$select * from pg_temp.answer('019e5300-0000-7000-8000-000000000005', %L,
          '{"relationship_training":"accepted"}')$q$, :'fany_request'))],
  array['0', '55000 '],
  'T-PRV-ANSWER-30 a relationship that ended asks her nothing more');

-- ------------------------------------------------------------------ the rules underneath

select throws_ok(
  format($q$update privacy.scope_request_options set decision = 'accepted'
     where scope_request_id = %L and scope_code = 'health_context'$q$, :'ana_request'),
  '23514', null,
  'T-PRV-ANSWER-31 an answered option cannot change');

select ok(
  has_function_privilege('allfit_api', 'privacy.list_my_scope_requests(uuid)', 'execute')
  and has_function_privilege('allfit_api', 'privacy.decide_my_scope_request(uuid,uuid,jsonb,uuid,uuid,bytea)', 'execute')
  and not exists (
    select 1 from pg_proc as fn, aclexplode(fn.proacl) as acl
    where fn.oid in ('privacy.list_my_scope_requests(uuid)'::regprocedure,
                     'privacy.decide_my_scope_request(uuid,uuid,jsonb,uuid,uuid,bytea)'::regprocedure)
      and acl.grantee = 0)
  and exists (
    select 1 from pg_constraint
    where conrelid = 'privacy.consent_events'::regclass and conname = 'ck_consent_events_origin'),
  'T-PRV-ANSWER-32 only the runtime role runs them, and an answer has exactly one origin');

select * from finish();
rollback;
