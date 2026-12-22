-- T-PAY-INBOX-01 — ADR-048 choice 7 and OP-PAY-016: the inbox of gateway notifications.
--
-- A Mercado Pago notification is a hint, never a fact. The webhook verifies its signature
-- and only writes it down here; the worker later reads the resource back from Mercado Pago
-- with that gym's token. So the inbox holds the notification's id, topic, the resource it
-- points at and the account it came from, never its body, and:
--
-- - the same notification delivered twice is one row, and one id never carries two bodies;
-- - the gym is resolved from the account of an *active* connection, never from the body,
--   and a notification from an unknown or disconnected account is kept but goes nowhere;
-- - each new notification is handed to the worker once, through the outbox;
-- - only the worker reads or writes it. Not the person, not the gym.

begin;

select plan(22);

insert into identity.people (id, given_name, family_name, status)
values
  ('019c9300-0000-7000-8000-000000000001', 'Olga', 'Owner', 'active'),
  ('019c9300-0000-7000-8000-000000000002', 'Carla', 'Cliente', 'active');

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('019c9300-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
   '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}'),
  ('019c9300-0000-7000-8000-000000000102', 'gym', 'Gimnasio Dos',
   '{"party_kind":"legal_entity","party_name":"Dos SAS","purpose":"studio_operations"}');

insert into organizations.organization_memberships (id, organization_id, person_id, status)
values
  ('019c9300-0000-7000-8000-000000000201', '019c9300-0000-7000-8000-000000000101',
   '019c9300-0000-7000-8000-000000000001', 'active');

insert into organizations.membership_roles (membership_id, role_code)
values ('019c9300-0000-7000-8000-000000000201', 'owner');

insert into payments.gateway_connections
  (id, organization_id, provider, status, connected_at, revoked_at)
values
  ('019c9300-0000-7000-8000-000000000301', '019c9300-0000-7000-8000-000000000101',
   'mercado_pago', 'active', clock_timestamp(), null),
  ('019c9300-0000-7000-8000-000000000302', '019c9300-0000-7000-8000-000000000102',
   'mercado_pago', 'revoked', clock_timestamp() - interval '2 days', clock_timestamp());

insert into payments.gateway_credentials
  (connection_id, organization_id, external_account_ref, sealed_tokens)
values
  ('019c9300-0000-7000-8000-000000000301', '019c9300-0000-7000-8000-000000000101',
   'mp-account-uno', 'v1.uno.sealed.tag'),
  ('019c9300-0000-7000-8000-000000000302', '019c9300-0000-7000-8000-000000000102',
   'mp-account-dos', 'v1.dos.sealed.tag');

select has_table('payments', 'gateway_notifications', 'gateway notifications have their own inbox');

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
-- Only the worker writes a notification down
-- ---------------------------------------------------------------------------

select pg_temp.act('019c9300-0000-7000-8000-000000000002', null);

select throws_ok(
  $$select payments.receive_gateway_notification('mercado_pago', 'n-1',
      'subscription_preapproval', 'preapproval-1', 'mp-account-uno', sha256('a'::bytea))$$,
  '42501',
  null,
  'a person cannot forge a notification'
);

select pg_temp.worker();

select is(
  payments.receive_gateway_notification('mercado_pago', 'n-1',
    'subscription_preapproval', 'preapproval-1', 'mp-account-uno', sha256('a'::bytea)),
  'received',
  'the worker writes down a notification from a connected gym'
);

select is(
  payments.receive_gateway_notification('mercado_pago', 'n-1',
    'subscription_preapproval', 'preapproval-1', 'mp-account-uno', sha256('a'::bytea)),
  'replayed',
  'the same notification delivered twice is one row'
);

select throws_ok(
  $$select payments.receive_gateway_notification('mercado_pago', 'n-1',
      'subscription_preapproval', 'preapproval-1', 'mp-account-uno', sha256('b'::bytea))$$,
  '23505',
  null,
  'one notification id never carries two bodies'
);

select throws_ok(
  $$select payments.receive_gateway_notification('mercado_pago', 'n-2',
      'merchant_order', 'order-1', 'mp-account-uno', sha256('c'::bytea))$$,
  '22023',
  null,
  'only the four topics of ADR-056 are taken'
);

