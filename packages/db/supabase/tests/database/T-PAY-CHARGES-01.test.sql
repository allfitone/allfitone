-- T-PAY-CHARGES-01 — ADR-056 and data dictionary §13.5: what a gym's gateway reports it charged.
--
-- Allfit never charges anybody: Mercado Pago charges the person on the gym's account and
-- the worker writes down what it reported. So only the worker inserts, the same payment
-- reported twice is one row (`UNIQUE (organization_id, external_payment_ref)`), the row is
-- never edited, and it always belongs to the person and gym of its subscription (`IX-39`).
--
-- **Who reads it is who reads the subscription.** The person reads her own charges; the
-- owner and admin of the gym, who carry `manage_billing`, read the gym's. A coach of that
-- same gym and anybody else read nothing.

begin;

select plan(26);

-- ---------------------------------------------------------------------------
-- Two gyms, their staff, and three people who pay them
-- ---------------------------------------------------------------------------

insert into identity.people
  (id, given_name, family_name, status, contact_email, contact_email_verified_at)
values
  ('019c9200-0000-7000-8000-000000000001', 'Olga', 'Owner', 'active',
   'olga@example.test', clock_timestamp()),
  ('019c9200-0000-7000-8000-000000000002', 'Carla', 'Cliente', 'active',
   'carla@example.test', clock_timestamp()),
  ('019c9200-0000-7000-8000-000000000003', 'Cesar', 'Coach', 'active',
   'cesar@example.test', clock_timestamp()),
  ('019c9200-0000-7000-8000-000000000004', 'Otto', 'Owner', 'active',
   'otto@example.test', clock_timestamp()),
  ('019c9200-0000-7000-8000-000000000005', 'Eva', 'Cliente', 'active',
   'eva@example.test', clock_timestamp()),
  ('019c9200-0000-7000-8000-000000000006', 'Ana', 'Admin', 'active',
   'ana@example.test', clock_timestamp()),
  ('019c9200-0000-7000-8000-000000000007', 'Sara', 'Stranger', 'active',
   'sara@example.test', clock_timestamp());

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('019c9200-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
   '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}'),
  ('019c9200-0000-7000-8000-000000000102', 'gym', 'Gimnasio Dos',
   '{"party_kind":"legal_entity","party_name":"Dos SAS","purpose":"studio_operations"}');

insert into organizations.organization_memberships (id, organization_id, person_id, status)
values
  ('019c9200-0000-7000-8000-000000000201', '019c9200-0000-7000-8000-000000000101',
   '019c9200-0000-7000-8000-000000000001', 'active'),
  ('019c9200-0000-7000-8000-000000000202', '019c9200-0000-7000-8000-000000000101',
   '019c9200-0000-7000-8000-000000000003', 'active'),
  ('019c9200-0000-7000-8000-000000000203', '019c9200-0000-7000-8000-000000000102',
   '019c9200-0000-7000-8000-000000000004', 'active'),
  ('019c9200-0000-7000-8000-000000000204', '019c9200-0000-7000-8000-000000000101',
   '019c9200-0000-7000-8000-000000000006', 'active');

insert into organizations.membership_roles (membership_id, role_code)
values
  ('019c9200-0000-7000-8000-000000000201', 'owner'),
  ('019c9200-0000-7000-8000-000000000202', 'coach'),
  ('019c9200-0000-7000-8000-000000000203', 'owner'),
  ('019c9200-0000-7000-8000-000000000204', 'admin');

insert into payments.organization_plans (id, organization_id, name, status)
values
  ('019c9200-0000-7000-8000-000000000401', '019c9200-0000-7000-8000-000000000101',
   'Mensual', 'published'),
  ('019c9200-0000-7000-8000-000000000402', '019c9200-0000-7000-8000-000000000102',
   'Mensual', 'published');

insert into payments.plan_versions
  (id, plan_id, organization_id, version_number, amount_minor, currency_code,
   billing_period, status, published_at)
values
  ('019c9200-0000-7000-8000-000000000501', '019c9200-0000-7000-8000-000000000401',
   '019c9200-0000-7000-8000-000000000101', 1, 12000000, 'COP', 'month', 'published',
   clock_timestamp()),
  ('019c9200-0000-7000-8000-000000000502', '019c9200-0000-7000-8000-000000000402',
   '019c9200-0000-7000-8000-000000000102', 1, 9000000, 'COP', 'month', 'published',
   clock_timestamp());

