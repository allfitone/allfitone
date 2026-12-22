-- T-PAY-INBOX-02 — OP-PAY-016: what the worker reads to process a gateway notification.
--
-- The worker reads a notification back from Mercado Pago with the token of the gym it came
-- for. So it needs the notification and that gym's sealed tokens, and only while
-- the notification is still unsettled and the gym's connection is still active. Then it
-- resolves the agreement it read to a subscription, and only inside that same gym: an
-- agreement ref never reaches another gym's subscription.

begin;

select plan(10);

insert into identity.people (id, given_name, family_name, status)
values
  ('019c9500-0000-7000-8000-000000000002', 'Carla', 'Cliente', 'active'),
  ('019c9500-0000-7000-8000-000000000003', 'Dora', 'Cliente', 'active');

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('019c9500-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
   '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}'),
  ('019c9500-0000-7000-8000-000000000102', 'gym', 'Gimnasio Dos',
   '{"party_kind":"legal_entity","party_name":"Dos SAS","purpose":"studio_operations"}');

insert into payments.gateway_connections
  (id, organization_id, provider, status, connected_at, revoked_at)
values
  ('019c9500-0000-7000-8000-000000000301', '019c9500-0000-7000-8000-000000000101',
   'mercado_pago', 'active', clock_timestamp(), null),
  ('019c9500-0000-7000-8000-000000000302', '019c9500-0000-7000-8000-000000000102',
   'mercado_pago', 'revoked', clock_timestamp() - interval '2 days', clock_timestamp());

insert into payments.gateway_credentials
  (connection_id, organization_id, external_account_ref, sealed_tokens)
values
  ('019c9500-0000-7000-8000-000000000301', '019c9500-0000-7000-8000-000000000101',
   'mp-account-uno', 'v1.uno.sealed.tag'),
  ('019c9500-0000-7000-8000-000000000302', '019c9500-0000-7000-8000-000000000102',
   'mp-account-dos', 'v1.dos.sealed.tag');

insert into payments.organization_plans (id, organization_id, name, status)
values
  ('019c9500-0000-7000-8000-000000000401', '019c9500-0000-7000-8000-000000000101',
   'Mensual', 'published'),
  ('019c9500-0000-7000-8000-000000000402', '019c9500-0000-7000-8000-000000000102',
   'Mensual', 'published');

insert into payments.plan_versions
  (id, plan_id, organization_id, version_number, amount_minor, currency_code,
   billing_period, status, published_at)
values
  ('019c9500-0000-7000-8000-000000000501', '019c9500-0000-7000-8000-000000000401',
   '019c9500-0000-7000-8000-000000000101', 1, 12000000, 'COP', 'month', 'published',
   clock_timestamp()),
  ('019c9500-0000-7000-8000-000000000502', '019c9500-0000-7000-8000-000000000402',
   '019c9500-0000-7000-8000-000000000102', 1, 9000000, 'COP', 'month', 'published',
   clock_timestamp());

insert into payments.plan_subscriptions
  (id, person_id, organization_id, plan_version_id, status, external_subscription_ref,
   checkout_url)
values
  ('019c9500-0000-7000-8000-000000000901', '019c9500-0000-7000-8000-000000000002',
   '019c9500-0000-7000-8000-000000000101', '019c9500-0000-7000-8000-000000000501',
   'pending', 'preapproval-uno', 'https://checkout.example.test/uno'),
  ('019c9500-0000-7000-8000-000000000902', '019c9500-0000-7000-8000-000000000003',
   '019c9500-0000-7000-8000-000000000102', '019c9500-0000-7000-8000-000000000502',
   'pending', 'preapproval-dos', 'https://checkout.example.test/dos');

insert into payments.gateway_notifications
  (id, provider, notification_id, topic, resource_ref, external_account_ref, organization_id,
   payload_hash, status, settled_at)
