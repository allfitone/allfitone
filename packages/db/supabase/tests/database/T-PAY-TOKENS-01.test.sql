-- T-PAY-TOKENS-01 — ADR-056 plan block 5: the worker renews a gym's tokens before they expire.
--
-- The gateway's tokens expire. The worker reads which connections are due: active, with no
-- known expiry or expiring within 30 days, soonest first. After renewing one it records the
-- new expiry, and the connection leaves the list until it is due again. A disconnected gym
-- is never renewed.

begin;

select plan(13);

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('019c9800-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
   '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}'),
  ('019c9800-0000-7000-8000-000000000102', 'gym', 'Gimnasio Dos',
   '{"party_kind":"legal_entity","party_name":"Dos SAS","purpose":"studio_operations"}'),
  ('019c9800-0000-7000-8000-000000000103', 'gym', 'Gimnasio Tres',
   '{"party_kind":"legal_entity","party_name":"Tres SAS","purpose":"studio_operations"}'),
  ('019c9800-0000-7000-8000-000000000104', 'gym', 'Gimnasio Cuatro',
   '{"party_kind":"legal_entity","party_name":"Cuatro SAS","purpose":"studio_operations"}');

insert into payments.gateway_connections
  (id, organization_id, provider, status, connected_at, revoked_at)
values
  ('019c9800-0000-7000-8000-000000000301', '019c9800-0000-7000-8000-000000000101',
   'mercado_pago', 'active', clock_timestamp() - interval '10 days', null),
  ('019c9800-0000-7000-8000-000000000302', '019c9800-0000-7000-8000-000000000102',
   'mercado_pago', 'active', clock_timestamp() - interval '10 days', null),
  ('019c9800-0000-7000-8000-000000000303', '019c9800-0000-7000-8000-000000000103',
   'mercado_pago', 'active', clock_timestamp() - interval '10 days', null),
  ('019c9800-0000-7000-8000-000000000304', '019c9800-0000-7000-8000-000000000104',
   'mercado_pago', 'revoked', clock_timestamp() - interval '10 days', clock_timestamp());

insert into payments.gateway_credentials
  (connection_id, organization_id, external_account_ref, sealed_tokens, tokens_expire_at)
values
  -- Uno: expiry unknown: due first.
  ('019c9800-0000-7000-8000-000000000301', '019c9800-0000-7000-8000-000000000101',
   'mp-account-uno', 'v1.uno.sealed.tag', null),
  -- Dos: expires in 100 days: not due.
  ('019c9800-0000-7000-8000-000000000302', '019c9800-0000-7000-8000-000000000102',
   'mp-account-dos', 'v1.dos.sealed.tag', clock_timestamp() + interval '100 days'),
  -- Tres: expires in 10 days: due.
  ('019c9800-0000-7000-8000-000000000303', '019c9800-0000-7000-8000-000000000103',
   'mp-account-tres', 'v1.tres.sealed.tag', clock_timestamp() + interval '10 days'),
  -- Cuatro: disconnected: never renewed.
  ('019c9800-0000-7000-8000-000000000304', '019c9800-0000-7000-8000-000000000104',
   'mp-account-cuatro', 'v1.cuatro.sealed.tag', null);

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
  $$select * from payments.list_gateway_credentials_to_refresh(50)$$,
  '42501',
  null,
  'nobody but the worker reads which tokens are due'
);

select throws_ok(
  $$select payments.record_gateway_tokens_refreshed(
      '019c9800-0000-7000-8000-000000000301', 'v1.renewed.sealed.tag', clock_timestamp() + interval '180 days')$$,
  '42501',
  null,
  'nor records a renewal'
);

select pg_temp.act('worker');

select results_eq(
  $$select connection_id, organization_id, sealed_tokens
    from payments.list_gateway_credentials_to_refresh(50)$$,
  $$values
    ('019c9800-0000-7000-8000-000000000301'::uuid, '019c9800-0000-7000-8000-000000000101'::uuid,
     'v1.uno.sealed.tag'::text),
    ('019c9800-0000-7000-8000-000000000303'::uuid, '019c9800-0000-7000-8000-000000000103'::uuid,
     'v1.tres.sealed.tag'::text)$$,
  'only active connections with an unknown expiry or one within 30 days, soonest first'
);

select is(
  (select count(*)::int from payments.list_gateway_credentials_to_refresh(1)),
  1,
  'a backlog drains in batches'
);

select throws_ok(
  $$select * from payments.list_gateway_credentials_to_refresh(0)$$,
  '22023',
  null,
  'a batch holds at least one'
);

select throws_ok(
  $$select * from payments.list_gateway_credentials_to_refresh(1000)$$,
  '22023',
  null,
  'and at most two hundred'
);

select throws_ok(
  $$select payments.record_gateway_tokens_refreshed(
      '019c9800-0000-7000-8000-000000000301', 'v1.renewed.sealed.tag', clock_timestamp() - interval '1 day')$$,
  '22023',
  null,
  'a renewal that already expired is not recorded'
);

select ok(
  payments.record_gateway_tokens_refreshed(
    '019c9800-0000-7000-8000-000000000301', 'v1.renewed.sealed.tag', clock_timestamp() + interval '180 days'),
  'the worker records the new expiry'
);

select results_eq(
  $$select connection_id from payments.list_gateway_credentials_to_refresh(50)$$,
  $$values ('019c9800-0000-7000-8000-000000000303'::uuid)$$,
  'and the connection leaves the list until it is due again'
);

select throws_ok(
  $$select payments.record_gateway_tokens_refreshed(
      '019c9800-0000-7000-8000-000000000999', 'v1.renewed.sealed.tag', clock_timestamp() + interval '180 days')$$,
  'P0002',
  null,
  'a connection that does not exist is not renewed'
);

select throws_ok(
  $$select payments.record_gateway_tokens_refreshed(
      '019c9800-0000-7000-8000-000000000304', 'v1.renewed.sealed.tag', clock_timestamp() + interval '180 days')$$,
  '55000',
  null,
  'nor one the gym disconnected'
);

reset role;

select ok(
  has_function_privilege('allfit_api',
    'payments.list_gateway_credentials_to_refresh(integer)', 'execute'),
  'the runtime reaches the listing'
);

select ok(
  has_function_privilege('allfit_api',
    'payments.record_gateway_tokens_refreshed(uuid, text, timestamptz)', 'execute'),
  'and the renewal'
);

select * from finish();

rollback;
