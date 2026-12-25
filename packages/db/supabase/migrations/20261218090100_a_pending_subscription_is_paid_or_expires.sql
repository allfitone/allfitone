/*
 * ADR-056: `OP-PAY-012` creates a subscription `pending`; only the worker activates it, once
 * Mercado Pago authorizes the agreement, or expires it when nobody paid within 24 hours.
 *
 * - The checkout is created by the API outside any transaction, with the gym's token, and
 *   recorded afterwards on the pending row. A row keeps the first agreement it was given, so
 *   asking again resumes the same page instead of opening a second charge.
 * - `expired` is not `ended`. `ck_plan_subscriptions_ended_actor` does not change: the worker
 *   still cannot end anything. An expired row is not live and never comes back.
 * - A pending subscription has nothing to suspend: nobody paid for the service yet.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- The row
-- ---------------------------------------------------------------------------

alter table payments.plan_subscriptions alter column status set default 'pending';

alter table payments.plan_subscriptions
  add column checkout_url text,
  add column expired_at timestamptz;

-- Mercado Pago's own page, and only alongside the agreement it belongs to.
alter table payments.plan_subscriptions
  add constraint ck_plan_subscriptions_checkout_url check (
    checkout_url is null
    or (checkout_url like 'https://%' and external_subscription_ref is not null)
  ),
  add constraint ck_plan_subscriptions_expiry check (
    (status = 'expired') = (expired_at is not null)
  ),
  add constraint ck_plan_subscriptions_expired_at check (
    expired_at is null or expired_at >= started_at
  );

-- Live is waiting, paying or suspended. An expired row leaves room to subscribe again.
drop index payments.uidx_plan_subscriptions_live;
create unique index uidx_plan_subscriptions_live
  on payments.plan_subscriptions (person_id, organization_id)
  where status in ('pending', 'active', 'suspended');

-- The gateway consumer has no person and no organization in its context, so no existing
-- policy shows it a row. It reads only through its closed functions, which lock one row.
create policy plan_subscriptions_select_worker on payments.plan_subscriptions
  for select to allfit_owner
  using (access_control.actor_kind() = 'worker');

-- The notice it enqueues names the plan and its price. Catalogue rows, not personal data.
create policy organization_plans_select_worker on payments.organization_plans
  for select to allfit_owner
  using (access_control.actor_kind() = 'worker');

create policy plan_versions_select_worker on payments.plan_versions
  for select to allfit_owner
  using (access_control.actor_kind() = 'worker');

alter table payments.subscription_events
  drop constraint ck_subscription_events_type,
  add constraint ck_subscription_events_type check (
    event_type in ('started', 'activated', 'suspended', 'reactivated', 'expired', 'ended')
  );

create or replace function payments.plan_subscription_guard_tg()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if tg_op = 'DELETE' then
    raise exception 'a subscription is never deleted: it is the record of what was charged'
      using errcode = '55000';
  end if;
  if new.id is distinct from old.id
     or new.person_id is distinct from old.person_id
     or new.organization_id is distinct from old.organization_id
     or new.started_at is distinct from old.started_at then
    raise exception 'a subscription keeps its person, its organization and its start'
      using errcode = '55000';
  end if;
  if new.plan_version_id is distinct from old.plan_version_id then
    raise exception 'a subscription keeps the plan version it was taken on'
      using errcode = '55000';
  end if;
  if old.status = 'ended' then
    raise exception 'an ended subscription does not restart; subscribing again is a new row'
      using errcode = '55000';
  end if;
  -- Nothing was paid on it and its agreement was cancelled before it expired.
  if old.status = 'expired' then
    raise exception 'an expired subscription does not come back; subscribing again is a new row'
      using errcode = '55000';
  end if;
  if old.status = 'pending' and new.status = 'suspended' then
    raise exception 'a pending subscription has nothing to suspend' using errcode = 'P0004';
  end if;
  if old.external_subscription_ref is not null
     and new.external_subscription_ref is distinct from old.external_subscription_ref then
    raise exception 'a subscription keeps the checkout it was given' using errcode = 'P0004';
  end if;
  return new;
end
$function$;

-- ---------------------------------------------------------------------------
-- Subscribing — `OP-PAY-012`
-- ---------------------------------------------------------------------------

-- The answer gains two columns, so the function is replaced, not redefined.
drop function payments.subscribe_to_plan(uuid, uuid, uuid, uuid, bytea);

/*
 * The same four preconditions as before. What changes: the row starts `pending`, and the
 * answer carries its state and the checkout recorded on it, if any. A replay reads the row
 * back on purpose: the checkout is recorded after this command, by
 * `record_subscription_checkout`, and resuming it is the point of asking again.
 */
create function payments.subscribe_to_plan(
  p_actor_person_id uuid,
  p_plan_version_id uuid,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea
)
returns table (
  subscription_id uuid,
  organization_id uuid,
  plan_version_id uuid,
  plan_name text,
  amount_minor bigint,
  currency_code text,
  billing_period text,
  provider text,
  status payments.subscription_status,
  checkout_url text,
  started boolean,
  replayed boolean
)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
  offer record;
  notice record;
  current_row record;
  new_subscription_id uuid;
