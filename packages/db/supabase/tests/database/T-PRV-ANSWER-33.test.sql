-- T-PRV-ANSWER-33 — her no may become a yes while the request lives (TECH-454).
--
-- OP-PRV-028 and OP-PRV-029 from Space, after her first answer. What must hold:
--   · silence is not an answer: a category she leaves out is not read as a no;
--   · a request she answered with a no stays hers to open until it lapses, and reads
--     with what she answered to each category;
--   · she changes a no into a yes, and it does what a first yes does: the consent is
--     kept, the grant is raised or opened, and the gym is told;
--   · both answers stay in the ledger, against the option they answered;
--   · the thirty days stop holding for what she accepted, and keep holding for the rest;
--   · a yes is not taken back this way, and nobody else changes hers;
--   · a lapsed request, or one of a relationship that ended, cannot be changed.
--
-- The scope versions are 901 and up so this runs beside scopes a local seed published.
-- Written before the migration and watched failing.

begin;

select plan(25);

insert into identity.people (id, given_name, family_name, status)
values
  ('019e5300-0000-7000-8000-000000000001', 'Gabi', 'García', 'active'),
  ('019e5300-0000-7000-8000-000000000002', 'Bea', 'Beltrán', 'active'),
  ('019e5300-0000-7000-8000-000000000003', 'Hilda', 'Herrera', 'active'),
  ('019e5300-0000-7000-8000-000000000004', 'Iris', 'Ibarra', 'active'),
  ('019e5300-0000-7000-8000-000000000005', 'Julia', 'Jaramillo', 'active'),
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

select pg_temp.become_client('019e5300-0000-7000-8000-000000000001', 'gabi@example.test',
  :'training_read'::jsonb, :'training_yes'::jsonb) as gabi \gset
select pg_temp.become_client('019e5300-0000-7000-8000-000000000002', 'bea@example.test',
  :'training_read'::jsonb, :'training_yes'::jsonb) as bea \gset
select pg_temp.become_client('019e5300-0000-7000-8000-000000000003', 'hilda@example.test',
  :'training_read'::jsonb, :'training_yes'::jsonb) as hilda \gset
select pg_temp.become_client('019e5300-0000-7000-8000-000000000004', 'iris@example.test',
  :'training_read'::jsonb, :'training_yes'::jsonb) as iris \gset
select pg_temp.become_client('019e5300-0000-7000-8000-000000000005', 'julia@example.test',
  :'training_read'::jsonb, :'training_yes'::jsonb) as julia \gset

select id as gabi_training, granted_at as gabi_granted_at
from privacy.data_grants
where relationship_id = :'gabi'::uuid and scope_code = 'relationship_training' \gset

select pg_temp.ask(:'gabi',
  '[{"scope_code":"relationship_training","access_level":"contribute"},
    {"scope_code":"nutrition_intake","access_level":"read"},
    {"scope_code":"health_context","access_level":"read"}]') as gabi_request \gset

-- ------------------------------------------------------------------ silence is not a no

select is(
  pg_temp.failure(format($q$select * from pg_temp.answer('019e5300-0000-7000-8000-000000000001', %L,
    '{"nutrition_intake":"accepted"}')$q$, :'gabi_request')),
  '22023 ["scopes"]',
  'T-PRV-ANSWER-33 a first answer leaves no category out: silence is not a no');

select is(
  (select count(*)::integer from privacy.consent_events
   where relationship_id = :'gabi'::uuid and scope_request_option_id is not null),
  0,
  'T-PRV-ANSWER-34 and an answer that is refused answers nothing');

-- Gabi says no to the raise and to her health, and yes to her meals.
select count(*) from pg_temp.answer('019e5300-0000-7000-8000-000000000001', :'gabi_request',
  '{"relationship_training":"rejected","nutrition_intake":"accepted","health_context":"rejected"}');

-- ------------------------------------------------------------------ it stays hers to open

