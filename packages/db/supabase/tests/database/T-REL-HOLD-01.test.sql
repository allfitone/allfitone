-- T-REL-HOLD-01 — OP-REL-021 and OP-ORG-026: the first client's invitation waits with
-- the organization and goes out when Allfit activates it.
--
-- Whoever creates an organization in Studio may leave one client invitation ready. It is
-- not an invitation yet: nothing is sent and TECH-403's guards still refuse one. What
-- matters is what happens around it: nobody else reads it, a second one replaces the
-- first, activating turns it into a normal invitation once, and it goes nowhere if
-- whoever wrote it can no longer invite.

begin;

select plan(32);

insert into identity.people (id, given_name, family_name, status, contact_email, contact_email_verified_at)
values
  ('01b50000-0000-7000-8000-000000000001', 'Manager', 'Alpha', 'active', null, null),
  ('01b50000-0000-7000-8000-000000000002', 'Manager', 'Beta', 'active', null, null),
  ('01b50000-0000-7000-8000-000000000003', 'Lifecycle', 'Gamma', 'active', null, null),
  ('01b50000-0000-7000-8000-000000000011', 'Olivia', 'Nueva', 'active', 'olivia@example.test', clock_timestamp()),
  ('01b50000-0000-7000-8000-000000000012', 'Bruno', 'Ajeno', 'active', 'bruno@example.test', clock_timestamp()),
  ('01b50000-0000-7000-8000-000000000013', 'Sara', 'Sale', 'active', 'sara@example.test', null);

insert into identity.access_accounts (id, provider, issuer, subject, person_id)
values
  ('01b50000-0000-7000-8000-000000000031', 'workos', 'https://issuer.test', 'alpha500', null),
  ('01b50000-0000-7000-8000-000000000032', 'workos', 'https://issuer.test', 'beta500', null),
  ('01b50000-0000-7000-8000-000000000033', 'workos', 'https://issuer.test', 'gamma500',
    '01b50000-0000-7000-8000-000000000003');

select support.bootstrap_backoffice_administrators(
  '01b50000-0000-7000-8000-000000000001', 'alpha500',
  '01b50000-0000-7000-8000-000000000002', 'beta500',
  'https://issuer.test', clock_timestamp() + interval '30 days', 'CEREMONY-REL-HOLD-01'
);

insert into identity.access_sessions (
  id, access_account_id, provider_session_id, surface, token_hash, token_ciphertext,
  access_token_expires_at, assurance_level, authentication_method,
  assurance_verified_at, last_activity_at, absolute_expires_at
) values
  ('01b50000-0000-7000-8000-000000000041', '01b50000-0000-7000-8000-000000000031',
    'sid_alpha_500', 'backoffice', decode(repeat('d1', 32), 'hex'), 'v1.alpha',
    clock_timestamp() + interval '5 minutes', 2, 'password_totp',
    clock_timestamp(), clock_timestamp(), clock_timestamp() + interval '8 hours'),
  ('01b50000-0000-7000-8000-000000000043', '01b50000-0000-7000-8000-000000000033',
    'sid_gamma_500', 'backoffice', decode(repeat('d3', 32), 'hex'), 'v1.gamma',
    clock_timestamp() + interval '5 minutes', 2, 'password_totp',
    clock_timestamp(), clock_timestamp(), clock_timestamp() + interval '8 hours');

select support.assign_platform_role(
  '01b50000-0000-7000-8000-000000000001', '01b50000-0000-7000-8000-000000000041',
  '01b50000-0000-7000-8000-000000000003', 'allfit_admin',
  '01b50000-0000-7000-8000-000000000103', '01b50000-0000-7000-8000-000000000203',
  decode(repeat('c3', 32), 'hex')
);

insert into privacy.scope_definitions (id, scope_code, version_number, status, published_at)
values ('01b50000-0000-7000-8000-000000000301', 'relationship_training', 1, 'draft', null);
insert into privacy.scope_resource_rules (
  scope_definition_id, resource, field, data_classification_code, max_action
) values ('01b50000-0000-7000-8000-000000000301', 'planning.program_assignments', '*', 'training', 'contribute');
update privacy.scope_definitions
   set status = 'published', published_at = clock_timestamp()
 where id = '01b50000-0000-7000-8000-000000000301';

