-- T-PAY-CONNECT-03 — OP-PAY-001, HU-STUDIO-073: Cobros reads whether the gym's Mercado Pago
-- account is connected, and the owner disconnects it.
--
-- The status is read by `manage_billing` (owner and admin) and says only none, connected or
-- revoked, with when it connected: never the account, never the sealed tokens. Disconnecting
-- is the owner's alone (`connect_billing_account`, the same capability as connecting). It
-- revokes the live connection, converges when there is none, is announced once without the
-- tokens, and keeps the row and its credentials as history.

begin;

select plan(21);

insert into identity.people (id, given_name, family_name, status)
values
  ('019c9840-0000-7000-8000-000000000001', 'Olivia', 'Owner', 'active'),
  ('019c9840-0000-7000-8000-000000000002', 'Adela', 'Admin', 'active'),
  ('019c9840-0000-7000-8000-000000000003', 'Cesar', 'Coach', 'active'),
  ('019c9840-0000-7000-8000-000000000005', 'Otra', 'Owner', 'active');

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('019c9840-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
   '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}'),
  ('019c9840-0000-7000-8000-000000000102', 'gym', 'Gimnasio Dos',
   '{"party_kind":"legal_entity","party_name":"Dos SAS","purpose":"studio_operations"}');

insert into organizations.organization_memberships (id, organization_id, person_id, status)
values
  ('019c9840-0000-7000-8000-000000000201', '019c9840-0000-7000-8000-000000000101',
   '019c9840-0000-7000-8000-000000000001', 'active'),
  ('019c9840-0000-7000-8000-000000000202', '019c9840-0000-7000-8000-000000000101',
   '019c9840-0000-7000-8000-000000000002', 'active'),
  ('019c9840-0000-7000-8000-000000000203', '019c9840-0000-7000-8000-000000000101',
   '019c9840-0000-7000-8000-000000000003', 'active'),
  ('019c9840-0000-7000-8000-000000000205', '019c9840-0000-7000-8000-000000000102',
   '019c9840-0000-7000-8000-000000000005', 'active');

insert into organizations.membership_roles (membership_id, role_code)
values
  ('019c9840-0000-7000-8000-000000000201', 'owner'),
  ('019c9840-0000-7000-8000-000000000202', 'admin'),
  ('019c9840-0000-7000-8000-000000000203', 'coach'),
  ('019c9840-0000-7000-8000-000000000205', 'owner');

-- Uno is connected; Dos never was.
insert into payments.gateway_connections (id, organization_id, provider, status, connected_at)
values ('019c9840-0000-7000-8000-000000000301', '019c9840-0000-7000-8000-000000000101',
        'mercado_pago', 'active', '2026-11-01 10:00:00+00');

insert into payments.gateway_credentials
  (connection_id, organization_id, external_account_ref, sealed_tokens)
values ('019c9840-0000-7000-8000-000000000301', '019c9840-0000-7000-8000-000000000101',
        'mp-account-uno', 'v1.uno.sealed.tag');

create function pg_temp.act(person uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'person', true);
  perform set_config('app.actor_person_id', person::text, true);
  perform set_config('app.actor_org_id', '', true);
  perform set_config('app.request_id', gen_random_uuid()::text, true);
end
$$;

set local role allfit_owner;

-- Reading the status: manage_billing only, and only the fact.

select pg_temp.act('019c9840-0000-7000-8000-000000000003');
select throws_ok(
  $$select * from payments.gateway_connection_status(
      '019c9840-0000-7000-8000-000000000003', '019c9840-0000-7000-8000-000000000101')$$,
  '42501', null, 'a coach is not told whether the gym is connected'
);

select pg_temp.act('019c9840-0000-7000-8000-000000000005');
select throws_ok(
  $$select * from payments.gateway_connection_status(
      '019c9840-0000-7000-8000-000000000005', '019c9840-0000-7000-8000-000000000101')$$,
  '42501', null, 'nor the owner of the gym next door'
);

select pg_temp.act('019c9840-0000-7000-8000-000000000002');
select throws_ok(
  $$select * from payments.gateway_connection_status(
      '019c9840-0000-7000-8000-000000000001', '019c9840-0000-7000-8000-000000000101')$$,
  '42501', null, 'nobody reads under another person''s name'
);

select results_eq(
  $$select status, connected_at from payments.gateway_connection_status(
      '019c9840-0000-7000-8000-000000000002', '019c9840-0000-7000-8000-000000000101')$$,
  $$values ('connected'::text, '2026-11-01 10:00:00+00'::timestamptz)$$,
  'an admin, who manages billing, reads that the gym is connected and since when'
);

