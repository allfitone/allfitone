-- T-PAY-GATEWAY-SUSPEND-01 — ADR-048 choices 8 and 9, OP-PAY-016: what the gateway may suspend.
--
-- The worker suspends a subscription for two causes only: a charge that exhausted Mercado
-- Pago's retries (`charge_failed`) or an agreement cancelled in Mercado Pago
-- (`gateway_cancelled`). It opens exactly one service block, like a suspension by hand,
-- and records its cause.
--
-- **A later approved charge closes only what a failed charge opened.** A block the gym
-- opened by hand stays open, and a cancelled agreement cannot be revived: nothing would
-- charge it. Nothing here ends a subscription.

begin;

select plan(22);

insert into identity.people (id, given_name, family_name, status)
values
  ('019c9400-0000-7000-8000-000000000001', 'Olga', 'Owner', 'active'),
  ('019c9400-0000-7000-8000-000000000002', 'Carla', 'Cliente', 'active'),
  ('019c9400-0000-7000-8000-000000000003', 'Dora', 'Cliente', 'active'),
  ('019c9400-0000-7000-8000-000000000004', 'Eva', 'Cliente', 'active'),
  ('019c9400-0000-7000-8000-000000000005', 'Fede', 'Cliente', 'active'),
  ('019c9400-0000-7000-8000-000000000006', 'Gina', 'Cliente', 'active');

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('019c9400-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
   '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}');

insert into organizations.organization_memberships (id, organization_id, person_id, status)
values
  ('019c9400-0000-7000-8000-000000000201', '019c9400-0000-7000-8000-000000000101',
   '019c9400-0000-7000-8000-000000000001', 'active');

insert into organizations.membership_roles (membership_id, role_code)
values ('019c9400-0000-7000-8000-000000000201', 'owner');

insert into payments.organization_plans (id, organization_id, name, status)
values
  ('019c9400-0000-7000-8000-000000000401', '019c9400-0000-7000-8000-000000000101',
   'Mensual', 'published');

insert into payments.plan_versions
  (id, plan_id, organization_id, version_number, amount_minor, currency_code,
   billing_period, status, published_at)
values
  ('019c9400-0000-7000-8000-000000000501', '019c9400-0000-7000-8000-000000000401',
   '019c9400-0000-7000-8000-000000000101', 1, 12000000, 'COP', 'month', 'published',
   clock_timestamp());

insert into payments.plan_subscriptions
  (id, person_id, organization_id, plan_version_id, status, current_period_end)
values
  -- Carla pays and her card will fail.
  ('019c9400-0000-7000-8000-000000000901', '019c9400-0000-7000-8000-000000000002',
   '019c9400-0000-7000-8000-000000000101', '019c9400-0000-7000-8000-000000000501',
   'active', current_date + 30),
  -- Dora has not paid yet.
  ('019c9400-0000-7000-8000-000000000902', '019c9400-0000-7000-8000-000000000003',
   '019c9400-0000-7000-8000-000000000101', '019c9400-0000-7000-8000-000000000501',
   'pending', null),
  -- Fede's agreement will be cancelled in Mercado Pago.
  ('019c9400-0000-7000-8000-000000000904', '019c9400-0000-7000-8000-000000000005',
   '019c9400-0000-7000-8000-000000000101', '019c9400-0000-7000-8000-000000000501',
   'active', current_date + 30);

-- Eva was suspended by hand by the owner.
insert into payments.plan_subscriptions
  (id, person_id, organization_id, plan_version_id, status, current_period_end, suspended_at)
values
  ('019c9400-0000-7000-8000-000000000903', '019c9400-0000-7000-8000-000000000004',
   '019c9400-0000-7000-8000-000000000101', '019c9400-0000-7000-8000-000000000501',
   'suspended', current_date + 30, clock_timestamp());

insert into planning.service_access_blocks
  (person_id, organization_id, subscription_id, source_kind, blocks_future_sessions,
   blocks_professional_contribution, created_by_kind, created_by_membership_id)
values
  ('019c9400-0000-7000-8000-000000000004', '019c9400-0000-7000-8000-000000000101',
   '019c9400-0000-7000-8000-000000000903', 'subscription_suspension', true, true, 'person',
   '019c9400-0000-7000-8000-000000000201');

-- Gina ended hers.
insert into payments.plan_subscriptions
  (id, person_id, organization_id, plan_version_id, status, ended_at, ended_by_kind)
values
  ('019c9400-0000-7000-8000-000000000905', '019c9400-0000-7000-8000-000000000006',
   '019c9400-0000-7000-8000-000000000101', '019c9400-0000-7000-8000-000000000501',
   'ended', clock_timestamp(), 'person');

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
-- Only the worker suspends for the gateway, and only for its two causes
-- ---------------------------------------------------------------------------

select pg_temp.act('019c9400-0000-7000-8000-000000000002');

select throws_ok(
  $$select payments.suspend_subscription_from_gateway(
      '019c9400-0000-7000-8000-000000000901', 'charge_failed')$$,
  '42501',
  null,
  'a person cannot suspend in the gateway''s name'
);

select throws_ok(
  $$select payments.reactivate_subscription_from_gateway(
      '019c9400-0000-7000-8000-000000000903')$$,
  '42501',
  null,
  'nor lift a suspension in its name'
);