create function pg_temp.act_as(p_kind text, p_person uuid, p_session uuid default null)
returns void language sql as $$
  select set_config('app.actor_kind', p_kind, true),
         set_config('app.actor_person_id', coalesce(p_person::text, ''), true),
         set_config('app.actor_session_id', coalesce(p_session::text, ''), true),
         set_config('app.request_id', gen_random_uuid()::text, true);
$$;

create function pg_temp.hold(
  p_person uuid, p_organization uuid, p_contact text, p_n integer, p_scopes jsonb default
  '[{"scope_code":"relationship_training","access_level":"read","purpose":"Entrenar",
     "presented_snapshot":{"title":"Entrenamiento"}}]'
)
returns table (contact_hint text, replayed boolean) language sql as $$
  select * from identity.hold_client_invitation(
    p_person, p_organization, 'email', p_contact, p_scopes,
    extensions.digest('T-REL-HOLD-01 ' || p_n, 'sha256'), 1::smallint,
    ('b5000000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid,
    ('01b50000-0000-7000-8000-' || lpad((600 + p_n)::text, 12, '0'))::uuid,
    extensions.digest(p_contact, 'sha256')
  );
$$;

create function pg_temp.activate(p_organization uuid, p_n integer)
returns table (result jsonb, replayed boolean) language sql as $$
  select * from organizations.activate_organization(
    '01b50000-0000-7000-8000-000000000003', '01b50000-0000-7000-8000-000000000043',
    p_organization,
    ('b5000000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid,
    ('01b50000-0000-7000-8000-' || lpad((600 + p_n)::text, 12, '0'))::uuid,
    decode(repeat('ea', 32), 'hex')
  );
$$;

-- ---------------------------------------------------------------------------
-- Olivia works alone and leaves her first client's invitation ready
-- ---------------------------------------------------------------------------

select pg_temp.act_as('person', '01b50000-0000-7000-8000-000000000011');
create temporary table olivia as
select * from organizations.create_organization(
  '01b50000-0000-7000-8000-000000000011', 'Olivia Entrena', 'professional_practice',
  'natural_person', 'Olivia Nueva',
  'b5000000-0000-4000-8000-000000000101', '01b50000-0000-7000-8000-000000000701',
  decode(repeat('e1', 32), 'hex')
);

select is(
  organizations.read_studio_setup('01b50000-0000-7000-8000-000000000011',
    (select organization_id from olivia)),
  '{"awaiting_activation": true, "first_day": true, "held_client_invitation": null}'::jsonb,
  'a new organization waits, has nothing yet and holds no invitation'
);

select results_eq(
  $$ select * from pg_temp.hold('01b50000-0000-7000-8000-000000000011',
       (select organization_id from olivia), ' Equivocada@example.test ', 1) $$,
  $$ values ('e***@example.test'::text, false) $$,
  'the invitation is kept and answered with the contact masked'
);
select results_eq(
  $$ select * from pg_temp.hold('01b50000-0000-7000-8000-000000000011',
       (select organization_id from olivia), ' Equivocada@example.test ', 1) $$,
  $$ values ('e***@example.test'::text, true) $$,
  'the same command again is a replay'
);
select results_eq(
  $$ select * from pg_temp.hold('01b50000-0000-7000-8000-000000000011',
       (select organization_id from olivia), 'ana@example.test', 2) $$,
  $$ values ('a***@example.test'::text, false) $$,
  'a second one is accepted'
);
select results_eq(
  $$ select contact::text from identity.held_client_invitations
     where organization_id = (select organization_id from olivia) $$,
  $$ values ('ana@example.test') $$,
  'and replaces the first: an organization holds one'
);
select is(
  organizations.read_studio_setup('01b50000-0000-7000-8000-000000000011',
    (select organization_id from olivia))->'held_client_invitation',
  '{"contact_hint": "a***@example.test"}'::jsonb,
  'Studio reads that it is ready, with the contact masked'
);
select is(
  (select count(*) from identity.invitations
   where organization_id = (select organization_id from olivia)),
  0::bigint,
  'nothing is an invitation yet'
);
select is(
  (select count(*) from system.outbox_events
   where event_type = 'relationship.client_invited.v1'
     and aggregate_id in ('01b50000-0000-7000-8000-000000000601', '01b50000-0000-7000-8000-000000000602')),
  0::bigint,
  'and nobody is written to'
);

-- ---------------------------------------------------------------------------
-- What is refused
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ select * from pg_temp.hold('01b50000-0000-7000-8000-000000000011',
       (select organization_id from olivia), 'sin-arroba', 3) $$,
  '22023', 'invalid client invitation', 'an address that is not one is refused'
);
select throws_ok(
  $$ select * from pg_temp.hold('01b50000-0000-7000-8000-000000000011',
       (select organization_id from olivia), 'ana@example.test', 4, '[]') $$,
  '22023', 'invalid client invitation', 'an invitation that asks for nothing is refused'
);
select throws_ok(
  $$ select * from pg_temp.hold('01b50000-0000-7000-8000-000000000011',
       (select organization_id from olivia), 'ana@example.test', 5,
       '[{"scope_code":"no_existe","access_level":"read","purpose":"x","presented_snapshot":{}}]') $$,
  '22023', 'no published scope definition for the offer', 'a scope nobody published is refused'
);

select pg_temp.act_as('person', '01b50000-0000-7000-8000-000000000012');
select throws_ok(
  $$ select * from pg_temp.hold('01b50000-0000-7000-8000-000000000012',
       (select organization_id from olivia), 'ana@example.test', 6) $$,
  'P0002', 'organization membership not found', 'somebody outside cannot leave an invitation in it'
);
select throws_ok(
  $$ select * from pg_temp.hold('01b50000-0000-7000-8000-000000000011',
       (select organization_id from olivia), 'ana@example.test', 7) $$,
  '42501', 'person actor mismatch', 'nor in the name of its owner'
);
select throws_ok(
  $$ select organizations.read_studio_setup('01b50000-0000-7000-8000-000000000012',
       (select organization_id from olivia)) $$,
  '42501', 'a live membership is required', 'nor read how it is doing'
);
select ok(
  not has_table_privilege('allfit_api', 'identity.held_client_invitations', 'select'),
  'the runtime role reads it only through functions'
);
select ok(
  not has_function_privilege('allfit_api', 'identity.release_held_client_invitation(uuid)', 'execute'),
  'and cannot send it itself'
);

-- ---------------------------------------------------------------------------
-- Allfit activates the organization
-- ---------------------------------------------------------------------------

select pg_temp.act_as('support', '01b50000-0000-7000-8000-000000000003', '01b50000-0000-7000-8000-000000000043');
select is(
  (select (result->>'awaiting_activation')::boolean
   from pg_temp.activate((select organization_id from olivia), 20)),
  false,
  'an admin activates it'
);
select results_eq(
  $$ select invitation.id, invitation.contact::text, invitation.status::text,
            invitation.token_hash = extensions.digest('T-REL-HOLD-01 2', 'sha256'),
            invitation.issued_by_membership_id, invitation.expires_at > clock_timestamp() + interval '6 days',
            intent.kind::text, option.scope_code, option.offered_access_level::text, option.purpose
     from identity.invitations as invitation
     join identity.invitation_intents as intent on intent.invitation_id = invitation.id
     join privacy.invitation_scope_options as option on option.invitation_intent_id = intent.id
     where invitation.organization_id = (select organization_id from olivia) $$,
  $$ select '01b50000-0000-7000-8000-000000000602'::uuid, 'ana@example.test'::text, 'pending'::text, true,
            (select membership_id from olivia), true,
            'service_relationship'::text, 'relationship_training'::text, 'read'::text, 'Entrenar'::text
  $$,
  'and it becomes a normal invitation, with a week from today'
);
select is(
  (select count(*) from system.outbox_events
   where event_type = 'relationship.client_invited.v1'
     and aggregate_id = '01b50000-0000-7000-8000-000000000602'),
  1::bigint,
  'which is sent'
);
select is_empty(
  $$ select 1 from identity.held_client_invitations
     where organization_id = (select organization_id from olivia) $$,
  'the copy that waited is gone'
);
select is(
  (select payload from system.outbox_events
   where event_type = 'organization.activated.v1'
     and aggregate_id = (select organization_id from olivia)),
  (select jsonb_build_object('organization_id', organization_id, 'client_invited', true) from olivia),
  'the owner is told, and the event says an invitation went out'
);

select is(
  (select replayed from pg_temp.activate((select organization_id from olivia), 20)),
  true, 'activating again is a replay'
);
select is(
  (select count(*) from system.outbox_events
   where event_type in ('organization.activated.v1', 'relationship.client_invited.v1')
     and aggregate_id in ((select organization_id from olivia), '01b50000-0000-7000-8000-000000000602')),
  2::bigint,
  'and tells nobody twice'
);

-- Where the owner's email goes is asked by the worker, and only by it.
select throws_ok(
  $$ select organizations.activation_notice((select id from system.outbox_events
       where event_type = 'organization.activated.v1'
         and aggregate_id = (select organization_id from olivia))) $$,
  '42501', null, 'nobody but the worker asks where that email goes'
);
select pg_temp.act_as('worker', null);
select is(
  organizations.activation_notice((select id from system.outbox_events
    where event_type = 'organization.activated.v1'
      and aggregate_id = (select organization_id from olivia))),
  (select jsonb_build_object('contact', 'olivia@example.test', 'locale', 'es',
     'organization_id', organization_id, 'organization_name', 'Olivia Entrena',
     'client_invited', true) from olivia),
  'it goes to the owner, at the address they verified'
);

select pg_temp.act_as('person', '01b50000-0000-7000-8000-000000000011');
select throws_ok(
  $$ select * from pg_temp.hold('01b50000-0000-7000-8000-000000000011',
       (select organization_id from olivia), 'leo@example.test', 8) $$,
  'P0004', 'the organization no longer waits', 'an organization that does not wait invites directly'
);
select is(
  organizations.read_studio_setup('01b50000-0000-7000-8000-000000000011',
    (select organization_id from olivia)),
  '{"awaiting_activation": false, "first_day": true, "held_client_invitation": null}'::jsonb,
  'Studio sees it no longer waits'
);

-- ---------------------------------------------------------------------------
-- Nothing goes out in the name of somebody who can no longer invite
-- ---------------------------------------------------------------------------

select pg_temp.act_as('person', '01b50000-0000-7000-8000-000000000012');
create temporary table bruno as
select * from organizations.create_organization(
  '01b50000-0000-7000-8000-000000000012', 'Box Bruno', 'gym', 'natural_person', 'Bruno Ajeno',
  'b5000000-0000-4000-8000-000000000102', '01b50000-0000-7000-8000-000000000702',
  decode(repeat('e2', 32), 'hex')
);
insert into organizations.organization_memberships (id, organization_id, person_id, status)
values ('01b50000-0000-7000-8000-000000000511', (select organization_id from bruno),
  '01b50000-0000-7000-8000-000000000013', 'active');
insert into organizations.membership_roles (membership_id, role_code)
values ('01b50000-0000-7000-8000-000000000511', 'staff');
select pg_temp.act_as('person', '01b50000-0000-7000-8000-000000000013');
select is(
  (select contact_hint from pg_temp.hold('01b50000-0000-7000-8000-000000000013',
    (select organization_id from bruno), 'leo@example.test', 9)),
  'l***@example.test',
  'whoever may invite clients may leave one ready'
);
update organizations.organization_memberships
set status = 'terminated', ended_at = clock_timestamp()
where id = '01b50000-0000-7000-8000-000000000511';

select pg_temp.act_as('support', '01b50000-0000-7000-8000-000000000003', '01b50000-0000-7000-8000-000000000043');
select lives_ok(
  $$ select * from pg_temp.activate((select organization_id from bruno), 21) $$,
  'its organization is activated all the same'
);
select is(
  (select count(*) from identity.invitations
   where organization_id = (select organization_id from bruno))
  + (select count(*) from identity.held_client_invitations
     where organization_id = (select organization_id from bruno)),
  0::bigint,
  'but what they left is not sent, and is not kept'
);
select is(
  (select (payload->>'client_invited')::boolean from system.outbox_events
   where event_type = 'organization.activated.v1'
     and aggregate_id = (select organization_id from bruno)),
  false,
  'and the owner is not told that it was'
);

-- ---------------------------------------------------------------------------
-- An organization that closes keeps nobody's address
-- ---------------------------------------------------------------------------

select pg_temp.act_as('person', '01b50000-0000-7000-8000-000000000011');
create temporary table closing as
select * from organizations.create_organization(
  '01b50000-0000-7000-8000-000000000011', 'Olivia Dos', 'gym', 'natural_person', 'Olivia Nueva',
  'b5000000-0000-4000-8000-000000000103', '01b50000-0000-7000-8000-000000000703',
  decode(repeat('e3', 32), 'hex')
);
select contact_hint from pg_temp.hold('01b50000-0000-7000-8000-000000000011',
  (select organization_id from closing), 'leo@example.test', 10);
update organizations.organizations set status = 'closed'
where id = (select organization_id from closing);
select is_empty(
  $$ select 1 from identity.held_client_invitations
     where organization_id = (select organization_id from closing) $$,
  'closing the organization forgets the invitation it held'
);

select * from finish();
rollback;
