/*
 * OP-PAY-016: what the worker reads to process a gateway notification.
 *
 * The worker reads a notification back from Mercado Pago with the token of the gym it came
 * for, so it needs the notification and that gym's sealed tokens, which only the worker's key opens.
 * It gets them only while the notification is unsettled and the gym's connection is still
 * active: a gym that disconnected since is not read with a token it took away (55000).
 *
 * The agreement it read then resolves to a subscription only inside that same gym. An
 * agreement ref is unique per gym, never across gyms, so it never reaches another gym's
 * subscription; an unknown ref resolves to nothing, not to an error.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

create function payments.read_gateway_notification(p_gateway_notification_id uuid)
returns table (
  gateway_notification_id uuid,
  organization_id uuid,
  connection_id uuid,
  provider text,
  topic text,
  resource_ref text,
  sealed_tokens text
)
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
  notice record;
  account record;
begin
  if access_control.actor_kind() <> 'worker' then
    raise exception 'only the worker reads a gateway notification' using errcode = '42501';
  end if;

  select notification.id, notification.organization_id, notification.provider,
         notification.topic, notification.resource_ref, notification.status
    into notice
  from payments.gateway_notifications as notification
  where notification.id = p_gateway_notification_id;

  if notice.id is null then
    raise exception 'notification not found' using errcode = 'P0002';
  end if;
  if notice.status <> 'received' then
    raise exception 'a settled notification is not processed again' using errcode = '55000';
  end if;

  select connection.id as connection_id, credential.sealed_tokens
    into account
  from payments.gateway_connections as connection
  join payments.gateway_credentials as credential
    on credential.connection_id = connection.id
   and credential.organization_id = connection.organization_id
  where connection.organization_id = notice.organization_id
    and connection.provider = notice.provider
    and connection.status = 'active';

  if account.connection_id is null then
    raise exception 'the gym has no connected payment account' using errcode = '55000';
  end if;

  return query
  select notice.id, notice.organization_id, account.connection_id, notice.provider,
         notice.topic, notice.resource_ref, account.sealed_tokens;
end
$function$;

create function payments.resolve_gateway_agreement(
  p_organization_id uuid,
  p_external_subscription_ref text
)
returns uuid
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
  found_id uuid;
begin
  if access_control.actor_kind() <> 'worker' then
    raise exception 'only the worker resolves a gateway agreement' using errcode = '42501';
  end if;

  select subscription.id into found_id
  from payments.plan_subscriptions as subscription
  where subscription.organization_id = p_organization_id
    and subscription.external_subscription_ref = btrim(p_external_subscription_ref);

  return found_id;
end
$function$;

alter function payments.read_gateway_notification(uuid) owner to allfit_owner;
alter function payments.resolve_gateway_agreement(uuid, text) owner to allfit_owner;

revoke all on function payments.read_gateway_notification(uuid) from public;
revoke all on function payments.resolve_gateway_agreement(uuid, text) from public;

grant execute on function payments.read_gateway_notification(uuid) to allfit_api;
grant execute on function payments.resolve_gateway_agreement(uuid, text) to allfit_api;
