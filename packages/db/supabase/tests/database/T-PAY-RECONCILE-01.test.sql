-- T-PAY-RECONCILE-01 — ADR-056 plan block 5: the worker reconciles agreements once a day.
--
-- A webhook can be lost, so once a day the worker reads back every live agreement whose gym
-- is still connected. It reads which ones are due: pending, active or suspended, with an
-- agreement, never reconciled or reconciled more than 24 hours ago, least recent first.
-- After reading one back it marks it reconciled, and the subscription leaves the list.

begin;

select plan(12);

insert into identity.people (id, given_name, family_name, status)
values
  ('019c9700-0000-7000-8000-000000000002', 'Carla', 'Cliente', 'active'),
  ('019c9700-0000-7000-8000-000000000003', 'Dora', 'Cliente', 'active'),
  ('019c9700-0000-7000-8000-000000000004', 'Eva', 'Cliente', 'active'),
  ('019c9700-0000-7000-8000-000000000005', 'Fede', 'Cliente', 'active'),
  ('019c9700-0000-7000-8000-000000000006', 'Gina', 'Cliente', 'active'),
  ('019c9700-0000-7000-8000-000000000007', 'Hugo', 'Cliente', 'active'),
  ('019c9700-0000-7000-8000-000000000008', 'Ines', 'Cliente', 'active');

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('019c9700-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
   '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}'),
  ('019c9700-0000-7000-8000-000000000102', 'gym', 'Gimnasio Dos',
   '{"party_kind":"legal_entity","party_name":"Dos SAS","purpose":"studio_operations"}');

insert into payments.gateway_connections
  (id, organization_id, provider, status, connected_at, revoked_at)
values
  ('019c9700-0000-7000-8000-000000000301', '019c9700-0000-7000-8000-000000000101',
   'mercado_pago', 'active', clock_timestamp() - interval '10 days', null),
  ('019c9700-0000-7000-8000-000000000302', '019c9700-0000-7000-8000-000000000102',
   'mercado_pago', 'revoked', clock_timestamp() - interval '10 days', clock_timestamp());

insert into payments.gateway_credentials
  (connection_id, organization_id, external_account_ref, sealed_tokens)
values
  ('019c9700-0000-7000-8000-000000000301', '019c9700-0000-7000-8000-000000000101',
   'mp-account-uno', 'v1.uno.sealed.tag'),
  ('019c9700-0000-7000-8000-000000000302', '019c9700-0000-7000-8000-000000000102',
   'mp-account-dos', 'v1.dos.sealed.tag');

insert into payments.organization_plans (id, organization_id, name, status)
values
  ('019c9700-0000-7000-8000-000000000401', '019c9700-0000-7000-8000-000000000101',
   'Mensual', 'published'),
  ('019c9700-0000-7000-8000-000000000402', '019c9700-0000-7000-8000-000000000102',
   'Mensual', 'published');

insert into payments.plan_versions
  (id, plan_id, organization_id, version_number, amount_minor, currency_code,
   billing_period, status, published_at)
values
  ('019c9700-0000-7000-8000-000000000501', '019c9700-0000-7000-8000-000000000401',
   '019c9700-0000-7000-8000-000000000101', 1, 12000000, 'COP', 'month', 'published',
   clock_timestamp() - interval '10 days'),
  ('019c9700-0000-7000-8000-000000000502', '019c9700-0000-7000-8000-000000000402',
   '019c9700-0000-7000-8000-000000000102', 1, 9000000, 'COP', 'month', 'published',
   clock_timestamp() - interval '10 days');

insert into payments.plan_subscriptions
  (id, person_id, organization_id, plan_version_id, status, started_at,
   external_subscription_ref, checkout_url, current_period_end, reconciled_at)
