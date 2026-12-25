-- T-PAY-CHECKOUT-03 — OP-PAY-027: a person reads the payment page of her own subscription.
--
-- The Space web resumes a checkout from any browser with this read, instead of replaying
-- `OP-PAY-012` with a key that only one browser remembers. It reads what the worker stored
-- and never calls the gateway. Only the holder reads it: somebody else's subscription and
-- an unknown id answer the same P0002, and the page is withheld once she is no longer pending.

begin;

select plan(9);

insert into identity.people (id, given_name, family_name, status, contact_email)
values
  ('019c9400-0000-7000-8000-000000000002', 'Carla', 'Cliente', 'active', 'carla@example.test'),
  ('019c9400-0000-7000-8000-000000000003', 'Dora', 'Cliente', 'active', 'dora@example.test'),
  ('019c9400-0000-7000-8000-000000000005', 'Eva', 'Cliente', 'active', 'eva@example.test'),
  ('019c9400-0000-7000-8000-000000000007', 'Sara', 'Stranger', 'active', null);

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values ('019c9400-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
  '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}');

insert into payments.organization_plans (id, organization_id, name, status)
values ('019c9400-0000-7000-8000-000000000401', '019c9400-0000-7000-8000-000000000101',
  'Mensual', 'published');

insert into payments.plan_versions
  (id, plan_id, organization_id, version_number, amount_minor, currency_code,
   billing_period, status, published_at)
values ('019c9400-0000-7000-8000-000000000501', '019c9400-0000-7000-8000-000000000401',
  '019c9400-0000-7000-8000-000000000101', 1, 12000000, 'COP', 'month', 'published',
  clock_timestamp());

-- Carla's page is ready, Dora's is not yet, and Eva already paid.
insert into payments.plan_subscriptions
  (id, person_id, organization_id, plan_version_id, status, external_subscription_ref,
   checkout_url)
values
  ('019c9400-0000-7000-8000-000000000901', '019c9400-0000-7000-8000-000000000002',
   '019c9400-0000-7000-8000-000000000101', '019c9400-0000-7000-8000-000000000501',
   'pending', 'preapproval-carla', 'https://checkout.example.test/carla'),
  ('019c9400-0000-7000-8000-000000000902', '019c9400-0000-7000-8000-000000000003',
   '019c9400-0000-7000-8000-000000000101', '019c9400-0000-7000-8000-000000000501',
   'pending', null, null),
  ('019c9400-0000-7000-8000-000000000903', '019c9400-0000-7000-8000-000000000005',
   '019c9400-0000-7000-8000-000000000101', '019c9400-0000-7000-8000-000000000501',
   'active', 'preapproval-eva', 'https://checkout.example.test/eva');

create function pg_temp.act(person uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'person', true);
  perform set_config('app.actor_person_id', coalesce(person::text, ''), true);
  perform set_config('app.actor_org_id', '', true);
  perform set_config('app.request_id', gen_random_uuid()::text, true);
end
$$;

set local role allfit_owner;

select pg_temp.act('019c9400-0000-7000-8000-000000000002');

select results_eq(
  $$select status::text, checkout_url from payments.read_my_subscription_checkout(
      '019c9400-0000-7000-8000-000000000002', '019c9400-0000-7000-8000-000000000901')$$,
  $$values ('pending', 'https://checkout.example.test/carla')$$,
  'the holder of a pending subscription reads the page the worker stored'
);

select pg_temp.act('019c9400-0000-7000-8000-000000000003');

select results_eq(
  $$select status::text, checkout_url from payments.read_my_subscription_checkout(
      '019c9400-0000-7000-8000-000000000003', '019c9400-0000-7000-8000-000000000902')$$,
  $$values ('pending', null::text)$$,
  'pending with no page yet says so, and nothing is asked of the gateway'
);

select pg_temp.act('019c9400-0000-7000-8000-000000000005');

select results_eq(
  $$select status::text, checkout_url from payments.read_my_subscription_checkout(
      '019c9400-0000-7000-8000-000000000005', '019c9400-0000-7000-8000-000000000903')$$,
  $$values ('active', null::text)$$,
  'once she is no longer pending the page is withheld'
);

select pg_temp.act('019c9400-0000-7000-8000-000000000007');

select throws_ok(
  $$select * from payments.read_my_subscription_checkout(
      '019c9400-0000-7000-8000-000000000007', '019c9400-0000-7000-8000-000000000901')$$,
  'P0002',
  'subscription not found',
  'somebody else''s subscription reads as if it did not exist'
);

select throws_ok(
  $$select * from payments.read_my_subscription_checkout(
      '019c9400-0000-7000-8000-000000000007', '019c9400-0000-7000-8000-000000000999')$$,
  'P0002',
  'subscription not found',
  'an unknown id answers exactly the same'
);

select throws_ok(
  $$select * from payments.read_my_subscription_checkout(
      '019c9400-0000-7000-8000-000000000002', '019c9400-0000-7000-8000-000000000901')$$,
  '42501',
  null,
  'nobody reads under another person''s name'
);

reset role;

select ok(
  has_function_privilege('allfit_api',
    'payments.read_my_subscription_checkout(uuid, uuid)', 'execute'),
  'the API may call it'
);

select ok(
  not has_function_privilege('public',
    'payments.read_my_subscription_checkout(uuid, uuid)', 'execute'),
  'nobody else may'
);

select is(
  (select provolatile from pg_proc
    where oid = 'payments.read_my_subscription_checkout(uuid, uuid)'::regprocedure),
  's'::"char",
  'it is a read: stable, and it writes nothing'
);

select * from finish();

rollback;