select pg_temp.worker();

select throws_ok(
  $$select payments.suspend_subscription_from_gateway(
      '019c9400-0000-7000-8000-000000000901', 'owes_money')$$,
  '22023',
  null,
  'the causes are closed'
);

select is(
  payments.suspend_subscription_from_gateway(
    '019c9400-0000-7000-8000-000000000901', 'charge_failed'),
  true,
  'a charge that exhausted its retries suspends her'
);

select results_eq(
  $$select subscription.status::text, count(block.id)::int, min(block.created_by_kind::text)
    from payments.plan_subscriptions as subscription
    left join planning.service_access_blocks as block
      on block.subscription_id = subscription.id and block.ended_at is null
    where subscription.id = '019c9400-0000-7000-8000-000000000901'
    group by subscription.status$$,
  $$values ('suspended'::text, 1, 'worker'::text)$$,
  'with exactly one open block, opened by the worker'
);

select results_eq(
  $$select actor_kind::text, detail->>'cause'
    from payments.subscription_events
    where subscription_id = '019c9400-0000-7000-8000-000000000901'
      and event_type = 'suspended'$$,
  $$values ('worker'::text, 'charge_failed'::text)$$,
  'and the history says why'
);

select is(
  payments.suspend_subscription_from_gateway(
    '019c9400-0000-7000-8000-000000000901', 'charge_failed'),
  false,
  'the same failure reported twice converges'
);

select is(
  (select count(*)::int from planning.service_access_blocks
    where subscription_id = '019c9400-0000-7000-8000-000000000901'),
  1,
  'and opens no second block'
);

select throws_ok(
  $$select payments.suspend_subscription_from_gateway(
      '019c9400-0000-7000-8000-000000000902', 'charge_failed')$$,
  'P0004',
  null,
  'a pending subscription has nothing to suspend'
);

select throws_ok(
  $$select payments.suspend_subscription_from_gateway(
      '019c9400-0000-7000-8000-000000000905', 'gateway_cancelled')$$,
  'P0004',
  null,
  'nor an ended one'
);

select throws_ok(
  $$select payments.suspend_subscription_from_gateway(
      '019c9400-0000-7000-8000-000000000999', 'charge_failed')$$,
  'P0002',
  null,
  'a subscription that does not exist is not found'
);

-- ---------------------------------------------------------------------------
-- An approved charge lifts only what a failed charge opened
-- ---------------------------------------------------------------------------

select is(
  payments.reactivate_subscription_from_gateway('019c9400-0000-7000-8000-000000000901'),
  true,
  'a later approved charge reactivates her'
);

select results_eq(
  $$select subscription.status::text,
           (select count(*)::int from planning.service_access_blocks as block
             where block.subscription_id = subscription.id and block.ended_at is null)
    from payments.plan_subscriptions as subscription
    where subscription.id = '019c9400-0000-7000-8000-000000000901'$$,
  $$values ('active'::text, 0)$$,
  'and closes the block it opened'
);

select is(
  payments.reactivate_subscription_from_gateway('019c9400-0000-7000-8000-000000000901'),
  false,
  'an approved charge on an active subscription changes nothing'
);

select is(
  payments.reactivate_subscription_from_gateway('019c9400-0000-7000-8000-000000000903'),
  false,
  'a block the gym opened by hand is not the gateway''s to close'
);

select results_eq(
  $$select subscription.status::text,
           (select count(*)::int from planning.service_access_blocks as block
             where block.subscription_id = subscription.id and block.ended_at is null)
    from payments.plan_subscriptions as subscription
    where subscription.id = '019c9400-0000-7000-8000-000000000903'$$,
  $$values ('suspended'::text, 1)$$,
  'so she stays suspended'
);

select is(
  payments.suspend_subscription_from_gateway(
    '019c9400-0000-7000-8000-000000000904', 'gateway_cancelled'),
  true,
  'an agreement cancelled in Mercado Pago suspends, and ends nothing'
);

select is(
  payments.reactivate_subscription_from_gateway('019c9400-0000-7000-8000-000000000904'),
  false,
  'a cancelled agreement is not revived by a charge'
);

select is(
  (select status::text from payments.plan_subscriptions
    where id = '019c9400-0000-7000-8000-000000000904'),
  'suspended',
  'she stays suspended until she or the gym ends it'
);

select throws_ok(
  $$select payments.reactivate_subscription_from_gateway(
      '019c9400-0000-7000-8000-000000000999')$$,
  'P0002',
  null,
  'nothing is reactivated on a subscription that does not exist'
);

reset role;

select results_eq(
  $$select event_type, count(*)::int from system.outbox_events
     where payload->>'subscription_id' in ('019c9400-0000-7000-8000-000000000901',
                                           '019c9400-0000-7000-8000-000000000904')
     group by event_type order by event_type$$,
  $$values ('payments.subscription_reactivated.v1'::text, 1),
           ('payments.subscription_suspended.v1'::text, 2)$$,
  'each change is announced once, and the repeats are not'
);

select ok(
  has_function_privilege('allfit_api',
    'payments.suspend_subscription_from_gateway(uuid, text)', 'execute')
  and has_function_privilege('allfit_api',
    'payments.reactivate_subscription_from_gateway(uuid)', 'execute'),
  'the runtime reaches both functions'
);

select * from finish();

rollback;
