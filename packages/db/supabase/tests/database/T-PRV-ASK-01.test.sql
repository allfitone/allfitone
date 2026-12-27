-- T-PRV-ASK-01 — a gym asks a client it already has for more (TECH-452).
--
-- OP-PRV-026 and OP-PRV-027 from Studio. What must hold:
--   · only the professional who attends her asks, and only with `invite_clients`;
--   · a request names categories and levels and nothing else: the wording and the
--     purpose come from the catalogue, frozen as they stood;
--   · it asks for more than she shares, never for what is already in force, and never
--     for a level the published version does not admit;
--   · one request waits at a time, and a lapsed one stops counting;
--   · a category she declined or took back cannot be asked again for thirty days;
--   · asking changes nothing: what she shares stays as it was until she answers;
--   · the gym reads what could be asked of her and what was asked, and nobody else does.
--
-- The scope versions are 901 and up so this runs beside scopes a local seed published.
-- Written before the migration and watched failing.

begin;

select plan(37);

insert into identity.people (id, given_name, family_name, status)
values
  ('019e5200-0000-7000-8000-000000000001', 'Ana', 'Alvarez', 'active'),
  ('019e5200-0000-7000-8000-000000000002', 'Bea', 'Beltrán', 'active'),
  ('019e5200-0000-7000-8000-000000000003', 'Dora', 'Díaz', 'active'),
  ('019e5200-0000-7000-8000-000000000011', 'Laura', 'Gómez', 'active'),
  ('019e5200-0000-7000-8000-000000000012', 'Carla', 'Cano', 'active'),
  ('019e5200-0000-7000-8000-000000000013', 'Nora', 'Niño', 'active'),
  ('019e5200-0000-7000-8000-000000000021', 'Olga', 'Ortiz', 'active');

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('019e5200-0000-7000-8000-000000000101', 'gym', 'Allfit Gym',
   '{"party_kind":"legal_entity","party_name":"Allfit Gym SAS","purpose":"studio_operations"}'),
  ('019e5200-0000-7000-8000-000000000102', 'gym', 'Otro Gym',
   '{"party_kind":"legal_entity","party_name":"Otro Gym SAS","purpose":"studio_operations"}');

insert into organizations.organization_memberships (id, organization_id, person_id, status)
values
  ('019e5200-0000-7000-8000-000000000211', '019e5200-0000-7000-8000-000000000101',
   '019e5200-0000-7000-8000-000000000011', 'active'),
  ('019e5200-0000-7000-8000-000000000212', '019e5200-0000-7000-8000-000000000101',
   '019e5200-0000-7000-8000-000000000012', 'active'),
  ('019e5200-0000-7000-8000-000000000213', '019e5200-0000-7000-8000-000000000101',
   '019e5200-0000-7000-8000-000000000013', 'active'),
  ('019e5200-0000-7000-8000-000000000221', '019e5200-0000-7000-8000-000000000102',
   '019e5200-0000-7000-8000-000000000021', 'active');
-- Only a coach attends a client: Laura owns the gym and coaches, Carla and Nora coach.
insert into organizations.membership_roles (membership_id, role_code)
values ('019e5200-0000-7000-8000-000000000211', 'owner'),
       ('019e5200-0000-7000-8000-000000000211', 'coach'),
       ('019e5200-0000-7000-8000-000000000212', 'coach'),
       ('019e5200-0000-7000-8000-000000000213', 'coach'),
       ('019e5200-0000-7000-8000-000000000221', 'owner');

insert into privacy.scope_definitions (id, scope_code, version_number, status, published_at)
values ('019e5200-0000-7000-8000-000000000301', 'relationship_training', 901, 'draft', null),
       ('019e5200-0000-7000-8000-000000000302', 'body_progress', 901, 'published', clock_timestamp()),
       ('019e5200-0000-7000-8000-000000000303', 'nutrition_intake', 901, 'published', clock_timestamp()),
       ('019e5200-0000-7000-8000-000000000304', 'health_context', 901, 'published', clock_timestamp());

-- IX-06: only training admits `contribute`. A rule is written while its version is a draft.
insert into privacy.scope_resource_rules (
  scope_definition_id, resource, field, data_classification_code, max_action
) values ('019e5200-0000-7000-8000-000000000301', 'planning.program_assignments', '*', 'training', 'contribute');
update privacy.scope_definitions
   set status = 'published', published_at = clock_timestamp()
 where id = '019e5200-0000-7000-8000-000000000301';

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