insert into payments.plan_subscriptions
  (id, person_id, organization_id, plan_version_id, status, current_period_end)
values
  ('019c9200-0000-7000-8000-000000000901', '019c9200-0000-7000-8000-000000000002',
   '019c9200-0000-7000-8000-000000000101', '019c9200-0000-7000-8000-000000000501',
   'active', current_date + 30),
  ('019c9200-0000-7000-8000-000000000902', '019c9200-0000-7000-8000-000000000005',
   '019c9200-0000-7000-8000-000000000102', '019c9200-0000-7000-8000-000000000502',
   'active', current_date + 30);

select has_table('payments', 'payment_records', 'a gym''s charges have their own table');

-- IX-39: the charge carries the person and gym of its subscription, never others.
select throws_ok(
  $$insert into payments.payment_records
      (subscription_id, person_id, organization_id, amount_minor, currency_code, result,
       external_payment_ref, occurred_at)
    values ('019c9200-0000-7000-8000-000000000901', '019c9200-0000-7000-8000-000000000005',
            '019c9200-0000-7000-8000-000000000101', 12000000, 'COP', 'succeeded',
            'pay-mismatch', clock_timestamp())$$,
  '23503',
  null,
  'a charge never lands on somebody else than the person who subscribed'
);

create function pg_temp.act(person uuid, org uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'person', true);
  perform set_config('app.actor_person_id', coalesce(person::text, ''), true);
  perform set_config('app.actor_org_id', coalesce(org::text, ''), true);
  perform set_config('app.request_id', gen_random_uuid()::text, true);
end
$$;

create function pg_temp.worker() returns void language plpgsql as $$
begin
  perform pg_temp.act(null, null);
  perform set_config('app.actor_kind', 'worker', true);
end
$$;

set local role allfit_owner;

-- ---------------------------------------------------------------------------
-- Only the worker writes a charge down
-- ---------------------------------------------------------------------------

select pg_temp.act('019c9200-0000-7000-8000-000000000002', null);

select throws_ok(
  $$select payments.record_plan_charge_from_gateway(
      '019c9200-0000-7000-8000-000000000901', 'pay-1', 12000000, 'COP', 'succeeded', null,
      clock_timestamp())$$,
  '42501',
  null,
  'she cannot report a payment on her own subscription'
);

select throws_ok(
  $$insert into payments.payment_records
      (subscription_id, person_id, organization_id, amount_minor, currency_code, result,
       external_payment_ref, occurred_at)
    values ('019c9200-0000-7000-8000-000000000901', '019c9200-0000-7000-8000-000000000002',
            '019c9200-0000-7000-8000-000000000101', 12000000, 'COP', 'succeeded',
            'pay-forged', clock_timestamp())$$,
  '42501',
  null,
  'nor write the row around the function'
);

select pg_temp.worker();

select is(
  payments.record_plan_charge_from_gateway(
    '019c9200-0000-7000-8000-000000000901', 'pay-1', 12000000, 'COP', 'succeeded', null,
    clock_timestamp()),
  true,
  'the worker writes down the payment Mercado Pago reported'
);

select is(
  payments.record_plan_charge_from_gateway(
    '019c9200-0000-7000-8000-000000000901', 'pay-1', 12000000, 'COP', 'succeeded', null,
    clock_timestamp()),
  false,
  'the same payment reported twice is one charge'
);

select is(
  payments.record_plan_charge_from_gateway(
    '019c9200-0000-7000-8000-000000000901', 'pay-2', 12000000, 'COP', 'failed',
    'cc_rejected_insufficient_amount', clock_timestamp()),
  true,
  'a rejected charge is written down too, with why'
);

select throws_ok(
  $$select payments.record_plan_charge_from_gateway(
      '019c9200-0000-7000-8000-000000000901', 'pay-3', 12000000, 'COP', 'succeeded',
      'cc_rejected_other_reason', clock_timestamp())$$,
  '22023',
  null,
  'a charge that went through carries no failure'
);

select throws_ok(
  $$select payments.record_plan_charge_from_gateway(
      '019c9200-0000-7000-8000-000000000901', 'pay-4', 12000000, 'cop', 'succeeded', null,
      clock_timestamp())$$,
  '22023',
  null,
  'a currency is an ISO code'
);

