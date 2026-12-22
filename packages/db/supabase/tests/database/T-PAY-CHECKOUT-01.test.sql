-- T-PAY-CHECKOUT-01 — ADR-056: a subscription waits for its payment, and one never paid expires.
--
-- `OP-PAY-012` creates the subscription `pending`, not `active`: she owes nothing and gets
-- nothing until Mercado Pago authorizes the agreement, which only the worker reports
-- (`OP-PAY-016`). A pending subscription is live, so asking again resumes the same checkout
-- instead of opening a second one.
--
-- **Expiring is not ending.** A pending subscription nobody paid within 24 hours becomes
-- `expired`, written only by the worker. `ck_plan_subscriptions_ended_actor` is untouched:
-- nothing automatic ever writes `ended`, and an expired subscription is not live, so she can
-- subscribe again.

begin;

select plan(27);

-- ---------------------------------------------------------------------------
-- A gym that can be paid, its owner, two clients and a stranger
-- ---------------------------------------------------------------------------

insert into identity.people (id, given_name, family_name, status, contact_email)
values
  ('019c9000-0000-7000-8000-000000000001', 'Olivia', 'Owner', 'active', null),
  ('019c9000-0000-7000-8000-000000000002', 'Carla', 'Cliente', 'active', 'carla@example.test'),
  ('019c9000-0000-7000-8000-000000000003', 'Dora', 'Cliente', 'active', 'dora@example.test'),
  ('019c9000-0000-7000-8000-000000000004', 'Otra', 'Persona', 'active', null);

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values ('019c9000-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
  '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}');

insert into organizations.organization_memberships (id, organization_id, person_id, status)
values ('019c9000-0000-7000-8000-000000000201', '019c9000-0000-7000-8000-000000000101',
  '019c9000-0000-7000-8000-000000000001', 'active');

insert into organizations.membership_roles (membership_id, role_code)
values ('019c9000-0000-7000-8000-000000000201', 'owner');

insert into relationships.service_relationships (id, person_id, organization_id, status)
values
  ('019c9000-0000-7000-8000-000000000701', '019c9000-0000-7000-8000-000000000002',
   '019c9000-0000-7000-8000-000000000101', 'active'),
  ('019c9000-0000-7000-8000-000000000702', '019c9000-0000-7000-8000-000000000003',
   '019c9000-0000-7000-8000-000000000101', 'active');

insert into payments.gateway_connections (id, organization_id, provider, status)
values ('019c9000-0000-7000-8000-000000000301', '019c9000-0000-7000-8000-000000000101',
  'mercado_pago', 'active');

insert into payments.gateway_credentials
  (connection_id, organization_id, external_account_ref, sealed_tokens)
values ('019c9000-0000-7000-8000-000000000301', '019c9000-0000-7000-8000-000000000101',
  'mp_acct_uno', 'v1.uno.sealed.tag');

insert into payments.organization_plans (id, organization_id, name, status)
values ('019c9000-0000-7000-8000-000000000401', '019c9000-0000-7000-8000-000000000101',
  'Mensual', 'published');

insert into payments.plan_versions
  (id, plan_id, organization_id, version_number, amount_minor, currency_code,
   billing_period, status, published_at)
values ('019c9000-0000-7000-8000-000000000501', '019c9000-0000-7000-8000-000000000401',
  '019c9000-0000-7000-8000-000000000101', 1, 12000000, 'COP', 'month', 'published',
  clock_timestamp());

-- Dora asked for a checkout yesterday and never paid it.
insert into payments.plan_subscriptions
  (id, person_id, organization_id, plan_version_id, status, started_at)
values ('019c9000-0000-7000-8000-000000000901', '019c9000-0000-7000-8000-000000000003',
  '019c9000-0000-7000-8000-000000000101', '019c9000-0000-7000-8000-000000000501',
  'pending', clock_timestamp() - interval '25 hours');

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

-- Scaffolding, security definer on purpose: which row is meant must not depend on the actor.
create function pg_temp.sub_of(person uuid) returns uuid language sql security definer as $$
  select id from payments.plan_subscriptions where person_id = person
  order by started_at desc limit 1
$$;

create function pg_temp.pending_of(person uuid) returns uuid language sql security definer as $$
  select id from payments.plan_subscriptions where person_id = person and status = 'pending'
$$;

select is(
  enum_range(null::payments.subscription_status)::text,
  '{pending,active,suspended,expired,ended}',
  'a subscription can wait for its payment and expire unpaid'
);

set local role allfit_owner;