select pg_temp.act('019e5300-0000-7000-8000-000000000001');
select is(
  (select array[request.scope_request_id::text, request.status,
                (select string_agg((option ->> 'scope_code') || ':' || (option ->> 'decision'), ' '
                                   order by option ->> 'scope_code')
                 from jsonb_array_elements(request.options) as option)]
   from privacy.list_my_scope_requests('019e5300-0000-7000-8000-000000000001') as request),
  array[:'gabi_request', 'decided',
        'health_context:rejected nutrition_intake:accepted relationship_training:rejected'],
  'T-PRV-ANSWER-35 a request she answered with a no stays listed, with what she answered');

select is(
  pg_temp.failure(format($q$select pg_temp.ask(%L,
    '[{"scope_code":"relationship_training","access_level":"contribute"}]')$q$, :'gabi')),
  'AF429 relationship_training',
  'T-PRV-ANSWER-36 while her no stands the gym waits thirty days');

-- ------------------------------------------------------------------ her no becomes a yes

select is(
  pg_temp.failure(format($q$select * from pg_temp.answer('019e5300-0000-7000-8000-000000000002', %L,
    '{"relationship_training":"accepted"}')$q$, :'gabi_request')),
  'P0002 ',
  'T-PRV-ANSWER-37 nobody else changes her answer');

select is(
  pg_temp.failure(format($q$select * from pg_temp.answer('019e5300-0000-7000-8000-000000000001', %L,
    '{"relationship_training":"accepted","body_progress":"accepted"}')$q$, :'gabi_request')),
  '22023 ["scopes"]',
  'T-PRV-ANSWER-38 a change names only what was asked');

select is(
  pg_temp.failure(format($q$select * from pg_temp.answer('019e5300-0000-7000-8000-000000000001', %L,
    '{"nutrition_intake":"rejected"}')$q$, :'gabi_request')),
  '23514 ',
  'T-PRV-ANSWER-39 a yes is not taken back by answering again');

select is(
  pg_temp.failure(format($q$select * from pg_temp.answer('019e5300-0000-7000-8000-000000000001', %L,
    '{"health_context":"rejected"}')$q$, :'gabi_request')),
  '23514 ',
  'T-PRV-ANSWER-40 and repeating a no changes nothing');

select pg_temp.act('019e5300-0000-7000-8000-000000000001');
select is(
  (select array[status, array_to_string(granted_scope_codes, '+'), replayed::text]
   from privacy.decide_my_scope_request(
     '019e5300-0000-7000-8000-000000000001', :'gabi_request'::uuid,
     '{"relationship_training":"accepted"}'::jsonb,
     '019e5300-0000-7000-8000-000000000f11', '019e5300-0000-7000-8000-000000000f12',
     extensions.digest('gabi-changes-her-mind', 'sha256'))),
  array['decided', 'nutrition_intake+relationship_training', 'false'],
  'T-PRV-ANSWER-41 she changes one no into a yes');

select is(
  (select array[grant_row.id::text, grant_row.access_level::text, grant_row.status::text,
                (grant_row.granted_at = :'gabi_granted_at'::timestamptz)::text,
                consent.decision::text, (consent.scope_request_option_id = option.id)::text]
   from privacy.data_grants as grant_row
   join privacy.consent_events as consent on consent.id = grant_row.consent_event_id
   join privacy.scope_request_options as option
     on option.scope_request_id = :'gabi_request'::uuid and option.scope_code = 'relationship_training'
   where grant_row.relationship_id = :'gabi'::uuid and grant_row.scope_code = 'relationship_training'),
  array[:'gabi_training', 'contribute', 'active', 'true', 'accepted', 'true'],
  'T-PRV-ANSWER-42 her late yes raises the grant she had, as a first yes does');

select is(
  (select array_agg(consent.decision::text order by consent.decided_at)
   from privacy.consent_events as consent
   join privacy.scope_request_options as option on option.id = consent.scope_request_option_id
   where option.scope_request_id = :'gabi_request'::uuid and option.scope_code = 'relationship_training'),
  array['rejected', 'accepted'],
  'T-PRV-ANSWER-43 both answers are kept against the option they answered');

