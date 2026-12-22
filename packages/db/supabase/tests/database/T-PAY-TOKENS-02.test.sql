-- T-PAY-TOKENS-02 — ADR-048 choice 1: a renewal Mercado Pago refuses revokes the connection.
--
-- When the gateway refuses to renew a gym's tokens, the connection becomes `revoked`: no
-- subscription can start through it, the worker stops renewing it, and Studio asks the owner
-- to connect again. Only the worker does it, only to an active connection, and a second
-- call converges without touching anything.

begin;

select plan(10);

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('019c9810-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
   '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}'),
  ('019c9810-0000-7000-8000-000000000102', 'gym', 'Gimnasio Dos',
   '{"party_kind":"legal_entity","party_name":"Dos SAS","purpose":"studio_operations"}');

insert into payments.gateway_connections
  (id, organization_id, provider, status, connected_at, revoked_at)
values
  ('019c9810-0000-7000-8000-000000000301', '019c9810-0000-7000-8000-000000000101',
   'mercado_pago', 'active', clock_timestamp() - interval '10 days', null),
  ('019c9810-0000-7000-8000-000000000302', '019c9810-0000-7000-8000-000000000102',
   'mercado_pago', 'active', clock_timestamp() - interval '10 days', null);

insert into payments.gateway_credentials
  (connection_id, organization_id, external_account_ref, sealed_tokens, tokens_expire_at)
values
  ('019c9810-0000-7000-8000-000000000301', '019c9810-0000-7000-8000-000000000101',
   'mp-account-uno', 'v1.uno.sealed.tag', clock_timestamp() + interval '5 days'),
  ('019c9810-0000-7000-8000-000000000302', '019c9810-0000-7000-8000-000000000102',
   'mp-account-dos', 'v1.dos.sealed.tag', clock_timestamp() + interval '5 days');

create function pg_temp.act(kind text) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', kind, true);
  perform set_config('app.actor_person_id', '', true);
  perform set_config('app.actor_org_id', '', true);
  perform set_config('app.request_id', gen_random_uuid()::text, true);
end
$$;

set local role allfit_owner;

select pg_temp.act('person');

select throws_ok(
  $$select payments.revoke_gateway_connection_from_gateway(
      '019c9810-0000-7000-8000-000000000301')$$,
  '42501',
  null,
  'nobody but the worker revokes a connection on the gateway''s word'
);

select pg_temp.act('worker');

select ok(
  payments.revoke_gateway_connection_from_gateway('019c9810-0000-7000-8000-000000000301'),
  'the worker revokes the connection whose renewal was refused'
);

select results_eq(
  $$select connection_id from payments.list_gateway_credentials_to_refresh(50)$$,
  $$values ('019c9810-0000-7000-8000-000000000302'::uuid)$$,
  'a revoked connection is never renewed again, and the other gym is untouched'
);

select is(
  payments.revoke_gateway_connection_from_gateway('019c9810-0000-7000-8000-000000000301'),
  false,
  'revoking it again converges and changes nothing'
);

select throws_ok(
  $$select payments.revoke_gateway_connection_from_gateway(
      '019c9810-0000-7000-8000-000000000999')$$,
  'P0002',
  null,
  'a connection that does not exist is not revoked'
);

reset role;

select is(
  (select status from payments.gateway_connections
   where id = '019c9810-0000-7000-8000-000000000301'),
  'revoked',
  'the connection reads as revoked'
);

select ok(
  (select revoked_at is not null from payments.gateway_connections
   where id = '019c9810-0000-7000-8000-000000000301'),
  'with the moment it was revoked'
);

select is(
  (select status from payments.gateway_connections
   where id = '019c9810-0000-7000-8000-000000000302'),
  'active',
  'another gym''s connection stays active'
);

select is(
  (select count(*)::int from payments.gateway_credentials
   where connection_id = '019c9810-0000-7000-8000-000000000301'),
  1,
  'the credentials row stays, as the gym''s history'
);

select ok(
  has_function_privilege('allfit_api',
    'payments.revoke_gateway_connection_from_gateway(uuid)', 'execute'),
  'the runtime reaches the revocation'
);

select * from finish();

rollback;
