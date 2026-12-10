-- T-PAY-CHECKOUT-02 — ADR-056: the worker prepares the checkout, never the request.
--
-- `OP-PAY-012` only creates the pending subscription. Creating the Mercado Pago agreement
-- is an external write, so the worker does it after `payments.subscription_started.v1`:
-- it asks the database what it needs, calls the gateway, and records what came back.
--
-- **What it needs is the least that works.** The gym's sealed tokens, which only
-- the worker's key opens; the person's email only once she verified it, because Mercado Pago is told to
-- charge whoever owns that address. Nobody but the worker reads either.

begin;

select plan(19);

-- ---------------------------------------------------------------------------
-- Two gyms: one that can be paid and one whose account was disconnected
-- ---------------------------------------------------------------------------

insert into identity.people
  (id, given_name, family_name, status, contact_email, contact_email_verified_at)
values
  ('019c9100-0000-7000-8000-000000000002', 'Carla', 'Cliente', 'active',
   'carla@example.test', clock_timestamp()),
  ('019c9100-0000-7000-8000-000000000003', 'Dora', 'Cliente', 'active',
   'dora@example.test', null),
  ('019c9100-0000-7000-8000-000000000005', 'Eva', 'Cliente', 'active',
   'eva@example.test', clock_timestamp());

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('019c9100-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
   '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}'),
  ('019c9100-0000-7000-8000-000000000102', 'gym', 'Gimnasio Dos',
   '{"party_kind":"legal_entity","party_name":"Dos SAS","purpose":"studio_operations"}');

insert into payments.gateway_connections
  (id, organization_id, provider, status, connected_at, revoked_at)
values
  ('019c9100-0000-7000-8000-000000000301', '019c9100-0000-7000-8000-000000000101',
   'mercado_pago', 'active', clock_timestamp(), null),
  ('019c9100-0000-7000-8000-000000000302', '019c9100-0000-7000-8000-000000000102',
   'mercado_pago', 'revoked', clock_timestamp() - interval '2 days', clock_timestamp());

insert into payments.gateway_credentials
  (connection_id, organization_id, external_account_ref, sealed_tokens)
values
  ('019c9100-0000-7000-8000-000000000301', '019c9100-0000-7000-8000-000000000101',
   'mp_acct_uno', 'v1.uno.sealed.tag'),
  ('019c9100-0000-7000-8000-000000000302', '019c9100-0000-7000-8000-000000000102',
   'mp_acct_dos', 'v1.dos.sealed.tag');

insert into payments.organization_plans (id, organization_id, name, status)
values
  ('019c9100-0000-7000-8000-000000000401', '019c9100-0000-7000-8000-000000000101',
   'Mensual', 'published'),
  ('019c9100-0000-7000-8000-000000000402', '019c9100-0000-7000-8000-000000000102',
   'Anual', 'published');

insert into payments.plan_versions
  (id, plan_id, organization_id, version_number, amount_minor, currency_code,
   billing_period, status, published_at)
values
  ('019c9100-0000-7000-8000-000000000501', '019c9100-0000-7000-8000-000000000401',
   '019c9100-0000-7000-8000-000000000101', 1, 12000000, 'COP', 'month', 'published',
   clock_timestamp()),
  ('019c9100-0000-7000-8000-000000000502', '019c9100-0000-7000-8000-000000000402',
   '019c9100-0000-7000-8000-000000000102', 1, 120000000, 'COP', 'year', 'published',
   clock_timestamp());

insert into payments.plan_subscriptions
  (id, person_id, organization_id, plan_version_id, status)
values
  -- Carla can be charged: verified email, connected gym.
  ('019c9100-0000-7000-8000-000000000901', '019c9100-0000-7000-8000-000000000002',
   '019c9100-0000-7000-8000-000000000101', '019c9100-0000-7000-8000-000000000501', 'pending'),
  -- Dora never verified her email.
  ('019c9100-0000-7000-8000-000000000902', '019c9100-0000-7000-8000-000000000003',
   '019c9100-0000-7000-8000-000000000101', '019c9100-0000-7000-8000-000000000501', 'pending'),
  -- Eva's gym disconnected its account after she subscribed.
  ('019c9100-0000-7000-8000-000000000903', '019c9100-0000-7000-8000-000000000005',
   '019c9100-0000-7000-8000-000000000102', '019c9100-0000-7000-8000-000000000502', 'pending');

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

-- ---------------------------------------------------------------------------
-- Only the worker reads what a checkout needs
-- ---------------------------------------------------------------------------

select pg_temp.act('019c9100-0000-7000-8000-000000000002');

select throws_ok(
  $$select * from payments.read_subscription_checkout_request(
      '019c9100-0000-7000-8000-000000000901')$$,
  '42501',
  null,
  'she cannot read her gym''s sealed tokens, not even for her own subscription'
);

select throws_ok(
  $$select payments.record_subscription_checkout_from_gateway(
      '019c9100-0000-7000-8000-000000000901',
      'preapproval-carla', 'https://checkout.example.test/carla')$$,
  '42501',
  null,
  'nor record a checkout as if the worker had created it'
);