select is(
  (select array_agg(option.scope_code || ':' || option.decision::text order by option.scope_code)
   from privacy.scope_request_options as option
   where option.scope_request_id = :'gabi_request'::uuid),
  array['health_context:rejected', 'nutrition_intake:accepted', 'relationship_training:accepted'],
  'T-PRV-ANSWER-44 the option reads as she left it, and the others did not move');

select is(
  (select array_agg((event.payload -> 'accepted_scope_codes')::text || ' ' ||
                    (event.payload -> 'rejected_scope_codes')::text order by event.occurred_at)
   from system.outbox_events as event
   where event.event_type = 'privacy.scope_request_decided.v1'
     and event.aggregate_id = :'gabi_request'::uuid),
  array['["nutrition_intake"] ["health_context", "relationship_training"]', '["relationship_training"] []'],
  'T-PRV-ANSWER-45 the change is announced by the category she now accepts');

select is(
  (select count(*)::integer from planning.require_training_grant(:'gabi'::uuid, 'contribute')),
  1,
  'T-PRV-ANSWER-46 the gym may now give her a program');

select pg_temp.act('019e5300-0000-7000-8000-000000000011');
select is(
  (select array_agg((scope ->> 'scope_code') || ':' || coalesce(scope ->> 'shared_access_level', '-') || ':' ||
                    ((scope ->> 'blocked_until') is not null)::text order by scope ->> 'scope_code')
   from jsonb_array_elements(privacy.read_scope_requests(
          '019e5300-0000-7000-8000-000000000011', '019e5300-0000-7000-8000-000000000101',
          :'gabi'::uuid) -> 'scopes') as scope
   where scope ->> 'scope_code' in ('health_context', 'relationship_training')),
  array['health_context:-:true', 'relationship_training:contribute:false'],
  'T-PRV-ANSWER-47 the thirty days hold for what she still declines, not for what she accepted');

select pg_temp.act('019e5300-0000-7000-8000-000000000001');
select is(
  (select array[status, replayed::text]
   from privacy.decide_my_scope_request(
     '019e5300-0000-7000-8000-000000000001', :'gabi_request'::uuid,
     '{"relationship_training":"accepted"}'::jsonb,
     '019e5300-0000-7000-8000-000000000f11', '019e5300-0000-7000-8000-000000000f13',
     extensions.digest('gabi-changes-her-mind', 'sha256'))),
  array['decided', 'true'],
  'T-PRV-ANSWER-48 the same change twice changes once');

select is(
  (select count(*)::integer from privacy.consent_events
   where relationship_id = :'gabi'::uuid and scope_request_option_id is not null),
  4,
  'T-PRV-ANSWER-49 and writes nothing twice');

-- Her last no becomes a yes: nothing is left to change.
select count(*) from pg_temp.answer('019e5300-0000-7000-8000-000000000001', :'gabi_request',
  '{"health_context":"accepted"}');

select pg_temp.act('019e5300-0000-7000-8000-000000000001');
select is(
  array[(select count(*)::integer from privacy.list_my_scope_requests('019e5300-0000-7000-8000-000000000001')),
        (select count(*)::integer from privacy.data_grants
         where relationship_id = :'gabi'::uuid and scope_code = 'health_context'
           and status = 'active' and access_level = 'read')],
  array[0, 1],
  'T-PRV-ANSWER-50 a late yes to what she did not share opens it, and a request with no no left leaves her list');

-- ------------------------------------------------------------------ what moved meanwhile

-- Hilda said no, and eight days later the request lapsed.
select pg_temp.ask(:'hilda', '[{"scope_code":"relationship_training","access_level":"contribute"}]') as hilda_request \gset
select count(*) from pg_temp.answer('019e5300-0000-7000-8000-000000000003', :'hilda_request',
  '{"relationship_training":"rejected"}');
update privacy.scope_requests
   set created_at = created_at - interval '8 days', expires_at = expires_at - interval '8 days',
       decided_at = decided_at - interval '8 days'
 where id = :'hilda_request'::uuid;