begin
  if access_control.actor_kind() <> 'person'
     or access_control.person() is distinct from p_actor_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock_shared(
    hashtextextended('payments.plan_version:' || p_plan_version_id::text, 0)
  );

  select version.id,
         version.organization_id,
         version.amount_minor,
         version.currency_code,
         version.billing_period,
         plan.name as plan_name
    into offer
  from payments.plan_versions as version
  join payments.organization_plans as plan
    on plan.id = version.plan_id
   and plan.organization_id = version.organization_id
  where version.id = p_plan_version_id
    and version.status = 'published'
    and version.deprecated_at is null
    and version.delivery_mode = 'in_person';

  if offer.id is null then
    raise exception 'plan version not found' using errcode = 'P0002';
  end if;

  if not access_control.has_active_relationship(offer.organization_id) then
    raise exception 'plan version not found' using errcode = 'P0002';
  end if;

  if not exists (
    select 1
    from payments.gateway_connections as connection
    where connection.organization_id = offer.organization_id
      and connection.status = 'active'
  ) then
    raise exception 'this organization cannot take a payment yet' using errcode = 'P0004';
  end if;

  select * into receipt
  from system.begin_idempotency(
    p_actor_person_id, 'OP-PAY-012', p_idempotency_key, p_command_id, p_request_hash
  );

  select connection.provider into notice
  from payments.gateway_connections as connection
  where connection.organization_id = offer.organization_id
    and connection.status = 'active';

  if not receipt.claimed then
    select subscription.status, subscription.checkout_url into current_row
    from payments.plan_subscriptions as subscription
    where subscription.id = receipt.aggregate_id;

    return query
    select receipt.aggregate_id, offer.organization_id, offer.id, offer.plan_name,
           offer.amount_minor, offer.currency_code, offer.billing_period,
           notice.provider, current_row.status, current_row.checkout_url, false, true;
    return;
  end if;

  -- After the receipt, so a retry of the creating command is a replay, not a conflict.
  if exists (
    select 1
    from payments.plan_subscriptions as live
    where live.person_id = p_actor_person_id
      and live.organization_id = offer.organization_id
      and live.status in ('pending', 'active', 'suspended')
  ) then
    raise exception 'this person already has a live subscription with this organization'
      using errcode = 'P0004';
  end if;

  new_subscription_id := extensions.uuid_generate_v7();

  insert into payments.plan_subscriptions (
    id, person_id, organization_id, plan_version_id, status
  )
  values (
    new_subscription_id, p_actor_person_id, offer.organization_id, offer.id, 'pending'
  );

  insert into payments.subscription_events (
    subscription_id, event_type, actor_kind, actor_person_id
  )
  values (new_subscription_id, 'started', 'person', p_actor_person_id);

  perform payments.enqueue_subscription_notice(
    new_subscription_id, 'payments.subscription_started.v1'
  );

  perform system.finish_idempotency(
    receipt.receipt_id, 201::smallint, 'subscription-started',
    'plan_subscription', new_subscription_id
  );

  return query
  select new_subscription_id, offer.organization_id, offer.id, offer.plan_name,
         offer.amount_minor, offer.currency_code, offer.billing_period,
         notice.provider, 'pending'::payments.subscription_status, null::text, true, false;
end
$function$;

/*
 * The API calls this after Mercado Pago created the agreement, in its own transaction.
 * Converges on the same agreement; a different one is refused, so two clicks never leave
 * two charges behind one subscription.
 */
