-- T-ORG-ACTIVATION-01 — OP-ORG-001 and OP-ORG-026: an organization created in Studio
-- waits for Allfit before it takes clients (TECH-403).
--
-- Anybody can sign up to Studio and create an organization, and it was born able to
-- invite clients. A client of an active gym gets Pro, and the invitation asks her for
-- health and body data, so one stranger could hand Pro to friends without limit and
-- collect what they share. Now an organization created from Studio waits until Allfit
-- activates it in Backoffice. It still builds — a site, a team — and only clients wait.
--
-- **The guards are on the rows, not in the functions that write them.** An invitation
-- to a client and a client relationship are refused for a waiting organization, whoever
-- inserts them, so the assertion that matters is the direct insert, not the API path.
-- Accepting is proved on a gym that began to wait after it had invited: the only way an
-- invitation from a waiting gym can exist.

begin;

select plan(26);

insert into identity.people (id, given_name, family_name, status)
values
  ('01a40300-0000-7000-8000-000000000001', 'Manager', 'Alpha', 'active'),
  ('01a40300-0000-7000-8000-000000000002', 'Manager', 'Beta', 'active'),
  ('01a40300-0000-7000-8000-000000000003', 'Lifecycle', 'Gamma', 'active'),
  ('01a40300-0000-7000-8000-000000000004', 'Outsider', 'Delta', 'active'),
  ('01a40300-0000-7000-8000-000000000011', 'Olivia', 'Nueva', 'active'),
  ('01a40300-0000-7000-8000-000000000012', 'Bruno', 'Antiguo', 'active'),
  ('01a40300-0000-7000-8000-000000000021', 'Ana', 'Cliente', 'active');

insert into identity.access_accounts (id, provider, issuer, subject, person_id)
values
  ('01a40300-0000-7000-8000-000000000031', 'workos', 'https://issuer.test', 'alpha403', null),
  ('01a40300-0000-7000-8000-000000000032', 'workos', 'https://issuer.test', 'beta403', null),
  ('01a40300-0000-7000-8000-000000000033', 'workos', 'https://issuer.test', 'gamma403',
    '01a40300-0000-7000-8000-000000000003'),
  ('01a40300-0000-7000-8000-000000000034', 'workos', 'https://issuer.test', 'delta403',
    '01a40300-0000-7000-8000-000000000004');

select support.bootstrap_backoffice_administrators(
  '01a40300-0000-7000-8000-000000000001', 'alpha403',
  '01a40300-0000-7000-8000-000000000002', 'beta403',
  'https://issuer.test', clock_timestamp() + interval '30 days', 'CEREMONY-ORG-ACTIVATION-01'
);

insert into identity.access_sessions (
  id, access_account_id, provider_session_id, surface, token_hash, token_ciphertext,
  access_token_expires_at, assurance_level, authentication_method,
  assurance_verified_at, last_activity_at, absolute_expires_at
) values
  ('01a40300-0000-7000-8000-000000000041', '01a40300-0000-7000-8000-000000000031',
    'sid_alpha_403', 'backoffice', decode(repeat('d1', 32), 'hex'), 'v1.alpha',
    clock_timestamp() + interval '5 minutes', 2, 'password_totp',
    clock_timestamp(), clock_timestamp(), clock_timestamp() + interval '8 hours'),
  ('01a40300-0000-7000-8000-000000000043', '01a40300-0000-7000-8000-000000000033',
    'sid_gamma_403', 'backoffice', decode(repeat('d3', 32), 'hex'), 'v1.gamma',
    clock_timestamp() + interval '5 minutes', 2, 'password_totp',
    clock_timestamp(), clock_timestamp(), clock_timestamp() + interval '8 hours'),
  ('01a40300-0000-7000-8000-000000000044', '01a40300-0000-7000-8000-000000000034',
    'sid_delta_403', 'backoffice', decode(repeat('d4', 32), 'hex'), 'v1.delta',
    clock_timestamp() + interval '5 minutes', 2, 'password_totp',
    clock_timestamp(), clock_timestamp(), clock_timestamp() + interval '8 hours');

