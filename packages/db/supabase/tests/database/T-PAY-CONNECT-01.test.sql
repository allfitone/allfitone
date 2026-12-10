-- T-PAY-CONNECT-01 — OP-PAY-001, HU-STUDIO-073, ADR-048 choice 1: the owner connects the
-- gym's Mercado Pago account.
--
-- The API exchanges the OAuth code and seals the tokens with a key the database never holds;
-- then `payments.connect_gateway_account` writes the connection and the sealed tokens in one
-- transaction, never a plain token. Only the owner (`connect_billing_account`) connects. The same account again
-- converges; another account while one is active is a conflict; after a revocation the owner
-- connects again and the revoked row stays as history.

begin;

select plan(17);

insert into identity.people (id, given_name, family_name, status)
values
  ('019c9820-0000-7000-8000-000000000001', 'Olivia', 'Owner', 'active'),
  ('019c9820-0000-7000-8000-000000000002', 'Adela', 'Admin', 'active'),
  ('019c9820-0000-7000-8000-000000000003', 'Cesar', 'Coach', 'active'),
  ('019c9820-0000-7000-8000-000000000005', 'Otra', 'Owner', 'active');

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('019c9820-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
   '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}'),
  ('019c9820-0000-7000-8000-000000000102', 'gym', 'Gimnasio Dos',
   '{"party_kind":"legal_entity","party_name":"Dos SAS","purpose":"studio_operations"}');

insert into organizations.organization_memberships (id, organization_id, person_id, status)
values
  ('019c9820-0000-7000-8000-000000000201', '019c9820-0000-7000-8000-000000000101',
   '019c9820-0000-7000-8000-000000000001', 'active'),
  ('019c9820-0000-7000-8000-000000000202', '019c9820-0000-7000-8000-000000000101',
   '019c9820-0000-7000-8000-000000000002', 'active'),
  ('019c9820-0000-7000-8000-000000000203', '019c9820-0000-7000-8000-000000000101',
   '019c9820-0000-7000-8000-000000000003', 'active'),
  ('019c9820-0000-7000-8000-000000000205', '019c9820-0000-7000-8000-000000000102',
   '019c9820-0000-7000-8000-000000000005', 'active');

insert into organizations.membership_roles (membership_id, role_code)
values
  ('019c9820-0000-7000-8000-000000000201', 'owner'),
  ('019c9820-0000-7000-8000-000000000202', 'admin'),
  ('019c9820-0000-7000-8000-000000000203', 'coach'),
  ('019c9820-0000-7000-8000-000000000205', 'owner');