create function payments.record_subscription_checkout(
  p_actor_person_id uuid,
  p_subscription_id uuid,
  p_external_subscription_ref text,
  p_checkout_url text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  subject record;
begin
  if access_control.actor_kind() <> 'person'
     or access_control.person() is distinct from p_actor_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  if nullif(btrim(p_external_subscription_ref), '') is null
     or p_checkout_url is null or p_checkout_url not like 'https://%' then
    raise exception 'a checkout names its agreement and its page' using errcode = '22023';
  end if;

  select subscription.id, subscription.status, subscription.external_subscription_ref,
         subscription.checkout_url
    into subject
  from payments.plan_subscriptions as subscription
  where subscription.id = p_subscription_id
    and subscription.person_id = p_actor_person_id
  for update;

  if subject.id is null then
    raise exception 'subscription not found' using errcode = 'P0002';
  end if;

  if subject.external_subscription_ref is not null then
    if subject.external_subscription_ref = p_external_subscription_ref
       and subject.checkout_url = p_checkout_url then
      return;
    end if;
    raise exception 'a subscription keeps the checkout it was given' using errcode = 'P0004';
  end if;

  if subject.status <> 'pending' then
    raise exception 'only a pending subscription takes a checkout' using errcode = 'P0004';
  end if;

  update payments.plan_subscriptions
  set external_subscription_ref = p_external_subscription_ref,
      checkout_url = p_checkout_url
  where id = p_subscription_id;
end
$function$;

-- ---------------------------------------------------------------------------
-- What only the worker does — `OP-PAY-016`
-- ---------------------------------------------------------------------------

/*
 * Mercado Pago authorized the agreement, read back with the gym's token. True when this
 * call activated it; false when it was already active, which a repeated notice is.
 */
create function payments.activate_subscription_from_gateway(
  p_subscription_id uuid,
  p_current_period_end date
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  subject record;
begin
  if access_control.actor_kind() <> 'worker' then
    raise exception 'only the gateway consumer activates a subscription' using errcode = '42501';
  end if;
  if p_current_period_end is null then
    raise exception 'an authorized agreement says when its period ends' using errcode = '22023';
  end if;

  select subscription.id, subscription.status, subscription.current_period_end
    into subject
  from payments.plan_subscriptions as subscription
  where subscription.id = p_subscription_id
  for update;

  if subject.id is null then
    raise exception 'subscription not found' using errcode = 'P0002';
  end if;

  if subject.status = 'active' then
    if subject.current_period_end is null
       or subject.current_period_end < p_current_period_end then
      update payments.plan_subscriptions
      set current_period_end = p_current_period_end
      where id = p_subscription_id;
    end if;
    return false;
  end if;

  if subject.status <> 'pending' then
    raise exception 'only a pending subscription is activated' using errcode = '55000';
  end if;

  update payments.plan_subscriptions
  set status = 'active',
      current_period_end = p_current_period_end
  where id = p_subscription_id;

  insert into payments.subscription_events (subscription_id, event_type, actor_kind)
  values (p_subscription_id, 'activated', 'worker');

  perform payments.enqueue_subscription_notice(
    p_subscription_id, 'payments.subscription_activated.v1'
  );

  return true;
end
$function$;

/*
 * The worker calls this only after Mercado Pago confirmed it cancelled the agreement, so no
 * late payment lands on a row nobody can pay anymore. True when it expired it now.
 */
create function payments.expire_pending_subscription(p_subscription_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  subject record;
begin
  if access_control.actor_kind() <> 'worker' then
    raise exception 'only the gateway consumer expires a subscription' using errcode = '42501';
  end if;

  select subscription.id, subscription.status, subscription.started_at
    into subject
  from payments.plan_subscriptions as subscription
  where subscription.id = p_subscription_id
  for update;

  if subject.id is null then
    raise exception 'subscription not found' using errcode = 'P0002';
  end if;

  if subject.status = 'expired' then
    return false;
  end if;

  if subject.status <> 'pending' then
    raise exception 'only a pending subscription expires' using errcode = '55000';
  end if;

  if subject.started_at > clock_timestamp() - interval '24 hours' then
    raise exception 'a pending subscription expires after 24 hours' using errcode = '55000';
  end if;

  update payments.plan_subscriptions
  set status = 'expired',
      expired_at = clock_timestamp()
  where id = p_subscription_id;

  insert into payments.subscription_events (subscription_id, event_type, actor_kind)
  values (p_subscription_id, 'expired', 'worker');

  perform payments.enqueue_subscription_notice(
    p_subscription_id, 'payments.subscription_expired.v1'
  );

  return true;
end
$function$;

-- ---------------------------------------------------------------------------
-- A gym closes only when nothing is live, and an expired row is not live
-- ---------------------------------------------------------------------------

create or replace function payments.check_organization_closure(p_organization_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
begin
  perform subscription.id
  from payments.plan_subscriptions as subscription
  where subscription.organization_id = p_organization_id
    and subscription.status in ('pending', 'active', 'suspended')
  limit 1;
  if found then
    raise exception 'the organization still has live subscriptions' using errcode = '22023';
  end if;
end
$function$;

-- ---------------------------------------------------------------------------
-- Ownership and grants
-- ---------------------------------------------------------------------------

alter function payments.subscribe_to_plan(uuid, uuid, uuid, uuid, bytea) owner to allfit_owner;
alter function payments.record_subscription_checkout(uuid, uuid, text, text) owner to allfit_owner;
alter function payments.activate_subscription_from_gateway(uuid, date) owner to allfit_owner;
alter function payments.expire_pending_subscription(uuid) owner to allfit_owner;

revoke all on function payments.subscribe_to_plan(uuid, uuid, uuid, uuid, bytea) from public;
revoke all on function payments.record_subscription_checkout(uuid, uuid, text, text) from public;
revoke all on function payments.activate_subscription_from_gateway(uuid, date) from public;
revoke all on function payments.expire_pending_subscription(uuid) from public;

grant execute on function payments.subscribe_to_plan(uuid, uuid, uuid, uuid, bytea)
  to allfit_api;
grant execute on function payments.record_subscription_checkout(uuid, uuid, text, text)
  to allfit_api;
grant execute on function payments.activate_subscription_from_gateway(uuid, date)
  to allfit_api;
grant execute on function payments.expire_pending_subscription(uuid) to allfit_api;