-- Every admin holds every duty (ADR-046). Delta has a live Backoffice session and never
-- the role, which is what the refusal below is for.
select support.assign_platform_role(
  '01a40300-0000-7000-8000-000000000001', '01a40300-0000-7000-8000-000000000041',
  '01a40300-0000-7000-8000-000000000003', 'allfit_admin',
  '01a40300-0000-7000-8000-000000000103', '01a40300-0000-7000-8000-000000000203',
  decode(repeat('c3', 32), 'hex')
);

-- Pro published, so a gym's file has a Pro to give or withhold (`ADR-043`). Publishing
-- needs two signatures, and Beta supplies the second, as in T-ORG-SUSPEND-01.
select support.assign_platform_duty(
  '01a40300-0000-7000-8000-000000000001', '01a40300-0000-7000-8000-000000000041',
  '01a40300-0000-7000-8000-000000000002', 'manage_platform_commercial',
  clock_timestamp(), clock_timestamp() + interval '30 days', 'CASE-2026-403',
  '01a40300-0000-7000-8000-000000000114', '01a40300-0000-7000-8000-000000000214',
  decode(repeat('c4', 32), 'hex')
);

insert into payments.platform_plans (
  id, code, name, plan_kind, status, created_by_person_id, created_by_duty_assignment_id
)
select '01a40300-0000-7000-8000-000000000601', 'pro', 'Pro', 'paid', 'published',
  '01a40300-0000-7000-8000-000000000003', duty.id
from support.platform_duty_assignments as duty
where duty.person_id = '01a40300-0000-7000-8000-000000000003'
  and duty.duty_code = 'manage_organization_lifecycle';

insert into payments.platform_plan_versions (
  id, platform_plan_id, plan_kind, version_number, amount_minor, currency_code,
  billing_period, status, proposed_by_person_id, proposed_by_duty_assignment_id,
  published_by_person_id, published_by_duty_assignment_id, published_at
)
values ('01a40300-0000-7000-8000-000000000602', '01a40300-0000-7000-8000-000000000601',
  'paid', 1, 1990000, 'COP', 'month', 'published',
  '01a40300-0000-7000-8000-000000000002',
  (select id from support.platform_duty_assignments
    where person_id = '01a40300-0000-7000-8000-000000000002'
      and duty_code = 'manage_platform_commercial'),
  '01a40300-0000-7000-8000-000000000003',
  (select id from support.platform_duty_assignments
    where person_id = '01a40300-0000-7000-8000-000000000003'
      and duty_code = 'manage_organization_lifecycle'),
  clock_timestamp());

-- What a client invitation asks for, as the decision test sets it up.
insert into privacy.scope_definitions (id, scope_code, version_number, status, published_at)
values
  ('01a40300-0000-7000-8000-000000000301', 'relationship_training', 1, 'draft', null),
  ('01a40300-0000-7000-8000-000000000302', 'body_progress', 1, 'published', clock_timestamp());
insert into privacy.scope_resource_rules (
  scope_definition_id, resource, field, data_classification_code, max_action
) values ('01a40300-0000-7000-8000-000000000301', 'planning.program_assignments', '*', 'training', 'contribute');
update privacy.scope_definitions
   set status = 'published', published_at = clock_timestamp()
 where id = '01a40300-0000-7000-8000-000000000301';

-- Bruno's gym was created the way every gym was before this change, so it does not wait.
-- Carmen's is a third one, for activating a gym that never waited.
insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('01a40300-0000-7000-8000-000000000401', 'gym', 'Gimnasio Antiguo',
    '{"party_kind":"legal_entity","party_name":"Antiguo SAS","purpose":"studio_operations"}'),
  ('01a40300-0000-7000-8000-000000000402', 'gym', 'Gimnasio Carmen',
    '{"party_kind":"legal_entity","party_name":"Carmen SAS","purpose":"studio_operations"}');
insert into organizations.organization_memberships (id, organization_id, person_id, status)
values ('01a40300-0000-7000-8000-000000000411', '01a40300-0000-7000-8000-000000000401',
  '01a40300-0000-7000-8000-000000000012', 'active');
insert into organizations.membership_roles (membership_id, role_code)
values ('01a40300-0000-7000-8000-000000000411', 'owner');