-- Laura invites a person, who accepts and answers each category.
create function pg_temp.become_client(person uuid, email text, offer jsonb, answer jsonb)
returns uuid language plpgsql as $$
declare
  token bytea := extensions.digest('token-' || email, 'sha256');
  made uuid;
begin
  perform pg_temp.act('019e5200-0000-7000-8000-000000000011');
  perform identity.issue_client_invitation(
    '019e5200-0000-7000-8000-000000000011', '019e5200-0000-7000-8000-000000000101',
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
  where person_id = person and organization_id = '019e5200-0000-7000-8000-000000000101';
  return made;
end
$$;

-- A member asks one relationship for some options; each call is a new command.
create function pg_temp.ask(member uuid, relationship uuid, options jsonb, gym uuid default '019e5200-0000-7000-8000-000000000101')
returns jsonb language plpgsql as $$
declare
  answer jsonb;
begin
  perform pg_temp.act(member);
  select result into answer from privacy.request_scopes(
    member, gym, relationship, options, gen_random_uuid(), gen_random_uuid(),
    extensions.digest(gen_random_uuid()::text, 'sha256'));
  return answer;
end
$$;

select pg_temp.become_client('019e5200-0000-7000-8000-000000000001', 'ana@example.test',
  '[{"scope_code":"relationship_training","access_level":"read","purpose":"Entrenar","presented_snapshot":{"display_name":"Entrenamiento"}},
    {"scope_code":"body_progress","access_level":"read","purpose":"Seguimiento","presented_snapshot":{"display_name":"Medidas"}},
    {"scope_code":"health_context","access_level":"read","purpose":"Cuidarte","presented_snapshot":{"display_name":"Salud"}}]'::jsonb,
  '{"relationship_training":"accepted","body_progress":"accepted","health_context":"rejected"}'::jsonb) as ana \gset
select pg_temp.become_client('019e5200-0000-7000-8000-000000000002', 'bea@example.test',
  '[{"scope_code":"relationship_training","access_level":"read","purpose":"Entrenar","presented_snapshot":{"display_name":"Entrenamiento"}}]'::jsonb,
  '{"relationship_training":"accepted"}'::jsonb) as bea \gset
select pg_temp.become_client('019e5200-0000-7000-8000-000000000003', 'dora@example.test',
  '[{"scope_code":"relationship_training","access_level":"read","purpose":"Entrenar","presented_snapshot":{"display_name":"Entrenamiento"}}]'::jsonb,
  '{"relationship_training":"accepted"}'::jsonb) as dora \gset

-- Laura attends Ana and Bea, and Nora attends Dora. Carla attends nobody.
insert into relationships.relationship_professional_assignments (
  relationship_id, person_id, organization_id, membership_id, kind, status
) values
  (:'ana', '019e5200-0000-7000-8000-000000000001', '019e5200-0000-7000-8000-000000000101',
   '019e5200-0000-7000-8000-000000000211', 'holder', 'active'),
  (:'bea', '019e5200-0000-7000-8000-000000000002', '019e5200-0000-7000-8000-000000000101',
   '019e5200-0000-7000-8000-000000000211', 'holder', 'active'),
  (:'dora', '019e5200-0000-7000-8000-000000000003', '019e5200-0000-7000-8000-000000000101',
   '019e5200-0000-7000-8000-000000000213', 'holder', 'active');

select id as ana_training from privacy.data_grants
where relationship_id = :'ana'::uuid and scope_code = 'relationship_training' \gset

-- ------------------------------------------------------------------ who may ask

select is(
  pg_temp.failure(format($q$select pg_temp.ask('019e5200-0000-7000-8000-000000000012', %L,
    '[{"scope_code":"relationship_training","access_level":"contribute"}]')$q$, :'ana')),
  'P0002 ',
  'T-PRV-ASK-01 a colleague who does not attend her asks nothing, and is not told she exists');

-- Every coach invites clients today. Were that taken from the role, attending would not do.
delete from organizations.role_capabilities
 where role_code = 'coach' and capability_code = 'invite_clients';