-- ---------------------------------------------------------------------------
-- Subscribing creates a pending subscription — `OP-PAY-012`
-- ---------------------------------------------------------------------------

select pg_temp.act('019c9000-0000-7000-8000-000000000002');

select is(
  (select status from payments.subscribe_to_plan(
    '019c9000-0000-7000-8000-000000000002', '019c9000-0000-7000-8000-000000000501',
    '019c9000-0000-7000-8000-000000001001', '019c9000-0000-7000-8000-000000001001',
    extensions.digest('subscribe-carla', 'sha256'))),
  'pending'::payments.subscription_status,
  'subscribing answers pending, not active'
);

select is(
  (select status from payments.plan_subscriptions
    where person_id = '019c9000-0000-7000-8000-000000000002'),
  'pending'::payments.subscription_status,
  'and the row says so: she has paid nothing yet'
);

select is(
  (select checkout_url from payments.subscribe_to_plan(
    '019c9000-0000-7000-8000-000000000002', '019c9000-0000-7000-8000-000000000501',
    '019c9000-0000-7000-8000-000000001001', '019c9000-0000-7000-8000-000000001001',
    extensions.digest('subscribe-carla', 'sha256'))),
  null,
  'no checkout exists until the API records the one Mercado Pago created'
);

select lives_ok(
  $$select payments.record_subscription_checkout(
      '019c9000-0000-7000-8000-000000000002',
      pg_temp.sub_of('019c9000-0000-7000-8000-000000000002'),
      'preapproval-carla', 'https://checkout.example.test/carla')$$,
  'the API records the agreement and its page on her pending subscription'
);

select lives_ok(
  $$select payments.record_subscription_checkout(
      '019c9000-0000-7000-8000-000000000002',
      pg_temp.sub_of('019c9000-0000-7000-8000-000000000002'),
      'preapproval-carla', 'https://checkout.example.test/carla')$$,
  'recording the same checkout again converges'
);

select throws_ok(
  $$select payments.record_subscription_checkout(
      '019c9000-0000-7000-8000-000000000002',
      pg_temp.sub_of('019c9000-0000-7000-8000-000000000002'),
      'preapproval-other', 'https://checkout.example.test/other')$$,
  'P0004',
  'a subscription keeps the checkout it was given',
  'a second agreement never replaces the first'
);

select is(
  (select checkout_url from payments.subscribe_to_plan(
    '019c9000-0000-7000-8000-000000000002', '019c9000-0000-7000-8000-000000000501',
    '019c9000-0000-7000-8000-000000001001', '019c9000-0000-7000-8000-000000001001',
    extensions.digest('subscribe-carla', 'sha256'))),
  'https://checkout.example.test/carla',
  'asking again resumes the same checkout'
);

select throws_ok(
  $$select * from payments.subscribe_to_plan(
      '019c9000-0000-7000-8000-000000000002', '019c9000-0000-7000-8000-000000000501',
      '019c9000-0000-7000-8000-000000001002', '019c9000-0000-7000-8000-000000001002',
      extensions.digest('subscribe-carla-again', 'sha256'))$$,
  'P0004',
  'this person already has a live subscription with this organization',
  'a pending subscription is live: a second one with the same gym is refused'
);

select pg_temp.act('019c9000-0000-7000-8000-000000000004');

select throws_ok(
  $$select payments.record_subscription_checkout(
      '019c9000-0000-7000-8000-000000000004',
      pg_temp.sub_of('019c9000-0000-7000-8000-000000000002'),
      'preapproval-stranger', 'https://checkout.example.test/stranger')$$,
  'P0002',
  'subscription not found',
  'nobody records a checkout on somebody else''s subscription'
);

-- ---------------------------------------------------------------------------
-- Only the worker moves it, and only on what Mercado Pago says — `OP-PAY-016`
-- ---------------------------------------------------------------------------

select pg_temp.act('019c9000-0000-7000-8000-000000000002');

select throws_ok(
  $$select payments.activate_subscription_from_gateway(
      pg_temp.sub_of('019c9000-0000-7000-8000-000000000002'),
      (current_date + 30))$$,
  '42501',
  null,
  'she cannot activate her own subscription'
);

select throws_ok(
  $$select payments.expire_pending_subscription('019c9000-0000-7000-8000-000000000901')$$,
  '42501',
  null,
  'nor expire one'
);

select pg_temp.act('019c9000-0000-7000-8000-000000000001');