select throws_ok(
  $$select payments.receive_gateway_notification('mercado_pago', 'n-3',
      'payment', 'pay-1', 'mp-account-uno', '\x00'::bytea)$$,
  '22023',
  null,
  'a notification carries the hash of its body'
);

select throws_ok(
  $$select payments.receive_gateway_notification('mercado_pago', ' ',
      'payment', 'pay-1', 'mp-account-uno', sha256('d'::bytea))$$,
  '22023',
  null,
  'and its own id'
);

select results_eq(
  $$select organization_id, topic, resource_ref, status
    from payments.gateway_notifications where notification_id = 'n-1'$$,
  $$values ('019c9300-0000-7000-8000-000000000101'::uuid, 'subscription_preapproval'::text,
            'preapproval-1'::text, 'received'::text)$$,
  'the gym is the one whose active connection owns that account'
);

select is(
  (select count(*)::int from system.outbox_events
    where event_type = 'payments.gateway_notification_received.v1'
      and payload->>'organization_id' = '019c9300-0000-7000-8000-000000000101'
      and payload->>'topic' = 'subscription_preapproval'
      and payload->>'resource_ref' = 'preapproval-1'),
  1,
  'it is handed to the worker once, and the repeat is not'
);

select is(
  payments.receive_gateway_notification('mercado_pago', 'n-4',
    'payment', 'pay-9', 'mp-account-unknown', sha256('e'::bytea)),
  'ignored',
  'a notification from an account no gym connected is kept and goes nowhere'
);

select is(
  payments.receive_gateway_notification('mercado_pago', 'n-5',
    'payment', 'pay-10', 'mp-account-dos', sha256('f'::bytea)),
  'ignored',
  'nor one from a gym that disconnected its account'
);

select results_eq(
  $$select count(*)::int, count(organization_id)::int from payments.gateway_notifications
     where notification_id in ('n-4', 'n-5') and status = 'ignored'$$,
  $$values (2, 0)$$,
  'both are on record, with no gym'
);

select is(
  (select count(*)::int from system.outbox_events
    where event_type = 'payments.gateway_notification_received.v1'
      and payload->>'resource_ref' in ('pay-9', 'pay-10')),
  0,
  'and neither reaches the worker'
);

-- ---------------------------------------------------------------------------
-- The worker settles what it did with it
-- ---------------------------------------------------------------------------

select is(
  payments.settle_gateway_notification(
    (select id from payments.gateway_notifications where notification_id = 'n-1'),
    'processed', null),
  true,
  'the worker records that it applied what Mercado Pago confirmed'
);

select is(
  payments.settle_gateway_notification(
    (select id from payments.gateway_notifications where notification_id = 'n-1'),
    'processed', null),
  false,
  'settling twice converges'
);

select throws_ok(
  $$select payments.settle_gateway_notification(
      (select id from payments.gateway_notifications where notification_id = 'n-1'),
      'unconfirmed', null)$$,
  'P0004',
  null,
  'a settled notification is not settled again another way'
);

select throws_ok(
  $$select payments.settle_gateway_notification(
      (select id from payments.gateway_notifications where notification_id = 'n-1'),
      'whatever', null)$$,
  '22023',
  null,
  'the outcomes are closed'
);

select throws_ok(
  $$delete from payments.gateway_notifications where notification_id = 'n-1'$$,
  '55000',
  null,
  'a notification is never erased'
);

-- ---------------------------------------------------------------------------
-- Nobody but the worker reads the inbox
-- ---------------------------------------------------------------------------

select pg_temp.act('019c9300-0000-7000-8000-000000000002', null);

select is(
  (select count(*)::int from payments.gateway_notifications),
  0,
  'a person reads nothing'
);

select pg_temp.act('019c9300-0000-7000-8000-000000000001', '019c9300-0000-7000-8000-000000000101');

select is(
  (select count(*)::int from payments.gateway_notifications),
  0,
  'nor the owner of the gym it came for'
);

reset role;
set local role allfit_api;

select throws_ok(
  $$select 1 from payments.gateway_notifications$$,
  '42501',
  null,
  'the runtime reaches the functions, never the table'
);

select * from finish();

rollback;