select is(
  pg_temp.failure(format($q$select pg_temp.ask('019e5200-0000-7000-8000-000000000013', %L,
    '[{"scope_code":"relationship_training","access_level":"contribute"}]')$q$, :'dora')),
  '42501 ',
  'T-PRV-ASK-02 attending her is not enough without invite_clients');
insert into organizations.role_capabilities (role_code, capability_code)
values ('coach', 'invite_clients');

select is(
  pg_temp.failure(format($q$select pg_temp.ask('019e5200-0000-7000-8000-000000000021', %L,
    '[{"scope_code":"relationship_training","access_level":"contribute"}]',
    '019e5200-0000-7000-8000-000000000102')$q$, :'ana')),
  'P0002 ',
  'T-PRV-ASK-03 another gym asks nothing of a client that is not its own');

select is(
  pg_temp.failure(format($q$select privacy.request_scopes(
    '019e5200-0000-7000-8000-000000000011', '019e5200-0000-7000-8000-000000000101', %L,
    '[{"scope_code":"relationship_training","access_level":"contribute"}]',
    gen_random_uuid(), gen_random_uuid(), extensions.digest('as-carla', 'sha256'))$q$, :'ana')),
  '42501 ',
  'T-PRV-ASK-04 nobody asks in somebody else''s name');

-- ------------------------------------------------------------------ what may be asked

select is(
  pg_temp.failure(format($q$select pg_temp.ask('019e5200-0000-7000-8000-000000000011', %L, '[]')$q$, :'ana')),
  '22023 ["scopes"]',
  'T-PRV-ASK-05 a request names at least one category');

select is(
  pg_temp.failure(format($q$select pg_temp.ask('019e5200-0000-7000-8000-000000000011', %L,
    '[{"scope_code":"relationship_training","access_level":"contribute"},
      {"scope_code":"relationship_training","access_level":"read"}]')$q$, :'ana')),
  '22023 ["scopes"]',
  'T-PRV-ASK-06 and each one once');

select is(
  pg_temp.failure(format($q$select pg_temp.ask('019e5200-0000-7000-8000-000000000011', %L,
    '[{"scope_code":"everything","access_level":"read"}]')$q$, :'ana')),
  '22023 ["scopes"]',
  'T-PRV-ASK-07 a category nobody published cannot be asked');

select is(
  pg_temp.failure(format($q$select pg_temp.ask('019e5200-0000-7000-8000-000000000011', %L,
    '[{"scope_code":"body_progress","access_level":"read"}]')$q$, :'ana')),
  '22023 ["scopes"]',
  'T-PRV-ASK-08 what she already shares at that level is not asked again');

select is(
  pg_temp.failure(format($q$select pg_temp.ask('019e5200-0000-7000-8000-000000000011', %L,
    '[{"scope_code":"body_progress","access_level":"contribute"}]')$q$, :'ana')),
  '22023 ["scopes"]',
  'T-PRV-ASK-09 nor a level the published version does not admit');

select is(
  pg_temp.failure(format($q$select pg_temp.ask('019e5200-0000-7000-8000-000000000011', %L,
    '[{"scope_code":"health_context","access_level":"read"}]')$q$, :'ana')),
  'AF429 health_context',
  'T-PRV-ASK-10 a category she declined is not asked again within thirty days');

-- ------------------------------------------------------------------ asking

select pg_temp.act('019e5200-0000-7000-8000-000000000011');
select result as asked, replayed::text as asked_replayed from privacy.request_scopes(
  '019e5200-0000-7000-8000-000000000011', '019e5200-0000-7000-8000-000000000101', :'ana',
  '[{"scope_code":"relationship_training","access_level":"contribute"},
    {"scope_code":"nutrition_intake","access_level":"read"}]'::jsonb,
  '019e5200-0000-7000-8000-000000000f01', '019e5200-0000-7000-8000-000000000f02',
  extensions.digest('laura-asks-ana', 'sha256')) \gset

select is(
  array[:'asked'::jsonb ->> 'status', :'asked'::jsonb ->> 'relationship_id', :'asked_replayed'],
  array['pending', :'ana', 'false'],
  'T-PRV-ASK-11 the professional who attends her asks, and the request waits for her');

select is(
  (select array_agg((option ->> 'scope_code') || ':' || (option ->> 'access_level') order by option ->> 'scope_code')
   from jsonb_array_elements(:'asked'::jsonb -> 'options') as option),
  array['nutrition_intake:read', 'relationship_training:contribute'],
  'T-PRV-ASK-12 for each category and level she named');

select is(
  (select array[option.purpose, option.presented_snapshot ->> 'display_name',
                option.presented_snapshot ->> 'description', option.presented_snapshot ->> 'version_number']
   from privacy.scope_request_options as option
   where option.scope_request_id = (:'asked'::jsonb ->> 'id')::uuid
     and option.scope_code = 'relationship_training'),
  (select array[presentation.default_purpose, presentation.display_name, presentation.description, '901']
   from privacy.scope_presentations as presentation
   where presentation.scope_code = 'relationship_training'),
  'T-PRV-ASK-13 in the catalogue''s words and purpose, frozen with the version she will read');

select is(
  ((:'asked'::jsonb ->> 'expires_at')::timestamptz - (:'asked'::jsonb ->> 'requested_at')::timestamptz),
  interval '7 days',
  'T-PRV-ASK-14 it lapses in seven days');

select is(
  (select array[id::text, access_level::text, status::text] from privacy.data_grants
   where relationship_id = :'ana'::uuid and scope_code = 'relationship_training'),
  array[:'ana_training', 'read', 'active'],
  'T-PRV-ASK-15 asking changes nothing: she shares what she shared');

select is(
  (select count(*)::integer from privacy.data_grants
   where relationship_id = :'ana'::uuid and scope_code = 'nutrition_intake'),
  0,
  'T-PRV-ASK-16 and nothing new is granted by asking');

select is(
  (select array[result ->> 'id', replayed::text] from privacy.request_scopes(
     '019e5200-0000-7000-8000-000000000011', '019e5200-0000-7000-8000-000000000101', :'ana',
     '[{"scope_code":"relationship_training","access_level":"contribute"},
       {"scope_code":"nutrition_intake","access_level":"read"}]'::jsonb,
     '019e5200-0000-7000-8000-000000000f01', '019e5200-0000-7000-8000-000000000f03',
     extensions.digest('laura-asks-ana', 'sha256'))),
  array[:'asked'::jsonb ->> 'id', 'true'],
  'T-PRV-ASK-17 the same command twice asks once');

