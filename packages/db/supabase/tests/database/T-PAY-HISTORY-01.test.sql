-- T-PAY-HISTORY-01 — OP-PAY-014: a person reads the charges of one of her own subscriptions.
--
-- Newest charge first, by cursor. Only the person who subscribed reads them through this
-- function: somebody else's subscription answers as if it did not exist (P0002), and acting
-- under another person's name is refused (42501). Rejected charges are listed too, with why.

begin;

select plan(12);

insert into identity.people
  (id, given_name, family_name, status, contact_email, contact_email_verified_at)
values
  ('019c9300-0000-7000-8000-000000000001', 'Olga', 'Owner', 'active',
   'olga@example.test', clock_timestamp()),
  ('019c9300-0000-7000-8000-000000000002', 'Carla', 'Cliente', 'active',
   'carla@example.test', clock_timestamp()),
  ('019c9300-0000-7000-8000-000000000005', 'Eva', 'Cliente', 'active',
   'eva@example.test', clock_timestamp());

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('019c9300-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
   '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}');

insert into organizations.organization_memberships (id, organization_id, person_id, status)
values
  ('019c9300-0000-7000-8000-000000000201', '019c9300-0000-7000-8000-000000000101',
   '019c9300-0000-7000-8000-000000000001', 'active');

insert into organizations.membership_roles (membership_id, role_code)
values ('019c9300-0000-7000-8000-000000000201', 'owner');

insert into payments.organization_plans (id, organization_id, name, status)
values
  ('019c9300-0000-7000-8000-000000000401', '019c9300-0000-7000-8000-000000000101',
   'Mensual', 'published');

insert into payments.plan_versions
  (id, plan_id, organization_id, version_number, amount_minor, currency_code,
   billing_period, status, published_at)
values
  ('019c9300-0000-7000-8000-000000000501', '019c9300-0000-7000-8000-000000000401',
   '019c9300-0000-7000-8000-000000000101', 1, 12000000, 'COP', 'month', 'published',
   clock_timestamp());

insert into payments.plan_subscriptions
  (id, person_id, organization_id, plan_version_id, status, current_period_end)
values
  ('019c9300-0000-7000-8000-000000000901', '019c9300-0000-7000-8000-000000000002',
   '019c9300-0000-7000-8000-000000000101', '019c9300-0000-7000-8000-000000000501',
   'active', current_date + 30),
  ('019c9300-0000-7000-8000-000000000902', '019c9300-0000-7000-8000-000000000005',
   '019c9300-0000-7000-8000-000000000101', '019c9300-0000-7000-8000-000000000501',
   'active', current_date + 30);

create function pg_temp.act(person uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'person', true);
  perform set_config('app.actor_person_id', coalesce(person::text, ''), true);
  perform set_config('app.actor_org_id', '', true);
  perform set_config('app.request_id', gen_random_uuid()::text, true);
end
$$;

set local role allfit_owner;

select pg_temp.act(null);
select set_config('app.actor_kind', 'worker', true);

select payments.record_plan_charge_from_gateway(
  '019c9300-0000-7000-8000-000000000901', 'pay-1', 12000000, 'COP', 'succeeded', null,
  '2026-10-01T10:00:00Z');
select payments.record_plan_charge_from_gateway(
  '019c9300-0000-7000-8000-000000000901', 'pay-2', 12000000, 'COP', 'failed',
  'cc_rejected_insufficient_amount', '2026-11-01T10:00:00Z');
select payments.record_plan_charge_from_gateway(
  '019c9300-0000-7000-8000-000000000901', 'pay-3', 12000000, 'COP', 'succeeded', null,
  '2026-11-02T10:00:00Z');
select payments.record_plan_charge_from_gateway(
  '019c9300-0000-7000-8000-000000000902', 'pay-eva', 12000000, 'COP', 'succeeded', null,
  '2026-11-03T10:00:00Z');

select has_function(
  'payments', 'list_my_subscription_payments',
  array['uuid', 'uuid', 'integer', 'timestamp with time zone', 'uuid'],
  'a person has a read for the charges of her subscription'
);

select pg_temp.act('019c9300-0000-7000-8000-000000000002');

select throws_ok(
  $$select * from payments.list_my_subscription_payments(
      '019c9300-0000-7000-8000-000000000005', '019c9300-0000-7000-8000-000000000902',
      10, null, null)$$,
  '42501',
  null,
  'nobody reads under another person''s name'
);

select throws_ok(
  $$select * from payments.list_my_subscription_payments(
      '019c9300-0000-7000-8000-000000000002', '019c9300-0000-7000-8000-000000000902',
      10, null, null)$$,
  'P0002',
  null,
  'somebody else''s subscription reads as if it did not exist'
);

select is(
  (select array_agg(occurred_at order by ordinality)
   from payments.list_my_subscription_payments(
     '019c9300-0000-7000-8000-000000000002', '019c9300-0000-7000-8000-000000000901',
     10, null, null) with ordinality),
  array['2026-11-02T10:00:00Z', '2026-11-01T10:00:00Z', '2026-10-01T10:00:00Z']::timestamptz[],
  'her charges, newest first, and only hers'
);

select is(
  (select failure_code
   from payments.list_my_subscription_payments(
     '019c9300-0000-7000-8000-000000000002', '019c9300-0000-7000-8000-000000000901',
     10, null, null)
   where result = 'failed'),
  'cc_rejected_insufficient_amount',
  'a rejected charge is listed with why'
);

select is(
  (select count(*)::integer
   from payments.list_my_subscription_payments(
     '019c9300-0000-7000-8000-000000000002', '019c9300-0000-7000-8000-000000000901',
     2, null, null)),
  2,
  'a page holds no more than the limit'
);

select is(
  (select array_agg(occurred_at)
   from payments.list_my_subscription_payments(
     '019c9300-0000-7000-8000-000000000002', '019c9300-0000-7000-8000-000000000901',
     10, '2026-11-01T10:00:00Z',
     (select id from payments.payment_records where external_payment_ref = 'pay-2'))),
  array['2026-10-01T10:00:00Z']::timestamptz[],
  'the cursor continues after the last charge seen'
);

select throws_ok(
  $$select * from payments.list_my_subscription_payments(
      '019c9300-0000-7000-8000-000000000002', '019c9300-0000-7000-8000-000000000901',
      0, null, null)$$,
  '22023',
  null,
  'a page has at least one row'
);

select throws_ok(
  $$select * from payments.list_my_subscription_payments(
      '019c9300-0000-7000-8000-000000000002', '019c9300-0000-7000-8000-000000000901',
      102, null, null)$$,
  '22023',
  null,
  'a page is bounded'
);

select throws_ok(
  $$select * from payments.list_my_subscription_payments(
      '019c9300-0000-7000-8000-000000000002', '019c9300-0000-7000-8000-000000000901',
      10, '2026-11-01T10:00:00Z', null)$$,
  '22023',
  null,
  'half a cursor is refused'
);

select throws_ok(
  $$select * from payments.list_my_subscription_payments(
      '019c9300-0000-7000-8000-000000000001', '019c9300-0000-7000-8000-000000000901',
      10, null, null)$$,
  '42501',
  null,
  'the owner of the gym does not read a client''s charges through the person''s read'
);

reset role;

select ok(
  has_function_privilege('allfit_api',
    'payments.list_my_subscription_payments(uuid, uuid, integer, timestamptz, uuid)', 'execute'),
  'the API may call it'
);

select * from finish();

rollback;