values
  -- Carla: active, reconciled two days ago: due.
  ('019c9700-0000-7000-8000-000000000901', '019c9700-0000-7000-8000-000000000002',
   '019c9700-0000-7000-8000-000000000101', '019c9700-0000-7000-8000-000000000501',
   'active', clock_timestamp() - interval '9 days', 'preapproval-carla',
   'https://checkout.example.test/carla', current_date + 20,
   clock_timestamp() - interval '2 days'),
  -- Dora: active, reconciled an hour ago: not due.
  ('019c9700-0000-7000-8000-000000000902', '019c9700-0000-7000-8000-000000000003',
   '019c9700-0000-7000-8000-000000000101', '019c9700-0000-7000-8000-000000000501',
   'active', clock_timestamp() - interval '9 days', 'preapproval-dora',
   'https://checkout.example.test/dora', current_date + 20,
   clock_timestamp() - interval '1 hour'),
  -- Eva: pending with an agreement, never reconciled: due first.
  ('019c9700-0000-7000-8000-000000000903', '019c9700-0000-7000-8000-000000000004',
   '019c9700-0000-7000-8000-000000000101', '019c9700-0000-7000-8000-000000000501',
   'pending', clock_timestamp() - interval '3 hours', 'preapproval-eva',
   'https://checkout.example.test/eva', null, null),
  -- Fede: pending and the worker never created his agreement: nothing to read back.
  ('019c9700-0000-7000-8000-000000000904', '019c9700-0000-7000-8000-000000000005',
   '019c9700-0000-7000-8000-000000000101', '019c9700-0000-7000-8000-000000000501',
   'pending', clock_timestamp() - interval '3 hours', null, null, null, null),
  -- Gina: active at a gym that disconnected: its token is refused.
  ('019c9700-0000-7000-8000-000000000905', '019c9700-0000-7000-8000-000000000006',
   '019c9700-0000-7000-8000-000000000102', '019c9700-0000-7000-8000-000000000502',
   'active', clock_timestamp() - interval '9 days', 'preapproval-gina',
   'https://checkout.example.test/gina', current_date + 20, null);

insert into payments.plan_subscriptions
  (id, person_id, organization_id, plan_version_id, status, started_at,
   external_subscription_ref, checkout_url, current_period_end, expired_at)
values
  -- Hugo: expired. It is not live and never comes back.
  ('019c9700-0000-7000-8000-000000000906', '019c9700-0000-7000-8000-000000000007',
   '019c9700-0000-7000-8000-000000000101', '019c9700-0000-7000-8000-000000000501',
   'expired', clock_timestamp() - interval '5 days', 'preapproval-hugo',
   'https://checkout.example.test/hugo', null, clock_timestamp() - interval '4 days');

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

select pg_temp.act('019c9700-0000-7000-8000-000000000002');

select throws_ok(
  $$select * from payments.list_subscriptions_to_reconcile(50)$$,
  '42501',
  null,
  'a person never reads which agreements the worker reconciles'
);

select throws_ok(
  $$select payments.mark_subscription_reconciled('019c9700-0000-7000-8000-000000000901')$$,
  '42501',
  null,
  'nor marks one reconciled'
);

select pg_temp.worker();

select results_eq(
  $$select subscription_id, status::text, external_subscription_ref, connection_id, sealed_tokens
    from payments.list_subscriptions_to_reconcile(50)$$,
  $$values
    ('019c9700-0000-7000-8000-000000000903'::uuid, 'pending'::text, 'preapproval-eva'::text,
     '019c9700-0000-7000-8000-000000000301'::uuid, 'v1.uno.sealed.tag'::text),
    ('019c9700-0000-7000-8000-000000000901'::uuid, 'active'::text, 'preapproval-carla'::text,
     '019c9700-0000-7000-8000-000000000301'::uuid, 'v1.uno.sealed.tag'::text)$$,
  'only live agreements of connected gyms not reconciled in 24 hours, least recent first'
);

select is(
  (select count(*)::int from payments.list_subscriptions_to_reconcile(1)),
  1,
  'a backlog drains in batches'
);

select throws_ok(
  $$select * from payments.list_subscriptions_to_reconcile(0)$$,
  '22023',
  null,
  'a batch holds at least one'
);

select throws_ok(
  $$select * from payments.list_subscriptions_to_reconcile(1000)$$,
  '22023',
  null,
  'and at most two hundred'
);

select ok(
  payments.mark_subscription_reconciled('019c9700-0000-7000-8000-000000000903'),
  'the worker marks an agreement it read back'
);

select results_eq(
  $$select subscription_id from payments.list_subscriptions_to_reconcile(50)$$,
  $$values ('019c9700-0000-7000-8000-000000000901'::uuid)$$,
  'and it leaves the list for a day'
);

select throws_ok(
  $$select payments.mark_subscription_reconciled('019c9700-0000-7000-8000-000000000999')$$,
  'P0002',
  null,
  'a subscription that does not exist is not marked'
);

select throws_ok(
  $$select payments.mark_subscription_reconciled('019c9700-0000-7000-8000-000000000906')$$,
  '55000',
  null,
  'an expired subscription is not touched, not even its reconciliation mark'
);

reset role;

select ok(
  has_function_privilege('allfit_api',
    'payments.list_subscriptions_to_reconcile(integer)', 'execute'),
  'the runtime reaches the listing'
);

select ok(
  has_function_privilege('allfit_api',
    'payments.mark_subscription_reconciled(uuid)', 'execute'),
  'and the mark'
);

select * from finish();

rollback;
