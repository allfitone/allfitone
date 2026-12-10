/*
 * ADR-048 choices 8 and 9, OP-PAY-016: what the gateway may suspend, and what it may lift.
 *
 * The worker suspends a subscription for two causes only:
 *
 * - `charge_failed`: a charge that exhausted Mercado Pago's retries;
 * - `gateway_cancelled`: an agreement cancelled in Mercado Pago, by whoever.
 *
 * It opens exactly one service block, like a suspension by hand, created by the worker,
 * and the history records the cause in `detail`. A cause reported again while she is
 * already suspended opens no second block; a *different* cause is still written to the
 * history, so a cancellation that follows a failed charge is never forgotten.
 *
 * **An approved charge lifts only what a failed charge opened.** It closes the open block
 * when the worker opened it and the latest suspension cause is `charge_failed`. A block the
 * gym opened by hand stays open, and a cancelled agreement is never revived: nothing would
 * charge it. Nothing here ends a subscription; `ck_plan_subscriptions_ended_actor` forbids it.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

-- The worker has no person or organization in context, so no existing policy shows it a block.
create policy service_access_blocks_select_worker on planning.service_access_blocks
  for select to allfit_owner
  using (access_control.actor_kind() = 'worker');

-- ---------------------------------------------------------------------------
-- The worker suspends for the gateway
-- ---------------------------------------------------------------------------

create function payments.suspend_subscription_from_gateway(
  p_subscription_id uuid,
  p_cause text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  subject record;
  relationship_id uuid;
  latest_cause text;
begin
  if access_control.actor_kind() <> 'worker' then
    raise exception 'only the gateway consumer suspends in its name' using errcode = '42501';
  end if;
  if p_cause is null or p_cause not in ('charge_failed', 'gateway_cancelled') then
    raise exception 'the gateway suspends for a failed charge or a cancelled agreement'
      using errcode = '22023';
  end if;

  select subscription.id, subscription.person_id, subscription.organization_id,
         subscription.status
    into subject
  from payments.plan_subscriptions as subscription
  where subscription.id = p_subscription_id
  for update;

  if subject.id is null then
    raise exception 'subscription not found' using errcode = 'P0002';
  end if;

  if subject.status = 'suspended' then
    select event.detail->>'cause' into latest_cause
    from payments.subscription_events as event
    where event.subscription_id = p_subscription_id
      and event.event_type = 'suspended'
    order by event.occurred_at desc, event.id desc
    limit 1;
    -- A new cause is history, not a second block: it decides what a later charge may lift.
    if latest_cause is distinct from p_cause then
      insert into payments.subscription_events (
        subscription_id, event_type, actor_kind, detail_schema_version, detail
      )
      values (
        p_subscription_id, 'suspended', 'worker', 1, jsonb_build_object('cause', p_cause)
      );
    end if;
    return false;
  end if;

  if subject.status <> 'active' then
    raise exception 'only an active subscription is suspended by the gateway'
      using errcode = 'P0004';
  end if;

  select relationship.id into relationship_id
  from relationships.service_relationships as relationship
  where relationship.person_id = subject.person_id
    and relationship.organization_id = subject.organization_id
    and relationship.status = 'active';

  update payments.plan_subscriptions
  set status = 'suspended',
      suspended_at = clock_timestamp()
  where id = p_subscription_id;

  insert into planning.service_access_blocks (
    person_id, organization_id, relationship_id, subscription_id, source_kind,
    blocks_future_sessions, blocks_professional_contribution, created_by_kind
  )
  values (
    subject.person_id, subject.organization_id, relationship_id, p_subscription_id,
    'subscription_suspension', true, true, 'worker'
  );

  insert into payments.subscription_events (
    subscription_id, event_type, actor_kind, detail_schema_version, detail
  )
  values (
    p_subscription_id, 'suspended', 'worker', 1, jsonb_build_object('cause', p_cause)
  );

  perform payments.enqueue_subscription_notice(
    p_subscription_id, 'payments.subscription_suspended.v1'
  );

  return true;
end
$function$;

-- ---------------------------------------------------------------------------
-- An approved charge lifts only what a failed charge opened
-- ---------------------------------------------------------------------------

create function payments.reactivate_subscription_from_gateway(p_subscription_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  subject record;
  open_block record;
  latest_cause text;
begin
  if access_control.actor_kind() <> 'worker' then
    raise exception 'only the gateway consumer lifts a suspension in its name'
      using errcode = '42501';
  end if;

  select subscription.id, subscription.status
    into subject
  from payments.plan_subscriptions as subscription
  where subscription.id = p_subscription_id
  for update;

  if subject.id is null then
    raise exception 'subscription not found' using errcode = 'P0002';
  end if;
  if subject.status <> 'suspended' then
    return false;
  end if;

  select block.id, block.created_by_kind into open_block
  from planning.service_access_blocks as block
  where block.subscription_id = p_subscription_id
    and block.ended_at is null
  for update;

  select event.detail->>'cause' into latest_cause
  from payments.subscription_events as event
  where event.subscription_id = p_subscription_id
    and event.event_type = 'suspended'
  order by event.occurred_at desc, event.id desc
  limit 1;

  -- A hand-opened block or a cancelled agreement is not a charge's to lift.
  if open_block.id is null
     or open_block.created_by_kind <> 'worker'
     or latest_cause is distinct from 'charge_failed' then
    return false;
  end if;

  update planning.service_access_blocks
  set ended_at = clock_timestamp()
  where id = open_block.id;

  update payments.plan_subscriptions
  set status = 'active',
      suspended_at = null
  where id = p_subscription_id;

  insert into payments.subscription_events (subscription_id, event_type, actor_kind)
  values (p_subscription_id, 'reactivated', 'worker');

  perform payments.enqueue_subscription_notice(
    p_subscription_id, 'payments.subscription_reactivated.v1'
  );

  return true;
end
$function$;

-- ---------------------------------------------------------------------------
-- Ownership and grants
-- ---------------------------------------------------------------------------

alter function payments.suspend_subscription_from_gateway(uuid, text) owner to allfit_owner;
alter function payments.reactivate_subscription_from_gateway(uuid) owner to allfit_owner;

revoke all on function payments.suspend_subscription_from_gateway(uuid, text) from public;
revoke all on function payments.reactivate_subscription_from_gateway(uuid) from public;

grant execute on function payments.suspend_subscription_from_gateway(uuid, text) to allfit_api;
grant execute on function payments.reactivate_subscription_from_gateway(uuid) to allfit_api;