select pg_temp.act('019c9840-0000-7000-8000-000000000001');
select results_eq(
  $$select status, connected_at from payments.gateway_connection_status(
      '019c9840-0000-7000-8000-000000000001', '019c9840-0000-7000-8000-000000000101')$$,
  $$values ('connected'::text, '2026-11-01 10:00:00+00'::timestamptz)$$,
  'so does the owner'
);

select pg_temp.act('019c9840-0000-7000-8000-000000000005');
select results_eq(
  $$select status, connected_at from payments.gateway_connection_status(
      '019c9840-0000-7000-8000-000000000005', '019c9840-0000-7000-8000-000000000102')$$,
  $$values ('none'::text, null::timestamptz)$$,
  'a gym that never connected reads none'
);

select is(
  pg_get_function_result('payments.gateway_connection_status(uuid, uuid)'::regprocedure),
  'TABLE(status text, connected_at timestamp with time zone)',
  'the answer is the status and its date, never an account or a token'
);

-- Disconnecting: the owner of that gym alone.

select pg_temp.act('019c9840-0000-7000-8000-000000000002');
select throws_ok(
  $$select payments.disconnect_gateway_account(
      '019c9840-0000-7000-8000-000000000002', '019c9840-0000-7000-8000-000000000101')$$,
  '42501', null, 'an admin does not disconnect, though she manages billing'
);

select pg_temp.act('019c9840-0000-7000-8000-000000000003');
select throws_ok(
  $$select payments.disconnect_gateway_account(
      '019c9840-0000-7000-8000-000000000003', '019c9840-0000-7000-8000-000000000101')$$,
  '42501', null, 'nor does a coach'
);

select pg_temp.act('019c9840-0000-7000-8000-000000000005');
select throws_ok(
  $$select payments.disconnect_gateway_account(
      '019c9840-0000-7000-8000-000000000005', '019c9840-0000-7000-8000-000000000101')$$,
  '42501', null, 'nor the owner of the gym next door'
);

select pg_temp.act('019c9840-0000-7000-8000-000000000002');
select throws_ok(
  $$select payments.disconnect_gateway_account(
      '019c9840-0000-7000-8000-000000000001', '019c9840-0000-7000-8000-000000000101')$$,
  '42501', null, 'nobody disconnects under the owner''s name'
);

select pg_temp.act('019c9840-0000-7000-8000-000000000001');
select is(
  payments.disconnect_gateway_account(
    '019c9840-0000-7000-8000-000000000001', '019c9840-0000-7000-8000-000000000101'),
  true,
  'the owner disconnects the gym''s account'
);

select is(
  payments.disconnect_gateway_account(
    '019c9840-0000-7000-8000-000000000001', '019c9840-0000-7000-8000-000000000101'),
  false,
  'disconnecting again converges and changes nothing'
);

select results_eq(
  $$select status, connected_at from payments.gateway_connection_status(
      '019c9840-0000-7000-8000-000000000001', '019c9840-0000-7000-8000-000000000101')$$,
  $$values ('revoked'::text, null::timestamptz)$$,
  'after disconnecting the gym reads revoked'
);

select pg_temp.act('019c9840-0000-7000-8000-000000000005');
select is(
  payments.disconnect_gateway_account(
    '019c9840-0000-7000-8000-000000000005', '019c9840-0000-7000-8000-000000000102'),
  false,
  'a gym with nothing connected converges too'
);

reset role;

select results_eq(
  $$select status, revoked_at is not null from payments.gateway_connections
    where id = '019c9840-0000-7000-8000-000000000301'$$,
  $$values ('revoked'::text, true)$$,
  'the connection is revoked, with its date'
);

select is(
  (select count(*)::int from payments.gateway_credentials
   where connection_id = '019c9840-0000-7000-8000-000000000301'),
  1,
  'the row and its sealed tokens stay as history, out of the worker''s reach'
);

select is(
  (select count(*)::int from system.outbox_events
   where event_type = 'payments.gateway_disconnected.v1'
     and aggregate_id = '019c9840-0000-7000-8000-000000000301'),
  1,
  'disconnecting is announced once, and the converging retry announces nothing'
);

select is(
  (select count(*)::int from system.outbox_events
   where event_type = 'payments.gateway_disconnected.v1'
     and (payload::text like '%sealed%' or payload::text like '%mp-account%')),
  0,
  'the announcement never carries the account or the tokens'
);

select ok(
  has_function_privilege('allfit_api',
    'payments.gateway_connection_status(uuid, uuid)', 'execute'),
  'the runtime reads the status'
);

select ok(
  has_function_privilege('allfit_api',
    'payments.disconnect_gateway_account(uuid, uuid)', 'execute'),
  'the runtime disconnects'
);

select * from finish();

rollback;