select throws_ok(
  $$select payments.record_plan_charge_from_gateway(
      '019c9200-0000-7000-8000-000000000901', 'pay-5', -1, 'COP', 'succeeded', null,
      clock_timestamp())$$,
  '22023',
  null,
  'an amount is never negative'
);

select throws_ok(
  $$select payments.record_plan_charge_from_gateway(
      '019c9200-0000-7000-8000-000000000901', '  ', 12000000, 'COP', 'succeeded', null,
      clock_timestamp())$$,
  '22023',
  null,
  'a charge always names the payment the gateway made'
);

select throws_ok(
  $$select payments.record_plan_charge_from_gateway(
      '019c9200-0000-7000-8000-000000000999', 'pay-6', 12000000, 'COP', 'succeeded', null,
      clock_timestamp())$$,
  'P0002',
  null,
  'nothing is charged on a subscription that does not exist'
);

select results_eq(
  $$select person_id, organization_id, amount_minor, currency_code, result
    from payments.payment_records where external_payment_ref = 'pay-1'$$,
  $$values ('019c9200-0000-7000-8000-000000000002'::uuid,
            '019c9200-0000-7000-8000-000000000101'::uuid,
            12000000::bigint, 'COP'::text, 'succeeded'::text)$$,
  'the person and gym come from the subscription, never from the notice'
);

select throws_ok(
  $$update payments.payment_records set amount_minor = 1
     where external_payment_ref = 'pay-1'$$,
  '55000',
  null,
  'a charge is never edited'
);

select throws_ok(
  $$delete from payments.payment_records where external_payment_ref = 'pay-1'$$,
  '55000',
  null,
  'nor erased'
);

select is(
  payments.record_plan_charge_from_gateway(
    '019c9200-0000-7000-8000-000000000902', 'pay-1', 9000000, 'COP', 'succeeded', null,
    clock_timestamp()),
  true,
  'another gym''s account can reuse a payment id: each gym has its own'
);

-- ---------------------------------------------------------------------------
-- Who reads a charge
-- ---------------------------------------------------------------------------

select pg_temp.act('019c9200-0000-7000-8000-000000000002', null);

select is(
  (select count(*)::int from payments.payment_records),
  2,
  'she reads her own charges and nobody else''s'
);

select pg_temp.act('019c9200-0000-7000-8000-000000000007', null);

select is(
  (select count(*)::int from payments.payment_records),
  0,
  'a stranger reads nothing'
);

select pg_temp.act('019c9200-0000-7000-8000-000000000003', '019c9200-0000-7000-8000-000000000101');

select is(
  (select count(*)::int from payments.payment_records),
  0,
  'the coach of her gym reads nothing: what a client pays is not his business'
);

select pg_temp.act('019c9200-0000-7000-8000-000000000001', '019c9200-0000-7000-8000-000000000101');

select is(
  (select count(*)::int from payments.payment_records),
  2,
  'the owner reads what his gym was paid'
);

select pg_temp.act('019c9200-0000-7000-8000-000000000006', '019c9200-0000-7000-8000-000000000101');

select is(
  (select count(*)::int from payments.payment_records),
  2,
  'and so does the admin, who also carries manage_billing'
);

select pg_temp.act('019c9200-0000-7000-8000-000000000004', '019c9200-0000-7000-8000-000000000102');

select is(
  (select count(*)::int from payments.payment_records),
  1,
  'the other gym reads only its own'
);

select pg_temp.worker();

select is(
  (select count(*)::int from payments.payment_records),
  3,
  'the worker reads them all, to reconcile'
);

reset role;

select is(
  (select count(*)::int from system.outbox_events
    where event_type = 'payments.payment_recorded.v1'
      and payload->>'subscription_id' in ('019c9200-0000-7000-8000-000000000901',
                                          '019c9200-0000-7000-8000-000000000902')),
  3,
  'each charge is announced once, and the repeated report is not'
);

select ok(
  has_function_privilege('allfit_api',
    'payments.record_plan_charge_from_gateway(uuid, text, bigint, text, text, text, timestamptz)',
    'execute'),
  'the runtime reaches the function'
);

set local role allfit_api;

select throws_ok(
  $$select 1 from payments.payment_records$$,
  '42501',
  null,
  'but never the table'
);

select * from finish();

rollback;