select is(
  pg_temp.failure(format($q$select pg_temp.ask('019e5200-0000-7000-8000-000000000011', %L,
    '[{"scope_code":"nutrition_intake","access_level":"read"}]')$q$, :'ana')),
  'AF409 ',
  'T-PRV-ASK-18 one request waits at a time');

select is(
  (select array[event.aggregate_type, (event.payload ->> 'relationship_id'),
                (event.payload -> 'scope_codes')::text,
                (event.payload ?| array['display_name', 'description', 'purpose', 'presented_snapshot'])::text]
   from system.outbox_events as event
   where event.event_type = 'privacy.scopes_requested.v1'
     and event.aggregate_id = (:'asked'::jsonb ->> 'id')::uuid),
  array['scope_request', :'ana', '["nutrition_intake", "relationship_training"]', 'false'],
  'T-PRV-ASK-19 it is announced by its categories, without the wording');

-- ------------------------------------------------------------------ what the gym reads

select pg_temp.act('019e5200-0000-7000-8000-000000000011');
select privacy.read_scope_requests(
  '019e5200-0000-7000-8000-000000000011', '019e5200-0000-7000-8000-000000000101', :'ana') as state \gset

select is(
  (select array_agg(
     (scope ->> 'scope_code') || ':' || coalesce(scope ->> 'shared_access_level', '-') || ':' ||
     (select coalesce(string_agg(level, '+' order by level), '-')
      from jsonb_array_elements_text(scope -> 'requestable_access_levels') as level) || ':' ||
     ((scope ->> 'blocked_until') is not null)::text
     order by scope ->> 'scope_code')
   from jsonb_array_elements(:'state'::jsonb -> 'scopes') as scope
   where scope ->> 'scope_code' in ('relationship_training', 'body_progress', 'nutrition_intake', 'health_context')),
  array['body_progress:read:-:false', 'health_context:-:read:true',
        'nutrition_intake:-:read:false', 'relationship_training:read:contribute:false'],
  'T-PRV-ASK-20 the gym reads what she shares, what could still be asked and what must wait');

