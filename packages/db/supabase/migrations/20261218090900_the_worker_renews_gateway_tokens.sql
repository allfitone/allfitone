/*
 * ADR-056, plan block 5: the worker renews a gym's gateway tokens before they expire.
 *
 * Mercado Pago's tokens expire, and the expiry lived only inside the sealed envelope, so
 * nothing in this database could say which gym was about to stop being chargeable.
 *
 * - `tokens_expire_at` copies the expiry the gateway gave with the current tokens. It is
 *   bookkeeping, not a secret: it says when, never what. Null means unknown, which is due.
 * - `list_gateway_credentials_to_refresh` hands the worker the active connections whose
 *   tokens expire within 30 days or whose expiry is unknown, soonest first, in batches of at
 *   most two hundred, each with its sealed tokens; only the worker's key opens them.
 * - `record_gateway_tokens_refreshed` stores the renewed sealed tokens and their expiry in one
 *   write, so the two never disagree. A disconnected gym is never renewed.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

alter table payments.gateway_credentials
  add column tokens_expire_at timestamptz;

-- Only through `record_gateway_tokens_refreshed`, and only for a live account.
create policy gateway_credentials_update_worker on payments.gateway_credentials
  for update to allfit_owner
  using (
    access_control.actor_kind() = 'worker'
    and exists (
      select 1
      from payments.gateway_connections as connection
      where connection.id = gateway_credentials.connection_id
        and connection.organization_id = gateway_credentials.organization_id
        and connection.status = 'active'
    )
  )
  with check (access_control.actor_kind() = 'worker');

create function payments.list_gateway_credentials_to_refresh(p_limit integer)
returns table (
  connection_id uuid,
  organization_id uuid,
  sealed_tokens text
)
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
begin
  if access_control.actor_kind() is distinct from 'worker' then
    raise exception 'only the worker reads which tokens are due' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'a batch holds between one and two hundred' using errcode = '22023';
  end if;

  return query
  select credential.connection_id,
         credential.organization_id,
         credential.sealed_tokens
  from payments.gateway_credentials as credential
  join payments.gateway_connections as connection
    on connection.id = credential.connection_id
   and connection.organization_id = credential.organization_id
   and connection.status = 'active'
  where credential.tokens_expire_at is null
     or credential.tokens_expire_at <= clock_timestamp() + interval '30 days'
  order by credential.tokens_expire_at nulls first, credential.connection_id
  limit p_limit;
end
$function$;

-- True once recorded. The column's check refuses anything but a sealed envelope.
create function payments.record_gateway_tokens_refreshed(
  p_connection_id uuid,
  p_sealed_tokens text,
  p_expires_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  subject record;
begin
  if access_control.actor_kind() is distinct from 'worker' then
    raise exception 'only the worker records a renewal' using errcode = '42501';
  end if;
  if p_sealed_tokens is null then
    raise exception 'a renewal carries its sealed tokens' using errcode = '22023';
  end if;
  if p_expires_at is null or p_expires_at <= clock_timestamp() then
    raise exception 'renewed tokens expire in the future' using errcode = '22023';
  end if;

  select connection.id, connection.status
    into subject
  from payments.gateway_connections as connection
  -- No row lock: FOR UPDATE needs an update policy on connections. The update below
  -- re-checks that the connection is active through the credentials policy.
  where connection.id = p_connection_id;

  if subject.id is null then
    raise exception 'connection not found' using errcode = 'P0002';
  end if;
  if subject.status <> 'active' then
    raise exception 'only an active connection is renewed' using errcode = '55000';
  end if;

  update payments.gateway_credentials
  set sealed_tokens = p_sealed_tokens,
      tokens_expire_at = p_expires_at
  where connection_id = p_connection_id;

  if not found then
    raise exception 'connection has no credentials' using errcode = 'P0002';
  end if;

  return true;
end
$function$;

alter function payments.list_gateway_credentials_to_refresh(integer) owner to allfit_owner;
alter function payments.record_gateway_tokens_refreshed(uuid, text, timestamptz) owner to allfit_owner;

revoke all on function payments.list_gateway_credentials_to_refresh(integer) from public;
revoke all on function payments.record_gateway_tokens_refreshed(uuid, text, timestamptz) from public;

grant execute on function payments.list_gateway_credentials_to_refresh(integer) to allfit_api;
grant execute on function payments.record_gateway_tokens_refreshed(uuid, text, timestamptz) to allfit_api;