-- ---------------------------------------------------------------------------
-- Created in Studio, it waits — and still builds
-- ---------------------------------------------------------------------------

select set_config('app.actor_kind', 'person', true),
       set_config('app.actor_person_id', '01a40300-0000-7000-8000-000000000011', true),
       set_config('app.request_id', gen_random_uuid()::text, true);

create temporary table olivia_gym as
select * from organizations.create_organization(
  '01a40300-0000-7000-8000-000000000011', 'Gimnasio Nuevo', 'gym', 'legal_entity', 'Nuevo SAS',
  'a4030000-0000-4000-8000-000000000001', '01a40300-0000-7000-8000-000000000501',
  decode(repeat('e1', 32), 'hex')
);

select is(
  organizations.organization_awaits_activation((select organization_id from olivia_gym)),
  true,
  'an organization created in Studio waits for Allfit'
);

select is(
  organizations.organization_awaits_activation('01a40300-0000-7000-8000-000000000401'),
  false,
  'a gym created before this change does not wait'
);

select isnt(
  (select result->>'id' from organizations.create_site(
    '01a40300-0000-7000-8000-000000000011', (select organization_id from olivia_gym),
    '{"name":"Sede Uno","address":"Calle 1"}',
    'a4030000-0000-4000-8000-000000000002', '01a40300-0000-7000-8000-000000000502',
    decode(repeat('e2', 32), 'hex')
  )),
  null,
  'a waiting organization still builds: it adds a site'
);

select is(
  (select count(*) from identity.issue_staff_invitation(
    '01a40300-0000-7000-8000-000000000011', (select organization_id from olivia_gym),
    'email', 'coach@example.test', 'coach',
    extensions.digest('T-ORG-ACTIVATION-01 coach', 'sha256'), 1::smallint,
    'a4030000-0000-4000-8000-000000000003', '01a40300-0000-7000-8000-000000000503',
    decode(repeat('e3', 32), 'hex')
  )),
  1::bigint,
  'a waiting organization still invites its team: only clients give Pro and data'
);

-- ---------------------------------------------------------------------------
-- No clients until Allfit activates it
-- ---------------------------------------------------------------------------

prepare olivia_invites_ana as
select * from identity.issue_client_invitation(
  '01a40300-0000-7000-8000-000000000011', (select organization_id from olivia_gym),
  'email', 'ana@example.test',
  '[{"scope_code":"relationship_training","access_level":"contribute","purpose":"Entrenar",
     "presented_snapshot":{"title":"Entrenamiento"}},
    {"scope_code":"body_progress","access_level":"read","purpose":"Seguimiento",
     "presented_snapshot":{"title":"Progreso"}}]'::jsonb,
  extensions.digest('T-ORG-ACTIVATION-01 olivia', 'sha256'), 1::smallint,
  'a4030000-0000-4000-8000-000000000004', '01a40300-0000-7000-8000-000000000504',
  decode(repeat('e4', 32), 'hex')
);

select throws_ok(
  'execute olivia_invites_ana',
  'AF423',
  'an organization waiting for Allfit takes no clients',
  'a waiting organization cannot invite a client'
);

select is(
  (select count(*)
   from identity.invitations as invitation
   join identity.invitation_intents as intent on intent.invitation_id = invitation.id
   where invitation.organization_id = (select organization_id from olivia_gym)
     and intent.kind = 'service_relationship'),
  0::bigint,
  'the refused invitation leaves nothing behind'
);

select throws_ok(
  $$ insert into relationships.service_relationships (person_id, organization_id, status, started_at)
     values ('01a40300-0000-7000-8000-000000000021',
       (select organization_id from olivia_gym), 'active', clock_timestamp()) $$,
  'AF423',
  'an organization waiting for Allfit takes no clients',
  'no path gives a waiting organization a client, not even a direct insert'
);

-- ---------------------------------------------------------------------------
-- A gym that waits after inviting: accepting is refused
-- ---------------------------------------------------------------------------

select set_config('app.actor_person_id', '01a40300-0000-7000-8000-000000000012', true);