values
  -- Waiting for the worker.
  ('019c9500-0000-7000-8000-000000000601', 'mercado_pago', 'n-1', 'subscription_preapproval',
   'preapproval-uno', 'mp-account-uno', '019c9500-0000-7000-8000-000000000101',
   sha256('a'::bytea), 'received', null),
  -- Already settled.
  ('019c9500-0000-7000-8000-000000000602', 'mercado_pago', 'n-2', 'payment',
   'pay-1', 'mp-account-uno', '019c9500-0000-7000-8000-000000000101',
   sha256('b'::bytea), 'processed', clock_timestamp()),
  -- Received while gym two was connected; it disconnected since.
  ('019c9500-0000-7000-8000-000000000603', 'mercado_pago', 'n-3', 'subscription_preapproval',
   'preapproval-dos', 'mp-account-dos', '019c9500-0000-7000-8000-000000000102',
   sha256('c'::bytea), 'received', null);

create function pg_temp.act(person uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'person', true);
  perform set_config('app.actor_person_id', coalesce(person::text, ''), true);
  perform set_config('app.actor_org_id', '', true);
  perform set_config('app.request_id', gen_random_uuid()::text, true);
end
$$;

create function pg_temp.worker() returns void language plpgsql as $$
begin
  perform pg_temp.act(null);
  perform set_config('app.actor_kind', 'worker', true);
end
$$;

set local role allfit_owner;

select pg_temp.act('019c9500-0000-7000-8000-000000000002');

select throws_ok(
  $$select * from payments.read_gateway_notification('019c9500-0000-7000-8000-000000000601')$$,
  '42501',
  null,
  'a person never reads a notification nor a gym''s sealed tokens'
);

select throws_ok(
  $$select payments.resolve_gateway_agreement(
      '019c9500-0000-7000-8000-000000000101', 'preapproval-uno')$$,
  '42501',
  null,
  'nor resolves an agreement to somebody''s subscription'
);

select pg_temp.worker();

select results_eq(
  $$select organization_id, topic, resource_ref, sealed_tokens
    from payments.read_gateway_notification('019c9500-0000-7000-8000-000000000601')$$,
  $$values ('019c9500-0000-7000-8000-000000000101'::uuid, 'subscription_preapproval'::text,
            'preapproval-uno'::text, 'v1.uno.sealed.tag'::text)$$,
  'the worker reads the notification and its gym''s sealed tokens'
);

select throws_ok(
  $$select * from payments.read_gateway_notification('019c9500-0000-7000-8000-000000000699')$$,
  'P0002',
  null,
  'a notification that does not exist is not found'
);

select throws_ok(
  $$select * from payments.read_gateway_notification('019c9500-0000-7000-8000-000000000602')$$,
  '55000',
  null,
  'a settled notification is not processed again'
);

select throws_ok(
  $$select * from payments.read_gateway_notification('019c9500-0000-7000-8000-000000000603')$$,
  '55000',
  null,
  'nor one whose gym disconnected its account since'
);

select is(
  payments.resolve_gateway_agreement('019c9500-0000-7000-8000-000000000101', 'preapproval-uno'),
  '019c9500-0000-7000-8000-000000000901'::uuid,
  'an agreement resolves to its subscription inside its own gym'
);

select is(
  payments.resolve_gateway_agreement('019c9500-0000-7000-8000-000000000101', 'preapproval-dos'),
  null::uuid,
  'never to another gym''s subscription'
);

select is(
  payments.resolve_gateway_agreement('019c9500-0000-7000-8000-000000000101', 'preapproval-ghost'),
  null::uuid,
  'and an unknown agreement resolves to nothing'
);

reset role;

select ok(
  has_function_privilege('allfit_api', 'payments.read_gateway_notification(uuid)', 'execute')
  and has_function_privilege('allfit_api', 'payments.resolve_gateway_agreement(uuid, text)',
    'execute'),
  'the runtime reaches both functions'
);

select * from finish();

rollback;
