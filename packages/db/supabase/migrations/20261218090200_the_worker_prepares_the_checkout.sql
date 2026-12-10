/*
 * ADR-056: the worker prepares the checkout, never the request.
 *
 * `OP-PAY-012` only creates the pending subscription and announces it with
 * `payments.subscription_started.v1`. Creating the Mercado Pago agreement is an external
 * write, so it cannot happen inside that request (AGENTS.md section 8). The worker does it:
 *
 *   1. `read_subscription_checkout_request` hands it the least that works: the gym's sealed
 *      tokens (only the worker's key opens them) and the person's email only once verified,
 *      because Mercado Pago charges whoever owns that address.
 *   2. It calls the gateway outside any transaction.
 *   3. `record_subscription_checkout_from_gateway` records the agreement and its page.
 *
 * Both are worker-only and security definer, so `gateway_credentials` keeps its policies:
 * still readable only by the gym's owner, never by the person or the API at large.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

-- The worker has no person and no organization in its context, so no existing policy
-- shows it a connection. It reads them only through its closed functions.
create policy gateway_connections_select_worker on payments.gateway_connections
  for select to allfit_owner
  using (access_control.actor_kind() = 'worker');

-- Only the sealed tokens of a live account: a disconnected one is never charged through.
create policy gateway_credentials_select_worker on payments.gateway_credentials
  for select to allfit_owner
  using (
    access_control.actor_kind() = 'worker'
    and exists (
      select 1
      from payments.gateway_connections as connection
      where connection.id = gateway_credentials.connection_id
        and connection.organization_id = gateway_credentials.organization_id
        and connection.status = 'active'
    )
  );

create function payments.read_subscription_checkout_request(p_subscription_id uuid)
returns table (
  subscription_id uuid,
  organization_id uuid,
  connection_id uuid,
  provider text,
  sealed_tokens text,
  payer_email text,
  plan_name text,
  amount_minor bigint,
  currency_code text,
  billing_period text
)
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
  subject record;
  account record;
begin
  if access_control.actor_kind() <> 'worker' then
    raise exception 'only the worker prepares a checkout' using errcode = '42501';
  end if;

  select subscription.id, subscription.organization_id, subscription.status,
         subscription.external_subscription_ref,
         person.contact_email, person.contact_email_verified_at,
         plan.name as plan_name, version.amount_minor, version.currency_code,
         version.billing_period
    into subject
  from payments.plan_subscriptions as subscription
  join identity.people as person
    on person.id = subscription.person_id
  join payments.plan_versions as version
    on version.id = subscription.plan_version_id
  join payments.organization_plans as plan
    on plan.id = version.plan_id
  where subscription.id = p_subscription_id;

  if subject.id is null then
    raise exception 'subscription not found' using errcode = 'P0002';
  end if;

  if subject.status <> 'pending' or subject.external_subscription_ref is not null then
    raise exception 'only a pending subscription without a checkout is prepared'
      using errcode = '55000';
  end if;

  if subject.contact_email is null or subject.contact_email_verified_at is null then
    raise exception 'an unverified email is never handed to the gateway'
      using errcode = '55000';
  end if;

  select connection.id, connection.provider, credential.sealed_tokens
    into account
  from payments.gateway_connections as connection
  join payments.gateway_credentials as credential
    on credential.connection_id = connection.id
   and credential.organization_id = connection.organization_id
  where connection.organization_id = subject.organization_id
    and connection.status = 'active';

  if account.id is null then
    raise exception 'the organization has no connected payment account'
      using errcode = '55000';
  end if;

  return query
  select subject.id, subject.organization_id, account.id, account.provider,
         account.sealed_tokens, subject.contact_email::text, subject.plan_name::text,
         subject.amount_minor::bigint, subject.currency_code::text,
         subject.billing_period::text;
end
$function$;

/*
 * True when this call recorded the checkout; false when the same one was already there,
 * which a repeated notice is. A different agreement is refused, so one subscription never
 * has two charges behind it.
 */
create function payments.record_subscription_checkout_from_gateway(
  p_subscription_id uuid,
  p_external_subscription_ref text,
  p_checkout_url text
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
    raise exception 'only the worker records a gateway checkout' using errcode = '42501';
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
  for update;

  if subject.id is null then
    raise exception 'subscription not found' using errcode = 'P0002';
  end if;

  if subject.external_subscription_ref is not null then
    if subject.external_subscription_ref = p_external_subscription_ref
       and subject.checkout_url = p_checkout_url then
      return false;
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

  return true;
end
$function$;

alter function payments.read_subscription_checkout_request(uuid) owner to allfit_owner;
alter function payments.record_subscription_checkout_from_gateway(uuid, text, text)
  owner to allfit_owner;

revoke all on function payments.read_subscription_checkout_request(uuid) from public;
revoke all on function payments.record_subscription_checkout_from_gateway(uuid, text, text)
  from public;

grant execute on function payments.read_subscription_checkout_request(uuid) to allfit_api;
grant execute on function payments.record_subscription_checkout_from_gateway(uuid, text, text)
  to allfit_api;