select is(
  (select count(*) from identity.issue_client_invitation(
    '01a40300-0000-7000-8000-000000000012', '01a40300-0000-7000-8000-000000000401',
    'email', 'ana@example.test',
    '[{"scope_code":"relationship_training","access_level":"contribute","purpose":"Entrenar",
       "presented_snapshot":{"title":"Entrenamiento"}}]'::jsonb,
    extensions.digest('T-ORG-ACTIVATION-01 bruno', 'sha256'), 1::smallint,
    'a4030000-0000-4000-8000-000000000005', '01a40300-0000-7000-8000-000000000505',
    decode(repeat('e5', 32), 'hex')
  )),
  1::bigint,
  'a gym that does not wait invites as before'
);

insert into organizations.organization_activations (organization_id)
values ('01a40300-0000-7000-8000-000000000401');

select set_config('app.actor_person_id', '01a40300-0000-7000-8000-000000000021', true),
       set_config('app.actor_verified_email', 'ana@example.test', true);

select throws_ok(
  $$ select * from identity.decide_client_invitation(
      '01a40300-0000-7000-8000-000000000021',
      extensions.digest('T-ORG-ACTIVATION-01 bruno', 'sha256'),
      (select intent.id from identity.invitation_intents as intent
       join identity.invitations as invitation on invitation.id = intent.invitation_id
       where invitation.organization_id = '01a40300-0000-7000-8000-000000000401'
         and intent.kind = 'service_relationship'),
      'accepted',
      '{"relationship_training":"accepted"}'::jsonb,
      'a4030000-0000-4000-8000-000000000006', '01a40300-0000-7000-8000-000000000506',
      decode(repeat('e6', 32), 'hex')
  ) $$,
  'AF423',
  'an organization waiting for Allfit takes no clients',
  'accepting an invitation from a waiting gym is refused'
);

-- ---------------------------------------------------------------------------
-- Allfit activates it
-- ---------------------------------------------------------------------------

select set_config('app.actor_kind', 'support', true),
       set_config('app.actor_person_id', '01a40300-0000-7000-8000-000000000003', true),
       set_config('app.actor_session_id', '01a40300-0000-7000-8000-000000000043', true);

select throws_ok(
  format(
    $$ select * from organizations.activate_organization(
      '01a40300-0000-7000-8000-000000000004', '01a40300-0000-7000-8000-000000000044',
      %L, 'a4030000-0000-4000-8000-000000000007', '01a40300-0000-7000-8000-000000000507',
      decode(repeat('e7', 32), 'hex')
    ) $$,
    (select organization_id from olivia_gym)
  ),
  '42501',
  'managing the organization lifecycle requires an effective duty',
  'a Backoffice session without the admin role does not activate a gym'
);

-- Nobody activates what nobody sees: the panel, the directory and the gym's file say it.
select is(
  (support.read_attention_panel(
    '01a40300-0000-7000-8000-000000000003', '01a40300-0000-7000-8000-000000000043'
  )->'awaiting_activation'->>'count')::integer,
  2,
  'the attention panel counts the gyms waiting for Allfit'
);

select is(
  (select array_agg(display_name || ': ' || awaiting_activation order by display_name)
   from organizations.list_backoffice_organizations(
     '01a40300-0000-7000-8000-000000000003', '01a40300-0000-7000-8000-000000000043',
     'gimnasio', 'awaiting_activation', 50, null, null
   )),
  array['Gimnasio Antiguo: true', 'Gimnasio Nuevo: true'],
  'the directory finds the waiting gyms and leaves out the one that never waited'
);

create temporary table olivia_file as
select organizations.read_backoffice_organization(
  '01a40300-0000-7000-8000-000000000003', '01a40300-0000-7000-8000-000000000043',
  (select organization_id from olivia_gym)
) as file;

select is(
  (select (file->'activation'->>'awaiting_activation')::boolean from olivia_file),
  true,
  'the gym''s file says it waits for Allfit'
);
select is(
  (select file->'premium'->>'reason' from olivia_file),
  'organization_awaiting_activation',
  'and that it gives no Pro while it waits'
);

create temporary table activated as
select * from organizations.activate_organization(
  '01a40300-0000-7000-8000-000000000003', '01a40300-0000-7000-8000-000000000043',
  (select organization_id from olivia_gym),
  'a4030000-0000-4000-8000-000000000008', '01a40300-0000-7000-8000-000000000508',
  decode(repeat('e8', 32), 'hex')
);

