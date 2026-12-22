/*
 * ADR-056 choice 4 and scenario 6: which pending subscriptions are due to expire.
 *
 * A pending subscription not authorized within 24 hours expires, but only after the worker
 * cancels its agreement in Mercado Pago, so no late payment can land on it. This read hands
 * the worker the pending ones older than 24 hours, oldest first, in batches of at most two
 * hundred, each with what it needs to cancel:
 *
 * - the agreement ref, null when the worker never created one (nothing to cancel);
 * - the gym's connection and its sealed tokens, and only while the gym's connection
 *   is active. A gym that disconnected comes with no tokens: the worker cannot cancel with
 *   a token it was refused, so that subscription stays pending.
 *
 * Expiring itself stays in `payments.expire_pending_subscription`, which checks the clock
 * again under the row lock.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

create function payments.list_expirable_pending_subscriptions(p_limit integer)
returns table (
  subscription_id uuid,
  organization_id uuid,
  started_at timestamptz,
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
  if access_control.actor_kind() <> 'worker' then
    raise exception 'only the worker reads which subscriptions expire' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'a batch holds between one and two hundred' using errcode = '22023';
  end if;

  return query
  select subscription.id,
         subscription.organization_id,
         subscription.started_at,
         subscription.external_subscription_ref,
         case when subscription.external_subscription_ref is not null
              then account.connection_id end,
         case when subscription.external_subscription_ref is not null
              then account.sealed_tokens end
  from payments.plan_subscriptions as subscription
  left join lateral (
    select connection.id as connection_id, credential.sealed_tokens
    from payments.gateway_connections as connection
    join payments.gateway_credentials as credential
      on credential.connection_id = connection.id
     and credential.organization_id = connection.organization_id
    where connection.organization_id = subscription.organization_id
      and connection.status = 'active'
  ) as account on true
  where subscription.status = 'pending'
    and subscription.started_at <= clock_timestamp() - interval '24 hours'
  order by subscription.started_at, subscription.id
  limit p_limit;
end
$function$;

alter function payments.list_expirable_pending_subscriptions(integer) owner to allfit_owner;

revoke all on function payments.list_expirable_pending_subscriptions(integer) from public;

grant execute on function payments.list_expirable_pending_subscriptions(integer) to allfit_api;
