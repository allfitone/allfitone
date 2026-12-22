-- T-PAY-EXPIRY-01 — ADR-056 choice 4 and scenario 6: which pending subscriptions expire.
--
-- A pending subscription not authorized within 24 hours expires, but only after the worker
-- cancels its agreement in Mercado Pago, so no late payment lands on it. So the worker
-- reads the pending ones older than 24 hours with their agreement and the gym's sealed
-- tokens, oldest first. One with no agreement yet has nothing to cancel; one whose
-- gym disconnected comes with no tokens, and the worker leaves it pending.

begin;

select plan(6);

insert into identity.people (id, given_name, family_name, status)
values
  ('019c9600-0000-7000-8000-000000000002', 'Carla', 'Cliente', 'active'),
  ('019c9600-0000-7000-8000-000000000003', 'Dora', 'Cliente', 'active'),
  ('019c9600-0000-7000-8000-000000000004', 'Eva', 'Cliente', 'active'),
  ('019c9600-0000-7000-8000-000000000005', 'Fede', 'Cliente', 'active'),
  ('019c9600-0000-7000-8000-000000000006', 'Gina', 'Cliente', 'active');

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('019c9600-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
   '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}'),
  ('019c9600-0000-7000-8000-000000000102', 'gym', 'Gimnasio Dos',
   '{"party_kind":"legal_entity","party_name":"Dos SAS","purpose":"studio_operations"}');

insert into payments.gateway_connections
  (id, organization_id, provider, status, connected_at, revoked_at)
values
  ('019c9600-0000-7000-8000-000000000301', '019c9600-0000-7000-8000-000000000101',
   'mercado_pago', 'active', clock_timestamp() - interval '3 days', null),
  ('019c9600-0000-7000-8000-000000000302', '019c9600-0000-7000-8000-000000000102',
   'mercado_pago', 'revoked', clock_timestamp() - interval '3 days', clock_timestamp());

insert into payments.gateway_credentials
  (connection_id, organization_id, external_account_ref, sealed_tokens)
values
  ('019c9600-0000-7000-8000-000000000301', '019c9600-0000-7000-8000-000000000101',
   'mp-account-uno', 'v1.uno.sealed.tag'),
  ('019c9600-0000-7000-8000-000000000302', '019c9600-0000-7000-8000-000000000102',
   'mp-account-dos', 'v1.dos.sealed.tag');

insert into payments.organization_plans (id, organization_id, name, status)
values
  ('019c9600-0000-7000-8000-000000000401', '019c9600-0000-7000-8000-000000000101',
   'Mensual', 'published'),
  ('019c9600-0000-7000-8000-000000000402', '019c9600-0000-7000-8000-000000000102',
   'Mensual', 'published');

insert into payments.plan_versions
  (id, plan_id, organization_id, version_number, amount_minor, currency_code,
   billing_period, status, published_at)
values
  ('019c9600-0000-7000-8000-000000000501', '019c9600-0000-7000-8000-000000000401',
   '019c9600-0000-7000-8000-000000000101', 1, 12000000, 'COP', 'month', 'published',
   clock_timestamp() - interval '3 days'),
  ('019c9600-0000-7000-8000-000000000502', '019c9600-0000-7000-8000-000000000402',
   '019c9600-0000-7000-8000-000000000102', 1, 9000000, 'COP', 'month', 'published',
   clock_timestamp() - interval '3 days');

insert into payments.plan_subscriptions
  (id, person_id, organization_id, plan_version_id, status, started_at,
   external_subscription_ref, checkout_url, current_period_end)
values
  -- Carla: pending 26 hours, with an agreement at a connected gym.
  ('019c9600-0000-7000-8000-000000000901', '019c9600-0000-7000-8000-000000000002',
   '019c9600-0000-7000-8000-000000000101', '019c9600-0000-7000-8000-000000000501',
   'pending', clock_timestamp() - interval '26 hours', 'preapproval-carla',
   'https://checkout.example.test/carla', null),
  -- Dora: pending one hour, not yet due.
  ('019c9600-0000-7000-8000-000000000902', '019c9600-0000-7000-8000-000000000003',
   '019c9600-0000-7000-8000-000000000101', '019c9600-0000-7000-8000-000000000501',
   'pending', clock_timestamp() - interval '1 hour', 'preapproval-dora',
   'https://checkout.example.test/dora', null),
  -- Eva: pending 25 hours and the worker never created her agreement.
  ('019c9600-0000-7000-8000-000000000903', '019c9600-0000-7000-8000-000000000004',
   '019c9600-0000-7000-8000-000000000101', '019c9600-0000-7000-8000-000000000501',
   'pending', clock_timestamp() - interval '25 hours', null, null, null),
  -- Fede: active for days; activity never expires.
  ('019c9600-0000-7000-8000-000000000904', '019c9600-0000-7000-8000-000000000005',
   '019c9600-0000-7000-8000-000000000101', '019c9600-0000-7000-8000-000000000501',
   'active', clock_timestamp() - interval '3 days', 'preapproval-fede',
   'https://checkout.example.test/fede', current_date + 30),
  -- Gina: pending 30 hours at a gym that disconnected since.
  ('019c9600-0000-7000-8000-000000000905', '019c9600-0000-7000-8000-000000000006',
   '019c9600-0000-7000-8000-000000000102', '019c9600-0000-7000-8000-000000000502',
   'pending', clock_timestamp() - interval '30 hours', 'preapproval-gina',
   'https://checkout.example.test/gina', null);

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

select pg_temp.act('019c9600-0000-7000-8000-000000000002');

select throws_ok(
  $$select * from payments.list_expirable_pending_subscriptions(50)$$,
  '42501',
  null,
  'a person never reads which subscriptions are about to expire'
);

select pg_temp.worker();

select results_eq(
  $$select subscription_id, external_subscription_ref, connection_id, sealed_tokens
    from payments.list_expirable_pending_subscriptions(50)$$,
  $$values
    ('019c9600-0000-7000-8000-000000000905'::uuid, 'preapproval-gina'::text, null::uuid,
     null::text),
    ('019c9600-0000-7000-8000-000000000901'::uuid, 'preapproval-carla'::text,
     '019c9600-0000-7000-8000-000000000301'::uuid, 'v1.uno.sealed.tag'::text),
    ('019c9600-0000-7000-8000-000000000903'::uuid, null::text, null::uuid, null::text)$$,
  'only pending ones older than 24 hours, oldest first, with the agreement to cancel'
);

select is(
  (select count(*)::int from payments.list_expirable_pending_subscriptions(1)),
  1,
  'a backlog drains in batches'
);

select throws_ok(
  $$select * from payments.list_expirable_pending_subscriptions(0)$$,
  '22023',
  null,
  'a batch holds at least one'
);

select throws_ok(
  $$select * from payments.list_expirable_pending_subscriptions(1000)$$,
  '22023',
  null,
  'and at most two hundred'
);

reset role;

select ok(
  has_function_privilege('allfit_api',
    'payments.list_expirable_pending_subscriptions(integer)', 'execute'),
  'the runtime reaches the function'
);

select * from finish();

rollback;