select is(
  (select (result->>'awaiting_activation')::boolean from activated),
  false,
  'an admin activates the gym'
);
select is((select replayed from activated), false, 'the first activation is not a replay');

select is(
  (support.read_attention_panel(
    '01a40300-0000-7000-8000-000000000003', '01a40300-0000-7000-8000-000000000043'
  )->'awaiting_activation'->>'count')::integer,
  1,
  'an activated gym leaves the panel'
);

select is(
  (select replayed from organizations.activate_organization(
    '01a40300-0000-7000-8000-000000000003', '01a40300-0000-7000-8000-000000000043',
    (select organization_id from olivia_gym),
    'a4030000-0000-4000-8000-000000000008', '01a40300-0000-7000-8000-000000000508',
    decode(repeat('e8', 32), 'hex')
  )),
  true,
  'the same command again is answered from its receipt'
);

select is(
  (select activated_by_person_id from organizations.organization_activations
   where organization_id = (select organization_id from olivia_gym)),
  '01a40300-0000-7000-8000-000000000003'::uuid,
  'the activation keeps who did it'
);

select is(
  (select (result->>'awaiting_activation')::boolean from organizations.activate_organization(
    '01a40300-0000-7000-8000-000000000003', '01a40300-0000-7000-8000-000000000043',
    '01a40300-0000-7000-8000-000000000402',
    'a4030000-0000-4000-8000-000000000009', '01a40300-0000-7000-8000-000000000509',
    decode(repeat('e9', 32), 'hex')
  )),
  false,
  'activating a gym that never waited changes nothing'
);
select is(
  (select count(*) from organizations.organization_activations
   where organization_id = '01a40300-0000-7000-8000-000000000402'),
  0::bigint,
  'and writes no activation for it'
);

select throws_ok(
  $$ select * from organizations.activate_organization(
    '01a40300-0000-7000-8000-000000000003', '01a40300-0000-7000-8000-000000000043',
    '01a40300-0000-7000-8000-0000000004ff',
    'a4030000-0000-4000-8000-00000000000a', '01a40300-0000-7000-8000-00000000050a',
    decode(repeat('ea', 32), 'hex')
  ) $$,
  'P0002',
  'organization not found',
  'an unknown organization is not found'
);

select set_config('app.actor_kind', 'person', true),
       set_config('app.actor_person_id', '01a40300-0000-7000-8000-000000000011', true);

select is(
  (select count(*) from identity.issue_client_invitation(
    '01a40300-0000-7000-8000-000000000011', (select organization_id from olivia_gym),
    'email', 'ana@example.test',
    '[{"scope_code":"relationship_training","access_level":"contribute","purpose":"Entrenar",
       "presented_snapshot":{"title":"Entrenamiento"}}]'::jsonb,
    extensions.digest('T-ORG-ACTIVATION-01 olivia', 'sha256'), 1::smallint,
    'a4030000-0000-4000-8000-00000000000b', '01a40300-0000-7000-8000-00000000050b',
    decode(repeat('eb', 32), 'hex')
  )),
  1::bigint,
  'once activated, it invites clients'
);

-- ---------------------------------------------------------------------------
-- The record does not change afterwards, and only the owner reads it
-- ---------------------------------------------------------------------------

select throws_ok(
  format(
    $$ update organizations.organization_activations set activated_at = null,
         activated_by_person_id = null, activated_by_duty_assignment_id = null
       where organization_id = %L $$,
    (select organization_id from olivia_gym)
  ),
  '55000',
  'an activation is not undone; stopping a gym is suspending it',
  'an activation is not undone'
);

select throws_ok(
  format(
    $$ delete from organizations.organization_activations where organization_id = %L $$,
    (select organization_id from olivia_gym)
  ),
  '55000',
  'an activation is the record of who let a gym take clients and is never deleted',
  'an activation is never deleted'
);

select ok(
  not has_table_privilege('allfit_api', 'organizations.organization_activations', 'select'),
  'the runtime role reads activations only through functions'
);

select * from finish();
rollback;
