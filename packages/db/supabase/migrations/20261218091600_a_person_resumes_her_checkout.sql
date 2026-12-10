/*
 * OP-PAY-027: a person reads the payment page of her own pending subscription.
 *
 * The Space web used to recover the page only by replaying `OP-PAY-012` with the same
 * idempotency key, which lives in one browser's cookie. In another browser a new key meets
 * the live subscription and answers 409, so the page was lost. This read needs no key.
 *
 * - It reads what the worker stored (ADR-056) and never calls the gateway.
 * - Only under her own name (42501).
 * - Somebody else's subscription reads as if it did not exist (P0002); a 403 would confirm
 *   that the id is a subscription.
 * - The page travels only while the subscription is pending; afterwards only the status.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

create function payments.read_my_subscription_checkout(
  p_actor_person_id uuid,
  p_subscription_id uuid
)
returns table (
  status payments.subscription_status,
  checkout_url text
)
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
  subject record;
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_actor_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  select subscription.status, subscription.checkout_url
    into subject
  from payments.plan_subscriptions as subscription
  where subscription.id = p_subscription_id
    and subscription.person_id = p_actor_person_id;

  if not found then
    raise exception 'subscription not found' using errcode = 'P0002';
  end if;

  return query
  select subject.status,
         case when subject.status = 'pending' then subject.checkout_url end;
end
$function$;

alter function payments.read_my_subscription_checkout(uuid, uuid) owner to allfit_owner;
revoke all on function payments.read_my_subscription_checkout(uuid, uuid) from public;
grant execute on function payments.read_my_subscription_checkout(uuid, uuid) to allfit_api;