create function pg_temp.act(kind text, person uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', kind, true);
  perform set_config('app.actor_person_id', coalesce(person::text, ''), true);
  perform set_config('app.actor_org_id', '', true);
  perform set_config('app.request_id', gen_random_uuid()::text, true);
end
$$;

set local role allfit_owner;

-- Refusals first: nobody but the owner of that gym connects it.

select pg_temp.act('person', '019c9820-0000-7000-8000-000000000002');
select throws_ok(
  $$select * from payments.connect_gateway_account(
      '019c9820-0000-7000-8000-000000000002', '019c9820-0000-7000-8000-000000000101',
      '019c9820-0000-7000-8000-000000000301', 'mp-account-uno', 'v1.uno.sealed.tag',
      clock_timestamp() + interval '180 days')$$,
  '42501', null, 'an admin does not connect the account, though she manages billing'
);

select pg_temp.act('person', '019c9820-0000-7000-8000-000000000003');
select throws_ok(
  $$select * from payments.connect_gateway_account(
      '019c9820-0000-7000-8000-000000000003', '019c9820-0000-7000-8000-000000000101',
      '019c9820-0000-7000-8000-000000000301', 'mp-account-uno', 'v1.uno.sealed.tag',
      clock_timestamp() + interval '180 days')$$,
  '42501', null, 'nor does a coach'
);

select pg_temp.act('person', '019c9820-0000-7000-8000-000000000005');
select throws_ok(
  $$select * from payments.connect_gateway_account(
      '019c9820-0000-7000-8000-000000000005', '019c9820-0000-7000-8000-000000000101',
      '019c9820-0000-7000-8000-000000000301', 'mp-account-uno', 'v1.uno.sealed.tag',
      clock_timestamp() + interval '180 days')$$,
  '42501', null, 'nor the owner of the gym next door'
);

select pg_temp.act('person', '019c9820-0000-7000-8000-000000000002');
select throws_ok(
  $$select * from payments.connect_gateway_account(
      '019c9820-0000-7000-8000-000000000001', '019c9820-0000-7000-8000-000000000101',
      '019c9820-0000-7000-8000-000000000301', 'mp-account-uno', 'v1.uno.sealed.tag',
      clock_timestamp() + interval '180 days')$$,
  '42501', null, 'nobody acts under the owner''s name'
);

select pg_temp.act('person', '019c9820-0000-7000-8000-000000000001');

select throws_ok(
  $$select * from payments.connect_gateway_account(
      '019c9820-0000-7000-8000-000000000001', '019c9820-0000-7000-8000-000000000101',
      '019c9820-0000-7000-8000-000000000301', '  ', 'v1.uno.sealed.tag',
      clock_timestamp() + interval '180 days')$$,
  '22023', null, 'an account needs its gateway id'
);

select throws_ok(
  $$select * from payments.connect_gateway_account(
      '019c9820-0000-7000-8000-000000000001', '019c9820-0000-7000-8000-000000000101',
      '019c9820-0000-7000-8000-000000000301', 'mp-account-uno', '',
      clock_timestamp() + interval '180 days')$$,
  '22023', null, 'and its sealed tokens'
);

-- The owner connects.

select results_eq(
  $$select connection_id, created from payments.connect_gateway_account(
      '019c9820-0000-7000-8000-000000000001', '019c9820-0000-7000-8000-000000000101',
      '019c9820-0000-7000-8000-000000000301', 'mp-account-uno', 'v1.uno.sealed.tag',
      clock_timestamp() + interval '180 days')$$,
  $$values ('019c9820-0000-7000-8000-000000000301'::uuid, true)$$,
  'the owner connects the gym''s Mercado Pago account'
);

-- The tokens are sealed for one connection, so converging needs the live connection's id.
select throws_ok(
  $$select * from payments.connect_gateway_account(
      '019c9820-0000-7000-8000-000000000001', '019c9820-0000-7000-8000-000000000101',
      '019c9820-0000-7000-8000-000000000399', 'mp-account-uno', 'v1.uno-again.sealed.tag',
      clock_timestamp() + interval '180 days')$$,
  '40001', null,
  'tokens sealed for another connection id are refused, so the API seals again for the live one'
);

select results_eq(
  $$select connection_id, created from payments.connect_gateway_account(
      '019c9820-0000-7000-8000-000000000001', '019c9820-0000-7000-8000-000000000101',
      '019c9820-0000-7000-8000-000000000301', 'mp-account-uno', 'v1.uno-again.sealed.tag',
      clock_timestamp() + interval '180 days')$$,
  $$values ('019c9820-0000-7000-8000-000000000301'::uuid, false)$$,
  'connecting the same account again converges on the live connection, with the newest tokens'
);

select throws_ok(
  $$select * from payments.connect_gateway_account(
      '019c9820-0000-7000-8000-000000000001', '019c9820-0000-7000-8000-000000000101',
      '019c9820-0000-7000-8000-000000000302', 'mp-account-otra', 'v1.otra.sealed.tag',
      clock_timestamp() + interval '180 days')$$,
  'P0004', null, 'another account while one is active is a conflict'
);

-- Mercado Pago refuses a renewal; the worker revokes; the owner connects again.

select pg_temp.act('worker', null);
select ok(
  payments.revoke_gateway_connection_from_gateway('019c9820-0000-7000-8000-000000000301'),
  'the worker revokes the connection'
);

select pg_temp.act('person', '019c9820-0000-7000-8000-000000000001');
select results_eq(
  $$select connection_id, created from payments.connect_gateway_account(
      '019c9820-0000-7000-8000-000000000001', '019c9820-0000-7000-8000-000000000101',
      '019c9820-0000-7000-8000-000000000303', 'mp-account-uno', 'v1.uno-2.sealed.tag',
      clock_timestamp() + interval '180 days')$$,
  $$values ('019c9820-0000-7000-8000-000000000303'::uuid, true)$$,
  'after a revocation the owner connects again'
);

reset role;

select results_eq(
  $$select id, status, provider from payments.gateway_connections
    where organization_id = '019c9820-0000-7000-8000-000000000101' order by connected_at, id$$,
  $$values
    ('019c9820-0000-7000-8000-000000000301'::uuid, 'revoked'::text, 'mercado_pago'::text),
    ('019c9820-0000-7000-8000-000000000303'::uuid, 'active'::text, 'mercado_pago'::text)$$,
  'the revoked connection stays as history beside the new one'
);

select results_eq(
  $$select connection_id, external_account_ref, sealed_tokens,
           tokens_expire_at > clock_timestamp() + interval '179 days'
    from payments.gateway_credentials
    where organization_id = '019c9820-0000-7000-8000-000000000101' order by created_at, connection_id$$,
  $$values
    ('019c9820-0000-7000-8000-000000000301'::uuid, 'mp-account-uno'::text, 'v1.uno-again.sealed.tag'::text, true),
    ('019c9820-0000-7000-8000-000000000303'::uuid, 'mp-account-uno'::text, 'v1.uno-2.sealed.tag'::text, true)$$,
  'the database keeps the account id, the sealed tokens and the expiry, never a plain token'
);

select is(
  (select count(*)::int from system.outbox_events
   where event_type = 'payments.gateway_connected.v1'
     and aggregate_id in ('019c9820-0000-7000-8000-000000000301',
                          '019c9820-0000-7000-8000-000000000303')),
  2,
  'each new connection is announced once, and a converging retry announces nothing'
);

select is(
  (select count(*)::int from system.outbox_events
   where event_type = 'payments.gateway_connected.v1'
     and payload::text like '%sealed%'),
  0,
  'the announcement never carries the tokens'
);

select ok(
  has_function_privilege('allfit_api',
    'payments.connect_gateway_account(uuid, uuid, uuid, text, text, timestamptz)', 'execute'),
  'the runtime reaches the connection'
);

select * from finish();

rollback;