select throws_ok(
  $$select * from payments.suspend_subscription(
      '019c9000-0000-7000-8000-000000000001', '019c9000-0000-7000-8000-000000000101',
      pg_temp.sub_of('019c9000-0000-7000-8000-000000000002'),
      '019c9000-0000-7000-8000-000000001101', '019c9000-0000-7000-8000-000000001101',
      extensions.digest('suspend-pending', 'sha256'))$$,
  'P0004',
  null,
  'the gym cannot suspend a subscription nobody has paid yet'
);

select pg_temp.worker();

select throws_ok(
  $$select payments.expire_pending_subscription(
      pg_temp.sub_of('019c9000-0000-7000-8000-000000000002'))$$,
  '55000',
  null,
  'a pending subscription younger than 24 hours does not expire'
);

select is(
  payments.activate_subscription_from_gateway(
    pg_temp.sub_of('019c9000-0000-7000-8000-000000000002'),
    (current_date + 30)),
  true,
  'the worker activates it once Mercado Pago authorizes the agreement'
);

select results_eq(
  $$select status, current_period_end from payments.plan_subscriptions
    where person_id = '019c9000-0000-7000-8000-000000000002'$$,
  $$values ('active'::payments.subscription_status, current_date + 30)$$,
  'active, with the period Mercado Pago reported'
);

select is(
  payments.activate_subscription_from_gateway(
    pg_temp.sub_of('019c9000-0000-7000-8000-000000000002'),
    (current_date + 30)),
  false,
  'the same authorization delivered twice changes nothing'
);

select throws_ok(
  $$select payments.expire_pending_subscription(
      pg_temp.sub_of('019c9000-0000-7000-8000-000000000002'))$$,
  '55000',
  null,
  'an active subscription never expires'
);

-- ---------------------------------------------------------------------------
-- Expiring is not ending
-- ---------------------------------------------------------------------------

select is(
  payments.expire_pending_subscription('019c9000-0000-7000-8000-000000000901'),
  true,
  'a pending subscription unpaid for 24 hours expires'
);

select results_eq(
  $$select status::text, ended_at is null, ended_by_kind is null
    from payments.plan_subscriptions where id = '019c9000-0000-7000-8000-000000000901'$$,
  $$values ('expired', true, true)$$,
  'it is expired, and nobody is recorded as having ended it'
);

select is(
  (select actor_kind::text from payments.subscription_events
    where subscription_id = '019c9000-0000-7000-8000-000000000901'
      and event_type = 'expired'),
  'worker',
  'its history says the worker expired it'
);

select is(
  payments.expire_pending_subscription('019c9000-0000-7000-8000-000000000901'),
  false,
  'expiring it again converges'
);

reset role;

select throws_ok(
  $$update payments.plan_subscriptions set status = 'active'
    where id = '019c9000-0000-7000-8000-000000000901'$$,
  '55000',
  null,
  'an expired subscription does not come back: paying is a new subscription'
);

select throws_ok(
  $$update payments.plan_subscriptions
    set status = 'ended', ended_at = clock_timestamp(), ended_by_kind = 'worker'
    where id = pg_temp.sub_of('019c9000-0000-7000-8000-000000000002')$$,
  '23514',
  null,
  'and the worker still cannot write ended'
);

set local role allfit_owner;

select pg_temp.act('019c9000-0000-7000-8000-000000000003');

select is(
  (select started from payments.subscribe_to_plan(
    '019c9000-0000-7000-8000-000000000003', '019c9000-0000-7000-8000-000000000501',
    '019c9000-0000-7000-8000-000000001201', '019c9000-0000-7000-8000-000000001201',
    extensions.digest('subscribe-dora', 'sha256'))),
  true,
  'an expired subscription is not live, so she subscribes again'
);

select results_eq(
  $$select status::text from payments.read_my_subscriptions(
      '019c9000-0000-7000-8000-000000000003') order by 1$$,
  $$values ('expired'), ('pending')$$,
  'she reads the new pending subscription and the one that expired'
);

select pg_temp.act('019c9000-0000-7000-8000-000000000001');

select is(
  (select ended from payments.end_subscription(
    '019c9000-0000-7000-8000-000000000001', '019c9000-0000-7000-8000-000000000101',
    pg_temp.pending_of('019c9000-0000-7000-8000-000000000003'),
    '019c9000-0000-7000-8000-000000001301', '019c9000-0000-7000-8000-000000001301',
    extensions.digest('end-pending', 'sha256'))),
  true,
  'the gym can still end a pending subscription, as a person deciding it'
);

select * from finish();

rollback;