select is(
  array[:'state'::jsonb -> 'pending' ->> 'id', :'state'::jsonb -> 'pending' ->> 'status',
        jsonb_typeof(:'state'::jsonb -> 'last_answered')],
  array[:'asked'::jsonb ->> 'id', 'pending', 'null'],
  'T-PRV-ASK-21 and the request that waits for her');

select is(
  pg_temp.failure(format($q$select pg_temp.act('019e5200-0000-7000-8000-000000000012');
    select privacy.read_scope_requests('019e5200-0000-7000-8000-000000000012',
      '019e5200-0000-7000-8000-000000000101', %L)$q$, :'ana')),
  'P0002 ',
  'T-PRV-ASK-22 a colleague who does not attend her reads none of it');

-- ------------------------------------------------------------------ time

-- Eight days later nobody answered: the request lapsed and no longer holds the place.
update privacy.scope_requests
   set created_at = created_at - interval '8 days', expires_at = expires_at - interval '8 days'
 where id = (:'asked'::jsonb ->> 'id')::uuid;

select pg_temp.act('019e5200-0000-7000-8000-000000000011');
select is(
  (select privacy.read_scope_requests('019e5200-0000-7000-8000-000000000011',
     '019e5200-0000-7000-8000-000000000101', :'ana') -> 'pending'),
  'null'::jsonb,
  'T-PRV-ASK-23 a request nobody answered in seven days stops waiting');

select is(
  pg_temp.ask('019e5200-0000-7000-8000-000000000011', :'ana',
    '[{"scope_code":"relationship_training","access_level":"contribute"}]') ->> 'status',
  'pending',
  'T-PRV-ASK-24 and the gym may ask again');

select is(
  (select array_agg(status::text order by created_at) from privacy.scope_requests
   where relationship_id = :'ana'::uuid),
  array['expired', 'pending'],
  'T-PRV-ASK-25 the lapsed one is kept as lapsed');

-- Thirty-one days after she declined her health context, it can be asked once more.
alter table privacy.consent_events disable trigger trg_consent_events_reject_rewrite;
update privacy.consent_events set decided_at = decided_at - interval '31 days'
 where relationship_id = :'bea'::uuid or relationship_id = :'ana'::uuid;
alter table privacy.consent_events enable trigger trg_consent_events_reject_rewrite;

select pg_temp.act('019e5200-0000-7000-8000-000000000011');
select is(
  (select scope ->> 'blocked_until'
   from jsonb_array_elements(privacy.read_scope_requests('019e5200-0000-7000-8000-000000000011',
     '019e5200-0000-7000-8000-000000000101', :'ana') -> 'scopes') as scope
   where scope ->> 'scope_code' = 'health_context'),
  null,
  'T-PRV-ASK-26 thirty days after her no, the category can be asked again');

-- She takes her training back: the gym waits thirty days before asking for it.
select id as bea_training from privacy.data_grants
where relationship_id = :'bea'::uuid and scope_code = 'relationship_training' \gset
select pg_temp.act('019e5200-0000-7000-8000-000000000002', 'bea@example.test');
select count(*) from privacy.revoke_my_grant(
  '019e5200-0000-7000-8000-000000000002', :'bea_training'::uuid,
  gen_random_uuid(), gen_random_uuid(), extensions.digest('bea-takes-it-back', 'sha256'));

select is(
  pg_temp.failure(format($q$select pg_temp.ask('019e5200-0000-7000-8000-000000000011', %L,
    '[{"scope_code":"relationship_training","access_level":"read"}]')$q$, :'bea')),
  'AF429 relationship_training',
  'T-PRV-ASK-27 a category she took back is not asked again within thirty days');

-- The relationship ends: nothing more is asked through it.
update relationships.service_relationships
   set status = 'terminated', ended_at = clock_timestamp(), ended_by_kind = 'person'
 where id = :'bea'::uuid;

select is(
  pg_temp.failure(format($q$select pg_temp.ask('019e5200-0000-7000-8000-000000000011', %L,
    '[{"scope_code":"nutrition_intake","access_level":"read"}]')$q$, :'bea')),
  '55000 ',
  'T-PRV-ASK-28 only a live relationship is asked for more');

-- ------------------------------------------------------------------ the rules underneath

