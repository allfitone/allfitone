/*
 * OP-PAY-014, HU-SP-083: a person reads the charges of one of her own subscriptions.
 *
 * What the gym's gateway reported, newest first, by cursor on (occurred_at, id). Rejected
 * charges are listed too, with the gateway's reason: hiding them would leave her unable to
 * understand a suspension. No card data exists to return; only the opaque payment ref,
 * and not even that travels, because she has no use for it.
 *
 * - Only under her own name (42501).
 * - Somebody else's subscription reads as if it did not exist (P0002); a 403 would confirm
 *   that the id is a subscription.
 * - The gym reads its clients' charges through its own operations, never this one.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

create function payments.list_my_subscription_payments(
  p_actor_person_id uuid,
  p_subscription_id uuid,
  p_limit integer,
  p_cursor_occurred_at timestamptz,
  p_cursor_payment_id uuid
)
returns table (
  payment_id uuid,
  subscription_id uuid,
  amount_minor bigint,
  currency_code text,
  result text,
  failure_code text,
  occurred_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_actor_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  if p_limit is null or p_limit not between 1 and 101 then
    raise exception 'invalid page limit' using errcode = '22023';
  end if;

  if (p_cursor_occurred_at is null) <> (p_cursor_payment_id is null) then
    raise exception 'invalid payment cursor' using errcode = '22023';
  end if;

  if not exists (
    select 1 from payments.plan_subscriptions as subscription
    where subscription.id = p_subscription_id
      and subscription.person_id = p_actor_person_id
  ) then
    raise exception 'subscription not found' using errcode = 'P0002';
  end if;

  return query
  select record.id,
         record.subscription_id,
         record.amount_minor,
         record.currency_code,
         record.result,
         record.failure_code,
         record.occurred_at
  from payments.payment_records as record
  where record.subscription_id = p_subscription_id
    and record.person_id = p_actor_person_id
    and (p_cursor_occurred_at is null
         or (record.occurred_at, record.id) < (p_cursor_occurred_at, p_cursor_payment_id))
  order by record.occurred_at desc, record.id desc
  limit p_limit;
end
$function$;

alter function payments.list_my_subscription_payments(uuid, uuid, integer, timestamptz, uuid)
  owner to allfit_owner;
revoke all on function payments.list_my_subscription_payments(uuid, uuid, integer, timestamptz, uuid)
  from public;
grant execute on function payments.list_my_subscription_payments(uuid, uuid, integer, timestamptz, uuid)
  to allfit_api;