select pg_temp.act('019e5300-0000-7000-8000-000000000003');
select is(
  array[(select count(*)::integer from privacy.list_my_scope_requests('019e5300-0000-7000-8000-000000000003'))::text,
        pg_temp.failure(format($q$select * from pg_temp.answer('019e5300-0000-7000-8000-000000000003', %L,
          '{"relationship_training":"accepted"}')$q$, :'hilda_request'))],
  array['0', '23514 '],
  'T-PRV-ANSWER-51 once the request lapsed her no stands');

select is(
  (select array[access_level::text, status::text] from privacy.data_grants
   where relationship_id = :'hilda'::uuid and scope_code = 'relationship_training'),
  array['read', 'active'],
  'T-PRV-ANSWER-52 and what she shares stays as it was');

-- Iris said no, and then left the gym.
select pg_temp.ask(:'iris', '[{"scope_code":"relationship_training","access_level":"contribute"}]') as iris_request \gset
select count(*) from pg_temp.answer('019e5300-0000-7000-8000-000000000004', :'iris_request',
  '{"relationship_training":"rejected"}');
update relationships.service_relationships
   set status = 'terminated', ended_at = clock_timestamp(), ended_reason = 'person_request', ended_by_kind = 'person'
 where id = :'iris'::uuid;

select pg_temp.act('019e5300-0000-7000-8000-000000000004');
select is(
  array[(select count(*)::integer from privacy.list_my_scope_requests('019e5300-0000-7000-8000-000000000004'))::text,
        pg_temp.failure(format($q$select * from pg_temp.answer('019e5300-0000-7000-8000-000000000004', %L,
          '{"relationship_training":"accepted"}')$q$, :'iris_request'))],
  array['0', '55000 '],
  'T-PRV-ANSWER-53 a relationship that ended is asked nothing, and no answer to it changes');

-- Julia said no to the raise, took her training back, and then says yes to what she was shown.
select id as julia_training from privacy.data_grants
where relationship_id = :'julia'::uuid and scope_code = 'relationship_training' \gset
select pg_temp.ask(:'julia', '[{"scope_code":"relationship_training","access_level":"contribute"}]') as julia_request \gset
select count(*) from pg_temp.answer('019e5300-0000-7000-8000-000000000005', :'julia_request',
  '{"relationship_training":"rejected"}');
select pg_temp.act('019e5300-0000-7000-8000-000000000005');
select count(*) from privacy.revoke_my_grant(
  '019e5300-0000-7000-8000-000000000005', :'julia_training'::uuid,
  gen_random_uuid(), gen_random_uuid(), extensions.digest('julia-takes-it-back', 'sha256'));
select count(*) from pg_temp.answer('019e5300-0000-7000-8000-000000000005', :'julia_request',
  '{"relationship_training":"accepted"}');

select is(
  (select array_agg(status::text || ':' || access_level::text || ':' || (id = :'julia_training'::uuid)::text
                    order by created_at)
   from privacy.data_grants
   where relationship_id = :'julia'::uuid and scope_code = 'relationship_training'),
  array['revoked:read:true', 'active:contribute:false'],
  'T-PRV-ANSWER-54 a grant she took back stays closed: her late yes opens a new one');

-- ------------------------------------------------------------------ the rules underneath

select throws_ok(
  format($q$update privacy.scope_request_options set decision = 'rejected', decided_at = clock_timestamp()
     where scope_request_id = %L and scope_code = 'nutrition_intake'$q$, :'gabi_request'),
  '23514', null,
  'T-PRV-ANSWER-55 an option she accepted cannot be turned into a no');

select throws_ok(
  format($q$update privacy.scope_request_options set offered_access_level = 'read'
     where scope_request_id = %L and scope_code = 'relationship_training'$q$, :'hilda_request'),
  '23514', null,
  'T-PRV-ANSWER-56 and what was asked never changes under her answer');

select throws_ok(
  format($q$update privacy.scope_request_options set decision = null, decided_at = null
     where scope_request_id = %L and scope_code = 'relationship_training'$q$, :'hilda_request'),
  '23514', null,
  'T-PRV-ANSWER-57 nor is an answer ever emptied back into silence');

select * from finish();
rollback;