select throws_ok(
  format($q$insert into privacy.scope_request_options (
       scope_request_id, scope_definition_id, scope_code, offered_access_level, purpose, presented_snapshot)
     values (%L, '019e5200-0000-7000-8000-000000000302', 'body_progress', 'contribute', 'Seguimiento', '{}')$q$,
    (select id from privacy.scope_requests where relationship_id = :'ana'::uuid and status = 'pending')),
  '23514', null,
  'T-PRV-ASK-29 no option is stored above what the published version admits');

select ok(
  has_function_privilege('allfit_api', 'privacy.request_scopes(uuid,uuid,uuid,jsonb,uuid,uuid,bytea)', 'execute')
  and has_function_privilege('allfit_api', 'privacy.read_scope_requests(uuid,uuid,uuid)', 'execute')
  and not has_table_privilege('allfit_api', 'privacy.scope_requests', 'select')
  and not has_table_privilege('allfit_api', 'privacy.scope_request_options', 'select')
  and not exists (
    select 1 from pg_proc as fn, aclexplode(fn.proacl) as acl
    where fn.oid in ('privacy.request_scopes(uuid,uuid,uuid,jsonb,uuid,uuid,bytea)'::regprocedure,
                     'privacy.read_scope_requests(uuid,uuid,uuid)'::regprocedure)
      and acl.grantee = 0),
  'T-PRV-ASK-30 only the runtime role runs them, and it never reads the tables');

-- Row policies, read and written directly.
select id as ana_pending from privacy.scope_requests
where relationship_id = :'ana'::uuid and status = 'pending' \gset

set local role allfit_owner;

select pg_temp.act('019e5200-0000-7000-8000-000000000001');
select is(
  array[(select count(*)::integer from privacy.scope_requests),
        (select count(*)::integer from privacy.scope_request_options)],
  array[2, 3],
  'T-PRV-ASK-31 she reads the requests made of her and their options');

select pg_temp.act('019e5200-0000-7000-8000-000000000003');
select is(
  array[(select count(*)::integer from privacy.scope_requests),
        (select count(*)::integer from privacy.scope_request_options)],
  array[0, 0],
  'T-PRV-ASK-32 somebody else reads none of them');

select pg_temp.act('019e5200-0000-7000-8000-000000000021');
select set_config('app.actor_org_id', '019e5200-0000-7000-8000-000000000102', true);
select is(
  array[(select count(*)::integer from privacy.scope_requests),
        (select count(*)::integer from privacy.scope_request_options)],
  array[0, 0],
  'T-PRV-ASK-33 nor does another gym');

select pg_temp.act('019e5200-0000-7000-8000-000000000001');
select throws_ok(
  format($q$insert into privacy.scope_requests (
       relationship_id, person_id, organization_id, requested_by_membership_id, expires_at)
     values (%L, '019e5200-0000-7000-8000-000000000003', '019e5200-0000-7000-8000-000000000101',
             '019e5200-0000-7000-8000-000000000213', clock_timestamp() + interval '7 days')$q$, :'dora'),
  '42501', null,
  'T-PRV-ASK-34 only the organization writes a request');

select throws_ok(
  format($q$insert into privacy.scope_request_options (
       scope_request_id, scope_definition_id, scope_code, offered_access_level, purpose, presented_snapshot)
     values (%L, '019e5200-0000-7000-8000-000000000303', 'nutrition_intake', 'read', 'Orientarte', '{}')$q$,
    :'ana_pending'),
  '42501', null,
  'T-PRV-ASK-35 and only it adds an option to one');

select pg_temp.act('019e5200-0000-7000-8000-000000000011');
select set_config('app.actor_org_id', '019e5200-0000-7000-8000-000000000101', true);
with touched as (
  update privacy.scope_request_options
     set decision = 'accepted', decided_at = clock_timestamp()
   where scope_request_id = :'ana_pending'::uuid
  returning 1
)
select is((select count(*)::integer from touched), 0,
  'T-PRV-ASK-36 the gym that asked cannot fill in her answer');

select pg_temp.act('019e5200-0000-7000-8000-000000000003');
with touched as (
  update privacy.scope_requests set status = 'expired'
   where id = :'ana_pending'::uuid
  returning 1
)
select is((select count(*)::integer from touched), 0,
  'T-PRV-ASK-37 and nobody else closes her request');

reset role;

select * from finish();
rollback;