select pg_temp.worker();

select results_eq(
  $$select provider, sealed_tokens, payer_email::text, plan_name,
           amount_minor, currency_code, billing_period::text
    from payments.read_subscription_checkout_request(
      '019c9100-0000-7000-8000-000000000901')$$,
  $$values ('mercado_pago'::text, 'v1.uno.sealed.tag'::text, 'carla@example.test'::text,
            'Mensual'::text, 12000000::bigint, 'COP'::text, 'month'::text)$$,
  'the worker reads the gym''s sealed tokens, her verified email and the price'
);

select is(
  (select connection_id from payments.read_subscription_checkout_request(
    '019c9100-0000-7000-8000-000000000901')),
  '019c9100-0000-7000-8000-000000000301'::uuid,
  'and which connection it charges through'
);

select throws_ok(
  $$select * from payments.read_subscription_checkout_request(
      '019c9100-0000-7000-8000-000000000902')$$,
  '55000',
  null,
  'an unverified email is never handed to the gateway'
);

select throws_ok(
  $$select * from payments.read_subscription_checkout_request(
      '019c9100-0000-7000-8000-000000000903')$$,
  '55000',
  null,
  'a gym that disconnected its account cannot be charged through it'
);

select throws_ok(
  $$select * from payments.read_subscription_checkout_request(
      '019c9100-0000-7000-8000-000000000999')$$,
  'P0002',
  null,
  'a subscription that does not exist is not found'
);

-- ---------------------------------------------------------------------------
-- The worker records what Mercado Pago created, once
-- ---------------------------------------------------------------------------

select throws_ok(
  $$select payments.record_subscription_checkout_from_gateway(
      '019c9100-0000-7000-8000-000000000901',
      'preapproval-carla', 'http://checkout.example.test/carla')$$,
  '22023',
  null,
  'a checkout page is only ever https'
);

select is(
  payments.record_subscription_checkout_from_gateway(
    '019c9100-0000-7000-8000-000000000901',
    'preapproval-carla', 'https://checkout.example.test/carla'),
  true,
  'the worker records the agreement and its page'
);

select results_eq(
  $$select external_subscription_ref, checkout_url, status::text
    from payments.plan_subscriptions where id = '019c9100-0000-7000-8000-000000000901'$$,
  $$values ('preapproval-carla'::text, 'https://checkout.example.test/carla'::text,
            'pending'::text)$$,
  'the subscription carries them and still waits for the payment'
);

select is(
  payments.record_subscription_checkout_from_gateway(
    '019c9100-0000-7000-8000-000000000901',
    'preapproval-carla', 'https://checkout.example.test/carla'),
  false,
  'the same notice delivered twice converges'
);

select throws_ok(
  $$select payments.record_subscription_checkout_from_gateway(
      '019c9100-0000-7000-8000-000000000901',
      'preapproval-other', 'https://checkout.example.test/other')$$,
  'P0004',
  null,
  'a second agreement never replaces the first'
);

select throws_ok(
  $$select * from payments.read_subscription_checkout_request(
      '019c9100-0000-7000-8000-000000000901')$$,
  '55000',
  null,
  'a subscription that already has its checkout is not prepared again'
);

select throws_ok(
  $$select payments.record_subscription_checkout_from_gateway(
      '019c9100-0000-7000-8000-000000000999',
      'preapproval-ghost', 'https://checkout.example.test/ghost')$$,
  'P0002',
  null,
  'nothing is recorded on a subscription that does not exist'
);

-- ---------------------------------------------------------------------------
-- She reads the page the worker recorded
-- ---------------------------------------------------------------------------

select pg_temp.act('019c9100-0000-7000-8000-000000000002');

select is(
  (select checkout_url from payments.plan_subscriptions
    where id = '019c9100-0000-7000-8000-000000000901'),
  'https://checkout.example.test/carla',
  'she sees her checkout page once it is ready'
);

select pg_temp.act('019c9100-0000-7000-8000-000000000003');

select is(
  (select count(*)::int from payments.plan_subscriptions
    where id = '019c9100-0000-7000-8000-000000000901'),
  0,
  'and nobody else does'
);

-- ---------------------------------------------------------------------------
-- A gym's sealed tokens: the worker reads them, a person never does
-- ---------------------------------------------------------------------------

select is(
  (select count(*)::int from payments.gateway_credentials),
  0,
  'a person never reads a gym''s credentials'
);

select pg_temp.worker();

select is(
  (select count(*)::int from payments.gateway_credentials
    where connection_id = '019c9100-0000-7000-8000-000000000301'),
  1,
  'the worker reads the sealed tokens of an active connection'
);

select is(
  (select count(*)::int from payments.gateway_credentials
    where connection_id = '019c9100-0000-7000-8000-000000000302'),
  0,
  'but not of one the gym disconnected'
);

select * from finish();

rollback;
