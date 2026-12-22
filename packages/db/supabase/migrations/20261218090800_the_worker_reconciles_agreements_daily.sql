/*
 * ADR-056, plan block 5: once a day the worker reads back every live agreement.
 *
 * A webhook can be lost or arrive while the gateway is down, so the notification inbox alone
 * cannot be trusted to keep a subscription in step with Mercado Pago. Once a day the worker
 * reads back each agreement that is still live and applies what the gateway says, through
 * the same idempotent functions the notification consumer uses.
 *
 * - `reconciled_at` says when the worker last read the agreement back. It is bookkeeping, not
 *   state: nothing reads it to decide what a person may do.
 * - `list_subscriptions_to_reconcile` hands the worker the pending, active or suspended ones
 *   with an agreement, at a gym still connected, never reconciled or not in 24 hours, least
 *   recent first, in batches of at most two hundred. It returns the gym's sealed
 *   tokens, which only the worker's key opens.
 * - `mark_subscription_reconciled` stamps one after it was read back. An expired or ended
 *   subscription is not touched.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

alter table payments.plan_subscriptions
  add column reconciled_at timestamptz;

alter table payments.plan_subscriptions
  add constraint ck_plan_subscriptions_reconciled_at check (
    reconciled_at is null or reconciled_at >= started_at
  );

create function payments.list_subscriptions_to_reconcile(p_limit integer)
returns table (
  subscription_id uuid,
  organization_id uuid,
  status payments.subscription_status,
  external_subscription_ref text,
  connection_id uuid,
  sealed_tokens text
)
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
begin
  if access_control.actor_kind() is distinct from 'worker' then
    raise exception 'only the worker reads which agreements it reconciles' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'a batch holds between one and two hundred' using errcode = '22023';
  end if;

  return query
  select subscription.id,
         subscription.organization_id,
         subscription.status,
         subscription.external_subscription_ref,
         connection.id,
         credential.sealed_tokens
  from payments.plan_subscriptions as subscription
  join payments.gateway_connections as connection
    on connection.organization_id = subscription.organization_id
   and connection.status = 'active'
  join payments.gateway_credentials as credential
    on credential.connection_id = connection.id
   and credential.organization_id = connection.organization_id
  where subscription.status in ('pending', 'active', 'suspended')
    and subscription.external_subscription_ref is not null
    and (subscription.reconciled_at is null
         or subscription.reconciled_at <= clock_timestamp() - interval '24 hours')
  order by subscription.reconciled_at nulls first, subscription.id
  limit p_limit;
end
$function$;

-- True once stamped. The clock is the database's, so a slow worker cannot backdate it.
create function payments.mark_subscription_reconciled(p_subscription_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  subject record;
begin
  if access_control.actor_kind() is distinct from 'worker' then
    raise exception 'only the worker marks an agreement reconciled' using errcode = '42501';
  end if;

  select subscription.id, subscription.status
    into subject
  from payments.plan_subscriptions as subscription
  where subscription.id = p_subscription_id
  for update;

  if subject.id is null then
    raise exception 'subscription not found' using errcode = 'P0002';
  end if;
  if subject.status not in ('pending', 'active', 'suspended') then
    raise exception 'only a live subscription is reconciled' using errcode = '55000';
  end if;

  update payments.plan_subscriptions
  set reconciled_at = clock_timestamp()
  where id = p_subscription_id;

  return true;
end
$function$;

alter function payments.list_subscriptions_to_reconcile(integer) owner to allfit_owner;
alter function payments.mark_subscription_reconciled(uuid) owner to allfit_owner;

revoke all on function payments.list_subscriptions_to_reconcile(integer) from public;
revoke all on function payments.mark_subscription_reconciled(uuid) from public;

grant execute on function payments.list_subscriptions_to_reconcile(integer) to allfit_api;
grant execute on function payments.mark_subscription_reconciled(uuid) to allfit_api;
