-- T-PAY-CONNECT-02 — OP-PAY-001, ADR-056: before sending the owner to Mercado Pago, the API asks
-- which connection the tokens will be sealed for.
--
-- The tokens are sealed for one connection id. When the gym already has an active connection,
-- reconnecting converges on it, so the API must seal for that id. Only the owner of that gym
-- (`connect_billing_account`) asks, and the answer is only an id: never an account or a token.

begin;

select plan(7);

insert into identity.people (id, given_name, family_name, status)
values
  ('019c9830-0000-7000-8000-000000000001', 'Olivia', 'Owner', 'active'),
  ('019c9830-0000-7000-8000-000000000002', 'Adela', 'Admin', 'active'),
  ('019c9830-0000-7000-8000-000000000005', 'Otra', 'Owner', 'active');

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('019c9830-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
   '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}'),
  ('019c9830-0000-7000-8000-000000000102', 'gym', 'Gimnasio Dos',
   '{"party_kind":"legal_entity","party_name":"Dos SAS","purpose":"studio_operations"}');

insert into organizations.organization_memberships (id, organization_id, person_id, status)
values
  ('019c9830-0000-7000-8000-000000000201', '019c9830-0000-7000-8000-000000000101',
   '019c9830-0000-7000-8000-000000000001', 'active'),
  ('019c9830-0000-7000-8000-000000000202', '019c9830-0000-7000-8000-000000000101',
   '019c9830-0000-7000-8000-000000000002', 'active'),
  ('019c9830-0000-7000-8000-000000000205', '019c9830-0000-7000-8000-000000000102',
   '019c9830-0000-7000-8000-000000000005', 'active'),
  ('019c9830-0000-7000-8000-000000000206', '019c9830-0000-7000-8000-000000000102',
   '019c9830-0000-7000-8000-000000000001', 'active');

insert into organizations.membership_roles (membership_id, role_code)
values
  ('019c9830-0000-7000-8000-000000000201', 'owner'),
  ('019c9830-0000-7000-8000-000000000202', 'admin'),
  ('019c9830-0000-7000-8000-000000000205', 'owner'),
  ('019c9830-0000-7000-8000-000000000206', 'owner');

-- Uno has a revoked connection only; Dos has an active one.
insert into payments.gateway_connections
  (id, organization_id, provider, status, connected_at, revoked_at)
values
  ('019c9830-0000-7000-8000-000000000301', '019c9830-0000-7000-8000-000000000101',
   'mercado_pago', 'revoked', clock_timestamp() - interval '10 days', clock_timestamp()),
  ('019c9830-0000-7000-8000-000000000302', '019c9830-0000-7000-8000-000000000102',
   'mercado_pago', 'active', clock_timestamp() - interval '10 days', null);

insert into payments.gateway_credentials
  (connection_id, organization_id, external_account_ref, sealed_tokens)
values
  ('019c9830-0000-7000-8000-000000000301', '019c9830-0000-7000-8000-000000000101',
   'mp-account-uno', 'v1.uno.sealed.tag'),
  ('019c9830-0000-7000-8000-000000000302', '019c9830-0000-7000-8000-000000000102',
   'mp-account-dos', 'v1.dos.sealed.tag');

create function pg_temp.act(person uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'person', true);
  perform set_config('app.actor_person_id', person::text, true);
  perform set_config('app.actor_org_id', '', true);
  perform set_config('app.request_id', gen_random_uuid()::text, true);
end
$$;

set local role allfit_owner;

select pg_temp.act('019c9830-0000-7000-8000-000000000002');
select throws_ok(
  $$select payments.live_gateway_connection_for_owner(
      '019c9830-0000-7000-8000-000000000002', '019c9830-0000-7000-8000-000000000101')$$,
  '42501', null, 'an admin is not told, though she manages billing'
);

select throws_ok(
  $$select payments.live_gateway_connection_for_owner(
      '019c9830-0000-7000-8000-000000000001', '019c9830-0000-7000-8000-000000000101')$$,
  '42501', null, 'nobody asks under the owner''s name'
);

select pg_temp.act('019c9830-0000-7000-8000-000000000005');
select throws_ok(
  $$select payments.live_gateway_connection_for_owner(
      '019c9830-0000-7000-8000-000000000005', '019c9830-0000-7000-8000-000000000101')$$,
  '42501', null, 'nor the owner of the gym next door'
);

select pg_temp.act('019c9830-0000-7000-8000-000000000001');
select is(
  payments.live_gateway_connection_for_owner(
    '019c9830-0000-7000-8000-000000000001', '019c9830-0000-7000-8000-000000000101'),
  null::uuid,
  'a gym with only a revoked connection has none to converge on'
);

select is(
  payments.live_gateway_connection_for_owner(
    '019c9830-0000-7000-8000-000000000001', '019c9830-0000-7000-8000-000000000102'),
  '019c9830-0000-7000-8000-000000000302'::uuid,
  'a gym with an active connection gives its id, so the API seals for it'
);

reset role;

select is(
  (select pg_get_function_result(
     'payments.live_gateway_connection_for_owner(uuid, uuid)'::regprocedure)),
  'uuid',
  'the answer is only an id: never an account or a token'
);

select ok(
  has_function_privilege('allfit_api',
    'payments.live_gateway_connection_for_owner(uuid, uuid)', 'execute'),
  'the runtime reaches it'
);

select * from finish();

rollback;
